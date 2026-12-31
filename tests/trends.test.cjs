// Run node --test work/taper/tests/trends.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const finishRotation = require('./support/advance.js');
const { Program, Tracker } = require('./support/load.js')();
const { getSession } = Program;
const { fresh, emptyLog, recent, previous, progression } = Tracker;
const bench = getSession(1, 0).slots[0];
const today = '2026-03-12';
const row = (w, r) => ({ w: String(w), r: String(r), done: true });
const reps = (a, b, w = 20) => [row(w, a), row(w, b)];
const session = (date, rows) => ({ date, rows });
const prior = (newest, middle, oldest) => [
  session('2026-03-09', newest),
  session('2026-03-05', middle),
  session('2026-03-02', oldest),
];
function advise(
  sessions,
  current = [],
  { slot = bench, increment = 2.5, nextSets = slot.sets, date = today } = {}
) {
  const original = structuredClone({ sessions, current });
  const result = progression(slot, sessions[0]?.rows || [], current, nextSets, {
    sessions,
    increment,
    today: date,
  });
  assert.deepEqual(
    structuredClone({ sessions, current }),
    original,
    'guidance must not rewrite entries or history'
  );
  assert.equal(typeof result.kind, 'string');
  assert.ok(typeof result.text === 'string' && result.text.trim(), 'guidance missing for ' + result.kind);
  return result;
}
function record(view, key, date, rows, id = 0) {
  const log = (view.logs[key] = emptyLog());
  Object.assign(log, { workedOn: date, completedOn: date, finished: true });
  log.entries[id] = rows;
  return log;
}
function noTrend(result) {
  assert.ok(
    !['rising', 'plateau', 'decline'].includes(result.kind),
    'unreliable comparison: ' + result.kind
  );
}

test('recent selects the last three earlier matching lifts, newest first, without modifying logs', () => {
  const view = fresh();
  Object.assign(view, { week: 3, day: 3 });
  // Insert out of order, including the current draft, future rows and a fourth older visit.
  record(view, '4-0', '2026-03-16', [...reps(10, 10, 45), row(45, 10)]);
  record(view, '2-3', '2026-03-05', [null, row(20, 10)]);
  record(view, '3-3', today, [...reps(10, 9, 35), row(35, 9)]);
  record(view, '1-3', '2026-02-26', reps(9, 8));
  record(view, '2-0', '2026-03-02', reps(10, 9));
  record(view, '3-0', '2026-03-09', [{ ...row(20, 11), ink: { w: [[4, 2]] } }, row(20, 10), row(20, 9)]);
  const before = structuredClone(view);
  const expected = prior([...reps(11, 10), row(20, 9)], [null, row(20, 10)], reps(10, 9));
  const actual = structuredClone(recent(view, 0));
  assert.deepEqual(
    actual.map(({ date, rows }) => ({ date, rows })),
    expected
  );
  assert.deepEqual(structuredClone(previous(view, 0)), expected[0].rows);
  assert.deepEqual(structuredClone(recent(view, 1)), []);
  assert.deepEqual(structuredClone(view), before);
});

test('recent ignores inactive exercise alternatives and unfinished-only drafts', () => {
  const view = fresh();
  Object.assign(view, { week: 2, day: 4 });
  record(view, '1-1', '2026-02-24', reps(9, 9), 5);
  const swapped = record(view, '1-4', '2026-02-27', reps(12, 12, 40), 5);
  swapped.chosen[5] = 16;
  swapped.entries[16] = reps(10, 10, 15);
  const draft = (view.logs['2-1'] = emptyLog());
  draft.entries[5] = [{ w: '25', r: '', done: false }];
  assert.deepEqual(
    structuredClone(recent(view, 5)).map((s) => s.rows),
    [reps(9, 9)]
  );
  assert.deepEqual(
    structuredClone(recent(view, 16)).map((s) => s.rows),
    [reps(10, 10, 15)]
  );
});

test('trend compares rep totals across three same-load visits below the ceiling', () => {
  // Some individual sets move the other way. The totals determine the trend.
  assert.equal(advise(prior(reps(10, 11), reps(11, 9), reps(9, 10))).kind, 'rising');
  assert.equal(advise(prior(reps(10, 10), reps(11, 9), reps(9, 11))).kind, 'plateau');
  assert.equal(advise(prior(reps(9, 10), reps(11, 9), reps(10, 11))).kind, 'decline');
  noTrend(advise(prior(reps(10, 10), reps(11, 10), reps(10, 9))));
  noTrend(advise(prior(reps(10, 10), reps(10, 10), reps(10, 9))));
  noTrend(advise(prior(reps(11, 10), reps(10, 10), reps(10, 9)).slice(0, 2)));
});

test('completed current work joins the comparison once, while a draft cannot inherit a trend', () => {
  const visits = prior(reps(10, 10), reps(10, 9), reps(11, 10));
  assert.equal(advise(visits, reps(11, 10)).kind, 'rising');
  const stillBuilding = advise(visits, reps(12, 12));
  assert.equal(stillBuilding.kind, 'rising');
  assert.match(stillBuilding.text, /13 reps/);
  assert.equal(advise([session('2026-03-09', reps(13, 13))], reps(13, 13)).kind, 'trial');
  const improving = prior(reps(11, 10), reps(10, 10), reps(10, 9));
  for (const current of [
    [row(20, 10)],
    [null, row(20, 12)],
    [row(20, 10), { w: '20', r: '', done: false }],
  ]) {
    assert.equal(advise(improving, current).kind, 'build');
  }
  assert.equal(advise(prior([null, row(20, 11)], reps(10, 10), reps(10, 9))).kind, 'build');
});

test('missing sets, mixed loads, changed prescriptions or interrupted training invalidate a comparison', () => {
  for (const middle of [
    [row(20, 10), null],
    [row(20, 10), { w: '20', r: '10', done: false }],
    reps(10, 10, 22.5),
    [row(20, 10), row(22.5, 10)],
    [row(20, 8), row(20, 8), row(20, 8)],
  ]) {
    noTrend(advise(prior(reps(11, 10), middle, reps(10, 9))));
  }
  // An earlier two-set visit followed by three-set visits can appear to improve by volume alone.
  const threeSets = getSession(3, 0).slots[0];
  const changed = prior([...reps(9, 9), row(20, 9)], [...reps(9, 9), row(20, 8)], reps(11, 11));
  noTrend(advise(changed, [], { slot: threeSets }));
  const interrupted = prior(reps(11, 10), reps(10, 10), reps(10, 9));
  interrupted[2].date = '2026-02-12';
  noTrend(advise(interrupted));
  assert.equal(advise([session('2026-03-09', [row(20, 12), row(22.5, 12)])]).kind, 'mixed');
});

test('opening after a two-week break prioritizes returning over an automatic increase', () => {
  const visits = [session('2026-02-26', reps(12, 12, 25)), session('2026-02-22', reps(12, 12, 25))];
  assert.equal(advise(visits, [], { date: '2026-03-11' }).kind, 'increase'); // 13 days
  assert.equal(advise(visits).kind, 'return'); // 14 days
  assert.equal(advise(visits, [], { date: '2026-04-01' }).kind, 'return');
  assert.notEqual(advise(visits, reps(11, 10)).kind, 'return');
});

test('configured per-dumbbell step is applied only when the resulting load fits the 50 lb limit', () => {
  const atTop = (w) => [session('2026-03-09', reps(13, 13, w)), session('2026-03-05', reps(13, 13, w))];
  const next = advise(atTop(20));
  assert.equal(next.kind, 'trial');
  assert.match(next.text, /\b22[.,]5\b/);
  const exact = advise(atTop(47.5));
  assert.equal(exact.kind, 'increase');
  assert.match(exact.text, /\b50\b/);
  assert.equal(advise(atTop(49)).kind, 'cap');
  assert.equal(advise(atTop(47.5), [], { increment: 5 }).kind, 'cap');
  assert.equal(advise(atTop(50)).kind, 'cap');
});

test('an additional prescribed set takes priority over increasing load', () => {
  const twoSets = getSession(2, 3).slots[0];
  const threeSets = getSession(3, 0).slots[0];
  const visits = [session('2026-03-09', reps(12, 12))];
  assert.equal(advise(visits, [], { slot: threeSets }).kind, 'volume');
  assert.equal(advise([], reps(12, 12), { slot: twoSets, nextSets: threeSets.sets }).kind, 'volume');
});

test('advancing keeps the increment and sparse reference positions across cycles without changing past rows', () => {
  const view = fresh();
  view.increment = 2.5;
  record(view, '8-3', '2026-03-09', [null, { ...row(25, 10), ink: { r: [[2, 4]] } }, row(25, 9)]);
  const before = structuredClone(view);
  const next = finishRotation(Tracker, view, 'cycle-one');
  const expected = [null, row(25, 10), row(25, 9)];
  assert.equal(next.increment, 2.5);
  assert.deepEqual(structuredClone(previous(next, 0)), expected);
  assert.deepEqual(structuredClone(view), before);
  const nextBefore = structuredClone(next);
  const again = finishRotation(Tracker, next, 'cycle-two');
  assert.equal(again.increment, 2.5);
  assert.deepEqual(structuredClone(previous(again, 0)), expected);
  assert.deepEqual(structuredClone(next), nextBefore);
});

test('mid-exercise cue targets one extra rep only at the previous comparable weight', () => {
  const visits = [session('2026-03-09', reps(12, 10))];
  const draft = [row(20, 12), { w: '20', r: '', done: false, weightSource: 'first' }];
  const cue = advise(visits, draft);
  assert.equal(cue.kind, 'build');
  assert.match(cue.text, /Set 2.*10 reps.*20 lb.*11/);
  assert.doesNotMatch(advise(visits, draft, { date: '2026-04-01' }).text, /Aim for 11/);
  draft[1].w = '22.5';
  assert.doesNotMatch(advise(visits, draft).text, /Aim for 11/);
});
test('a configured step can reach the exact limit without rounding above it', () => {
  const at = (weight) => advise([session('2026-03-10', reps(12, 12, weight))], [], { increment: 0.1 });
  assert.match(at(49.9).text, /50 lb/);
  assert.equal(at(49.91).kind, 'cap');
  assert.match(at(50).text, /pause/);
  assert.match(at(50.1).text, /Check the weight/);
});
test('unset increments give no invented weight and swaps get relevant suggestions at the cap', () => {
  const rows = reps(12, 12);
  assert.match(advise([session('2026-03-10', rows)], [], { increment: null }).text, /small step/);
  const legs = getSession(1, 1);
  assert.match(advise([], reps(15, 15, 50), { slot: legs.slots[1] }).text, /staggered-stance/);
  assert.match(advise([], reps(20, 20, 50), { slot: legs.slots[2] }).text, /single-leg calf raise/);
});
test('correcting a finished session later preserves the original session date for break detection', () => {
  const state = fresh();
  state.day = 3;
  record(state, '1-0', '2026-01-01', reps(12, 12)).workedOn = today;
  assert.equal(advise(recent(state, 0)).kind, 'return');
});
