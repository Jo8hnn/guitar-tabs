import * as store from './store.js';
import { CAROLS } from './carols.js';
import { importText, parseBody, toWords, isRtl, isChordLine, repairRtl } from './parser.js';
import { transposeChord, simplifyChord, keyUsesFlats, voicings, chordSvg, isChord } from './chords.js';
import { createScroller, keepAwake, canKeepAwake } from './player.js';
import { createSync, SYNC_URL, showCode } from './sync.js';
import { createMetronome, tapTempo, startTuner, nearestString, STRINGS } from './tools.js';

const VERSION = 10; // keep the same as in sw.js; a test checks it
const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  back: icon('M15 5l-7 7 7 7'), more: icon('M5 12h.01M12 12h.01M19 12h.01').replace('class="i"', 'class="i dots"'), up: icon('M6 14l6-6 6 6'), down: icon('M6 10l6 6 6-6'), x: icon('M7 7l10 10M17 7L7 17'),
  star: icon('M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z'),
  search: icon('M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M16 16l4 4'), plus: icon('M12 5v14M5 12h14'), minus: icon('M5 12h14'),
  note: icon('M9 17.5V5l10-2v12.5M9 17.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0M19 15.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0'), list: icon('M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01'),
  play: icon('M8 5.5v13l10.5-6.5z'), pause: icon('M8.5 6v12M15.5 6v12'), prev: icon('M18 6v12l-9-6zM6 6v12'), next: icon('M6 6v12l9-6zM18 6v12'),
  sliders: icon('M4 8h8M18 8h2M4 16h2M12 16h8M15 5.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.6M9 13.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.6'),
  tuner: icon('M8 3v6a4 4 0 0 0 8 0V3M12 13v8'), metronome: icon('M9 4h6l3.5 16h-13zM12 15l6-9'), save: icon('M12 15V4M8 8l4-4 4 4M5 14v5h14v-5'), open: icon('M12 4v11M8 11l4 4 4-4M5 14v5h14v-5'),
  sun: icon('M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1'), moon: icon('M19.5 14A8 8 0 0 1 10 4.5a8 8 0 1 0 9.5 9.5z'),
  sync: icon('M4 9h13M13.5 5.5L17 9l-3.5 3.5M20 15H7M10.5 11.5L7 15l3.5 3.5'),
  refresh: icon('M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15'), info: icon('M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M12 11.5v4.5M12 8.2v.01'),
  print: icon('M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z'), edit: icon('M4 20l1-4L16 5l3 3L8 19zM14 7l3 3'), bin: icon('M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13')
};
let songs = [], sets = [], cleanup = null, updateReady = null, offline = 'saving';
const song = (id) => songs.find((s) => s.id === id);
const setOf = (id) => sets.find((s) => s.id === id);
const byTitle = (a, b) => a.title.localeCompare(b.title);

// ---- settings kept per device
const prefs = Object.assign({ theme: 'dark', size: 19, shapes: true, lefty: false }, JSON.parse(localStorage.getItem('prefs') || '{}'));
function applyPrefs() {
  localStorage.setItem('prefs', JSON.stringify(prefs));
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.style.setProperty('--size', prefs.size + 'px');
  document.querySelector('meta[name=theme-color]').content = prefs.theme === 'dark' ? '#0f1114' : '#ffffff';
}

// ---- each key has a colour; keys a fifth apart (which share most chords) sit side by side
const FIFTHS = { C: 0, 'B#': 0, G: 1, D: 2, A: 3, E: 4, Fb: 4, B: 5, Cb: 5, 'F#': 6, Gb: 6, 'C#': 7, Db: 7, 'G#': 8, Ab: 8, 'D#': 9, Eb: 9, 'A#': 10, Bb: 10, F: 11, 'E#': 11 };
// Hand-picked round the wheel from C, skipping the muddy yellow-greens.
const HUES = [42, 68, 140, 168, 200, 230, 258, 285, 305, 325, 345, 8];
function hueOf(key) {
  const m = /^([A-G][#b]?)(m(?!aj))?/.exec(key || '');
  return m ? HUES[(FIFTHS[m[1]] - (m[2] ? 3 : 0) + 12) % 12] : null;
}
const hueAttr = (cls, key) => { const h = hueOf(key); return h === null ? `class="${cls} nokey"` : `class="${cls} hue" style="--h:${h}"`; };
const keyOf = (s) => chordNamer(s)(s.key || '');
const tile = (s) => { const k = keyOf(s); return `<span ${hueAttr('tile' + (k.length > 4 ? ' xs' : k.length > 2 ? ' sm' : ''), k)}${k ? '' : ' aria-hidden="true"'}>${k ? esc(k) : I.note}</span>`; };
const flow = (ids) => (ids.length ? `<span class="flow" aria-hidden="true">${ids.map((x) => `<i ${hueAttr('', keyOf(song(x)))}></i>`).join('')}</span>` : '');
const lines = (s) => `<span class="x"><span class="t" dir="auto">${esc(s.title)}</span><span class="a" dir="auto">${esc(s.artist)}</span></span>`;
/** Colours the part of a slider that is already filled. */
const fill = (r) => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');

// ---- small helpers
let toastT;
function toast(m) {
  const t = document.getElementById('toast');
  t.textContent = m; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
const failed = (e) => { console.error(e); toast('That could not be saved: ' + (e?.message || 'storage error')); };
let saves = 0;
async function saveSong(s) { saves++; s.updated = Date.now(); await store.put('songs', s); if (!song(s.id)) songs.push(s); sync.soon(); }
async function saveSet(s) { saves++; s.updated = Date.now(); await store.put('sets', s); if (!setOf(s.id)) sets.push(s); sync.soon(); }

// ---- the same songs on every device
const editing = () => /^#\/(new|edit)/.test(location.hash);
const sync = createSync({ onState: () => showOffline(), onChange: () => refresh().catch(console.error), busy: editing });
/** Takes in songs and setlists that changed underneath us. Objects are updated in place, because open screens hold on to them. */
async function refresh() {
  const before = saves, [s2, t2] = await Promise.all([store.all('songs'), store.all('sets')]);
  if (saves !== before) return refresh(); // something was saved while we were reading
  const take = (have, next) => {
    const old = new Map(have.map((x) => [x.id, x]));
    return next.map((n) => {
      const o = old.get(n.id);
      if (!o) return n;
      if (o.updated !== n.updated) { for (const k of Object.keys(o)) if (!(k in n)) delete o[k]; Object.assign(o, n); }
      return o;
    });
  };
  songs = take(songs, s2); sets = take(sets, t2);
  stale = true; redraw();
}
// Lists are redrawn at once, or as soon as a window is closed or typing stops. A song on screen is left alone until it is opened again.
let stale = false;
function redraw() {
  if (!stale || document.querySelector('dialog[open]') || document.activeElement?.matches('input')) return;
  stale = false;
  if (/^#\/(song|new|edit)/.test(location.hash)) return;
  const y = app.querySelector('.scroll')?.scrollTop || 0;
  route();
  app.querySelector('.scroll').scrollTop = y;
}
for (const e of ['close', 'focusout']) document.addEventListener(e, () => { if (stale) setTimeout(redraw, 300); }, true);
function syncText() {
  const { on, status, last, tooBig } = sync.state;
  if (!on) return 'Off on this device';
  if (status === 'unknown') return 'This code isn’t recognised any more. Turn sync off and enter the code again.';
  const at = last && new Date(last).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  return (status === 'synced' ? 'Up to date.' : status === 'syncing' ? 'Syncing…' : 'Waiting for internet. Your changes are safe on this device.') + (at ? ` Last synced ${at}.` : '') + (tooBig ? ' One item is too long to sync.' : '');
}
async function syncSheet() {
  const { on, code } = sync.state;
  if (!on) {
    const done = await dialog(`<h2>Sync between devices</h2><p>Enter your sync code once on each device. After that, songs and setlists stay the same everywhere. What is already on this device is kept and combined.</p>
      <form><input name="n" autofocus aria-label="Sync code" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" required><p class="note err" role="alert"></p>
      <div class="acts"><button type="button" data-no>Cancel</button><button class="main">Turn on sync</button></div></form>`, (d, close) => {
      d.querySelector('[data-no]').onclick = () => close();
      d.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const go = d.querySelector('.main'), err = d.querySelector('.err');
        go.disabled = true; err.textContent = 'Connecting…';
        try {
          await sync.link(d.querySelector('input').value);
          close(true);
        } catch (x) { err.textContent = /code/.test(x.message) ? x.message : 'Couldn’t reach the sync service. Check your internet and try again.'; go.disabled = false; }
      };
    });
    if (done) toast(sync.state.status === 'synced' ? 'Sync is on, and this device is up to date' : 'Sync is on');
    return;
  }
  return dialog(`<h2>Sync between devices</h2><p data-status></p><p>Enter this code on your other devices. Anyone with it can see and change your songs.</p><p class="code">${showCode(code)}</p>
    <div class="acts"><button data-copy>Copy code</button><button class="main" data-now>Sync now</button></div>
    <div class="acts tight"><button class="bad" data-off>Turn off here</button><button class="quiet" data-no>Close</button></div>`, (d, close) => {
    const show = () => { d.querySelector('[data-status]').textContent = syncText(); };
    show();
    d.querySelector('[data-copy]').onclick = () => navigator.clipboard.writeText(showCode(code)).then(() => toast('Code copied'), () => toast('Select the code to copy it'));
    d.querySelector('[data-now]').onclick = async () => { const p = sync.now(); show(); await p; show(); };
    d.querySelector('[data-no]').onclick = () => close();
    d.querySelector('[data-off]').onclick = async () => {
      close();
      if (await confirmBox('Turn off sync on this device?', 'Your songs stay here, but changes will no longer reach your other devices.', 'Turn off')) await sync.unlink();
    };
  });
}

/** Opens a dialog; resolves with the value given to close(). */
function dialog(html, wire) {
  return new Promise((ok) => {
    const d = document.createElement('dialog');
    d.innerHTML = html;
    document.body.append(d);
    let val;
    const close = (v) => { val = v; d.close(); };
    d.addEventListener('close', () => { d.remove(); ok(val); });
    d.addEventListener('click', (e) => { if (e.target === d) close(); });
    d.setAttribute('aria-label', d.querySelector('h2')?.textContent || '');
    d.tabIndex = -1;
    wire?.(d, close);
    d.showModal();
    // Focus the sheet itself, so no button looks picked before you touch it.
    (d.querySelector('[autofocus]') || d).focus();
  });
}
const confirmBox = (title, text, yes) => dialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button data-no>Cancel</button><button class="bad" data-yes>${esc(yes)}</button></div>`,
  (d, close) => { d.querySelector('[data-no]').onclick = () => close(false); d.querySelector('[data-yes]').onclick = () => close(true); });
const askName = (title, value, yes) => dialog(`<h2>${esc(title)}</h2><form><input name="n" autofocus aria-label="Name" value="${esc(value)}" autocomplete="off" required><div class="acts"><button type="button" data-no>Cancel</button><button class="main">${esc(yes)}</button></div></form>`,
  (d, close) => {
    d.querySelector('[data-no]').onclick = () => close();
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = d.querySelector('input').value.trim(); if (v) close(v); };
  });
const menu = (title, items) => dialog(`<h2>${esc(title)}</h2><div class="menu">${items.map((x, i) => `<button data-i="${i}" class="${x.bad ? 'bad' : ''}">${x.icon || ''}${esc(x.label)}</button>`).join('')}</div>`,
  (d, close) => { d.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => {
    const x = items[b.dataset.i];
    // Safari only opens a file picker straight from the tap, so those items can't wait for the menu to finish closing.
    if (x.direct) { close(); x.run(); } else close(x.run);
  }; }); }).then((run) => run?.());

// ---- drawing a song
function chordNamer(s) {
  const key = transposeChord(s.key || '', s.transpose || 0, false);
  const orig = s.key || '';
  const flats = s.transpose ? keyUsesFlats(key) || keyUsesFlats(transposeChord(orig, s.transpose, true)) : false;
  return (c) => { const t = transposeChord(c, s.transpose || 0, flats); return s.simple ? simplifyChord(t) : t; };
}
// Widths in em, so they hold at every text size.
const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
function wide(text, bold) {
  const k = (bold ? '*' : ' ') + text;
  if (!widths.has(k)) { pen.font = `${bold ? 700 : 400} 100px system-ui, -apple-system, sans-serif`; widths.set(k, (pen.measureText(text).width / 100) * (bold ? 0.94 : 1)); }
  return widths.get(k);
}
/** A chord may float past the end of its word unless it would touch the next chord or leave the screen. */
const floats = (chord, word, next) => { const c = wide(chord, true); return c <= word + 1.1 && c + 0.35 <= next; };

/** Arabic letters join up, so a word is never cut: its chords sit above it, as far along as they were placed. */
function rtlLine(l, has, name) {
  const all = toWords(l.segs).map((w) => {
    const text = w.map((s) => s.text).join('');
    let n = 0;
    const chords = w.flatMap((s) => { const at = n / (text.length || 1); n += s.text.length; return s.chord ? [{ at, c: name(s.chord) }] : []; });
    const width = wide(text), start = chords.length === 1 ? Math.max(0, (width - 1.6) * chords[0].at) : 0;
    return { text, chords, width, start };
  });
  const words = all.map(({ text, chords, width, start }, i) => {
    let room = width - start, j = i + 1;
    for (; j < all.length && !all[j].chords.length; j++) room += all[j].width + 0.25;
    room = j < all.length ? room + 0.25 + all[j].start : Infinity;
    const over = chords.length === 1 && floats(chords[0].c, width - start, room);
    const row = chords.map((x) => `<button class="ch" dir="ltr" data-chord="${esc(x.c)}"${chords.length === 1 && x.at ? ` style="inset-inline-start:max(0px,calc((100% - 1.6em) * ${x.at.toFixed(2)}))"` : ''}>${esc(x.c)}</button>`).join('');
    return `<span class="w">${has ? `<span class="cs${over ? ' o' : ''}">${row}</span>` : ''}${esc(text) || '&#8203;'}</span>`;
  }).join(' ');
  return `<div class="ln rtl${has ? ' has' : ''}" dir="rtl">${words}</div>`;
}
function ltrLine(l, has, name) {
  const words = toWords(l.segs), flat = words.flatMap((w, i) => [...(i ? [{ text: ' ' }] : []), ...w]);
  const room = (s, list) => { let n = wide(s.text); for (const x of list.slice(list.indexOf(s) + 1)) { if (x.chord) return n; n += wide(x.text); } return list === flat ? Infinity : n; };
  const html = words.map((w) => '<span class="w">' + w.map((s) => {
    if (!s.chord) return `<span class="s">${esc(s.text)}</span>`;
    const c = name(s.chord), over = !l.chordsOnly && floats(c, w.slice(w.indexOf(s)).reduce((n, x) => n + wide(x.text), 0), room(s, flat));
    return `<span class="s c${over ? ' o' : ''}"><button class="ch" data-chord="${esc(c)}">${esc(c)}</button>${esc(s.text)}${l.chordsOnly || s.text ? '' : '&#8203;'}</span>`;
  }).join('') + '</span>').join(' ');
  return `<div class="ln${has ? ' has' : ''}${l.chordsOnly ? ' only' : ''}">${html}</div>`;
}
const CHORUS = /chorus|refrain|لازمة|كورس/i;
function bodyHtml(body, name) {
  const side = isRtl(body) ? 'rtl' : 'auto', parts = [];
  let part = null, blank = false;
  const open = (cls = '') => { part = { cls, html: '' }; parts.push(part); blank = false; };
  for (const l of parseBody(body)) {
    if (l.type === 'blank') { blank = true; continue; }
    if (l.type === 'section') { open(CHORUS.test(l.text) ? ' chorus' : ''); part.html = `<h2 class="sec" dir="${side}">${esc(l.text)}</h2>`; part.fresh = true; continue; }
    // An empty line ends a chorus: what follows is usually the next verse.
    if (!part || (blank && part.cls && !part.fresh)) open();
    if (blank && part.html && !part.fresh) part.html += '<div class="gap"></div>';
    blank = part.fresh = false;
    if (l.type === 'note') part.html += `<p class="note" dir="${side}">${esc(l.text)}</p>`;
    else if (l.type === 'tab') part.html += `<pre class="tab" tabindex="0">${esc(l.text)}</pre>`;
    else {
      const has = l.segs.some((s) => s.chord);
      part.html += (isRtl(l.segs.map((s) => s.text).join('')) ? rtlLine : ltrLine)(l, has, name);
    }
  }
  return parts.map((p) => `<section class="part${p.cls}">${p.html}</section>`).join('');
}
/** When a long line wraps, a row left with no chords doesn't need the space for them. */
function closeGaps(root) {
  root.querySelectorAll('.bare').forEach((w) => w.classList.remove('bare'));
  const bare = [];
  for (const ln of root.querySelectorAll('.ln.has')) {
    const rows = new Map();
    for (const w of ln.children) { const y = w.offsetTop; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(w); }
    if (rows.size > 1) for (const row of rows.values()) if (!row.some((w) => w.querySelector('.ch'))) bare.push(...row);
  }
  bare.forEach((w) => w.classList.add('bare'));
}
const chordsIn = (s, name) => [...new Set([...s.body.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim()).filter(isChord).map(name))];

function showChord(name) {
  const v = voicings(name);
  return dialog(`<h2>${esc(name)}</h2>${v.shownAs ? `<p class="note">Showing ${esc(v.shownAs)}, a simpler chord that works in its place.</p>` : ''}
    <div class="shapes">${v.voicings.map((f) => chordSvg(f, prefs.lefty)).join('') || '<p>No fingering saved for this chord.</p>'}</div><div class="acts"><button data-no>Close</button></div>`,
  (d, close) => { d.querySelector('[data-no]').onclick = () => close(); });
}

// ---- screens
const nav = (on) => `<nav class="nav"><span class="brand"><img src="icons/icon-192.png" alt="" width="32" height="32">Songbook</span><a href="#/" ${on === 'songs' ? 'aria-current="page"' : ''}>${I.note}Songs</a><a href="#/sets" ${on === 'sets' ? 'aria-current="page"' : ''}>${I.list}Setlists</a></nav>`;
let query = '', favOnly = false;

function library() {
  app.innerHTML = `${nav('songs')}<div class="scroll home"><div class="wrap">
      <header class="head"><h1>Songs</h1><button class="icon" data-more aria-label="Tools, backup and settings">${I.more}</button><button class="main" data-add>${I.plus}Add song</button></header>
      <p class="status" id="offline"></p>
      ${updateReady ? '<div class="banner"><span>A new version is ready.</span><button class="main" data-update>Update</button></div>' : ''}
      <div class="find"><div class="field">${I.search}<input type="search" placeholder="Title, artist or lyrics" aria-label="Search songs" value="${esc(query)}" autocomplete="off"></div><button class="icon star" data-fav aria-pressed="${favOnly}" aria-label="Favourites only">${I.star}</button></div>
      <ul class="rows"></ul></div></div>`;
  showOffline();
  const list = app.querySelector('.rows');
  const draw = () => {
    const q = query.toLowerCase().trim();
    const plain = (s) => (s.title + ' ' + s.artist + ' ' + s.body.replace(/\[[^\]]*\]/g, '')).toLowerCase();
    const hit = songs.filter((s) => (!favOnly || s.fav) && (!q || plain(s).includes(q))).sort(byTitle);
    list.innerHTML = hit.map((s) => `<li><a href="#/song/${esc(s.id)}">${tile(s)}${lines(s)}</a><button class="icon star" data-star="${esc(s.id)}" aria-pressed="${!!s.fav}" aria-label="Favourite ${esc(s.title)}">${I.star}</button></li>`).join('')
      || `<li class="empty">${q ? 'No songs match that search.' : favOnly ? 'No favourites yet. Tap a star to add one.' : 'No songs yet. Tap Add song to paste one in.'}</li>`;
  };
  draw();
  app.querySelector('input').oninput = (e) => { query = e.target.value; draw(); };
  app.querySelector('[data-fav]').onclick = (e) => { favOnly = !favOnly; e.currentTarget.setAttribute('aria-pressed', favOnly); draw(); };
  app.querySelector('[data-add]').onclick = () => { location.hash = '#/new'; };
  app.querySelector('[data-update]')?.addEventListener('click', () => updateReady.postMessage('update'));
  app.querySelector('[data-more]').onclick = backupMenu;
  list.onclick = async (e) => {
    const b = e.target.closest('[data-star]');
    if (!b) return;
    const s = song(b.dataset.star);
    s.fav = !s.fav;
    try { await saveSong(s); } catch (err) { failed(err); }
    draw();
  };
}

function showOffline() {
  const el = document.getElementById('offline');
  if (!el) return;
  el.className = 'status ' + offline;
  el.textContent = { saving: 'Saving the app for offline use…', ready: `Ready to use offline${sync.state.on ? { synced: ', synced', syncing: ', syncing' }[sync.state.status] || ', waiting to sync' : ''}, version ${VERSION}`, failed: 'Not saved for offline use yet. Connect to the internet and reopen the app.' }[offline];
}

function backupMenu() {
  return menu('Tools and settings', [
    { label: 'Tuner', icon: I.tuner, run: tunerSheet },
    { label: 'Metronome', icon: I.metronome, run: () => { const m = createMetronome(flash); return metronomeSheet(m).then(() => m.stop()); } },
    ...(SYNC_URL ? [{ label: 'Sync between devices', icon: I.sync, run: syncSheet }] : []),
    { label: 'Export all songs and setlists', icon: I.save, direct: true, run: exportAll },
    { label: 'Import a backup file', icon: I.open, direct: true, run: importFile },
    { label: prefs.theme === 'dark' ? 'Use light colours' : 'Use dark colours', icon: prefs.theme === 'dark' ? I.sun : I.moon, run: () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; applyPrefs(); } },
    { label: 'Refresh to update', icon: I.refresh, run: refreshToUpdate },
    { label: `Site version ${VERSION}`, icon: I.info, run: showVersion }
  ]);
}

/** The version on the website now, or 0 when it can't be reached. */
async function latestVersion() {
  try {
    const r = await fetch('sw.js', { cache: 'no-store' });
    return r.ok ? +(/VERSION = 'v(\d+)'/.exec(await r.text())?.[1] || 0) : 0;
  } catch { return 0; }
}
async function showVersion() {
  const latest = await latestVersion(), old = latest > VERSION;
  const go = await dialog(`<h2>${old ? 'An update is available' : latest ? 'You’re on the latest version' : 'Couldn’t check for updates'}</h2>
    <p>This device: version ${VERSION}<br>Website: ${latest ? 'version ' + latest : 'can’t be reached without internet'}</p>
    <div class="acts"><button data-no>Close</button>${old ? '<button class="main" data-yes>Refresh to update</button>' : ''}</div>`, (d, close) => {
    d.querySelector('[data-no]').onclick = () => close();
    d.querySelector('[data-yes]')?.addEventListener('click', () => close(true));
  });
  if (go) refreshToUpdate();
}
let wantUpdate = false;
async function refreshToUpdate() {
  toast('Checking for updates…');
  const latest = await latestVersion();
  if (!latest) return toast(`Can’t check without internet. You’re on version ${VERSION}.`);
  if (latest <= VERSION) return toast(`You’re on the latest version (${VERSION})`);
  toast(`Updating to version ${latest}…`);
  wantUpdate = true; // the page reloads by itself once every file of the new version is saved
  const stuck = () => { wantUpdate = false; toast('The update didn’t finish. Your app still works; try again on better internet.'); };
  try {
    if (updateReady) return updateReady.postMessage('update');
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return location.reload();
    await reg.update();
    if (reg.waiting) { updateReady = reg.waiting; return reg.waiting.postMessage('update'); }
    if (!reg.installing) return location.reload();
    setTimeout(stuck, 30000);
  } catch (e) { console.warn(e); stuck(); }
}
async function exportAll() {
  const name = `songbook-backup-${new Date().toLocaleDateString('en-CA')}.json`;
  const file = new File([store.makeBackup(songs, sets)], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`Exported ${songs.length} songs`);
}

/** Prints songs in black on white, each starting on a new page. */
function printSongs(list) {
  document.getElementById('print').innerHTML = list.map((s) => {
    const name = chordNamer(s);
    return `<article><h1>${esc(s.title)}</h1><p>${esc([s.artist, s.key && `Key ${name(s.key)}`, s.capo && `Capo ${s.capo}`].filter(Boolean).join(', '))}</p>${bodyHtml(s.body, name)}</article>`;
  }).join('');
  window.print();
}
function importFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.hidden = true;
  document.body.append(inp); // iOS can miss the change event on a detached input
  inp.oncancel = () => inp.remove();
  inp.onchange = async () => {
    try {
      const d = store.readBackup(await inp.files[0].text());
      const ns = store.mergeNewer(songs, d.songs), nt = store.mergeNewer(sets, d.sets);
      await store.putMany('songs', ns); await store.putMany('sets', nt);
      await load(); route(); sync.soon();
      toast(ns.length + nt.length ? `Imported ${ns.length} songs and ${nt.length} setlists` : 'Everything in that file is already here');
    } catch (e) { console.error(e); toast(e.message); }
    inp.remove();
  };
  inp.click();
}

function flash(n) {
  const again = (el) => { if (!el) return; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
  document.querySelectorAll('.beat').forEach(again);
  document.querySelectorAll('.beats').forEach((row) => again(row.children[n]));
}

/** onTempo saves the tempo with the song, when there is one. */
function metronomeSheet(m, onTempo) {
  const tap = tapTempo();
  return dialog(`<h2>Metronome</h2>
    <div class="tempo"><button data-b="-1" aria-label="Slower">${I.minus}</button><div><b data-bpm></b><small>beats per minute</small></div><button data-b="1" aria-label="Faster">${I.plus}</button></div>
    <input type="range" min="30" max="240" aria-label="Beats per minute">
    <div class="beats" aria-hidden="true"></div>
    <div class="step"><span>Beats in a bar</span><select aria-label="Beats in a bar"><option>2</option><option>3</option><option selected>4</option><option>6</option></select></div>
    <div class="acts"><button data-tap>Tap the beat</button><button class="main" data-go></button><button class="quiet" data-no>Close</button></div>`, (d, close) => {
    const r = d.querySelector('input'), sel = d.querySelector('select');
    const dots = () => { d.querySelector('.beats').innerHTML = '<i></i>'.repeat(+sel.value); };
    sel.value = m.per || 4;
    dots();
    const show = () => { d.querySelector('[data-bpm]').textContent = m.bpm; r.value = m.bpm; fill(r); d.querySelector('[data-go]').textContent = m.running ? 'Stop' : 'Start'; };
    const set = (v) => { m.set(v); show(); onTempo?.(m.bpm); };
    show();
    d.querySelectorAll('[data-b]').forEach((b) => { b.onclick = () => set(m.bpm + +b.dataset.b); });
    r.oninput = () => set(+r.value);
    sel.onchange = () => { m.per = +sel.value; m.set(m.bpm, m.per); dots(); };
    d.querySelector('[data-tap]').onclick = (e) => { const v = tap(e.timeStamp); if (v) set(v); };
    d.querySelector('[data-go]').onclick = () => { m.running ? m.stop() : m.start(); show(); };
    d.querySelector('[data-no]').onclick = () => close();
  });
}

async function tunerSheet() {
  let stop = null, open = true, recent = [];
  await dialog(`<h2>Tuner</h2><p class="note" data-msg>Waiting for the microphone…</p>
    <div class="pitch" aria-hidden="true">–</div><div class="needle" aria-hidden="true"><i></i></div><p class="tune" data-tune aria-live="polite">&nbsp;</p>
    <div class="strings">${STRINGS.map(([n], i) => `<span data-n="${i}">${n}</span>`).join('')}</div>
    <div class="acts"><button data-no>Close</button></div>`, (d, close) => {
    d.querySelector('[data-no]').onclick = () => close();
    const msg = d.querySelector('[data-msg]'), tune = d.querySelector('[data-tune]'), needle = d.querySelector('.needle'), pitch = d.querySelector('.pitch');
    startTuner((hz) => {
      if (!hz) { recent = []; needle.classList.remove('on'); pitch.classList.remove('on', 'ok'); return; }
      recent = [...recent, hz].slice(-5);
      const mid = [...recent].sort((a, b) => a - b)[recent.length >> 1], s = nearestString(mid), c = Math.round(s.cents), ok = Math.abs(c) <= 4;
      d.querySelectorAll('[data-n]').forEach((x) => x.classList.toggle('on', +x.dataset.n === s.index));
      needle.classList.add('on'); needle.classList.toggle('ok', ok);
      pitch.textContent = s.note; pitch.classList.add('on'); pitch.classList.toggle('ok', ok);
      needle.style.setProperty('--x', 50 + Math.max(-50, Math.min(50, c)) + '%');
      const text = ok ? 'In tune' : c < 0 ? 'Too low, tighten' : 'Too high, loosen';
      if (tune.textContent !== text) tune.textContent = text;
    }).then((s) => { if (!open) return s(); stop = s; msg.textContent = 'Play one string at a time. Standard tuning.'; })
      .catch((e) => { console.warn(e); msg.textContent = e?.name === 'NotAllowedError' ? 'The tuner needs the microphone. Allow it for this app in your settings, then try again.' : 'No microphone could be used on this device.'; });
    keepAwake(true);
  });
  open = false; stop?.();
  if (!location.hash.startsWith('#/song/')) keepAwake(false);
}

function songView(id, setId, at) {
  const s = song(id);
  if (!s) return missing('That song is no longer here.');
  const found = setId && setOf(setId), set = found?.songs.includes(id) ? found : null;
  const ids = set ? set.songs.filter(song) : [];
  if (set && ids[at] !== id) at = ids.indexOf(id); // the order was changed on another device
  const prev = set && at > 0 ? song(ids[at - 1]) : null, next = set && at < ids.length - 1 ? song(ids[at + 1]) : null;
  app.innerHTML = `<header class="top"><button class="icon" data-back aria-label="Back">${I.back}</button><div class="name"><h1>${esc(s.title)}</h1><p>${set ? `${at + 1} of ${ids.length}, ${esc(set.name)}` : esc(s.artist)}</p></div>
      <button class="icon" data-display aria-label="Display: transpose, capo and text size">${I.sliders}</button><button class="icon" data-more aria-label="Song options">${I.more}</button></header>
    <div class="scroll song" tabindex="-1"><div class="wrap"></div></div>
    <footer class="bar"><button class="metstop" data-met hidden aria-label="Stop metronome"><span class="beat"></span>Stop</button>
      <div class="dock${set ? ' inset' : ''}">${set ? `<button class="icon" data-prev ${prev ? '' : 'disabled'} aria-label="${prev ? 'Back: ' + esc(prev.title) : 'First song'}">${I.prev}</button>` : ''}<button class="play" data-play>${I.play}${I.pause}<span>Scroll</span></button><input type="range" min="3" max="80" step="1" value="${s.speed}" aria-label="Scroll speed"><output>${s.speed}</output>${set ? `<button class="icon" data-next ${next ? '' : 'disabled'} aria-label="${next ? 'Next: ' + esc(next.title) : 'Last song'}">${I.next}</button>` : ''}</div></footer>`;
  const pane = app.querySelector('.song'), wrap = pane.firstElementChild;
  const draw = () => {
    const name = chordNamer(s), used = chordsIn(s, name);
    const key = keyOf(s), hue = hueOf(key), facts = [];
    if (hue === null) document.documentElement.style.removeProperty('--h'); else document.documentElement.style.setProperty('--h', hue);
    if (s.key) facts.push(`Key <b>${esc(key)}</b>`);
    if (s.capo) { const k = s.key && transposeChord(s.key, (s.transpose || 0) + s.capo, true); facts.push(`Capo ${s.capo}` + (k ? ', sounds in ' + esc(keyUsesFlats(k) ? k : transposeChord(s.key, (s.transpose || 0) + s.capo, false)) : '')); }
    if (s.tempo) facts.push(`${s.tempo} bpm`);
    wrap.innerHTML = (facts.length ? `<p class="facts">${facts.map((x) => `<span>${x}</span>`).join(' ')}</p>` : '') +
      (prefs.shapes && used.length ? `<div class="strip">${used.map((c) => { const v = voicings(c).voicings[0]; return `<button data-chord="${esc(c)}">${esc(c)}${v ? chordSvg(v, prefs.lefty) : ''}</button>`; }).join('')}</div>` : '') + bodyHtml(s.body, name) +
      (next ? `<button class="upnext" data-upnext>${tile(next)}<span class="x"><small>Up next</small><span dir="auto">${esc(next.title)}</span></span>${I.next}</button>` : '');
    closeGaps(wrap);
  };
  draw();
  let openMetronome, width = wrap.clientWidth;
  const sized = new ResizeObserver(() => { if (wrap.clientWidth !== width) { width = wrap.clientWidth; closeGaps(wrap); } });
  sized.observe(wrap);
  const play = app.querySelector('[data-play]');
  const sc = createScroller(pane, (on) => { play.classList.toggle('on', on); play.lastElementChild.textContent = on ? 'Pause' : 'Scroll'; });
  sc.setSpeed(s.speed);
  const range = app.querySelector('.bar input'), out = app.querySelector('.bar output');
  fill(range);
  range.oninput = () => { fill(range); s.speed = +range.value; out.textContent = s.speed; sc.setSpeed(s.speed); };
  range.onchange = () => saveSong(s).catch(failed);
  play.onclick = () => sc.toggle();
  wrap.onclick = (e) => { const b = e.target.closest('[data-chord]'); if (b) { sc.stop(); showChord(b.dataset.chord); } else if (e.target.closest('[data-upnext]')) go(1); };
  // The setlist may have changed on another device since this opened: play what the screen promised, or the one after it if that is gone.
  const go = (dir) => {
    const now = set.songs.filter(song);
    for (let n = at + dir; n in ids; n += dir) if (now.includes(ids[n])) return location.replace(`#/song/${ids[n]}/${set.id}/${now[n] === ids[n] ? n : now.indexOf(ids[n])}`);
    toast('The setlist changed on another device');
  };
  app.querySelector('[data-prev]')?.addEventListener('click', () => go(-1));
  app.querySelector('[data-next]')?.addEventListener('click', () => go(1));
  app.querySelector('[data-back]').onclick = () => { location.hash = set ? '#/set/' + set.id : '#/'; };
  app.querySelector('[data-display]').onclick = () => { sc.stop(); displaySheet(s, draw); };
  app.querySelector('[data-more]').onclick = () => {
    sc.stop();
    menu(s.title, [
      { label: 'Add to a setlist', icon: I.list, run: () => addToSet(s) },
      { label: 'Metronome', icon: I.metronome, run: () => openMetronome() },
      { label: 'Tuner', icon: I.tuner, run: tunerSheet },
      { label: 'Print song', icon: I.print, run: () => printSongs([s]) },
      { label: 'Edit song', icon: I.edit, run: () => { location.hash = '#/edit/' + s.id; } },
      { label: 'Delete song', bad: true, icon: I.bin, run: async () => {
        if (!(await confirmBox('Delete this song?', `“${s.title}” will be removed from this device and its setlists. This can’t be undone.`, 'Delete song'))) return;
        try {
          for (const t of sets.filter((x) => x.songs.includes(s.id))) { t.songs = t.songs.filter((x) => x !== s.id); await saveSet(t); }
          await store.del('songs', s.id);
          songs = songs.filter((x) => x !== s);
          location.hash = set ? '#/set/' + set.id : '#/';
        } catch (e) { failed(e); }
      } }
    ]);
  };
  const met = createMetronome(flash), metBtn = app.querySelector('[data-met]');
  met.set(s.tempo || 100);
  metBtn.onclick = () => { met.stop(); metBtn.hidden = true; };
  openMetronome = () => metronomeSheet(met, (v) => { s.tempo = v; saveSong(s).catch(failed); }).then(() => { metBtn.hidden = !met.running; draw(); });

  // Bluetooth page-turner pedals act as keyboards and send one of these keys.
  const page = (dir) => {
    const room = dir > 0 ? pane.scrollHeight - pane.clientHeight - pane.scrollTop : pane.scrollTop;
    // The controls float over the words, so only count what is above them, and always keep the last full line in view.
    const view = app.querySelector('.bar').getBoundingClientRect().top - pane.getBoundingClientRect().top;
    const step = Math.max(view * 0.4, Math.min(view * 0.75, view - prefs.size * 3.2));
    if (room > 4) pane.scrollTop += dir * step;
    else if (dir > 0 && next) go(1);
    else if (dir < 0 && prev) go(-1);
  };
  const keys = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select')) return;
    const dir = { PageDown: 1, ArrowDown: 1, ArrowRight: 1, PageUp: -1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (dir) { e.preventDefault(); if (!e.repeat) page(dir); } else if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); if (!e.repeat) sc.toggle(); }
  };
  // After a tap, give the keys back to the song instead of the last button touched.
  const release = (e) => { if (e.detail || e.type === 'pointerup') setTimeout(() => { if (!document.querySelector('dialog[open]')) document.activeElement?.blur(); }); };
  document.addEventListener('keydown', keys);
  document.addEventListener('click', release);
  range.addEventListener('pointerup', release);
  keepAwake(true);
  cleanup = () => { sized.disconnect(); sc.stop(); met.stop(); keepAwake(false); document.removeEventListener('keydown', keys); document.removeEventListener('click', release); };
}

function displaySheet(s, draw) {
  const step = (id, label, small) => `<div class="step"><span>${label}<small>${small}</small></span><div class="stepper"><button data-s="${id}" data-d="-1" aria-label="${label} down">${I.minus}</button><b data-v="${id}"></b><button data-s="${id}" data-d="1" aria-label="${label} up">${I.plus}</button></div></div>`;
  const toggle = (id, label, small = '') => `<div class="step"><span>${label}${small && `<small>${small}</small>`}</span><button class="switch" role="switch" data-${id} aria-label="${label}"></button></div>`;
  return dialog(`<h2>Display</h2>${step('transpose', 'Transpose', 'Chords, by half steps')}${step('capo', 'Capo', 'Only a reminder')}${step('size', 'Text size', 'For every song')}
    ${toggle('simple', 'Easier chords', 'Plain major and minor, for this song')}${toggle('shapes', 'Chord shapes at the top')}${toggle('lefty', 'Left-handed shapes')}${toggle('theme-btn', 'Dark colours')}
    ${canKeepAwake ? '' : '<p class="note" style="padding-top:12px">This browser can’t keep the screen on. Set Auto-Lock to Never before you play.</p>'}
    <div class="acts"><button class="main" data-no>Done</button></div>`, (d, close) => {
    const show = () => {
      const n = s.transpose || 0;
      d.querySelector('[data-v=transpose]').textContent = n > 0 ? '+' + n : n;
      d.querySelector('[data-v=capo]').textContent = s.capo || 'None';
      d.querySelector('[data-v=size]').textContent = prefs.size;
      for (const [k, on] of [['simple', s.simple], ['lefty', prefs.lefty], ['shapes', prefs.shapes], ['theme-btn', prefs.theme === 'dark']]) d.querySelector(`[data-${k}]`).setAttribute('aria-checked', !!on);
    };
    d.classList.add('see');
    show();
    d.querySelectorAll('[data-s]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.s, by = +b.dataset.d;
        if (k === 'size') { prefs.size = Math.min(40, Math.max(13, prefs.size + by)); applyPrefs(); } else {
          s[k] = k === 'capo' ? Math.min(11, Math.max(0, (s.capo || 0) + by)) : ((s.transpose || 0) + by) % 12;
          saveSong(s).catch(failed);
        }
        show(); draw();
      };
    });
    d.querySelector('[data-simple]').onclick = () => { s.simple = !s.simple; saveSong(s).catch(failed); show(); draw(); };
    d.querySelector('[data-lefty]').onclick = () => { prefs.lefty = !prefs.lefty; applyPrefs(); show(); draw(); };
    d.querySelector('[data-shapes]').onclick = () => { prefs.shapes = !prefs.shapes; applyPrefs(); show(); draw(); };
    d.querySelector('[data-theme-btn]').onclick = () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; applyPrefs(); show(); };
    d.querySelector('[data-no]').onclick = () => close();
  });
}

function editor(id) {
  const s = id ? song(id) : null;
  if (id && !s) return missing('That song is no longer here.');
  const draft = !id && JSON.parse(localStorage.getItem('draft') || 'null');
  const v = s || draft || { title: '', artist: '', key: '', capo: '', body: '' };
  app.innerHTML = `<header class="top form-top"><button data-cancel>Cancel</button><h1>${s ? 'Edit song' : 'Add song'}</h1><button class="main" data-save>Save</button></header>
    <div class="scroll edit"><div class="wrap"><form class="form" autocomplete="off">
      <label>Title<input name="title" value="${esc(v.title)}"></label>
      <label>Artist<input name="artist" value="${esc(v.artist)}"></label>
      <div class="two"><label>Key<input name="key" value="${esc(v.key)}" placeholder="Automatic" autocapitalize="characters"></label><label>Capo<input name="capo" inputmode="numeric" value="${esc(v.capo || '')}" placeholder="None"></label></div>
      <label>Lyrics and chords<textarea name="body" spellcheck="false" autocapitalize="off" autocorrect="off" placeholder="Paste a song here. Chords can sit on the line above the words, or inside them like [G]this."></textarea></label>
    </form><section class="preview"><h2>Preview</h2><div></div></section></div></div>`;
  const f = app.querySelector('form'), prev = app.querySelector('.preview div');
  f.body.value = v.body;
  let dirty = !!draft;
  const read = () => {
    const p = importText(f.body.value);
    return { title: f.title.value.trim() || p.title, artist: f.artist.value.trim() || p.artist, key: isChord(f.key.value.trim()) ? f.key.value.trim() : p.key, capo: f.capo.value.trim() === '' ? p.capo : Math.min(11, Math.max(0, parseInt(f.capo.value) || 0)), tempo: p.tempo || s?.tempo || 0, body: p.body };
  };
  const draw = () => {
    // Chords on their own line only stay lined up left to right; [G]inline chords read better right to left.
    const v2 = f.body.value;
    f.body.dir = isRtl(v2) && !v2.split('\n').some(isChordLine) ? 'rtl' : 'ltr';
    const r = read(); prev.innerHTML = r.body ? bodyHtml(r.body, (c) => c) : '<p class="note">Your song will show here as it will look when you play.</p>'; closeGaps(prev);
  };
  f.oninput = () => {
    dirty = true; draw();
    if (!s) localStorage.setItem('draft', JSON.stringify({ title: f.title.value, artist: f.artist.value, key: f.key.value, capo: f.capo.value, body: f.body.value }));
  };
  f.onsubmit = (e) => { e.preventDefault(); save(); };
  draw();
  const leave = () => { localStorage.removeItem('draft'); location.replace(s ? '#/song/' + s.id : '#/'); };
  app.querySelector('[data-cancel]').onclick = async () => {
    if (!dirty || (await confirmBox('Discard your changes?', 'What you typed or pasted here will be lost.', 'Discard'))) leave();
  };
  async function save() {
    const r = read();
    if (!r.title) { toast('Give the song a title first'); f.title.focus(); return; }
    if (!r.body) { toast('Paste the lyrics and chords first'); f.body.focus(); return; }
    const n = s || { id: store.uid(), transpose: 0, speed: 15, fav: false };
    Object.assign(n, r, { rtl: 1 });
    try {
      await saveSong(n);
      localStorage.removeItem('draft');
      location.replace('#/song/' + n.id);
    } catch (e) { failed(e); }
  }
  app.querySelector('[data-save]').onclick = save;
}

function setsView() {
  app.innerHTML = `${nav('sets')}<div class="scroll home"><div class="wrap"><header class="head"><h1>Setlists</h1><button class="main" data-add>${I.plus}New setlist</button></header><ul class="rows sets">${
    [...sets].sort((a, b) => a.name.localeCompare(b.name)).map((t) => { const ids = t.songs.filter(song); return `<li><a href="#/set/${esc(t.id)}"><span class="x"><span class="t" dir="auto">${esc(t.name)}</span><span class="a">${count(ids.length)}</span>${flow(ids)}</span></a></li>`; }).join('')
    || '<li class="empty">No setlists yet. Make one for the gig, then play your songs in order.</li>'}</ul></div></div>`;
  app.querySelector('[data-add]').onclick = async () => {
    const t = await newSet();
    if (t) location.hash = '#/set/' + t.id;
  };
}
const count = (n) => `${n} ${n === 1 ? 'song' : 'songs'}`;
async function newSet(first = []) {
  const name = await askName('New setlist', '', 'Create');
  if (!name) return null;
  const t = { id: store.uid(), name, songs: first };
  try { await saveSet(t); return t; } catch (e) { failed(e); return null; }
}
async function addToSet(s) {
  const add = async (t) => { t.songs.push(s.id); try { await saveSet(t); toast(`Added to ${t.name}`); } catch (e) { failed(e); } };
  if (!sets.length) { const t = await newSet([s.id]); if (t) toast(`Added to ${t.name}`); return; }
  await menu('Add to a setlist', [
    ...sets.map((t) => ({ label: t.songs.includes(s.id) ? `${t.name} (already in it)` : t.name, icon: I.list, run: () => (t.songs.includes(s.id) ? toast(`Already in ${t.name}`) : add(t)) })),
    { label: 'New setlist…', icon: I.plus, run: async () => { const t = await newSet([s.id]); if (t) toast(`Added to ${t.name}`); } }
  ]);
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
}

function setView(id) {
  const t = setOf(id);
  if (!t) return missing('That setlist is no longer here.');
  app.innerHTML = `${nav('sets')}<div class="scroll home"><div class="wrap"><header class="head set-head"><button class="icon" data-back aria-label="Back to setlists">${I.back}</button><div class="x"><h1 dir="auto">${esc(t.name)}</h1><p data-info></p></div><button class="icon" data-more aria-label="Setlist options">${I.more}</button></header>
    <div class="acts"><button class="main" data-start>${I.play}Start</button><button data-pick>Add songs</button><button data-shuffle>Shuffle</button><button data-undo hidden>Undo shuffle</button></div><ul class="rows"></ul></div></div>`;
  const list = app.querySelector('.rows');
  let before = null; // the order to go back to after a shuffle
  const draw = () => {
    const ids = t.songs.filter(song);
    app.querySelector('[data-info]').innerHTML = count(ids.length) + flow(ids);
    app.querySelector('[data-start]').disabled = !ids.length;
    app.querySelector('[data-shuffle]').disabled = ids.length < 2;
    app.querySelector('[data-undo]').hidden = !before;
    list.innerHTML = ids.map((x, i) => `<li class="setrow"><a href="#/song/${esc(x)}/${esc(t.id)}/${i}"><span class="n">${i + 1}</span>${tile(song(x))}${lines(song(x))}</a><button class="icon" data-mv="-1" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move ${esc(song(x).title)} up">${I.up}</button><button class="icon" data-mv="1" data-i="${i}" ${i < ids.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(song(x).title)} down">${I.down}</button><button class="icon" data-rm="${i}" aria-label="Remove ${esc(song(x).title)} from setlist">${I.x}</button></li>`).join('') || '<li class="empty">This setlist is empty. Tap Add songs to choose some.</li>';
  };
  draw();
  const change = async (fn, undo = null) => { t.songs = t.songs.filter(song); fn(t.songs); before = undo; draw(); try { await saveSet(t); } catch (e) { failed(e); } };
  list.onclick = (e) => {
    const m = e.target.closest('[data-mv]'), r = e.target.closest('[data-rm]');
    if (m) change((a) => { const i = +m.dataset.i, j = i + +m.dataset.mv; [a[i], a[j]] = [a[j], a[i]]; });
    if (r) change((a) => a.splice(+r.dataset.rm, 1));
  };
  app.querySelector('[data-shuffle]').onclick = () => {
    const was = t.songs.filter(song);
    // Several shuffles in a row still undo to the order you planned.
    change((a) => { for (let i = 0; i < 20 && a.join() === was.join(); i++) shuffle(a); }, before || was);
  };
  app.querySelector('[data-undo]').onclick = () => { const o = before; change((a) => a.splice(0, a.length, ...o)); };
  app.querySelector('[data-back]').onclick = () => { location.hash = '#/sets'; };
  app.querySelector('[data-start]').onclick = () => { location.hash = `#/song/${t.songs.filter(song)[0]}/${t.id}/0`; };
  app.querySelector('[data-pick]').onclick = async () => {
    const picked = await dialog(`<h2>Add songs</h2><ul class="rows">${[...songs].sort(byTitle).filter((s) => !t.songs.includes(s.id)).map((s) => `<li><label><input type="checkbox" value="${esc(s.id)}">${tile(s)}${lines(s)}</label></li>`).join('') || '<li class="empty">Every song is already in this setlist.</li>'}</ul>
      <div class="acts stick"><button data-no>Cancel</button><button class="main" data-yes>Add songs</button></div>`, (d, close) => {
      d.querySelector('[data-no]').onclick = () => close();
      d.querySelector('[data-yes]').onclick = () => close([...d.querySelectorAll('input:checked')].map((x) => x.value));
    });
    if (picked?.length) change((a) => a.push(...picked));
  };
  app.querySelector('[data-more]').onclick = () => menu(t.name, [
    { label: 'Print every song', icon: I.print, run: () => (t.songs.some(song) ? printSongs(t.songs.filter(song).map(song)) : toast('Add a song first')) },
    { label: 'Rename setlist', icon: I.edit, run: async () => { const n = await askName('Rename setlist', t.name, 'Rename'); if (n) { t.name = n; await saveSet(t).catch(failed); setView(id); } } },
    { label: 'Delete setlist', bad: true, icon: I.bin, run: async () => {
      if (!(await confirmBox('Delete this setlist?', `“${t.name}” will be removed. The songs in it stay in your library.`, 'Delete setlist'))) return;
      try { await store.del('sets', t.id); sets = sets.filter((x) => x !== t); location.hash = '#/sets'; } catch (e) { failed(e); }
    } }
  ]);
}
function missing(text) { app.innerHTML = `<div class="scroll"><div class="wrap"><p class="empty">${esc(text)}</p><button class="main" data-home>Go to songs</button></div></div>`; app.querySelector('[data-home]').onclick = () => { location.hash = '#/'; }; }

// ---- start up
function route() {
  cleanup?.(); cleanup = null;
  document.documentElement.style.removeProperty('--h');
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const [, page, a, b, c] = location.hash.split('/');
  if (page === 'song') songView(a, b, +c || 0);
  else if (page === 'new') editor();
  else if (page === 'edit') editor(a);
  else if (page === 'sets') setsView();
  else if (page === 'set') setView(a);
  else library();
}
async function load() {
  [songs, sets] = await Promise.all([store.all('songs'), store.all('sets')]);
  // Songs saved before Arabic was supported have their chords counted from the wrong end. Fix each once.
  const old = songs.filter((s) => !s.rtl && isRtl(s.body));
  if (old.length) { old.forEach((s) => { s.body = repairRtl(s.body); s.rtl = 1; }); await store.putMany('songs', old); }
}

const asSeed = (x) => ({ ...x, capo: 0, tempo: 0, transpose: 0, speed: 15, fav: false, updated: 0 });

async function start() {
  applyPrefs();
  try {
    await load();
    // Add each carol once; ones you delete stay deleted.
    const seeded = new Set((await store.getKV('seeded')) || []);
    const fresh = CAROLS.filter((x) => !seeded.has(x.id));
    if (fresh.length) {
      const have = new Set(songs.map((s) => s.id));
      await store.putMany('songs', fresh.filter((x) => !have.has(x.id)).map(asSeed));
      await store.setKV('seeded', CAROLS.map((x) => x.id));
      await load();
    }
    route();
  } catch (e) {
    console.error(e);
    app.innerHTML = '<div class="scroll"><p class="empty">Songbook couldn’t open its storage. If you are in a private window, open it in a normal one.</p></div>';
    return;
  }
  addEventListener('hashchange', () => { route(); sync.soon(); });
  sync.start().catch(console.error);
  navigator.storage?.persist?.().catch(() => {});
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    const ready = (w) => { updateReady = w; if (wantUpdate) return w.postMessage('update'); if (!/^#\/(song|new|edit|set)/.test(location.hash) && !document.querySelector('dialog')) route(); };
    if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); });
    });
    navigator.serviceWorker.ready.then(() => { offline = 'ready'; showOffline(); });
    reg.installing?.addEventListener('statechange', (e) => { if (e.target.state === 'redundant' && !reg.active) { offline = 'failed'; showOffline(); } });
  }).catch((e) => { console.error('Offline copy failed', e); if (!navigator.serviceWorker.controller) { offline = 'failed'; showOffline(); } });
  // Only reload when the player asked for the update, never in the middle of a song.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updateReady) location.reload(); });
} else { offline = 'failed'; }
start();
