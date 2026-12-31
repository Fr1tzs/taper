// Run node --test work/taper/tests/progression.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const finishRotation = require('./support/advance.js');
const { Program, Tracker } = require('./support/load.js')();
const { getSession } = Program;
const { fresh, emptyLog, reconcile, previous, progression } = Tracker;
const row = (w, r) => ({ w: String(w), r: String(r), done: true });
const top = (slot, w) => Array.from({ length: slot.sets }, () => row(w, slot.max));
const bench = getSession(1, 0).slots[0];
function expectKind(kind, slot, prev, current, nextSets) {
  const result = progression(slot, prev, current, nextSets);
  assert.equal(result.kind, kind);
  assert.equal(typeof result.text, 'string');
  if (kind !== 'none') assert.ok(result.text.trim(), 'missing guidance for ' + kind);
}

test('previous uses only earlier sessions and fills gaps up to the prior prescribed set count', () => {
  const view = fresh();
  view.week = 4;
  view.day = 3;
  assert.deepEqual(structuredClone(previous(view, 0)), []);
  view.carry[0] = [row(12, 8), row(12, 9)];
  view.logs['4-3'] = { ...emptyLog(), entries: { 0: [row(40, 8)] } };
  view.logs['8-3'] = { ...emptyLog(), entries: { 0: [row(45, 8)] } };
  assert.deepEqual(structuredClone(previous(view, 0)), structuredClone(view.carry[0]));
  view.logs['4-0'] = { ...emptyLog(), entries: { 0: [null, row(27.5, 10)] } };
  view.logs['3-3'] = { ...emptyLog(), entries: { 0: [row(20, 9)] } };
  const before = structuredClone(view);
  assert.deepEqual(structuredClone(previous(view, 0)), [null, row(27.5, 10), null]);
  assert.deepEqual(structuredClone(view), before);
  assert.deepEqual(structuredClone(previous(view, 1)), []);
});

test('previous separates swaps even when both retained rows for the same workout', () => {
  const view = fresh();
  view.week = 2;
  view.day = 4;
  const original = (view.logs['1-4'] = emptyLog());
  original.entries[5] = [row(20, 12), row(20, 11)];
  original.entries[16] = [row(35, 8)];
  const swapped = (view.logs['2-1'] = emptyLog());
  swapped.chosen[5] = 16;
  swapped.entries[5] = [row(45, 11)];
  swapped.entries[16] = [null, row(17.5, 9)];
  assert.deepEqual(structuredClone(previous(view, 5)), [row(20, 12), row(20, 11)]);
  assert.deepEqual(structuredClone(previous(view, 16)), [null, row(17.5, 9)]);
  const next = finishRotation(Tracker, view, 'first-cycle');
  assert.deepEqual(structuredClone(previous(next, 5)), [row(20, 12), row(20, 11)]);
  assert.deepEqual(structuredClone(previous(next, 16)), [null, row(17.5, 9)]);
});

test('a new cycle preserves all four prior set positions without carrying ink or unfinished sets', () => {
  const state = fresh();
  const last = (state.logs['8-3'] = emptyLog());
  last.entries[1] = [
    { ...row('7.5', 20), ink: { w: [[1, 2]] } },
    { w: '7.5', r: '', done: false },
    row('7.5', 19),
  ];
  const expected = [row('7.5', 20), null, row('7.5', 19), null];
  const next = finishRotation(Tracker, state, 'first-cycle');
  assert.deepEqual(structuredClone(previous(next, 1)), expected);
  assert.deepEqual(structuredClone(previous(finishRotation(Tracker, next, 'second-cycle'), 1)), expected);
  next.logs[next.rotation + '-0'] = { ...emptyLog(), entries: { 1: [null, row('8', 15)] } };
  next.day = 3;
  assert.deepEqual(structuredClone(previous(next, 1)), [null, row('8', 15), null, null]);
});

test('increase requires two full visits at or above the target with the same sub-cap load', () => {
  const previousTop = [row('22.5', 12), row('22,50', 13)];
  expectKind('confirm', bench, previousTop, []);
  expectKind('increase', bench, previousTop, top(bench, 22.5));
  expectKind('confirm', bench, previousTop, [null, null]);
  expectKind('confirm', bench, [], top(bench, '47.5'));
  expectKind('hold', bench, [row(20, 12), row(20, 11)], []);
  expectKind('hold', bench, previousTop, [row(25, 11), row(25, 12)]);
  expectKind('mixed', bench, [], [row('22.5', 12), row(25, 12)]);
  expectKind('cap', bench, top(bench, '50.0'), []);
  expectKind('cap', bench, previousTop, [row(50, 12), row(50, 14)]);
  expectKind('hold', bench, [], [row(50, 12), row(50, 10)]);
});

test('incomplete sets never prompt an increase, and a current draft takes precedence over past success', () => {
  const previousTop = top(bench, 20);
  expectKind('build', bench, [], []);
  expectKind('build', bench, [null, row(20, 12)], []);
  expectKind('build', bench, [row(20, 12), null], []);
  expectKind('build', bench, previousTop, [row(20, 12)]);
  expectKind('build', bench, previousTop, [null, row(20, 12)]);
  expectKind('build', bench, previousTop, [{ w: '22.5', r: '', done: false }]);
  expectKind('build', bench, previousTop, [{ w: '', r: '12', done: false }]);
  expectKind('build', bench, previousTop, [row(20, 12), { w: '20', r: '', done: false }]);
});

test('adding prescribed sets takes priority over increasing weight', () => {
  const twoSets = getSession(2, 3).slots[1];
  const threeSets = getSession(3, 0).slots[1];
  const fourSets = getSession(5, 0).slots[1];
  expectKind('volume', threeSets, top(twoSets, 10), []);
  expectKind('volume', fourSets, top(threeSets, 10), []);
  expectKind('volume', twoSets, [], top(twoSets, 10), threeSets.sets);
  expectKind('volume', threeSets, [], top(threeSets, 10), fourSets.sets);
  expectKind('confirm', threeSets, top(threeSets, 10), []);
  expectKind('increase', threeSets, top(threeSets, 10), top(threeSets, 10));
});

test('bodyweight exercises and timed neck holds have no weight recommendation', () => {
  const pushups = getSession(1, 0).slots[2];
  const dips = pushups.alternatives[0];
  const neck = getSession(1, 2).slots[3];
  const [walkout, crunch] = getSession(3, 6, { entries: { 11: [] } }).slots.slice(1);
  for (const slot of [pushups, dips, neck, walkout, crunch]) {
    expectKind('none', slot, [], []);
    expectKind('none', slot, [], top(slot, ''));
    expectKind('none', slot, top(slot, ''), [], slot.sets + 1);
  }
});

test('editing recorded sets recalculates the recommendation without rewriting past results', () => {
  const plan = getSession(1, 0);
  const previousTop = top(bench, 27.5);
  const original = structuredClone(previousTop);
  const log = emptyLog();
  const rows = (log.entries[0] = top(bench, 27.5));
  function update(kind) {
    reconcile(plan, log, '2026-03-01');
    expectKind(kind, bench, previousTop, rows);
  }
  update('increase');
  rows[1].r = '10';
  update('hold');
  rows[1].r = '';
  update('build');
  rows[1].r = '12';
  rows[1].w = '30';
  update('mixed');
  rows[0].w = '30';
  update('confirm');
  rows[0].w = rows[1].w = '27.5';
  update('increase');
  assert.deepEqual(previousTop, original);
});
