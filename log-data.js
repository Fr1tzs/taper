(() => {
  'use strict';
  const { getSession, exercises: moves } = window.Program;
  const { Tracker } = window;
  const { validRow, fresh } = Tracker;
  const cal = window.TrainingCalendar;
  function validate(v) {
    const ok = (cond) => {
      if (!cond) throw Error('Invalid Taper backup');
    };
    const obj = (o) => o && typeof o === 'object' && !Array.isArray(o);
    const time = (n) => Number.isFinite(n) && n >= 0 && n < 9e15;
    ok(obj(v) && v.version === 1 && obj(v.logs) && obj(v.dates));
    getSession(v.week, v.day);
    v.archives ??= [];
    v.carry ??= {};
    v.trends ??= {};
    // Earlier releases knew only a fixed step. The user's Elite EXP has
    // gaps in that sequence. Keep existing entries and any custom step intact.
    v.equipment ??= 'elite';
    ok(v.equipment === 'elite' || v.equipment === 'custom');
    v.increment ??= null;
    ok(v.increment === null || Tracker.validIncrement(v.increment));
    ok(
      Array.isArray(v.archives) &&
        v.archives.every(
          (item) =>
            obj(item) &&
            typeof item.key === 'string' &&
            item.key.length <= 80 &&
            [item.workouts, item.sets].every((n) => Number.isSafeInteger(n) && n >= 0)
        )
    );
    const validReference = (id, rows) =>
      Object.hasOwn(moves, id) &&
      moves[id].id === +id &&
      Array.isArray(rows) &&
      rows.length <= 4 &&
      rows.every(
        (r) =>
          r === null ||
          (obj(r) &&
            typeof r.w === 'string' &&
            r.w.length <= 8 &&
            typeof r.r === 'string' &&
            validRow({ id: +id }, r))
      );
    ok(obj(v.carry) && Object.entries(v.carry).every(([id, rows]) => validReference(id, rows)));
    ok(
      obj(v.trends) &&
        Object.entries(v.trends).every(
          ([id, list]) =>
            Array.isArray(list) &&
            list.length > 0 &&
            list.length <= Tracker.historyLimit &&
            list.every(
              (item) =>
                obj(item) &&
                (item.date === null || cal.validDate(item.date)) &&
                validReference(id, item.rows)
            )
        )
    );
    delete v.restDate;
    delete v.previewFinal;
    if (v.anchor !== undefined) ok(cal.validDate(v.anchor));

    for (const field of ['active', 'lastFinished'])
      if (v[field] !== undefined) ok(typeof v[field] === 'string' && /^[1-8]-[0-6]$/.test(v[field]));
    delete v.auto;
    delete v.rest;
    for (const [w, date] of Object.entries(v.dates))
      ok(/^[1-8]$/.test(w) && typeof date === 'string' && (!date || /^\d{4}-\d{2}-\d{2}$/.test(date)));
    for (const [k, l] of Object.entries(v.logs)) {
      ok(
        /^[1-8]-[0-6]$/.test(k) &&
          obj(l) &&
          obj(l.entries) &&
          obj(l.chosen) &&
          typeof l.notes === 'string' &&
          l.notes.length <= 4000
      );
      ok(
        Array.isArray(l.reflection) &&
          l.reflection.length === 3 &&
          l.reflection.every((t) => typeof t === 'string' && t.length <= 4000)
      );
      ok(typeof l.finished === 'boolean' || time(l.finished));
      delete l.started;
      delete l.elapsed;
      if (l.completedOn !== undefined) ok(cal.validDate(l.completedOn));
      if (l.workedOn !== undefined) ok(cal.validDate(l.workedOn));
      if (
        !l.completedOn &&
        typeof l.finished === 'number' &&
        l.finished > 1e11 &&
        l.finished < 253402214400000
      )
        l.completedOn = cal.stamp(new Date(l.finished));
      if (l.noteInk !== undefined) ok(window.Ink.valid(l.noteInk, true));
      const p = getSession(...k.split('-').map(Number));
      for (const [sid, n] of Object.entries(l.chosen))
        ok(p.slots.some((s) => String(s.id) === sid && [s, ...s.alternatives].some((a) => a.id === n)));
      for (const [id, rows] of Object.entries(l.entries)) {
        const s = p.slots.flatMap((x) => [x, ...x.alternatives]).find((x) => String(x.id) === id);
        ok(s && Array.isArray(rows) && rows.length <= s.sets);
        for (const r of rows)
          if (r !== null) {
            ok(
              obj(r) &&
                typeof r.done === 'boolean' &&
                [r.w, r.r].every((x) => typeof x === 'string' && x.length <= 8 && /^[\d.,]*$/.test(x))
            );
            if (r.weightSource !== undefined) ok(['first', 'manual'].includes(r.weightSource));
            if (r.ink !== undefined)
              ok(
                obj(r.ink) &&
                  Object.entries(r.ink).every(([f, a]) => ['w', 'r'].includes(f) && window.Ink.valid(a))
              );
            if (r.done) ok(validRow(s, r));
          }
      }
      // A legacy “finish” button could leave a fully recorded session open.
      // Preserve explicit partial finishes and never infer a historical date.
      if (!l.finished && p.slots.length && Tracker.done(p, l) === Tracker.total(p, l)) l.finished = true;
    }
    return v;
  }

  function validateCycle(record, index) {
    if (record?.cycle !== index + 1) throw Error('Wrong cycle');
    validate({ ...fresh(), logs: record.logs, carry: record.carry || {} });
    return record;
  }

  function foldCycle(history, record) {
    return Tracker.historyAfter({ ...history, logs: record.logs });
  }
  function parseBackup(backup) {
    const wrapped = backup.format === 'taper-cycles-v1';
    const active = validate(wrapped ? backup.active : backup);
    const cycles = wrapped ? backup.cycles : [];
    if (!Array.isArray(cycles) || active.archives.length !== cycles.length) throw Error('Missing cycles');
    cycles.forEach(validateCycle);
    if (cycles.length) Object.assign(active, cycles.reduce(foldCycle, {}));
    active.carryVersion = Tracker.carryVersion;
    return { active, cycles };
  }
  window.LogData = { validate, validateCycle, foldCycle, parseBackup };
})();
