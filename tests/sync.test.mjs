import test from 'node:test';
import assert from 'node:assert/strict';
import { merge, pending, absorb, same, tidyCode, showCode } from '../js/sync.js';

const song = (x = {}) => ({ id: 'a', title: 'Song', body: 'one', speed: 15, capo: 0, updated: 10, ...x });
const srv = (data, deleted = false) => ({ data, deleted });

test('different fields changed on two devices are both kept', () => {
  const { keep, copy } = merge('songs', song(), song({ speed: 40, updated: 99 }), srv(song({ body: 'two', updated: 50 })));
  assert.equal(keep.body, 'two'); assert.equal(keep.speed, 40); assert.equal(copy, null);
});
test('clashing lyrics keep the newer and save the other as a second song', () => {
  const { keep, copy } = merge('songs', song(), song({ body: 'mine', updated: 20 }), srv(song({ body: 'theirs', updated: 30 })));
  assert.equal(keep.body, 'theirs'); assert.equal(copy.body, 'mine'); assert.notEqual(copy.id, 'a'); assert.match(copy.title, /other version/);
});
test('an edit beats a delete, and an untouched item is deleted', () => {
  assert.equal(merge('songs', song(), song({ body: 'new', updated: 11 }), srv(song({ updated: 99 }), true)).keep.body, 'new');
  assert.equal(merge('songs', song(), song(), srv(song({ updated: 99 }), true)).keep, null);
  assert.equal(merge('songs', song(), null, srv(song({ body: 'new' }))).keep.body, 'new');
  assert.equal(merge('songs', song(), null, srv(song({ updated: 77 }))).keep, null);
});
test('first link: newer wins, built-in songs lose, nothing missing is treated as deleted', () => {
  assert.equal(merge('songs', undefined, null, srv(song())).keep.id, 'a');
  const r = merge('songs', undefined, song({ updated: 0, body: 'carol' }), srv(song({ body: 'edited', updated: 5 })));
  assert.equal(r.keep.body, 'edited'); assert.equal(r.copy, null);
  assert.equal(merge('songs', undefined, song({ body: 'phone', updated: 3 }), srv(song({ body: 'mac', updated: 5 }))).copy.body, 'phone');
});
test('first link: two versions of one setlist are combined', () => {
  const s = (songs, updated) => ({ id: 's', name: 'Set', songs, updated });
  const mine = merge('sets', undefined, s(['a', 'b', 'x'], 1), srv(s(['b', 'a', 'y'], 9))).keep;
  assert.deepEqual(mine.songs, ['b', 'a', 'y', 'x']); assert.ok(mine.updated > 9);
});
test('a song restored from a backup after being deleted stays', () => {
  assert.equal(merge('songs', null, song(), srv(song({ updated: 99 }), true)).keep.id, 'a');
});
test('setlists changed on both sides keep both additions, removals and the newer order', () => {
  const s = (songs, updated) => ({ id: 's', name: 'Set', songs, updated });
  const { keep } = merge('sets', s(['a', 'b', 'c'], 1), s(['c', 'a', 'b', 'd'], 9), srv(s(['a', 'c', 'e'], 5)));
  assert.deepEqual(keep.songs, ['c', 'a', 'd', 'e']);
});
test('only real changes are sent, in safe sizes, and nothing is deleted without a record of it', () => {
  const st = { songs: [song(), song({ id: 'b' })], sets: [], bases: new Map([['songs:a', { rev: 3, data: song({ updated: 1 }) }], ['songs:gone', { rev: 2, data: song({ id: 'gone' }) }], ['songs:dead', { rev: 2, data: null }]]) };
  assert.deepEqual(pending(st).changes.map((c) => [c.id, c.base, !!c.deleted]), [['b', 0, false], ['gone', 2, true]]);
  assert.equal(pending({ songs: [], sets: [], bases: new Map() }).changes.length, 0);
  const many = pending({ songs: Array.from({ length: 100 }, (_, i) => song({ id: 'x' + i })), sets: [], bases: new Map() });
  assert.ok(many.changes.length <= 40 && many.more);
});
test('a lost reply does not make duplicates, and edits made while waiting survive', () => {
  const sent = [{ kind: 'songs', id: 'a', base: 1, data: song({ body: 'two', updated: 20 }) }];
  const st = { songs: [song({ body: 'two', updated: 20 })], sets: [], bases: new Map([['songs:a', { rev: 1, data: song() }]]) };
  const again = absorb(st, sent, { rev: 3, mine: 3, items: [{ kind: 'songs', id: 'a', rev: 2, deleted: false, data: sent[0].data }] });
  assert.equal(again.put.length + again.del.length, 0); assert.equal(again.bases[0][1].rev, 2);
  const later = { ...st, songs: [song({ body: 'three', updated: 30 })] };
  const r = absorb(later, sent, { rev: 2, mine: 2, items: [{ kind: 'songs', id: 'a', rev: 2, deleted: false, data: sent[0].data }] });
  assert.equal(r.put.length, 0);
  assert.equal(pending({ ...later, bases: new Map(r.bases) }).changes[0].data.body, 'three');
});
test('sync codes forgive how they are typed', () => {
  assert.equal(tidyCode(' abcd-efgh oil0-2345'), 'ABCDEFGH01102345'); assert.equal(showCode('ABCDEFGH01102345'), 'ABCD-EFGH-0110-2345');
  assert.ok(same({ id: 1, a: undefined, updated: 1 }, { updated: 2, id: 1 }));
});
