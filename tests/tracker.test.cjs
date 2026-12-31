// Run node --test work/taper/tests/tracker.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Keep the browser scripts together in a VM. Look up Node's timers at call
// time so the debounce tests run against the test runner's virtual clock.
const context = vm.createContext({
  window: {},
  setTimeout: (...args) => setTimeout(...args),
  clearTimeout: id => clearTimeout(id)
});
for (const file of ['program.js', 'calendar.js', 'tracker.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, {filename:file});
}
const {getSession} = context.window.Program;
const {today} = context.window.TrainingCalendar;
const {fresh, emptyLog, activeSlots, weighted, validWeight, validRow, total, done, setCount,
  reconcile, summarize, carryForward, repeat, swipe, recognitionQueue} = context.window.Tracker;
const row = (w,r) => ({w,r,done:false});
const recorded = (w,r) => ({w,r,done:true});
function completeLog(plan) {
  const log = emptyLog();
  for (const slot of plan.slots) {
    log.entries[slot.id] = Array.from({length:slot.sets}, () =>
      row(weighted(slot.id) ? '22.5' : '', String(slot.min)));
  }
  reconcile(plan, log, '2026-02-01');
  return log;
}

test('weights accept positive decimals and commas, with zero allowed for optional loading', () => {
  const bench = {id:0};
  for (const w of ['22.5','22,5','0.01','.5',',5','50']) {
    assert.equal(validRow(bench,row(w,'8')), true, w);
  }
  for (const w of ['', '0','0.001','1.','.',',','5..5','12,5.0','-5','1e2',' 15','NaN']) {
    assert.equal(validWeight(bench,row(w,'8')), false, w);
  }
  assert.equal(validRow({id:15},row('0','8')), true);
  assert.equal(validRow({id:15},row('','8')), false);
  for (const id of [2,3,10,12,13,14,17]) {
    assert.equal(weighted(id),false);
    assert.equal(validRow({id},row('','5')),true);
  }
  for (const r of ['', '0', '000', '-1', '1.5', '1e2', '1000', ' ']) {
    assert.equal(validRow({id:10},row('',r)),false,r);
  }
  assert.equal(validRow(bench,null),false);
  assert.equal(validRow(bench,row('12','999')),true);
});

test('reconciliation auto-completes, preserves the original date during valid edits, and reopens missing sets', () => {
  const plan = getSession(1,0);
  const state = fresh();
  const log = state.logs['1-0'] = completeLog(plan);
  assert.equal(total(plan,log),6);
  assert.equal(done(plan,log),6);
  assert.equal(log.finished,true);
  assert.equal(log.completedOn,'2026-02-01');
  assert.equal(today(state).key,'1-1');
  const first = log.entries[0][0];
  first.w = '27.5';
  reconcile(plan,log,'2026-03-02');
  assert.equal(first.done,true);
  assert.equal(log.completedOn,'2026-02-01');
  first.r = '';
  reconcile(plan,log,'2026-03-03');
  assert.equal(first.done,false);
  assert.equal(log.finished,false);
  assert.ok(!('completedOn' in log));
  assert.equal(done(plan,log),5);
  assert.equal(setCount(plan.slots[0],log),1);
  assert.equal(today(state).key,'1-0');
  first.r = '12';
  reconcile(plan,log,'2026-03-04');
  assert.equal(log.finished,true);
  assert.equal(log.completedOn,'2026-03-04');
  assert.equal(today(state).key,'1-1');
  log.entries[1][1] = null;
  reconcile(plan,log);
  assert.equal(log.finished,false);
  assert.equal(done(plan,log),5);
});

test('a swap counts only the selected movement and preserves the inactive rows for switching back', () => {
  const plan = getSession(1,0);
  const log = completeLog(plan);
  const saved = structuredClone(log.entries[2]);
  log.chosen[2] = 3;
  assert.deepEqual(Array.from(activeSlots(plan,log),slot => slot.id), [0,1,3]);
  log.entries[3] = [row('','8'), row('','')];
  reconcile(plan,log);
  assert.equal(log.finished,false);
  assert.equal(done(plan,log),5);
  assert.equal(total(plan,log),6);
  assert.deepEqual(log.entries[2],saved);
  log.entries[3][1].r = '7';
  reconcile(plan,log);
  assert.equal(log.finished,true);
  assert.equal(done(plan,log),6);
  delete log.chosen[2];
  reconcile(plan,log);
  assert.deepEqual(log.entries[2],saved);
  assert.equal(done(plan,log),6);
  assert.equal(log.entries[3][1].r,'7');
});

test('summaries count optional workouts, partial sets and active alternatives without counting rest check-ins', () => {
  const state = fresh();
  state.logs['1-0'] = completeLog(getSession(1,0));
  state.logs['1-6'] = {...emptyLog(),finished:true};
  reconcile(getSession(1,6),state.logs['1-6']);
  assert.equal(state.logs['1-6'].finished,true);
  state.logs['3-6'] = completeLog(getSession(3,6));
  const partial = state.logs['1-1'] = emptyLog();
  partial.chosen[4] = 14;
  partial.entries[4] = [recorded('12','8')];
  partial.entries[14] = [null,row('','10')];
  reconcile(getSession(1,1),partial);
  const before = structuredClone(state);
  assert.deepEqual({...summarize(state.logs)},{workouts:2,sets:13});
  assert.deepEqual(structuredClone(state),before);
  assert.deepEqual({...summarize({})},{workouts:0,sets:0});
});

test('carry-forward uses latest completed rows per active exercise, ignores ink and drafts, and retains earlier references', () => {
  const state = fresh();
  state.carry = {0:[recorded('5','2')], 7:[recorded('15','9')]};
  // Deliberately insert logs in reverse order. Training order determines the latest rows.
  const later = state.logs['8-3'] = emptyLog();
  later.entries[0] = [row('50','')];
  const recent = state.logs['4-0'] = emptyLog();
  recent.entries[0] = [null,{...recorded('27.5','10'),ink:{w:[[1,2]]}},recorded('25','9')];
  recent.entries[2] = [recorded('','99')];
  recent.entries[3] = [recorded('','8'),row('','0')];
  recent.chosen[2] = 3;
  const earlier = state.logs['1-0'] = emptyLog();
  earlier.entries[0] = [recorded('10','12')];
  earlier.entries[2] = [recorded('','15')];
  const before = structuredClone(state);
  const carry = carryForward(state);
  assert.deepEqual(structuredClone(carry),{
    0:[null,recorded('27.5','10'),recorded('25','9')],
    2:[recorded('','15'),null],3:[recorded('','8'),null],7:[recorded('15','9')]
  });
  assert.notEqual(carry[0][1],recent.entries[0][1]);
  assert.deepEqual(structuredClone(state),before);
});

test('repeat requires a saved archive and starts a clean cycle without modifying the previous one', () => {
  const state = fresh();
  state.week = 8;
  state.day = 5;
  state.active = '8-5';
  state.dates[8] = '2026-02-01';
  state.archives.push({key:'cycle-1',workouts:42,sets:312});
  state.logs['1-0'] = completeLog(getSession(1,0));
  state.logs['1-0'].notes = 'Prior cycle notes';
  const before = structuredClone(state);
  assert.throws(() => repeat(state,''), /archive/i);
  const next = repeat(state,'cycle-2');
  assert.deepEqual(structuredClone(state),before);
  assert.deepEqual(structuredClone(next.archives),[
    {key:'cycle-1',workouts:42,sets:312},{key:'cycle-2',workouts:1,sets:6}
  ]);
  assert.notEqual(next.archives,state.archives);
  assert.deepEqual(structuredClone(next.carry),structuredClone(carryForward(state)));
  assert.deepEqual(structuredClone(next.logs),{});
  assert.deepEqual(structuredClone(next.dates),{});
  assert.equal(next.active,undefined);
  assert.deepEqual([next.week,next.day,today(next).key],[1,0,'1-0']);
  next.carry[0][0].w = '31';
  assert.deepEqual(structuredClone(state),before);
});

test('horizontal swipe thresholds scale with width and reject diagonal or vertical gestures', () => {
  for (const [width,threshold] of [[320,45],[744,74.4],[1000,100],[1133,105],[1600,105]]) {
    assert.equal(swipe(threshold-0.1,0,width),0);
    assert.equal(swipe(threshold,0,width),-1);
    assert.equal(swipe(-threshold,0,width),1);
  }
  assert.equal(swipe(-70,50,500),1);
  assert.equal(swipe(-69,50,500),0);
  assert.equal(swipe(70,-51,500),0);
  assert.equal(swipe(0,200,744),0);
});

test('recognition waits for a quiet field and only reads the latest strokes', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const q = recognitionQueue();
  const reads = [];
  const field = {};
  q.schedule(field,() => reads.push('stale'));
  t.mock.timers.tick(649);
  assert.deepEqual(reads,[]);
  q.schedule(field,() => reads.push('latest'));
  t.mock.timers.tick(649);
  assert.deepEqual(reads,[]);
  t.mock.timers.tick(1);
  assert.deepEqual(reads,['latest']);
  q.flush(field);
  t.mock.timers.tick(2000);
  assert.deepEqual(reads,['latest']);
});

test('recognition cancellation, immediate flush, flushAll and reset isolate fields and remove pending timers', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const q = recognitionQueue(75);
  const reads = [];
  const a = {}, b = {}, c = {};
  q.schedule(a,() => reads.push('cancelled'));
  q.schedule(b,() => reads.push('B'));
  q.schedule(c,() => reads.push('C'));
  q.cancel(a);
  q.flush(a);
  q.flush(b);
  assert.deepEqual(reads,['B']);
  t.mock.timers.tick(75);
  assert.deepEqual(reads,['B','C']);
  q.schedule(a,() => reads.push('A'));
  q.schedule(c,() => reads.push('C2'));
  q.flushAll();
  q.flushAll();
  assert.deepEqual(reads,['B','C','A','C2']);
  q.schedule(a,() => reads.push('discard A'));
  q.schedule(b,() => reads.push('discard B'));
  q.reset();
  t.mock.timers.tick(150);
  q.flushAll();
  assert.deepEqual(reads,['B','C','A','C2']);
});
