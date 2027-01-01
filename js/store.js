// Everything is kept in IndexedDB on this device. Only sync.js sends anything, and only once a sync code is entered.
const NAME = 'songbook';
let dbp;
const open = () => (dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('songs', { keyPath: 'id' });
    r.result.createObjectStore('sets', { keyPath: 'id' });
    r.result.createObjectStore('kv');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}));
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const all = (s) => tx(s, 'readonly', (o) => o.getAll());
export const put = (s, v) => tx(s, 'readwrite', (o) => o.put(v));
export const putMany = (s, vs) => tx(s, 'readwrite', (o) => { vs.forEach((v) => o.put(v)); });
export const del = (s, id) => tx(s, 'readwrite', (o) => o.delete(id));
export const getKV = (k) => tx('kv', 'readonly', (o) => o.get(k));
export const setKV = (k, v) => tx('kv', 'readwrite', (o) => o.put(v, k));

/**
 * Reads everything and lets fn change it in one step, so an edit made at the same moment can't be lost in between.
 * fn must not wait for anything. setKV without a value removes the key.
 */
export async function change(fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(['songs', 'sets', 'kv'], 'readwrite'), kv = t.objectStore('kv');
    const songs = t.objectStore('songs').getAll(), sets = t.objectStore('sets').getAll(), keys = kv.getAllKeys(), values = kv.getAll();
    let out;
    values.onsuccess = () => {
      const map = new Map(keys.result.map((k, i) => [k, values.result[i]]));
      const bases = new Map([...map].filter(([k]) => String(k).startsWith('base:')).map(([k, v]) => [k.slice(5), v]));
      try {
        out = fn({
          songs: songs.result, sets: sets.result, kv: map, bases,
          put: (s, v) => t.objectStore(s).put(v), del: (s, id) => t.objectStore(s).delete(id),
          setKV: (k, v) => (v === undefined ? kv.delete(k) : kv.put(v, k))
        });
      } catch (e) { t.abort(); no(e); }
    };
    t.oncomplete = () => ok(out);
    t.onerror = t.onabort = () => no(t.error);
  });
}

export const makeBackup = (songs, sets) => JSON.stringify({ app: 'songbook', version: 1, exported: new Date().toISOString(), songs, sets }, null, 1);

const str = (v) => (typeof v === 'string' ? v : '');
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('That file is not a Songbook backup.'); }
  if (d?.app !== 'songbook' || !Array.isArray(d.songs) || !Array.isArray(d.sets)) throw new Error('That file is not a Songbook backup.');
  return {
    songs: d.songs.filter((s) => s && str(s.id) && str(s.title)).map((s) => ({
      ...s, artist: str(s.artist), key: str(s.key), body: str(s.body), capo: num(s.capo), tempo: num(s.tempo),
      transpose: num(s.transpose), speed: num(s.speed, 15), updated: num(s.updated)
    })),
    sets: d.sets.filter((s) => s && str(s.id) && Array.isArray(s.songs)).map((s) => ({ ...s, name: str(s.name) || 'Setlist', songs: s.songs.filter((x) => typeof x === 'string'), updated: num(s.updated) }))
  };
}
/** Items to write: new ones, and ones edited more recently than ours. Never deletes. */
export function mergeNewer(mine, theirs) {
  const have = new Map(mine.map((x) => [x.id, x]));
  return theirs.filter((t) => !have.has(t.id) || (t.updated || 0) > (have.get(t.id).updated || 0));
}
