import * as store from './store.js';
import { CAROLS } from './carols.js';
import { importText, parseBody, toWords, isRtl, isChordLine, repairRtl } from './parser.js';
import { transposeChord, simplifyChord, keyUsesFlats, voicings, chordSvg, isChord } from './chords.js';
import { createScroller, keepAwake, canKeepAwake } from './player.js';
import { createMetronome, tapTempo, startTuner, nearestString, STRINGS } from './tools.js';

const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  back: icon('M15 5l-7 7 7 7'), more: icon('M5 12h.01M12 12h.01M19 12h.01'), up: icon('M6 14l6-6 6 6'), down: icon('M6 10l6 6 6-6'), x: icon('M6 6l12 12M18 6L6 18'),
  star: icon('M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.700l5.900-.8z')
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
  document.querySelector('meta[name=theme-color]').content = prefs.theme === 'dark' ? '#14181a' : '#fcfcfa';
}

// ---- small helpers
let toastT;
function toast(m) {
  const t = document.getElementById('toast');
  t.textContent = m; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
const failed = (e) => { console.error(e); toast('That could not be saved: ' + (e?.message || 'storage error')); };
async function saveSong(s) { s.updated = Date.now(); await store.put('songs', s); }
async function saveSet(s) { s.updated = Date.now(); await store.put('sets', s); }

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
    wire?.(d, close);
    d.showModal();
  });
}
const confirmBox = (title, text, yes) => dialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button data-no>Cancel</button><button class="bad" data-yes>${esc(yes)}</button></div>`,
  (d, close) => { d.querySelector('[data-no]').onclick = () => close(false); d.querySelector('[data-yes]').onclick = () => close(true); });
const askName = (title, value, yes) => dialog(`<h2>${esc(title)}</h2><form><input name="n" aria-label="Name" value="${esc(value)}" autocomplete="off" required><div class="acts"><button type="button" data-no>Cancel</button><button class="main">${esc(yes)}</button></div></form>`,
  (d, close) => {
    d.querySelector('[data-no]').onclick = () => close();
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = d.querySelector('input').value.trim(); if (v) close(v); };
  });
const menu = (title, items) => dialog(`<h2>${esc(title)}</h2><div class="menu">${items.map((x, i) => `<button data-i="${i}" class="${x.bad ? 'bad' : ''}">${esc(x.label)}</button>`).join('')}</div>`,
  (d, close) => { d.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => close(items[b.dataset.i].run); }); }).then((run) => run?.());

// ---- drawing a song
function chordNamer(s) {
  const key = transposeChord(s.key || '', s.transpose || 0, false);
  const orig = s.key || '';
  const flats = s.transpose ? keyUsesFlats(key) || keyUsesFlats(transposeChord(orig, s.transpose, true)) : false;
  return (c) => { const t = transposeChord(c, s.transpose || 0, flats); return s.simple ? simplifyChord(t) : t; };
}
/** Arabic letters join up, so a word is never cut: its chords sit above it, as far along as they were placed. */
function rtlLine(l, has, name) {
  const words = toWords(l.segs).map((w) => {
    const text = w.map((s) => s.text).join('');
    let n = 0;
    const chords = w.flatMap((s) => { const at = n / (text.length || 1); n += s.text.length; return s.chord ? [{ at, c: name(s.chord) }] : []; });
    const row = chords.map((x) => `<button class="ch" dir="ltr" data-chord="${esc(x.c)}"${chords.length === 1 && x.at ? ` style="inset-inline-start:max(0px,calc((100% - 1.6em) * ${x.at.toFixed(2)}))"` : ''}>${esc(x.c)}</button>`).join('');
    return `<span class="w">${has ? `<span class="cs">${row}</span>` : ''}${esc(text) || '&#8203;'}</span>`;
  }).join(' ');
  return `<div class="ln rtl${has ? ' has' : ''}" dir="rtl">${words}</div>`;
}
function bodyHtml(body, name) {
  const side = isRtl(body) ? 'rtl' : 'auto';
  return parseBody(body).map((l) => {
    if (l.type === 'blank') return '<div class="gap"></div>';
    if (l.type === 'section') return `<h2 class="sec" dir="${side}">${esc(l.text)}</h2>`;
    if (l.type === 'note') return `<p class="note" dir="${side}">${esc(l.text)}</p>`;
    if (l.type === 'tab') return `<pre class="tab" tabindex="0">${esc(l.text)}</pre>`;
    const has = l.segs.some((s) => s.chord);
    if (isRtl(l.segs.map((s) => s.text).join(''))) return rtlLine(l, has, name);
    const words = toWords(l.segs).map((w) => '<span class="w">' + w.map((s) => (s.chord
      ? `<span class="s c"><button class="ch" data-chord="${esc(name(s.chord))}">${esc(name(s.chord))}</button>${esc(s.text)}${l.chordsOnly ? '' : s.text ? '' : '&#8203;'}</span>`
      : `<span class="s">${esc(s.text)}</span>`)).join('') + '</span>').join(' ');
    return `<div class="ln${has ? ' has' : ''}${l.chordsOnly ? ' only' : ''}">${words}</div>`;
  }).join('');
}
const chordsIn = (s, name) => [...new Set([...s.body.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim()).filter(isChord).map(name))];

function showChord(name) {
  const v = voicings(name);
  return dialog(`<h2>${esc(name)}</h2>${v.shownAs ? `<p class="note">Showing ${esc(v.shownAs)}, a simpler chord that works in its place.</p>` : ''}
    <div class="shapes">${v.voicings.map((f) => chordSvg(f, prefs.lefty)).join('') || '<p>No fingering saved for this chord.</p>'}</div><div class="acts"><button data-no>Close</button></div>`,
  (d, close) => { d.querySelector('[data-no]').onclick = () => close(); });
}

// ---- screens
const tabs = (on) => `<h1 class="tabs"><a href="#/" ${on === 'songs' ? 'aria-current="page"' : ''}>Songs</a><a href="#/sets" ${on === 'sets' ? 'aria-current="page"' : ''}>Setlists</a></h1>`;
let query = '', favOnly = false;

function library() {
  app.innerHTML = `<header class="top">${tabs('songs')}<button class="plain" data-more aria-label="Backup and settings">${I.more}</button><button class="main" data-add>Add song</button></header>
    <div class="scroll"><div class="wrap">
      ${updateReady ? '<div class="banner"><span>A new version is ready.</span><button data-update>Update</button></div>' : ''}
      <div class="find"><input type="search" placeholder="Search titles, artists or lyrics" aria-label="Search songs" value="${esc(query)}" autocomplete="off"><button class="star" data-fav aria-pressed="${favOnly}" aria-label="Favourites only">${I.star}</button></div>
      <p class="note" id="offline"></p><ul class="rows"></ul></div></div>`;
  showOffline();
  const list = app.querySelector('.rows');
  const draw = () => {
    const q = query.toLowerCase().trim();
    const plain = (s) => (s.title + ' ' + s.artist + ' ' + s.body.replace(/\[[^\]]*\]/g, '')).toLowerCase();
    const hit = songs.filter((s) => (!favOnly || s.fav) && (!q || plain(s).includes(q))).sort(byTitle);
    list.innerHTML = hit.map((s) => `<li><a href="#/song/${esc(s.id)}"><span class="t">${esc(s.title)}</span><span class="a">${esc(s.artist)}</span></a><span class="key">${esc(chordNamer(s)(s.key))}</span>
      <button class="plain star" data-star="${esc(s.id)}" aria-pressed="${!!s.fav}" aria-label="Favourite ${esc(s.title)}">${I.star}</button></li>`).join('')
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
  if (el) el.textContent = { saving: 'Saving the app for offline use…', ready: 'Ready to use offline', failed: 'Not saved for offline use yet. Connect to the internet and reopen the app.' }[offline];
}

function backupMenu() {
  return menu('Backup and settings', [
    { label: 'Tuner', run: tunerSheet },
    { label: 'Metronome', run: () => { const m = createMetronome(flash); return metronomeSheet(m).then(() => m.stop()); } },
    { label: 'Export all songs and setlists', run: exportAll },
    { label: 'Import a backup file', run: importFile },
    { label: prefs.theme === 'dark' ? 'Use light colours' : 'Use dark colours', run: () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; applyPrefs(); } }
  ]);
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
    const html = bodyHtml(s.body, name).split('<h2 class="sec"').map((x, i) => (x ? `<section>${i ? '<h2 class="sec"' : ''}${x}</section>` : '')).join('');
    return `<article><h1>${esc(s.title)}</h1><p>${esc([s.artist, s.key && `Key ${name(s.key)}`, s.capo && `Capo ${s.capo}`].filter(Boolean).join(', '))}</p>${html}</article>`;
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
      await load(); route();
      toast(ns.length + nt.length ? `Imported ${ns.length} songs and ${nt.length} setlists` : 'Everything in that file is already here');
    } catch (e) { console.error(e); toast(e.message); }
    inp.remove();
  };
  inp.click();
}

const flash = (n) => document.querySelectorAll('.beat').forEach((b) => { b.classList.toggle('one', n === 0); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); });

/** onTempo saves the tempo with the song, when there is one. */
function metronomeSheet(m, onTempo) {
  const tap = tapTempo();
  return dialog(`<h2>Metronome</h2>
    <div class="step"><span>Beats per minute</span><button data-b="-1" aria-label="Slower">−</button><b data-bpm></b><button data-b="1" aria-label="Faster">+</button></div>
    <input type="range" min="30" max="240" aria-label="Beats per minute">
    <div class="step"><span>Beats in a bar</span><select aria-label="Beats in a bar"><option>2</option><option>3</option><option selected>4</option><option>6</option></select></div>
    <div class="beat" aria-hidden="true"></div>
    <div class="acts"><button data-tap>Tap the beat</button><button class="main" data-go></button><button data-no>Close</button></div>`, (d, close) => {
    const r = d.querySelector('input'), sel = d.querySelector('select');
    sel.value = m.per || 4;
    const show = () => { d.querySelector('[data-bpm]').textContent = m.bpm; r.value = m.bpm; d.querySelector('[data-go]').textContent = m.running ? 'Stop' : 'Start'; };
    const set = (v) => { m.set(v); show(); onTempo?.(m.bpm); };
    show();
    d.querySelectorAll('[data-b]').forEach((b) => { b.onclick = () => set(m.bpm + +b.dataset.b); });
    r.oninput = () => set(+r.value);
    sel.onchange = () => { m.per = +sel.value; m.set(m.bpm, m.per); };
    d.querySelector('[data-tap]').onclick = (e) => { const v = tap(e.timeStamp); if (v) set(v); };
    d.querySelector('[data-go]').onclick = () => { m.running ? m.stop() : m.start(); show(); };
    d.querySelector('[data-no]').onclick = () => close();
  });
}

async function tunerSheet() {
  let stop = null, open = true, recent = [];
  await dialog(`<h2>Tuner</h2><p class="note" data-msg>Waiting for the microphone…</p>
    <div class="strings">${STRINGS.map(([n], i) => `<span data-n="${i}">${n}</span>`).join('')}</div>
    <div class="needle" aria-hidden="true"><i></i></div><p class="tune" data-tune aria-live="polite">&nbsp;</p>
    <div class="acts"><button data-no>Close</button></div>`, (d, close) => {
    d.querySelector('[data-no]').onclick = () => close();
    const msg = d.querySelector('[data-msg]'), tune = d.querySelector('[data-tune]'), needle = d.querySelector('.needle');
    startTuner((hz) => {
      if (!hz) { recent = []; needle.classList.remove('on'); return; }
      recent = [...recent, hz].slice(-5);
      const mid = [...recent].sort((a, b) => a - b)[recent.length >> 1], s = nearestString(mid), c = Math.round(s.cents), ok = Math.abs(c) <= 4;
      d.querySelectorAll('[data-n]').forEach((x) => x.classList.toggle('on', +x.dataset.n === s.index));
      needle.classList.add('on'); needle.classList.toggle('ok', ok);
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
  const set = setId && setOf(setId);
  const ids = set ? set.songs.filter(song) : [];
  const prev = set && at > 0 ? song(ids[at - 1]) : null, next = set && at < ids.length - 1 ? song(ids[at + 1]) : null;
  app.innerHTML = `<header class="top"><button class="plain back" data-back aria-label="Back">${I.back}</button><div class="name"><h1>${esc(s.title)}</h1><p>${set ? `${at + 1} of ${ids.length}, ${esc(set.name)}` : esc(s.artist)}</p></div>
      <button data-display>Display</button><button class="plain" data-more aria-label="Song options">${I.more}</button></header>
    <div class="scroll song" tabindex="-1"><div class="wrap"></div></div>
    <footer class="bar">${set ? `<div class="wrap setnav"><button data-prev ${prev ? '' : 'disabled'}>${prev ? 'Back: ' + esc(prev.title) : 'First song'}</button><button data-next ${next ? '' : 'disabled'}>${next ? 'Next: ' + esc(next.title) : 'Last song'}</button></div>` : ''}
      <div class="wrap"><button class="main play" data-play>Scroll</button><input type="range" min="3" max="80" step="1" value="${s.speed}" aria-label="Scroll speed"><output>${s.speed}</output><button data-met hidden aria-label="Stop metronome"><span class="beat"></span>Stop</button></div></footer>`;
  const pane = app.querySelector('.song'), wrap = pane.firstElementChild;
  const draw = () => {
    const name = chordNamer(s), used = chordsIn(s, name);
    const facts = [];
    if (s.capo) facts.push(`Capo ${s.capo}`);
    if (s.key) facts.push(`Key ${name(s.key)}`);
    if (s.capo && s.key) { const k = transposeChord(s.key, (s.transpose || 0) + s.capo, true); facts.push('sounds in ' + (keyUsesFlats(k) ? k : transposeChord(s.key, (s.transpose || 0) + s.capo, false))); }
    if (s.tempo) facts.push(`${s.tempo} bpm`);
    wrap.innerHTML = `<p class="facts">${esc(facts.join(', '))}</p>` +
      (prefs.shapes && used.length ? `<div class="strip">${used.map((c) => { const v = voicings(c).voicings[0]; return `<button data-chord="${esc(c)}">${esc(c)}${v ? chordSvg(v, prefs.lefty) : ''}</button>`; }).join('')}</div>` : '') + bodyHtml(s.body, name);
  };
  draw();
  let openMetronome;
  const play = app.querySelector('[data-play]');
  const sc = createScroller(pane, (on) => { play.textContent = on ? 'Pause' : 'Scroll'; });
  sc.setSpeed(s.speed);
  const range = app.querySelector('.bar input'), out = app.querySelector('.bar output');
  range.oninput = () => { s.speed = +range.value; out.textContent = s.speed; sc.setSpeed(s.speed); };
  range.onchange = () => saveSong(s).catch(failed);
  play.onclick = () => sc.toggle();
  wrap.onclick = (e) => { const b = e.target.closest('[data-chord]'); if (b) { sc.stop(); showChord(b.dataset.chord); } };
  const go = (n) => location.replace(`#/song/${ids[n]}/${set.id}/${n}`);
  app.querySelector('[data-prev]')?.addEventListener('click', () => go(at - 1));
  app.querySelector('[data-next]')?.addEventListener('click', () => go(at + 1));
  app.querySelector('[data-back]').onclick = () => { location.hash = set ? '#/set/' + set.id : '#/'; };
  app.querySelector('[data-display]').onclick = () => { sc.stop(); displaySheet(s, draw); };
  app.querySelector('[data-more]').onclick = () => {
    sc.stop();
    menu(s.title, [
      { label: 'Add to a setlist', run: () => addToSet(s) },
      { label: 'Metronome', run: () => openMetronome() },
      { label: 'Tuner', run: tunerSheet },
      { label: 'Print song', run: () => printSongs([s]) },
      { label: 'Edit song', run: () => { location.hash = '#/edit/' + s.id; } },
      { label: 'Delete song', bad: true, run: async () => {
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
    if (room > 4) pane.scrollTop += dir * pane.clientHeight * 0.75;
    else if (dir > 0 && next) go(at + 1);
    else if (dir < 0 && prev) go(at - 1);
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
  cleanup = () => { sc.stop(); met.stop(); keepAwake(false); document.removeEventListener('keydown', keys); document.removeEventListener('click', release); };
}

function displaySheet(s, draw) {
  const step = (id, label, small) => `<div class="step"><span>${label}<small>${small}</small></span><button data-s="${id}" data-d="-1" aria-label="${label} down">−</button><b data-v="${id}"></b><button data-s="${id}" data-d="1" aria-label="${label} up">+</button></div>`;
  return dialog(`<h2>Display</h2>${step('transpose', 'Transpose', 'Changes the chords, in half steps')}${step('capo', 'Capo', 'A reminder; the chords stay the same')}${step('size', 'Text size', 'For every song')}
    <div class="step"><span>Easier chords<small>Plain major and minor only, for this song</small></span><button class="txt" data-simple></button></div>
    <div class="step"><span>Chord shapes for</span><button class="txt" data-lefty></button></div>
    <div class="step"><span>Chord shapes at the top</span><button class="txt" data-shapes></button></div>
    <div class="step"><span>Colours</span><button class="txt" data-theme-btn></button></div>
    ${canKeepAwake ? '' : '<p class="note" style="padding-top:12px">This browser can’t keep the screen on. Set Auto-Lock to Never before you play.</p>'}
    <div class="acts"><button class="main" data-no>Done</button></div>`, (d, close) => {
    const show = () => {
      const n = s.transpose || 0;
      d.querySelector('[data-v=transpose]').textContent = n > 0 ? '+' + n : n;
      d.querySelector('[data-v=capo]').textContent = s.capo || 'None';
      d.querySelector('[data-v=size]').textContent = prefs.size;
      d.querySelector('[data-simple]').textContent = s.simple ? 'On' : 'Off';
      d.querySelector('[data-lefty]').textContent = prefs.lefty ? 'Left hand' : 'Right hand';
      d.querySelector('[data-shapes]').textContent = prefs.shapes ? 'Shown' : 'Hidden';
      d.querySelector('[data-theme-btn]').textContent = prefs.theme === 'dark' ? 'Dark' : 'Light';
    };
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
  app.innerHTML = `<header class="top"><button class="plain back" data-cancel>Cancel</button><h1>${s ? 'Edit song' : 'Add song'}</h1><button class="main" data-save>Save</button></header>
    <div class="scroll edit"><div class="wrap"><form class="form" autocomplete="off">
      <label>Title<input name="title" value="${esc(v.title)}"></label>
      <label>Artist<input name="artist" value="${esc(v.artist)}"></label>
      <div class="two"><label>Key<input name="key" value="${esc(v.key)}" placeholder="Guessed from the chords" autocapitalize="characters"></label><label>Capo<input name="capo" inputmode="numeric" value="${esc(v.capo || '')}" placeholder="None"></label></div>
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
    const r = read(); prev.innerHTML = r.body ? bodyHtml(r.body, (c) => c) : '<p class="note">Your song will show here as it will look when you play.</p>';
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
      if (!s) songs.push(n);
      localStorage.removeItem('draft');
      location.replace('#/song/' + n.id);
    } catch (e) { failed(e); }
  }
  app.querySelector('[data-save]').onclick = save;
}

function setsView() {
  app.innerHTML = `<header class="top">${tabs('sets')}<button class="main" data-add>New setlist</button></header><div class="scroll"><div class="wrap"><ul class="rows">${
    [...sets].sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<li><a href="#/set/${esc(t.id)}"><span class="t">${esc(t.name)}</span><span class="a">${count(t.songs.filter(song).length)}</span></a></li>`).join('')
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
  try { await saveSet(t); sets.push(t); return t; } catch (e) { failed(e); return null; }
}
async function addToSet(s) {
  const add = async (t) => { t.songs.push(s.id); try { await saveSet(t); toast(`Added to ${t.name}`); } catch (e) { failed(e); } };
  if (!sets.length) { const t = await newSet([s.id]); if (t) toast(`Added to ${t.name}`); return; }
  await menu('Add to a setlist', [
    ...sets.map((t) => ({ label: t.songs.includes(s.id) ? `${t.name} (already in it)` : t.name, run: () => (t.songs.includes(s.id) ? toast(`Already in ${t.name}`) : add(t)) })),
    { label: 'New setlist…', run: async () => { const t = await newSet([s.id]); if (t) toast(`Added to ${t.name}`); } }
  ]);
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
}

function setView(id) {
  const t = setOf(id);
  if (!t) return missing('That setlist is no longer here.');
  app.innerHTML = `<header class="top"><button class="plain back" data-back aria-label="Back to setlists">${I.back}</button><div class="name"><h1>${esc(t.name)}</h1></div><button class="plain" data-more aria-label="Setlist options">${I.more}</button><button class="main" data-start>Start</button></header>
    <div class="scroll"><div class="wrap"><div class="acts"><button data-pick>Add songs</button><button data-shuffle>Shuffle</button><button class="plain" data-undo hidden>Undo shuffle</button></div><ul class="rows"></ul></div></div>`;
  const list = app.querySelector('.rows');
  let before = null; // the order to go back to after a shuffle
  const draw = () => {
    const ids = t.songs.filter(song);
    app.querySelector('[data-start]').disabled = !ids.length;
    app.querySelector('[data-shuffle]').disabled = ids.length < 2;
    app.querySelector('[data-undo]').hidden = !before;
    list.innerHTML = ids.map((x, i) => `<li><span class="n">${i + 1}</span><a href="#/song/${esc(x)}/${esc(t.id)}/${i}"><span class="t">${esc(song(x).title)}</span><span class="a">${esc(song(x).artist)}</span></a>
      <button class="plain" data-mv="-1" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move ${esc(song(x).title)} up">${I.up}</button><button class="plain" data-mv="1" data-i="${i}" ${i < ids.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(song(x).title)} down">${I.down}</button>
      <button class="plain" data-rm="${i}" aria-label="Remove ${esc(song(x).title)} from setlist">${I.x}</button></li>`).join('') || '<li class="empty">This setlist is empty.</li>';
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
    const picked = await dialog(`<h2>Add songs</h2><ul class="rows">${[...songs].sort(byTitle).filter((s) => !t.songs.includes(s.id)).map((s) => `<li><label><input type="checkbox" value="${esc(s.id)}"><span><span class="t">${esc(s.title)}</span><span class="a">${esc(s.artist)}</span></span></label></li>`).join('') || '<li class="empty">Every song is already in this setlist.</li>'}</ul>
      <div class="acts" style="position:sticky;bottom:-18px;background:var(--bg);padding:12px 0"><button data-no>Cancel</button><button class="main" data-yes>Add songs</button></div>`, (d, close) => {
      d.querySelector('[data-no]').onclick = () => close();
      d.querySelector('[data-yes]').onclick = () => close([...d.querySelectorAll('input:checked')].map((x) => x.value));
    });
    if (picked?.length) change((a) => a.push(...picked));
  };
  app.querySelector('[data-more]').onclick = () => menu(t.name, [
    { label: 'Print every song', run: () => (t.songs.some(song) ? printSongs(t.songs.filter(song).map(song)) : toast('Add a song first')) },
    { label: 'Rename setlist', run: async () => { const n = await askName('Rename setlist', t.name, 'Rename'); if (n) { t.name = n; await saveSet(t).catch(failed); setView(id); } } },
    { label: 'Delete setlist', bad: true, run: async () => {
      if (!(await confirmBox('Delete this setlist?', `“${t.name}” will be removed. The songs in it stay in your library.`, 'Delete setlist'))) return;
      try { await store.del('sets', t.id); sets = sets.filter((x) => x !== t); location.hash = '#/sets'; } catch (e) { failed(e); }
    } }
  ]);
}
function missing(text) { app.innerHTML = `<div class="scroll"><div class="wrap"><p class="empty">${esc(text)}</p><button data-home>Go to songs</button></div></div>`; app.querySelector('[data-home]').onclick = () => { location.hash = '#/'; }; }

// ---- start up
function route() {
  cleanup?.(); cleanup = null;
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

async function start() {
  applyPrefs();
  try {
    await load();
    // Add each carol once; ones you delete stay deleted.
    const seeded = new Set((await store.getKV('seeded')) || []);
    const fresh = CAROLS.filter((x) => !seeded.has(x.id));
    if (fresh.length) {
      const have = new Set(songs.map((s) => s.id));
      await store.putMany('songs', fresh.filter((x) => !have.has(x.id)).map((x) => ({ ...x, capo: 0, tempo: 0, transpose: 0, speed: 15, fav: false, updated: 0 })));
      await store.setKV('seeded', CAROLS.map((x) => x.id));
      await load();
    }
    route();
  } catch (e) {
    console.error(e);
    app.innerHTML = '<div class="scroll"><p class="empty">Songbook couldn’t open its storage. If you are in a private window, open it in a normal one.</p></div>';
    return;
  }
  addEventListener('hashchange', route);
  navigator.storage?.persist?.().catch(() => {});
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    const ready = (w) => { updateReady = w; if (!/^#\/(song|new|edit|set)/.test(location.hash) && !document.querySelector('dialog')) route(); };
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
