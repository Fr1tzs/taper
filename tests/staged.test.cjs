const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Program, Tracker } = require('./support/load.js')();
const bench = Program.getSession(1, 0).slots[0];
const squat = Program.getSession(5, 1).slots[0]; // Four sets, 8–12 reps.
const rows = (loads, reps = 12) =>
  loads.map((w, i) => ({ w: String(w), r: String(Array.isArray(reps) ? reps[i] : reps), done: true }));
const visit = (rows, date = '2026-06-26') => ({ rows, date });
function advise(slot, current, sessions, settings = {}) {
  const options = { equipment: 'elite', today: '2026-06-30', sessions, ...settings };
  const before = structuredClone({ current, options });
  const result = Tracker.progression(slot, sessions[0]?.rows || [], current, slot.sets, options);
  assert.deepEqual({ current, options }, before, 'a recommendation changed its inputs');
  return result;
}
function noRaise(result) {
  assert.ok(!['increase', 'trial'].includes(result.kind), result.kind);
}

test('a 10% step needs two adjacent complete successes, including a history-only recommendation', () => {
  const good = rows([25, 25]);
  const old = visit(good, '2026-06-20');
  noRaise(advise(bench, good, []));
  noRaise(advise(bench, [], [visit(good)]));
  for (const earlier of [rows([25, 25], [12, 11]), rows([20, 20]), [good[0], null], [...good, good[0]]]) {
    noRaise(advise(bench, good, [visit(earlier), old]));
  }
  noRaise(advise(bench, good, [visit(good, '2026-06-16')]));
  noRaise(advise(bench, [], [visit(good), visit(good, '2026-06-12')]));
  for (const tip of [
    advise(bench, good, [visit(good, '2026-06-17')]),
    advise(bench, [], [visit(good), old]),
  ]) {
    assert.equal(tip.kind, 'increase');
    assert.ok(tip.text.includes('27.5'));
  }
});

test('larger jumps require the extended target twice, then only set one moves up', () => {
  for (const [lb, next, extra] of [
    [40, 45, 1],
    [20, 25, 3],
    [7.5, 10, 5],
    [5, 7.5, 5],
  ]) {
    const goal = bench.max + extra;
    const hit = rows([lb, lb], goal);
    const short = rows([lb, lb], [goal, goal - 1]);
    noRaise(advise(bench, short, [visit(hit)]));
    noRaise(advise(bench, hit, [visit(short)]));
    const tip = advise(bench, hit, [visit(hit)]);
    assert.equal(tip.kind, 'trial', String(lb));
    assert.deepEqual(Array.from(tip.plan), [next, lb]);
  }
});

test('custom decimal increments fall on the correct side of the 10%, 20% and 30% boundaries', () => {
  for (const [step, extra] of [
    [1.01, 0],
    [1.02, 1],
    [2.02, 1],
    [2.03, 3],
    [3.03, 3],
    [3.04, 5],
  ]) {
    const config = { equipment: 'custom', increment: step };
    const hit = rows(['10,1', '10.10'], bench.max + extra);
    const low = rows([10.1, 10.1], bench.max + extra - 1);
    noRaise(advise(bench, low, [visit(low)], config));
    const tip = advise(bench, hit, [visit(hit)], config);
    assert.equal(tip.kind, extra ? 'trial' : 'increase', String(step));
    if (extra) assert.deepEqual(Array.from(tip.plan), [Number((10.1 + step).toFixed(2)), 10.1]);
  }
});

test('four-set progression adds one heavier set per matching pair and ends at all heavy', () => {
  const loads = (n) => Array.from({ length: 4 }, (_, i) => (i < n ? 25 : 20));
  for (let n = 1; n < 4; n++) {
    const hit = rows(loads(n), squat.min);
    const prior = visit(hit, '2026-06-22');
    for (const tip of [advise(squat, hit, [prior]), advise(squat, [], [visit(hit), prior])]) {
      if (n < 3) assert.deepEqual(Array.from(tip.plan), loads(n + 1));
      else {
        assert.equal(tip.kind, 'increase');
        assert.ok(tip.text.includes('25'));
      }
    }
  }
});

test('missed reps, missing rows, changing stages and breaks prevent promotion', () => {
  const hit = rows([25, 20, 20, 20], 8);
  const partial = [hit[0], null, hit[2], hit[3]];
  const misses = [rows([25, 20, 20, 20], [7, 8, 8, 8]), rows([25, 20, 20, 20], [8, 8, 8, 7])];
  for (const tip of [
    advise(squat, hit, [visit(hit, '2026-06-16')]),
    advise(squat, hit, [visit(rows([25, 25, 20, 20], 8))]),
    ...[partial, ...misses].flatMap((bad) => [
      advise(squat, bad, [visit(hit)]),
      advise(squat, hit, [visit(bad), visit(hit, '2026-06-22')]),
    ]),
  ]) {
    assert.notEqual(tip.kind, 'increase');
    if (tip.plan) assert.ok(tip.plan.filter((lb) => lb === 25).length <= 1);
  }
});

test('irregular, nonadjacent or light-first mixes never form a staged plan', () => {
  for (const loads of [
    [20, 25, 25, 25],
    [25, 20, 25, 20],
    [30, 20, 20, 20],
    [27.5, 25, 20, 20],
  ]) {
    const mixed = rows(loads, 16);
    const tip = advise(squat, mixed, [visit(mixed)]);
    noRaise(tip);
    assert.ok(!tip.plan);
  }
});

test('a live set suggests just one extra rep and keeps the other set at its previous target', () => {
  const previous = visit(rows([20, 20], 12));
  const drafts = [
    { w: '20', r: '', done: false },
    { w: '20', r: '', done: false, weightSource: 'first' },
  ];
  const first = advise(bench, drafts, [previous]);
  assert.match(first.text, /Aim for 13/);
  const second = advise(bench, [rows([20], 13)[0], drafts[1]], [previous]);
  assert.match(second.text, /Match 12/);
  assert.equal(second.kind, 'build');
});
test('the optional fill targets only unchanged, blank automatic weights', () => {
  const auto = { w: '25', r: '', done: false, weightSource: 'first' };
  const first = rows([25], 10)[0],
    plan = [25, 20, 20, 20];
  const before = structuredClone(auto);
  for (const protectedRow of [
    { ...auto, r: '8', done: true },
    { ...auto, weightSource: 'manual' },
    { ...auto, w: '' },
    { ...auto, ink: { r: [[1, 2]] } },
    { ...auto, ink: { w: [[3, 4]] } },
    { ...auto, r: '0' },
    { ...auto, w: '30' },
  ]) {
    assert.deepEqual(Array.from(Tracker.plannedChanges([first, auto, protectedRow, auto], plan)), [1, 3]);
  }
  assert.deepEqual(auto, before);
  assert.deepEqual(
    Array.from(Tracker.plannedChanges([first, auto, auto, auto], [25, 25, 20, 20])),
    [2, 3]
  );
  assert.equal(Tracker.plannedChanges([first, auto], [30, 25]).length, 0);
});
test('a missed heavy set offers the lighter load for upcoming inherited sets only', () => {
  const earlier = rows([25, 20, 20, 20], 10);
  const auto = { w: '25', r: '', done: false, weightSource: 'first' };
  const current = [rows([25], 6)[0], auto, auto, auto];
  const tip = advise(squat, current, [visit(earlier), visit(earlier, '2026-06-22')]);
  assert.deepEqual(Array.from(tip.plan), [25, 20, 20, 20]);
  assert.deepEqual(Array.from(Tracker.plannedChanges(current, tip.plan)), [1, 2, 3]);
  assert.equal(advise(squat, rows([25, 20, 20, 20], [6, 10, 10, 10]), [visit(earlier)]).kind, 'hold');
});
test('a change in program volume takes priority over adding a heavier set', () => {
  const earlier = rows([25, 20, 20], 10);
  const tip = advise(squat, [], [visit(earlier), visit(earlier, '2026-06-22')]);
  assert.deepEqual(Array.from(tip.plan), [25, 20, 20, 20]);
  const smaller = advise(bench, [], [visit(earlier), visit(earlier, '2026-06-22')]);
  assert.deepEqual(Array.from(smaller.plan), [25, 20]);
});
