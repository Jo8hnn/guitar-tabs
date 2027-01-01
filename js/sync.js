// Keeps this device the same as the others. The app never waits for this: everything is saved on the device first.
// For each song and setlist we remember the last copy both sides agreed on (its "base"), so we can tell who changed what.
import { change } from './store.js';

export const SYNC_URL = 'https://guitar-tabs-sync.arc-reactor-2000.workers.dev'; // the Cloudflare Worker; sync stays hidden while this is empty
const KINDS = ['songs', 'sets'], MAX_ITEMS = 40, MAX_CHARS = 400_000, MAX_ONE = 250_000;

// ---- comparing and merging (no storage or network here, so it can be tested on its own)
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const eq = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
/** Same content, whatever the time it was saved. */
export const same = (a, b) => (!a || !b ? !a && !b : eq({ ...a, updated: 0 }, { ...b, updated: 0 }));
const when = (x) => x?.updated || 0;
const tag = (s) => { let h = 5381; for (const c of s) h = (h * 33 + c.codePointAt(0)) >>> 0; return h.toString(36); };

/** Both devices changed a setlist: keep the newer order, minus what the other removed, plus what it added. */
function mergeList(base, lead, other) {
  const had = new Set(base), otherHas = new Set(other), leadHas = new Set(lead);
  return [...lead.filter((x) => otherHas.has(x) || !had.has(x)), ...other.filter((x) => !had.has(x) && !leadHas.has(x))];
}

/**
 * base: undefined if this item was never synced here, null if it was last known as deleted, otherwise the agreed copy.
 * mine: this device's copy, or null. theirs: { deleted, data } from the server.
 * Returns what this device should hold (null for nothing), and a second song when two sets of lyrics clash.
 */
export function merge(kind, base, mine, theirs) {
  const t = theirs.data;
  if (!mine) return { keep: theirs.deleted || (base && same(base, t)) ? null : t };
  if (theirs.deleted) {
    if (base === undefined) return { keep: when(mine) > when(t) ? mine : null };
    return { keep: base && same(mine, base) ? null : mine }; // an edit beats a delete
  }
  if (same(mine, t)) return { keep: t };
  const [lead, other] = when(mine) > when(t) ? [mine, t] : [t, mine];
  let out, clash = false;
  if (!base) {
    out = { ...lead };
    if (kind === 'sets') out.songs = mergeList([], lead.songs || [], other.songs || []); // newer order, then songs only the older one has
    clash = kind === 'songs' && when(other) > 0 && other.body !== lead.body;
  } else {
    out = { id: mine.id };
    for (const k of new Set([...Object.keys(mine), ...Object.keys(t)])) {
      if (k === 'updated') continue;
      const iDid = !eq(mine[k], base[k]), theyDid = !eq(t[k], base[k]);
      let v = iDid ? mine[k] : t[k];
      if (iDid && theyDid && !eq(mine[k], t[k])) {
        v = lead[k];
        if (k === 'songs' && Array.isArray(base.songs)) v = mergeList(base.songs, lead.songs, other.songs);
        if (k === 'body') clash = true;
      }
      if (v !== undefined) out[k] = v;
    }
  }
  out.updated = same(out, t) ? when(t) : same(out, mine) ? when(mine) : Math.max(when(mine), when(t)) + 1;
  return { keep: out, copy: clash ? { ...other, id: `${other.id}-${tag(other.body || '')}`.slice(0, 120), title: `${other.title} (other version)`, fav: false, updated: Date.now() } : null };
}

/** What changed here since the last sync. `bases` maps "songs:id" to { rev, data }. */
export function pending(state) {
  const out = [];
  let size = 0, more = false, tooBig = 0;
  const add = (c) => {
    const n = JSON.stringify(c).length;
    if (n > MAX_ONE) { tooBig++; return; }
    if (out.length && (out.length >= MAX_ITEMS || size + n > MAX_CHARS)) { more = true; return; }
    size += n; out.push(c);
  };
  for (const kind of KINDS) {
    const here = new Set(state[kind].map((x) => x.id));
    for (const x of state[kind]) {
      const b = state.bases.get(`${kind}:${x.id}`);
      if (!b || !b.rev || !same(x, b.data)) add({ kind, id: x.id, base: b?.rev || 0, data: x });
    }
    for (const [key, b] of state.bases) {
      const id = key.slice(kind.length + 1);
      if (key.startsWith(kind + ':') && b.data && !here.has(id)) add({ kind, id, base: b.rev, deleted: true, data: { ...b.data, updated: Date.now() } });
    }
  }
  return { changes: out, more, tooBig };
}

/** Takes in a reply. `state` may have been edited since the request was sent; those edits are kept. */
export function absorb(state, sent, reply) {
  const asked = new Map(sent.map((c) => [`${c.kind}:${c.id}`, c])), put = [], del = [], bases = [];
  for (const r of reply.items) {
    const key = `${r.kind}:${r.id}`, known = state.bases.get(key), c = asked.get(key);
    const agreed = { rev: r.rev, data: r.deleted ? null : r.data };
    if (reply.mine && r.rev === reply.mine && c) { bases.push([key, { rev: r.rev, data: c.deleted ? null : c.data }]); continue; }
    if (known && known.rev === r.rev) continue;
    const mine = state[r.kind].find((x) => x.id === r.id) || null;
    const { keep, copy } = merge(r.kind, known ? known.data : undefined, mine, r);
    if (!keep) { if (mine) del.push([r.kind, r.id]); } else if (keep !== mine && !(mine && same(keep, mine) && when(keep) === when(mine))) put.push([r.kind, keep]);
    if (copy && !state.songs.some((x) => x.id === copy.id)) put.push(['songs', copy]);
    bases.push([key, agreed]);
  }
  return { put, del, bases };
}

// ---- the sync itself
export const tidyCode = (s) => String(s).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
export const showCode = (s) => s.match(/.{1,4}/g).join('-');

async function ask(code, since, changes) {
  const r = await fetch(SYNC_URL + '/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' }, body: JSON.stringify({ since, changes }), signal: AbortSignal.timeout(20000) });
  if (r.status === 401) throw Object.assign(new Error('That sync code isn’t recognised.'), { code: 'unknown' });
  if (!r.ok) throw new Error('The sync service answered ' + r.status);
  return r.json();
}

/** hooks: onState(state), onChange() after songs or setlists changed here, busy() true while a song is being edited. */
export function createSync({ onState, onChange, busy }) {
  const state = { on: false, code: '', status: 'off', last: 0, tooBig: 0 };
  const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('songbook') : null;
  const set = (x) => { Object.assign(state, x); onState(state); };
  let timer = 0, running = null, again = false;
  if (channel) channel.onmessage = (e) => { if (e.data === 'changed') onChange(); if (e.data === 'link') load(); };

  async function load() {
    const s = await change((x) => ({ code: x.kv.get('sync:code') || '', last: x.kv.get('sync:last') || 0 }));
    set({ on: !!s.code, code: s.code, last: s.last, status: s.code ? 'waiting' : 'off' });
  }
  async function rounds() {
    let changed = false;
    try {
      for (let i = 0; i < 100; i++) {
        if (busy()) return;
        const plan = await change((x) => ({ code: x.kv.get('sync:code'), since: x.kv.get('sync:rev') || 0, ...pending(x) }));
        if (!plan.code) return;
        const reply = await ask(plan.code, plan.since, plan.changes);
        if (busy()) return; // a song was opened for editing meanwhile; take the changes in afterwards
        const done = await change((x) => {
          if (x.kv.get('sync:code') !== plan.code) return null; // turned off or relinked meanwhile
          if (reply.reset) { for (const k of x.bases.keys()) x.setKV('base:' + k); x.setKV('sync:rev', 0); return { retry: true }; }
          const r = absorb(x, plan.changes, reply);
          r.put.forEach(([kind, v]) => x.put(kind, v));
          r.del.forEach(([kind, id]) => x.del(kind, id));
          r.bases.forEach(([key, b]) => x.setKV('base:' + key, b));
          x.setKV('sync:rev', reply.rev); x.setKV('sync:last', Date.now());
          return { changed: r.put.length + r.del.length > 0 };
        });
        if (!done) return;
        if (done.changed) { changed = true; await onChange(); }
        const left = await change((x) => pending(x).changes.length);
        if (!left && !done.retry) { set({ status: 'synced', last: Date.now(), tooBig: plan.tooBig }); return; }
      }
    } finally { if (changed) channel?.postMessage('changed'); }
  }
  /** Runs one sync; calls made meanwhile share one more run afterwards. */
  function now() {
    if (!SYNC_URL || !state.on) return Promise.resolve();
    if (running) { again = true; return running; }
    clearTimeout(timer);
    if (busy()) return Promise.resolve();
    set({ status: 'syncing' });
    const go = () => rounds().then(() => { if (state.status === 'syncing') set({ status: 'waiting' }); });
    running = (navigator.locks ? navigator.locks.request('songbook-sync', go) : go())
      .catch((e) => { console.warn('Sync will try again:', e.message); set({ status: e.code === 'unknown' ? 'unknown' : 'waiting' }); })
      .finally(() => { running = null; if (again) { again = false; soon(); } });
    return running;
  }
  const soon = (ms = 1500) => { if (!SYNC_URL || !state.on) return; clearTimeout(timer); timer = setTimeout(now, ms); };

  return {
    state, now, soon,
    async start() {
      if (!SYNC_URL) return;
      await load();
      addEventListener('online', () => soon(200));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(200); });
      setInterval(() => { if (!document.hidden && navigator.onLine) now(); }, 30000);
      now();
    },
    /** First link: both libraries are combined. Nothing counts as deleted, because there is no earlier sync to compare with. */
    async link(text) {
      const code = tidyCode(text);
      if (code.length !== 16) throw new Error('A sync code has 16 letters and numbers.');
      await ask(code, 0, []);
      await change((x) => {
        for (const k of x.bases.keys()) x.setKV('base:' + k);
        x.setKV('sync:code', code); x.setKV('sync:rev', 0);
      });
      await load();
      channel?.postMessage('link');
      return now();
    },
    async unlink() {
      await change((x) => { for (const k of x.bases.keys()) x.setKV('base:' + k); ['code', 'rev', 'last'].forEach((k) => x.setKV('sync:' + k)); });
      await load();
      channel?.postMessage('link');
    }
  };
}
