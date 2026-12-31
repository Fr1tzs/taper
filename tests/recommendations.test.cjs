'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Tracker, Program } = require('./support/load.js')();
const bench = Program.getSession(1, 0).slots[0];
const elite = { equipment: 'elite', today: '2026-01-24' };
const row = (w, r = 12) => ({ w: String(w), r: String(r), done: true });
const visit = (rows, date = '2026-01-22') => ({ date, rows });
const twice = (rows) => [visit(rows), visit(rows, '2026-01-18')];
const hints = (sessions, slot = bench, options = elite) =>
  Array.from(Tracker.recommendedWeights(slot, sessions, options));

test('only suggest known weight settings for valid, completed set positions', () => {
  assert.deepEqual(hints([]), [null, null]);
  assert.deepEqual(hints([visit([null, row(20)])]), [null, 20]);
  assert.deepEqual(hints([visit([row(15), { w: '15', r: '', done: false }])]), [15, null]);
  for (const w of [12.5, 22.5, 32.5, 42.5, 55])
    assert.deepEqual(hints(twice([row(w), row(w)])), [null, null]);
  assert.deepEqual(hints([visit([row(15), row(25)])]), [null, null]);
  for (const slot of [Program.getSession(1, 0).slots[2], Program.getSession(1, 2).slots[3]]) {
    assert.deepEqual(hints(twice([row(15), row(15)]), slot), [null, null]);
  }
});

test('normal, capped, reduced, added-volume and custom recommendations agree with advice', () => {
  const ready = twice([row(25), row(25)]);
  const before = structuredClone(ready);
  assert.deepEqual(hints(ready.slice(0, 1)), [25, 25]);
  assert.deepEqual(hints(ready), [27.5, 27.5]);
  assert.deepEqual(hints(ready, Program.getSession(3, 0).slots[0]), [25, 25, 25]);
  assert.deepEqual(hints(twice([row(50), row(50)])), [50, 50]);
  assert.deepEqual(hints([visit([row(25, 7), row(25)])]), [20, 20]);
  assert.deepEqual(hints([visit([row(5, 7), row(5)])]), [5, 5]);
  assert.deepEqual(
    hints(ready, bench, { ...elite, equipment: 'custom', increment: 1.25 }),
    [26.25, 26.25]
  );
  assert.deepEqual(hints(ready, bench, { ...elite, equipment: 'custom', increment: null }), [null, null]);
  assert.deepEqual(ready, before);
});

test('stage a large increase one set at a time and step back on misses or a long break', () => {
  const top = twice([row(20, 15), row(20, 15)]);
  assert.deepEqual(hints(twice([row(20, 12), row(20, 12)])), [20, 20]);
  assert.deepEqual(hints(top), [25, 20]);
  assert.deepEqual(hints([visit([row(25, 8), row(20, 10)])]), [25, 20]);
  assert.deepEqual(hints(twice([row(25, 8), row(20, 10)])), [25, 25]);
  assert.deepEqual(hints([visit([row(25, 7), row(20, 10)])]), [20, 20]);
  assert.deepEqual(hints(top, bench, { ...elite, today: '2026-02-07' }), [17.5, 17.5]);
});

test('accepting a weight only repeats matching suggestions and respects manual edits', () => {
  const slot = { ...bench, sets: 4 },
    rows = [];
  Tracker.editSet(slot, rows, 3, 'w', '15');
  const accept = (i, loads) =>
    Tracker.editSet(slot, rows, i, 'w', String(loads[i]), undefined, false, loads);
  const loads = [25, 25, 20, 20];
  accept(0, loads);
  assert.equal(rows[1].weightSource, 'first');
  assert.equal(rows[2], undefined);
  assert.equal(rows[3].w, '15');
  accept(2, loads);
  assert.deepEqual(
    Array.from(rows, (r) => r.w),
    ['25', '25', '20', '15']
  );
  assert.ok(rows.every((r) => !r.done && !r.r && !r.ink));
  Tracker.editSet(slot, rows, 0, 'w', '30');
  assert.deepEqual(
    Array.from(rows, (r) => r.w),
    ['30', '30', '20', '15']
  );
});
