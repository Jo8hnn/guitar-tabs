// Chord names: recognising, transposing, simplifying, and fingerings.
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const QUALITY = '(?:maj|min|dim|aug|sus|add|omit|no|m|M|b|#|\\+|-|°|ø|Δ|\\d|\\(|\\)|/(?=\\d))*';
const CHORD_RE = new RegExp(`^([A-G])([#b♯♭]?)(${QUALITY})(?:/([A-G])([#b♯♭]?))?$`);

const pc = (l, a) => (LETTER[l] + (a === '#' || a === '♯' ? 1 : a === 'b' || a === '♭' ? 11 : 0)) % 12;

export function parseChord(name) {
  const m = CHORD_RE.exec(name);
  if (!m) return null;
  return { root: pc(m[1], m[2]), quality: m[3], bass: m[4] ? pc(m[4], m[5]) : null, flat: /[b♭]/.test(m[2] + (m[5] || '')) };
}
export const isChord = (s) => CHORD_RE.test(s);

// Major keys normally written with flats: F Bb Eb Ab Db.
const FLAT_KEYS = new Set([5, 10, 3, 8, 1]);
const isMinor = (q) => /^(m(?!aj)|min|-)/.test(q);
export function keyUsesFlats(key) {
  const p = parseChord(key || '');
  if (!p) return false;
  return FLAT_KEYS.has(isMinor(p.quality) ? (p.root + 3) % 12 : p.root);
}

export function transposeChord(name, steps, flats) {
  const p = parseChord(name);
  if (!p) return name;
  if (steps % 12 === 0) return name;
  const names = flats ? FLATS : SHARPS;
  const at = (n) => names[(((n + steps) % 12) + 12) % 12];
  return at(p.root) + p.quality + (p.bass === null ? '' : '/' + at(p.bass));
}

export function simplifyChord(name) {
  const p = parseChord(name);
  if (!p) return name;
  const root = /^[A-G][#b♯♭]?/.exec(name)[0];
  if (/^(dim|°|ø)/.test(p.quality)) return root + 'dim';
  return root + (isMinor(p.quality) ? 'm' : '');
}

// Fingerings, low E to high e. x = not played.
const OPEN = {
  C: 'x32010', D: 'xx0232', E: '022100', F: '133211', G: '320003', A: 'x02220', B: 'x24442',
  Cm: 'x35543', Dm: 'xx0231', Em: '022000', Fm: '133111', Gm: '355333', Am: 'x02210', Bm: 'x24432',
  C7: 'x32310', D7: 'xx0212', E7: '020100', F7: '131211', G7: '320001', A7: 'x02020', B7: 'x21202',
  Am7: 'x02010', Dm7: 'xx0211', Em7: '020000',
  Cmaj7: 'x32000', Dmaj7: 'xx0222', Emaj7: '021100', Fmaj7: 'xx3210', Gmaj7: '320002', Amaj7: 'x02120',
  Dsus4: 'xx0233', Dsus2: 'xx0230', Asus4: 'x02230', Asus2: 'x02200', Esus4: '022200', Gsus4: '330013', Csus4: 'x33011',
  Cadd9: 'x32030', Gadd9: '320203', C6: 'x32210', D6: 'xx0202', E6: '022120', G6: '320000', A6: 'x02222', Am6: 'x02212', Dm6: 'xx0201', Em6: '022020',
  'C/G': '332010', 'C/E': '032010', 'C/B': 'x22010', 'D/F#': '200232', 'D/A': 'x00232', 'G/B': 'x20003', 'G/D': 'xx0003', 'G/F#': '220003',
  'A/E': '002220', 'A/C#': 'x42220', 'E/G#': '422100', 'Am/G': '302210', 'Am/E': '002210', 'Em/D': 'xx0000', 'F/C': 'x33211', 'F/A': 'x03211', 'Dm/F': '1x0231'
};
// Movable shapes as offsets from the root fret. The letter is the open chord the shape comes from.
const SHAPES = {
  '': { E: '022100', A: 'x02220' }, m: { E: '022000', A: 'x02210' },
  7: { E: '020100', A: 'x02020' }, m7: { E: '020000', A: 'x02010' }, maj7: { E: '021100', A: 'x02120' },
  sus4: { E: '022200', A: 'x02230' }, sus2: { A: 'x02200' }, '7sus4': { E: '020200', A: 'x02030' },
  6: { E: '022120', A: 'x02222' }, m6: { E: '022020', A: 'x02212' },
  dim: { A: 'x0121x', D: 'xx0131' }, dim7: { D: 'xx0101' }, m7b5: { A: 'x0101x', D: 'xx0111' },
  aug: { D: 'xx0332' }, 5: { E: '022xxx', A: 'x022xx' }, add9: { C: 'x32030' }
};

const ALIAS = {
  M: '', maj: '', major: '', min: 'm', '-': 'm', min7: 'm7', '-7': 'm7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
  sus: 'sus4', '7sus': '7sus4', '°': 'dim', '°7': 'dim7', 'ø': 'm7b5', 'ø7': 'm7b5', '+': 'aug', '#5': 'aug', add2: 'add9', 2: 'add9'
};
// Closest shape we can draw for bigger chords; the caller is told it is a stand-in.
function reduce(q) {
  if (/^maj(9|11|13)/.test(q)) return 'maj7';
  if (/^(m|min)(9|11|13)/.test(q)) return 'm7';
  if (/^(9|11|13|7)/.test(q)) return '7';
  if (/^(dim|°)/.test(q)) return 'dim';
  if (/^(aug|\+)/.test(q)) return 'aug';
  return isMinor(q) ? 'm' : '';
}

const frets = (s) => [...s].map((c) => (c === 'x' ? -1 : +c));

/** Returns { voicings: [{frets:[6]}], shownAs } where shownAs is set when a simpler chord stands in. */
export function voicings(name) {
  const p = parseChord(name);
  if (!p) return { voicings: [], shownAs: null };
  let q = ALIAS[p.quality] ?? p.quality;
  let exact = true;
  if (!(q in SHAPES) && !Object.keys(OPEN).some((k) => parseChord(k).quality === q)) { q = reduce(q); exact = false; }
  const out = [];
  const open = (wantBass) => {
    for (const [k, v] of Object.entries(OPEN)) {
      const o = parseChord(k);
      if (o.root === p.root && o.quality === q && o.bass === wantBass) out.push(frets(v));
    }
  };
  const bass = p.bass === p.root ? null : p.bass;
  if (bass !== null) open(bass);
  const bassFound = out.length > 0;
  if (!bassFound) {
    open(null);
    const base = { C: 0, E: 4, A: 9, D: 2 };
    for (const [s, shape] of Object.entries(SHAPES[q] || {})) {
      const n = (p.root - base[s] + 12) % 12;
      const f = frets(shape).map((x) => (x < 0 ? -1 : x + n));
      if (!out.some((o) => o.join() === f.join())) out.push(f);
    }
    out.sort((a, b) => Math.max(...a) - Math.max(...b));
  }
  if (bass !== null && !bassFound) exact = false;
  const shownAs = exact ? null : /^[A-G][#b♯♭]?/.exec(name)[0] + q;
  return { voicings: out, shownAs };
}

export function chordSvg(fr, lefty = false) {
  const f = lefty ? [...fr].reverse() : fr;
  const used = f.filter((x) => x > 0);
  const max = Math.max(0, ...used);
  const base = max <= 4 ? 1 : Math.min(...used);
  const X = (i) => 26 + i * 16, Y = (r) => 24 + r * 20;
  let s = `<svg viewBox="0 0 124 118" role="img" aria-label="Frets ${fr.map((x) => (x < 0 ? 'x' : x)).join(' ')}">`;
  for (let i = 0; i < 6; i++) s += `<path class="cd-line" d="M${X(i)} ${Y(0)}V${Y(4)}"/>`;
  for (let r = 0; r <= 4; r++) s += `<path class="${r === 0 && base === 1 ? 'cd-nut' : 'cd-line'}" d="M${X(0)} ${Y(r)}H${X(5)}"/>`;
  if (base > 1) s += `<text class="cd-t" x="18" y="${Y(0) + 14}" text-anchor="end">${base}</text>`;
  f.forEach((x, i) => {
    if (x < 0) s += `<text class="cd-t" x="${X(i)}" y="16" text-anchor="middle">×</text>`;
    else if (x === 0) s += `<circle class="cd-open" cx="${X(i)}" cy="12" r="4"/>`;
    else s += `<circle class="cd-dot" cx="${X(i)}" cy="${Y(x - base) + 10}" r="6.5"/>`;
  });
  return s + '</svg>';
}
