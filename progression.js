(() => {
  'use strict';
  const { weighted, validRow, validWeight, pounds, limit } = window.Tracker;
  const { validDate, stamp } = window.TrainingCalendar;
  // PowerBlock Elite EXP Stage 1. The handle and each rail accept zero,
  // one or two micro weights. A flat +2.5 would invent four settings.
  // https://powerblock.com/pages/elite-exp-weight-range-guide/
  const eliteLoads = Object.freeze([5, 7.5, 10, 15, 17.5, 20, 25, 27.5, 30, 35, 37.5, 40, 45, 47.5, 50]);
  const minimum = eliteLoads[0];
  function checkEquipment(s, sets, started) {
    const row = sets.find(
      (r) =>
        r?.w && validWeight(s, r) && !(s.id === 15 && pounds(r) === 0) && !eliteLoads.includes(pounds(r))
    );
    if (!row) return null;
    const lb = pounds(row);
    const upper = eliteLoads.findIndex((weight) => weight > lb);
    const available =
      upper > 0 ? eliteLoads[upper - 1] + ' or ' + eliteLoads[upper] + ' lb' : '5 lb minimum';
    const prefix = started ? 'Check ' + lb + ' lb.' : 'Last entry was ' + lb + ' lb.';
    return result('check', prefix + ' Elite EXP settings · ' + available + ' per dumbbell.');
  }
  const breakDays = 14;
  const result = (kind, text) => ({ kind, text });
  const validIncrement = (step) =>
    Number.isFinite(step) && step >= 0.01 && step <= 10 && Number(step.toFixed(2)) === step;
  const harder = {
    0: 'pause briefly at the bottom of each press',
    1: 'pause at the top without swinging',
    4: 'try the Bulgarian split squat with a lighter load',
    5: 'try the staggered-stance RDL with a lighter load',
    6: 'try the single-leg calf raise with support',
    7: 'pause as the weight reaches your hip',
    8: 'pause as your elbow reaches the top',
    9: 'lower slowly without swinging',
    11: 'pause at the bottom of each squat',
    15: 'pause at the bottom of each split squat',
    16: 'slow the lowering phase of each rep',
  };
  function gap(newer, older) {
    if (!validDate(newer) || !validDate(older)) return null;
    return (Date.parse(newer + 'T00:00:00Z') - Date.parse(older + 'T00:00:00Z')) / 86400000;
  }
  // Compare only adjacent, complete performances. A missing row, changed
  // weight, changed prescription or long gap breaks the sequence.
  function trend(s, sessions, weight, count) {
    if (sessions.length < 3) return null;
    const totals = [];
    for (const { rows, date } of sessions.slice(0, 3)) {
      const elapsed = totals.length ? gap(sessions[totals.length - 1].date, date) : null;
      if (elapsed !== null && (elapsed < 0 || elapsed >= breakDays)) return null;
      if (
        rows.length !== count ||
        Array.from(rows).some((r) => !r?.done || !validRow(s, r) || pounds(r) !== weight)
      )
        return null;
      totals.push(rows.reduce((total, r) => total + Number(r.r), 0));
    }
    const [last, middle, first] = totals;
    const kind =
      last > middle && middle > first
        ? 'rising'
        : last < middle && middle < first
          ? 'decline'
          : last === middle && middle === first
            ? 'plateau'
            : null;
    return kind && { kind, sequence: totals.reverse().join(' → ') };
  }
  const hasInput = (r) => r && (r.w || r.r || r.ink?.w?.length || r.ink?.r?.length);
  // Keep a concrete rep target visible as the user works through the lift.
  // Never turn a partial exercise into a recommendation to increase weight.
  function nextRepGoal(s, sets, previous, sessions, fallback) {
    const index = sets.findIndex((row) => !row?.done);
    const current = sets[index];
    if (index < 0 || !current?.w || current.r || previous.length !== s.sets) return fallback;
    const weight = pounds(current);
    if (!weight || !Array.from(previous).every((r) => r?.done && validRow(s, r) && pounds(r) === weight))
      return fallback;
    if (sets.some((r) => r?.w && pounds(r) !== weight)) return fallback;
    const target = Number(previous[index].r);
    if (target < s.min || target >= s.max) return fallback;
    const change = trend(s, sessions, weight, s.sets);
    if (change?.kind === 'decline' || change?.kind === 'plateau') return fallback;
    return (
      'Set ' +
      (index + 1) +
      ' · Last time ' +
      target +
      ' reps at ' +
      weight +
      ' lb. Aim for ' +
      (target + 1) +
      ' if form stays clean.'
    );
  }
  function progression(s, prevRows = [], currentRows = [], nextSets = s.sets, options = {}) {
    if (!weighted(s.id) || s.unit === 'sec') return result('none', '');
    const { sessions = [], increment, today = stamp() } = options;
    const elite = options.equipment === 'elite';
    const started = currentRows.some(hasInput);
    const rows = started ? currentRows : prevRows;
    const expected = started ? s.sets : rows.length;
    const sets = Array.from({ length: expected }, (_, i) => rows[i]);
    const when = started ? 'Next time' : 'This time';
    const count = started ? nextSets : s.sets;
    const goal = 'Build to ' + s.max + ' clean reps on every set before adding weight.';
    if (sets.some((r) => r?.w && pounds(r) > limit))
      return result('cap', 'Check the weight. Enter pounds per dumbbell, up to 50 lb.');
    if (elite) {
      const check = checkEquipment(s, sets, started);
      if (check) return check;
    }
    const afterBreak = gap(today, sessions[0]?.date) >= breakDays;
    if (!started && afterBreak) {
      if (elite && sets.some((r) => r?.done && pounds(r) <= minimum))
        return result(
          'return',
          'Two weeks or more since this lift. Ease back in with fewer reps and leave some in reserve.'
        );
      return result(
        'return',
        'Two weeks or more since this lift. Start lighter and leave reps in reserve.'
      );
    }
    if (!sets.length || sets.some((r) => !r?.done || !validRow(s, r))) {
      const prompt = started && !afterBreak ? nextRepGoal(s, sets, prevRows, sessions, goal) : goal;
      return result('build', prompt);
    }
    const weight = pounds(sets[0]);
    if (sets.some((r) => pounds(r) !== weight))
      return result('mixed', 'Weights varied. Try one comfortable weight across all sets first.');
    if (weight === 0) return result('build', 'Keep using bodyweight until all sets feel controlled.');
    const visits = started ? [{ rows: sets, date: options.date || today }, ...sessions] : sessions;
    const change = trend(s, visits, weight, expected);
    const low = sets.some((r) => Number(r.r) < s.min);
    const short = sets.findIndex((r) => Number(r.r) < s.max);
    if (short !== -1 && change?.kind === 'decline') {
      return result(
        'decline',
        change.sequence + ' reps at ' + weight + ' lb. Consider one fewer set while you recover.'
      );
    }
    if (low && elite && weight === minimum)
      return result('hold', '5 lb is the lightest setting. Try fewer clean reps or an easier variation.');
    if (low && elite)
      return result(
        'hold',
        when +
          ' · Try ' +
          eliteLoads[eliteLoads.indexOf(weight) - 1] +
          ' lb each to reach ' +
          s.min +
          ' clean reps.'
      );
    if (low)
      return result('hold', when + ' · Try a lighter weight to reach ' + s.min + ' clean reps per set.');
    if (count > expected)
      return result('volume', when + ' · Keep ' + weight + ' lb while you build to ' + count + ' sets.');
    if (short !== -1) {
      if (change?.kind === 'plateau')
        return result(
          'plateau',
          'Same rep total three times at ' + weight + ' lb. Check rest and form before adding weight.'
        );
      const target =
        short < count
          ? Number(sets[short].r) + 1 + ' reps on set ' + (short + 1)
          : s.max + ' reps per set';
      if (change?.kind === 'rising')
        return result(
          'rising',
          change.sequence + ' reps at ' + weight + ' lb. Stay here and aim for ' + target + '.'
        );
      return result('hold', when + ' · Keep ' + weight + ' lb. Aim for ' + target + '.');
    }
    const next = elite
      ? eliteLoads[eliteLoads.indexOf(weight) + 1]
      : validIncrement(increment)
        ? Number((weight + increment).toFixed(6))
        : null;
    if (weight >= limit || next > limit)
      return result('cap', 'At your weight limit, ' + (harder[s.id] || 'add one controlled rep') + '.');
    if (elite && next - weight === 5)
      return result(
        'increase',
        when +
          ' · ' +
          next +
          ' lb each is a 5 lb jump. Keep ' +
          weight +
          ' lb if you can’t do ' +
          s.min +
          ' clean reps with reserve.'
      );
    const step = next ? next + ' lb each' : 'one small step above ' + weight + ' lb';
    return result(
      'increase',
      when + ' · Try ' + step + ' if form stayed clean and you had reps in reserve.'
    );
  }
  Object.assign(window.Tracker, { progression, validIncrement });
})();
