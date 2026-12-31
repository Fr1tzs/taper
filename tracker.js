(() => {
  'use strict';
  const { getSession } = window.Program;
  const { slots, stamp } = window.TrainingCalendar;
  const carryVersion = 3;
  const historyLimit = 3;
  const pounds = (r) => Number(r.w.replace(',', '.'));
  const limit = 50;
  const weighted = (id) => ![2, 3, 10, 12, 13, 14, 17].includes(id);
  const getSlot = (s, l) => s.alternatives.find((a) => a.id === l?.chosen[s.id]) || s;
  const activeSlots = (p, l) => p.slots.map((s) => getSlot(s, l));
  const setCount = (s, l) => l?.entries[s.id]?.filter((r) => r?.done).length || 0;
  const total = (p, l) => activeSlots(p, l).reduce((sum, s) => sum + s.sets, 0);
  const done = (p, l) => activeSlots(p, l).reduce((sum, s) => sum + setCount(s, l), 0);
  const emptyLog = () => ({
    entries: {},
    chosen: {},
    notes: '',
    reflection: ['', '', ''],
    finished: false,
  });
  const fresh = () => ({
    version: 1,
    week: 1,
    day: 0,
    logs: {},
    dates: {},
    archives: [],
    carry: {},
    trends: {},
    carryVersion,
    equipment: 'elite',
    increment: null,
  });
  function validWeight(s, r) {
    if (!weighted(s.id)) return true;
    if (!r?.w || !/^\d*([.,]\d+)?$/.test(r.w)) return false;
    const lb = pounds(r);
    return Number.isFinite(lb) && lb >= (s.id === 15 ? 0 : 0.01);
  }
  function validRow(s, r) {
    return !!r && /^\d{1,3}$/.test(r.r) && +r.r > 0 && validWeight(s, r);
  }
  const blankRow = () => ({ r: '', w: '', done: false });
  // A later weight is local to its row once edited, explicitly cleared or logged.
  // Delay filling existing reps during typing so "2" cannot lock in before "25".
  function repeatWeight(s, rows, typing = false) {
    if (!weighted(s.id)) return;
    const first = rows[0];
    const weight = validWeight(s, first) && pounds(first) <= limit ? first.w : '';
    for (let i = 1; i < s.sets; i++) {
      const row = rows[i];
      if (row?.done || row?.weightSource === 'manual' || row?.ink?.w?.length) continue;
      if (row?.w && row.weightSource !== 'first') continue;
      if (typing && row?.r) continue;
      if (!weight && !row?.w) continue;
      const target = (rows[i] ??= blankRow());
      target.w = weight;
      if (weight) target.weightSource = 'first';
      else delete target.weightSource;
    }
  }
  function editSet(s, rows, index, field, value, ink, typing = false) {
    const row = (rows[index] ??= blankRow());
    if (ink !== undefined) {
      row.ink ??= {};
      if (ink.length) row.ink[field] = ink;
      else delete row.ink[field];
      if (!Object.keys(row.ink).length) delete row.ink;
    }
    row[field] = value;
    if (field !== 'w') return;
    if (index === 0) repeatWeight(s, rows, typing);
    else row.weightSource = 'manual';
  }
  function reconcile(p, l, day = stamp()) {
    let count = 0,
      expected = 0;
    for (const s of activeSlots(p, l)) {
      expected += s.sets;
      for (const r of l.entries[s.id] || [])
        if (r) {
          r.done = validRow(s, r);
          if (r.done) {
            count++;
            if (r.weightSource === 'first') delete r.weightSource;
          }
        }
    }
    if (!expected) return;
    l.finished = count === expected;
    if (l.finished) l.completedOn ||= day;
    else delete l.completedOn;
  }
  function summarize(logs) {
    let workouts = 0,
      sets = 0;
    for (const { week, day, key } of slots) {
      const l = logs[key];
      if (!l) continue;
      const p = getSession(week, day);
      if (l.finished && p.slots.length) workouts++;
      sets += done(p, l);
    }
    return { workouts, sets };
  }
  // A missing set stays in its original position. Retain the prescribed
  // length so a session with skipped sets cannot imply a weight increase.
  function matchingRows(s, l) {
    const rows = l?.entries[s.id];
    if (!rows?.some((r) => r?.done)) return null;
    return Array.from({ length: s.sets }, (_, j) => {
      const r = rows[j];
      return r?.done && validRow(s, r) ? { w: r.w, r: r.r, done: true } : null;
    });
  }
  const performance = (rows, l) => ({ rows, date: l.completedOn || l.workedOn || null });
  // Search earlier scheduled workouts, never a later workout the user previewed.
  function recent(view, id) {
    const results = [];
    const before = (view.week - 1) * 7 + view.day;
    for (let i = before - 1; i >= 0 && results.length < historyLimit; i--) {
      const { week, day, key } = slots[i],
        l = view.logs[key];
      if (!l?.entries[id]) continue;
      const s = activeSlots(getSession(week, day), l).find((item) => item.id === id);
      const rows = s && matchingRows(s, l);
      if (rows) results.push(performance(rows, l));
    }
    const older = view.trends?.[id] || (view.carry?.[id] ? [performance(view.carry[id], {})] : []);
    return results.concat(older).slice(0, historyLimit);
  }
  function previous(view, id) {
    return recent(view, id)[0]?.rows || [];
  }
  function nextSetCount(view, s) {
    const start = (view.week - 1) * 7 + view.day;
    for (let i = start + 1; i < slots.length; i++) {
      const { week, day } = slots[i];
      const match = getSession(week, day)
        .slots.flatMap((x) => [x, ...x.alternatives])
        .find((x) => x.id === s.id);
      if (match) return match.sets;
    }
    return s.sets;
  }
  // Only keep numeric history for three exposures per exercise in the active log.
  // Full notes and handwriting stay in the original cycle archive.
  function historyAfter(view) {
    const trends = { ...view.trends };
    for (const [id, rows] of Object.entries(view.carry || {})) {
      trends[id] ??= [performance(rows, {})];
    }
    for (const { week, day, key } of slots) {
      const l = view.logs[key];
      if (!l) continue;
      for (const s of activeSlots(getSession(week, day), l)) {
        const rows = matchingRows(s, l);
        if (rows) trends[s.id] = [performance(rows, l), ...(trends[s.id] || [])].slice(0, historyLimit);
      }
    }
    const carry = Object.fromEntries(Object.entries(trends).map(([id, list]) => [id, list[0].rows]));
    return { carry, trends, carryVersion };
  }
  const carryForward = (view) => historyAfter(view).carry;
  function repeat(state, archiveKey) {
    if (!archiveKey) throw Error('Archive must be saved first.');
    const next = fresh();
    next.archives = [...state.archives, { key: archiveKey, ...summarize(state.logs) }];
    Object.assign(next, historyAfter(state));
    next.equipment = state.equipment ?? next.equipment;
    next.increment = state.increment ?? null;
    return next;
  }
  function swipe(dx, dy, width) {
    if (Math.abs(dx) < Math.max(45, Math.min(105, width * 0.1)) || Math.abs(dx) < Math.abs(dy) * 1.4)
      return 0;
    return dx < 0 ? 1 : -1;
  }
  function recognitionQueue(delay = 650) {
    const waiting = new Map();
    function cancel(field) {
      clearTimeout(waiting.get(field)?.timer);
      waiting.delete(field);
    }
    function flush(field) {
      const job = waiting.get(field);
      if (job) {
        cancel(field);
        job.read();
      }
    }
    function schedule(field, read) {
      cancel(field);
      waiting.set(field, { read, timer: setTimeout(() => flush(field), delay) });
    }
    return {
      schedule,
      cancel,
      flush,
      get pending() {
        return waiting.size > 0;
      },
      flushAll() {
        for (const f of [...waiting.keys()]) flush(f);
      },
      reset() {
        for (const f of [...waiting.keys()]) cancel(f);
      },
    };
  }
  window.Tracker = {
    weighted,
    getSlot,
    activeSlots,
    setCount,
    total,
    done,
    validWeight,
    validRow,
    emptyLog,
    fresh,
    reconcile,
    summarize,
    carryForward,
    repeat,
    swipe,
    recognitionQueue,
    previous,
    nextSetCount,
    recent,
    historyAfter,
    pounds,
    limit,
    editSet,
    repeatWeight,
    carryVersion,
    historyLimit,
  };
})();
