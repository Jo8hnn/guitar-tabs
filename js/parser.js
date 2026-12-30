// Turns pasted text into one canonical form (ChordPro-style "[G]word") and then into lines to draw.
import { isChord } from './chords.js';

const SECTION = /^\s*[\[(]?\s*((?:intro|verse|pre[- ]?chorus|chorus|post[- ]?chorus|bridge|outro|solo|interlude|instrumental|refrain|hook|ending|coda|break|riff|tag)\b[^\])]{0,30}?)\s*[\])]?\s*:?\s*$/i;
const TAB = /^\s*(?:[A-Ga-g][#b]?)?\s*[|:].*-{2,}/;
const FILLER = /^(?:\||\|\||\|:|:\||-|–|\/|%|\.|x\d+|\d+x|\(x?\d+x?\)|N\.?C\.?|\*+)$/i;
const strip = (t) => t.replace(/^[(|]+(?=[A-G])/, '').replace(/[)|,*]+$/, (m) => (m.includes(')') && t.includes('(') && !/^\(/.test(t) ? ')' : ''));

export function isChordLine(line) {
  const tok = line.trim().split(/\s+/).filter(Boolean);
  if (!tok.length) return false;
  let chords = 0;
  for (const t of tok) {
    if (isChord(t) || isChord(strip(t))) chords++;
    else if (!FILLER.test(t)) return false;
  }
  return chords > 0;
}
export const isTabLine = (l) => TAB.test(l) && (l.match(/-/g) || []).length >= 4;
const inlineChords = (l) => [...l.matchAll(/\[([^\]]+)\]/g)].some((m) => isChord(m[1].trim()));
const sectionName = (l) => {
  if (inlineChords(l)) return null;
  const m = SECTION.exec(l);
  // A bare lyric such as "Break" is only a heading when bracketed, numbered or ending in a colon.
  if (m && (/^\s*[\[(]/.test(l) || /:\s*$/.test(l) || /^\s*\S+(?:[- ]chorus)?\s*\d*\s*$/i.test(l))) return m[1].trim();
  const b = /^\s*\[([^\]]{2,40})\]\s*$/.exec(l);
  return b && !isChord(b[1].trim()) ? b[1].trim() : null;
};

const RTL_CHAR = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/g;
/** True for lines mostly written right to left, such as Arabic. */
export const isRtl = (t) => {
  const r = (t.match(RTL_CHAR) || []).length;
  return r > 0 && r >= (t.replace(/\[[^\]]*\]/g, '').match(/[A-Za-z\u00c0-\u024f]/g) || []).length;
};

/**
 * Chord sheets line chords up by eye. A right-to-left lyric starts at its right-hand end, so the
 * column a chord sits in has to be read against the line as displayed, not as stored.
 */
function placeRtl(marks, lyric) {
  // One entry per letter as drawn: accents take no room, and lam-alef is drawn as one letter.
  const cells = [...lyric.matchAll(/\u0644\p{M}*[\u0622\u0623\u0625\u0627]\p{M}*|\P{M}\p{M}*/gu)].map((m) => ({ at: m.index, t: m[0] }));
  const strong = (c) => c.t.search(RTL_CHAR) >= 0;
  const from = cells.findIndex(strong), to = cells.findLastIndex(strong);
  const span = cells.slice(from, to + 1).reverse();
  // Numbers and Latin words inside the line still read left to right.
  for (let i = 0; i < span.length; i++) {
    let j = i;
    while (j < span.length && /[A-Za-z0-9\u0660-\u0669]/.test(span[j].t)) j++;
    if (j > i + 1) span.splice(i, j - i, ...span.slice(i, j).reverse());
    if (j > i) i = j;
  }
  const end = cells[to].at + cells[to].t.length;
  return marks.map((m) => {
    const col = m.at + m.name.length - 1 - from; // the chord's right edge is its start here
    let at = col >= span.length ? cells[from].at : col < 0 ? end : span[col].at;
    while (lyric[at] === ' ') at++;
    return { ...m, at, col };
  }).sort((a, b) => a.at - b.at || b.col - a.col);
}

/** Re-place chords saved by versions that counted Arabic lines from the wrong end. */
export function repairRtl(body) {
  return body.split('\n').map((l) => {
    if (!inlineChords(l) || !isRtl(l)) return l;
    const marks = [];
    let text = '';
    for (const p of l.split(/(\[[^\]]+\])/)) {
      const c = /^\[([^\]]+)\]$/.exec(p);
      if (c && isChord(c[1])) marks.push({ at: text.length, name: c[1] }); else text += p;
    }
    return weave(placeRtl(marks, text.trimEnd()), text.trimEnd());
  }).join('\n');
}
function weave(marks, lyric) {
  let text = lyric;
  for (const m of [...marks].reverse()) text = text.slice(0, m.at) + `[${m.name}]` + text.slice(m.at);
  return text;
}

/** Weave a chord line into the lyric line below it, by column. */
export function mergeLines(chordLine, lyric) {
  const tok = [...chordLine.matchAll(/\S+/g)].map((m) => ({ at: m.index, name: isChord(m[0]) ? m[0] : strip(m[0]), raw: m[0] }));
  const marks = tok.filter((t) => isChord(t.name));
  // Repeats and "no chord" marks are worth keeping, but not as chords.
  const extra = tok.filter((t) => !isChord(t.name) && /^\(?(x\d+|\d+x|N\.?C\.?)\)?$/i.test(t.raw)).map((t) => ` (${t.raw.replace(/[()]/g, '')})`).join('');
  if (isRtl(lyric)) return weave(placeRtl(marks, lyric), lyric) + extra;
  return weave(marks, lyric.padEnd(marks.length ? marks[marks.length - 1].at : 0)).trimEnd() + extra;
}

const DIRECTIVE = /^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i;
const START = { soc: 'Chorus', start_of_chorus: 'Chorus', sov: 'Verse', start_of_verse: 'Verse', sob: 'Bridge', start_of_bridge: 'Bridge' };

/** Raw paste -> { title, artist, key, capo, tempo, body } */
export function importText(raw) {
  const meta = { title: '', artist: '', key: '', capo: 0, tempo: 0 };
  const lines = raw.replace(/\r\n?/g, '\n').replace(/\[\/?(?:tab|ch)\]/gi, '').replace(/\u00a0/g, ' ')
    .split('\n').map((l) => l.replace(/\t/g, '    ').trimEnd());
  const out = [];
  let inTab = false;
  const flat = (l) => l.trim();

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const d = DIRECTIVE.exec(l);
    if (d) {
      const k = d[1].toLowerCase(), v = (d[2] || '').trim();
      if (k === 'title' || k === 't') meta.title = v;
      else if (k === 'artist' || k === 'subtitle' || k === 'st') meta.artist ||= v;
      else if (k === 'key') meta.key = v;
      else if (k === 'capo') meta.capo = parseInt(v) || 0;
      else if (k === 'tempo') meta.tempo = parseInt(v) || 0;
      else if (START[k]) out.push(`[${v || START[k]}]`);
      else if (k === 'sot' || k === 'start_of_tab') { inTab = true; out.push('{sot}'); }
      else if (k === 'eot' || k === 'end_of_tab') { inTab = false; out.push('{eot}'); }
      else if (/^(eoc|eov|eob|end_of_\w+)$/.test(k)) out.push('');
      else if (/^(c|comment|ci|cb)$/.test(k)) out.push(sectionName(v) ? `[${v}]` : `(${v})`);
      continue;
    }
    if (inTab) { out.push(l); continue; }
    let m;
    if ((m = /^\s*capo\s*:?\s*(?:on\s+)?(?:fret\s*)?(\d+)/i.exec(l))) { meta.capo = +m[1]; continue; }
    if (/^\s*capo\s*:?\s*(no|none)\b/i.test(l)) continue;
    if ((m = /^\s*key\s*(?:of)?\s*[: ]\s*([A-G][#b]?m?)\s*$/i.exec(l))) { meta.key = m[1]; continue; }
    if ((m = /^\s*(?:tempo|bpm)\s*:?\s*(\d{2,3})/i.exec(l))) { meta.tempo = +m[1]; continue; }
    if ((m = /^\s*title\s*:\s*(.+)$/i.exec(l))) { meta.title = m[1].trim(); continue; }
    if ((m = /^\s*artist\s*:\s*(.+)$/i.exec(l))) { meta.artist = m[1].trim(); continue; }
    if (/^\s*tuning\s*:/i.test(l)) { out.push(`(${l.trim()})`); continue; }

    if (isTabLine(l)) {
      out.push('{sot}');
      while (i < lines.length && isTabLine(lines[i])) out.push(lines[i++]);
      i--;
      out.push('{eot}');
      continue;
    }
    // "Intro: G D Em" or "[Intro] G D Em": a heading with its chords on the same line.
    const head = /^\s*(?:\[([^\]]+)\]\s*:?|([A-Za-z][\w -]*?)\s*:)\s*(\S.*)$/.exec(l);
    if (head && sectionName(`[${head[1] || head[2]}]`) && (head[1] || SECTION.test(head[2])) && (isChordLine(head[3]) || (inlineChords(head[3]) && !head[3].replace(/\[[^\]]+\]|[|\s]/g, '')))) {
      out.push(`[${(head[1] || head[2]).trim()}]`);
      lines[i--] = head[3];
      continue;
    }
    const sec = sectionName(l);
    if (sec) { out.push(`[${sec}]`); continue; }
    if (isChordLine(l)) {
      const n = lines[i + 1];
      if (n !== undefined && n.trim() && !isChordLine(n) && !isTabLine(n) && !sectionName(n) && !inlineChords(n) && !DIRECTIVE.test(n)) {
        out.push(mergeLines(l, n));
        i++;
      } else {
        out.push(l.trim().split(/\s+/).map((t) => (isChord(t) ? `[${t}]` : isChord(strip(t)) ? `[${strip(t)}]` : t)).join(' '));
      }
      continue;
    }
    out.push(flat(l));
  }
  const body = out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  if (!meta.key) meta.key = guessKey(body);
  return { ...meta, body };
}

/** The first chord of the first verse is a decent guess; good enough for choosing sharps or flats. */
export function guessKey(body) {
  for (const m of body.matchAll(/\[([^\]]+)\]/g)) {
    if (isChord(m[1])) { const k = /^([A-G][#b]?)(m(?!aj))?/.exec(m[1]); return k[1] + (k[2] || ''); }
  }
  return '';
}

/** Canonical body -> [{type:'section'|'line'|'note'|'tab'|'blank', ...}] */
export function parseBody(body) {
  const out = [];
  let tab = null;
  for (const l of body.split('\n')) {
    if (/^\s*\{(sot|start_of_tab)\}/i.test(l)) { tab = []; continue; }
    if (/^\s*\{(eot|end_of_tab)\}/i.test(l)) { if (tab) out.push({ type: 'tab', text: tab.join('\n') }); tab = null; continue; }
    if (tab) { tab.push(l); continue; }
    if (!l.trim()) { out.push({ type: 'blank' }); continue; }
    const s = /^\s*\[([^\]]+)\]\s*$/.exec(l);
    if (s && !isChord(s[1].trim())) { out.push({ type: 'section', text: s[1].trim() }); continue; }
    const n = /^\((.*)\)$/.exec(l.trim());
    if (n && !inlineChords(l)) { out.push({ type: 'note', text: n[1] }); continue; }
    const segs = [];
    let last = 0, chord = null;
    const push = (t) => { if (t || chord) segs.push({ chord, text: t }); };
    for (const m of l.matchAll(/\[([^\]]+)\]/g)) {
      if (!isChord(m[1].trim())) continue;
      push(l.slice(last, m.index));
      chord = m[1].trim();
      last = m.index + m[0].length;
    }
    push(l.slice(last));
    out.push({ type: 'line', segs, chordsOnly: segs.every((x) => !/[A-Za-z\u00c0-\uffff]/.test(x.text)) });
  }
  if (tab) out.push({ type: 'tab', text: tab.join('\n') });
  return out;
}

/** Split a line into words, each holding its chord pieces, so wrapping never separates a chord from its syllable. */
export function toWords(segs) {
  const words = [];
  let cur = [];
  const flush = () => { if (cur.length) words.push(cur); cur = []; };
  for (const s of segs) {
    const parts = s.text.match(/\s+|\S+/g) || [''];
    let chord = s.chord;
    parts.forEach((p) => {
      if (/^\s+$/.test(p)) {
        if (chord) { cur.push({ chord, text: '' }); chord = null; }
        flush();
      } else { cur.push({ chord, text: p }); chord = null; }
    });
  }
  flush();
  return words;
}

export function toChordPro(s) {
  const h = [`{title: ${s.title}}`];
  if (s.artist) h.push(`{artist: ${s.artist}}`);
  if (s.key) h.push(`{key: ${s.key}}`);
  if (s.capo) h.push(`{capo: ${s.capo}}`);
  if (s.tempo) h.push(`{tempo: ${s.tempo}}`);
  return h.join('\n') + '\n\n' + s.body + '\n';
}
