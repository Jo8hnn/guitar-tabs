import test from 'node:test';
import assert from 'node:assert/strict';
import { isChord, transposeChord as tr, simplifyChord, voicings, keyUsesFlats, parseChord } from '../js/chords.js';
import { importText, parseBody, toWords, toChordPro, isChordLine } from '../js/parser.js';
import { makeBackup, readBackup, mergeNewer } from '../js/store.js';

test('recognises chords, not words', () => {
  for (const c of ['A', 'Am', 'F#m7', 'Bb', 'Cmaj7', 'G/B', 'Dsus4', 'E7#9', 'Bm7b5', 'Cadd9', 'A7sus4', 'F#dim', 'C6/9', 'Gm(maj7)', 'Caug']) assert.ok(isChord(c), c);
  for (const w of ['Be', 'Add', 'Hello', 'Dad', 'Am I', 'Go', 'Bed', 'Face', '']) assert.ok(!isChord(w), w);
  assert.ok(!isChordLine('A Bad Day'));
  assert.ok(isChordLine('| G  D/F# | Em  C | x2'));
});
test('transposes sharps, flats and slash chords', () => {
  assert.equal(tr('G', 2), 'A');
  assert.equal(tr('Bb', 2, true), 'C');
  assert.equal(tr('D/F#', 1, true), 'Eb/G');
  assert.equal(tr('F#m7', -2), 'Em7');
  assert.equal(tr('C', -1), 'B');
  assert.equal(tr('Bm7b5', 1, true), 'Cm7b5');
  for (let i = -11; i < 12; i++) assert.equal(tr(tr('C#m7/G#', i), -i), 'C#m7/G#');
  assert.ok(keyUsesFlats('Dm') && keyUsesFlats('F') && !keyUsesFlats('Em') && !keyUsesFlats('A'));
});
test('simplifies', () => {
  assert.deepEqual(['Cmaj7', 'Am7', 'D/F#', 'G7sus4', 'Bbm9', 'F#dim7'].map(simplifyChord), ['C', 'Am', 'D', 'G', 'Bbm', 'F#dim']);
});
test('every fingering contains only notes of its chord', () => {
  const T = [4, 9, 2, 7, 11, 4];
  const I = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], 5: [0, 7], add9: [0, 2, 4, 7] };
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const slash = ['C/G', 'C/E', 'C/B', 'D/F#', 'D/A', 'G/B', 'G/D', 'G/F#', 'A/E', 'A/C#', 'E/G#', 'Am/G', 'Am/E', 'Em/D', 'F/C', 'F/A', 'Dm/F'];
  for (const name of [...names.flatMap((n) => Object.keys(I).map((q) => n + q)), ...slash]) {
    const p = parseChord(name), { voicings: vs } = voicings(name);
    assert.ok(vs.length, 'no shape for ' + name);
    const ok = new Set(I[p.quality].map((x) => (x + p.root) % 12));
    if (p.bass !== null) ok.add(p.bass);
    for (const v of vs) {
      const notes = v.map((f, i) => (f < 0 ? null : (T[i] + f) % 12)).filter((x) => x !== null);
      for (const n of notes) assert.ok(ok.has(n), `${name} ${v} has wrong note ${n}`);
      assert.ok(notes.includes(p.root), `${name} ${v} lacks root`);
      if (p.bass !== null) assert.equal(notes[0], p.bass, `${name} ${v} bass`);
      const u = v.filter((f) => f > 0);
      if (u.length) assert.ok(Math.max(...u) - Math.min(...u) <= 3 || Math.max(...u) <= 4, `${name} ${v} too wide`);
    }
  }
  assert.equal(voicings('C9').shownAs, 'C7');
});
test('imports chords over lyrics', () => {
  const s = importText('Capo 2\n[Verse 1]\nG       D/F#  Em\nPaper   boats  drift\n\nChorus:\nC  G\n\nplain line');
  assert.equal(s.capo, 2);
  assert.equal(s.key, 'G');
  assert.equal(s.body, '[Verse 1]\n[G]Paper   [D/F#]boats [Em] drift\n\n[Chorus]\n[C] [G]\n\nplain line');
});
test('chords past the end of the lyric are kept', () => {
  assert.equal(importText('C        G\nHi').body, '[C]Hi       [G]');
});
test('imports ChordPro and site markup', () => {
  const s = importText('{title: Boat}\n{artist: Me}\n{key: F}\n{soc}\n[F]Row [Bb/D]on\n{eoc}');
  assert.deepEqual([s.title, s.artist, s.key], ['Boat', 'Me', 'F']);
  assert.equal(s.body, '[Chorus]\n[F]Row [Bb/D]on');
  assert.equal(importText('[tab][ch]G[/ch]    [ch]C[/ch]\nHere we[/tab]').body, '[G]Here [C]we');
});
test('keeps tab blocks exactly', () => {
  const tab = ['e|--0--3--|', 'B|--1--0--|', 'G|--0--0--|', 'D|--2--0--|', 'A|--3--2--|', 'E|-----3--|'].join('\n');
  const b = importText('[Intro]\n' + tab + '\nG\nHey');
  assert.equal(parseBody(b.body).find((x) => x.type === 'tab').text, tab);
  assert.ok(b.body.endsWith('[G]Hey'));
});
test('re-importing the canonical form changes nothing', () => {
  const s = { title: 'T', artist: 'A', key: 'Bb', capo: 3, tempo: 90, body: '[Verse]\n[Bb]One [Eb/G]two\n(softly)\n{sot}\ne|--0--1--|\n{eot}\n[Bb] [F]\nend' };
  assert.deepEqual(importText(toChordPro(s)), s);
});
test('words keep chords in the middle', () => {
  const [l] = parseBody('[G]Hal[C]lo you[D]');
  assert.deepEqual(toWords(l.segs), [[{ chord: 'G', text: 'Hal' }, { chord: 'C', text: 'lo' }], [{ chord: null, text: 'you' }, { chord: 'D', text: '' }]]);
});
test('backup round trip and merge', () => {
  const songs = [{ id: 'a', title: 'X', artist: '', key: 'G', body: '[G]é "q"\nz', capo: 0, tempo: 0, transpose: -2, speed: 12.5, updated: 5, fav: true }];
  const sets = [{ id: 's', name: 'Gig', songs: ['a'], updated: 1 }];
  assert.deepEqual(readBackup(makeBackup(songs, sets)), { songs, sets });
  assert.throws(() => readBackup('hello'));
  assert.throws(() => readBackup('{"songs":[]}'));
  assert.equal(mergeNewer(songs, [{ id: 'a', updated: 4 }, { id: 'b' }]).length, 1);
  assert.equal(mergeNewer(songs, [{ id: 'a', updated: 6 }]).length, 1);
});

import { CAROLS } from '../js/carols.js';
test('carols parse cleanly', () => {
  assert.equal(new Set(CAROLS.map((c) => c.id)).size, CAROLS.length);
  for (const c of CAROLS) {
    assert.equal(importText(c.body).body, c.body, c.title);
    assert.ok(isChord(c.key));
    for (const l of parseBody(c.body)) if (l.type === 'line') for (const s of l.segs) assert.ok(!/[\[\]]/.test(s.text), c.title + ': ' + s.text);
  }
});

test('repeat marks and same-line headings', () => {
  assert.equal(importText('G    C  x2\nHere we go').body, '[G]Here [C]we go (x2)');
  assert.equal(importText('N.C.  G\nStop, go').body, 'Stop, [G]go (N.C.)');
  assert.equal(importText('Intro: G D Em C').body, '[Intro]\n[G] [D] [Em] [C]');
  assert.equal(importText('[Intro] G  D/F# | Em').body, '[Intro]\n[G] [D/F#] | [Em]');
  assert.equal(importText('[Intro] [G] [D]').body, '[Intro]\n[G] [D]');
  assert.equal(importText('She said: go').body, 'She said: go');
  assert.equal(importText('[G] [D]').body, '[G] [D]');
});

import { detectPitch, nearestString, tapTempo, STRINGS } from '../js/tools.js';
test('tuner reads every string within 2 cents, with strong overtones', () => {
  for (const rate of [44100, 48000]) STRINGS.forEach(([, f], i) => {
    for (const off of [-40, -5, 0, 12, 45]) {
      const hz = f * 2 ** (off / 1200), b = new Float32Array(8192);
      for (let k = 0; k < b.length; k++) { const t = 2 * Math.PI * hz * k / rate; b[k] = 0.05 * (0.6 * Math.sin(t) + Math.sin(2 * t + 1) + 0.5 * Math.sin(3 * t + 2)) + 0.002 * Math.sin(k * 12.9898); }
      const got = detectPitch(b, rate), s = nearestString(got);
      assert.equal(s.index, i, `${f} ${off} read as ${got}`);
      assert.ok(Math.abs(s.cents - off) < 2, `${f} ${off} read ${s.cents}`);
    }
  });
  assert.equal(detectPitch(new Float32Array(8192), 48000), 0);
  let seed = 1; const noise = Float32Array.from({ length: 8192 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2);
  assert.equal(detectPitch(noise, 48000), 0);
});
test('tap tempo', () => {
  const t = tapTempo();
  assert.equal(t(0), null); assert.equal(t(500), 120); assert.equal(t(1000), 120); assert.equal(t(9000), null); assert.equal(t(10000), 60);
});

import { isRtl, repairRtl } from '../js/parser.js';
test('Arabic: chords follow the line as displayed', () => {
  // Shown on screen the first word is at the right, so column 14 is the first letter.
  const lyric = 'هذا سطر للتجربة'; // 15 letters
  assert.equal(importText(' '.repeat(14) + 'G\n' + lyric).body, '[G]' + lyric);
  const two = importText('Em' + ' '.repeat(11) + 'Bm\n' + lyric).body;
  assert.ok(two.startsWith('[Bm]هذا') && two.indexOf('[Em]') > two.indexOf('للتج'), two);
  assert.equal(two.replace(/\[[^\]]+\]/g, ''), lyric);
  // A chord over a space goes to the next word; one past the edge goes to the first.
  assert.equal(importText(' '.repeat(11) + 'D' + ' '.repeat(8) + 'C\n' + lyric).body, '[C]هذا [D]سطر للتجربة');
  assert.ok(isRtl('هذا [G]سطر') && !isRtl('Hello') && !isRtl(''));
  assert.equal(importText(two).body, two);
});
test('Arabic: accents, lam-alef and numbers', () => {
  assert.equal(importText('    G\nسَلام').body, '[G]سَلام');
  assert.equal(importText('  D G\nسلام يا').body.replace(/\[[^\]]+\]/g, ''), 'سلام يا');
  assert.equal(importText('      G\nعام 123').body, '[G]عام 123');
});
test('Arabic: songs saved by the old version are repaired', () => {
  const lyric = 'هذا سطر للتجربة';
  const old = '[Em]' + lyric.slice(0, 13) + '[Bm]' + lyric.slice(13);
  assert.equal(repairRtl(old), importText('Em' + ' '.repeat(11) + 'Bm\n' + lyric).body);
  assert.equal(repairRtl('[G]Hello [C]you\n[Verse]'), '[G]Hello [C]you\n[Verse]');
});

test('the version shown in the app is the version being published', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.equal(/const VERSION = (\d+)/.exec(read('js/app.js'))[1], /VERSION = 'v(\d+)'/.exec(read('sw.js'))[1]);
});
