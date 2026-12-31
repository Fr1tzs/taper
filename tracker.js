(() => {
  'use strict';
  const { getSession } = window.Program;
  const { loggedSlots, hasRecord, today, stamp } = window.TrainingCalendar;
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
    rotation: 1,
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
  function repeatWeight(s, rows, typing = false, suggested) {
    if (!weighted(s.id)) return;
    const first = rows[0];
    const weight = validWeight(s, first) && pounds(first) <= limit ? first.w : '';
    for (let i = 1; i < s.sets; i++) {
      const row = rows[i];
      // A hold accepts this load. Keep other suggested loads available for their own hold.
      if (suggested && suggested[i] !== Number(weight)) continue;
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
  function editSet(s, rows, index, field, value, ink, typing = false, suggested) {
    const row = (rows[index] ??= blankRow());
    if (ink !== undefined) {
      row.ink ??= {};
      if (ink.length) row.ink[field] = ink;
      else delete row.ink[field];
      if (!Object.keys(row.ink).length) delete row.ink;
    }
    row[field] = value;
    if (field !== 'w') return;
    if (index === 0) repeatWeight(s, rows, typing, suggested);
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
    for (const { week, day, key } of loggedSlots(logs)) {
      const l = logs[key];
      if (!l) continue;
      const p = getSession(week, day, l);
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
    for (const { week, day, key } of loggedSlots(view.logs).reverse()) {
      if (results.length === historyLimit) break;
      if (week > view.week || (week === view.week && day >= view.day)) continue;
      const l = view.logs[key];
      if (!l?.entries[id]) continue;
      const s = activeSlots(getSession(week, day, l), l).find((item) => item.id === id);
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
    // Each active movement recurs within one rotation, including F to A.
    for (let distance = 1; distance <= 7; distance++) {
      const index = view.day + distance;
      const week = view.week + Math.floor(index / 7),
        day = index % 7;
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
    for (const { week, day, key } of loggedSlots(view.logs)) {
      const l = view.logs[key];
      if (!l) continue;
      for (const s of activeSlots(getSession(week, day, l), l)) {
        const rows = matchingRows(s, l);
        if (rows) trends[s.id] = [performance(rows, l), ...(trends[s.id] || [])].slice(0, historyLimit);
      }
    }
    const carry = Object.fromEntries(Object.entries(trends).map(([id, list]) => [id, list[0].rows]));
    return { carry, trends, carryVersion };
  }
  const carryForward = (view) => historyAfter(view).carry;
  function rotationRecord(state, date = stamp()) {
    const end = state.rotation;
    if (today(state).day !== 6) throw Error('Finish A–F before continuing.');
    const logs = {};
    for (const { week, key } of loggedSlots(state.logs)) {
      if (week <= end && hasRecord(state.logs[key])) logs[key] = state.logs[key];
    }
    const recovery = end + '-6';
    if (!getSession(end, 6, logs[recovery]).slots.length)
      logs[recovery] = {
        ...(logs[recovery] || emptyLog()),
        finished: true,
        completedOn: logs[recovery]?.completedOn || date,
      };
    return { cycle: state.archives.length + 1, logs, rotation: end, carry: state.carry };
  }
  // A transition only commits after its archive is durable. Older app versions
  // allowed entries in later rotations, so never discard those drafts.
  function advance(state, record, archiveKey) {
    if (!archiveKey || record.cycle !== state.archives.length + 1 || record.rotation !== state.rotation)
      throw Error('Save the current rotation first.');
    const rotation = state.rotation + 1;
    const logs = {};
    for (const { week, key } of loggedSlots(state.logs)) {
      if (week >= rotation) logs[key] = state.logs[key];
    }
    const next = {
      ...fresh(),
      rotation,
      week: rotation,
      logs,
      equipment: state.equipment,
      increment: state.increment,
      archives: [...state.archives, { key: archiveKey, ...summarize(record.logs) }],
      ...historyAfter({ ...state, logs: record.logs }),
    };
    next.day = today(next).day;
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
    rotationRecord,
    advance,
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
