(() => {
  'use strict';

  const push = 'Push',
    legs = 'Legs',
    pull = 'Pull & neck',
    light = 'Light legs & abs',
    swaps = 'Variations';
  // IDs follow the video index in the original tracker. Keep them stable across updates.
  const exercises = [
    {
      id: 0,
      name: 'Flat dumbbell bench press',
      video: 'SidmT09GXz8',
      channel: 'Chris Schaum',
      group: push,
      muscles: 'Chest · Triceps',
      equipment: 'Dumbbells + bench',
      cue: 'Set the bench flat and plant your feet. Lower the weights beside your chest, then press straight up.',
    },
    {
      id: 1,
      name: 'Dumbbell lateral raise',
      video: '4p_m96HXMLk',
      channel: 'FITBODY with Julie Lohre',
      group: push,
      muscles: 'Side delts',
      equipment: 'Dumbbells',
      cue: 'Keep a slight bend in your elbows. Lift the weights out to shoulder height without swinging, then lower slowly.',
    },
    {
      id: 2,
      name: 'Push-up',
      video: 'WDIpL0pjun0',
      channel: 'National Academy of Sports Medicine',
      group: push,
      muscles: 'Chest · Triceps',
      equipment: 'Bodyweight',
      cue: 'Brace your torso in a straight line from head to heels. Lower your chest and press the floor away.',
    },
    {
      id: 3,
      name: 'Parallel-bar dip',
      video: 'SAqfMbjFaPo',
      channel: 'Home Workout Studio',
      group: push,
      muscles: 'Chest · Triceps',
      equipment: 'Dip bar',
      cue: 'Bend your elbows and lower only as far as feels comfortable, then press back up. Choose push-ups if six controlled dips feel too hard.',
    },
    {
      id: 4,
      name: 'Dumbbell split squat',
      video: 'Wcmg-3iHwjQ',
      channel: 'OPEX Fitness',
      group: legs,
      muscles: 'Quads · Glutes',
      equipment: 'Dumbbells',
      cue: 'Keep your feet in a fixed split stance and your front heel down. Lower your back knee toward the floor and stand through the front foot.',
    },
    {
      id: 5,
      name: 'Dumbbell Romanian deadlift',
      video: 'QFbZevA7dps',
      channel: 'National Academy of Sports Medicine',
      group: legs,
      muscles: 'Hamstrings · Glutes',
      equipment: 'Dumbbells',
      cue: 'Soften your knees and push your hips back, keeping the weights close to your legs. Stop before your back rounds and drive your hips forward.',
    },
    {
      id: 6,
      name: 'Standing dumbbell calf raise',
      video: 'nw4hCSi8FbY',
      channel: 'MNS Fitness',
      group: legs,
      muscles: 'Calves',
      equipment: 'Dumbbells',
      cue: 'Stand with feet about hip-width apart. Raise both heels, pause at the top and lower slowly.',
    },
    {
      id: 7,
      name: 'One-arm row to hip',
      video: 'W22YYKssrJg',
      channel: 'Flow High Performance',
      group: pull,
      muscles: 'Lats · Biceps',
      equipment: 'Dumbbell + bench',
      cue: 'Brace your free hand on the bench and keep your torso steady. Draw your elbow close to your side toward your hip.',
    },
    {
      id: 8,
      name: 'Elbow-out row to upper ribs',
      video: 'WJrzQMzvCzw',
      channel: 'Optimum Whealth',
      group: pull,
      muscles: 'Upper back · Rear delts',
      equipment: 'Dumbbell + bench',
      cue: 'Brace your free hand on the bench. Let your elbow travel out as you pull toward your upper ribs without twisting your torso.',
    },
    {
      id: 9,
      name: 'Palms-up dumbbell curl',
      video: 'w336bY_Ilf0',
      channel: 'Leap Fitness',
      group: pull,
      muscles: 'Biceps',
      equipment: 'Dumbbells',
      cue: 'Start with your palms facing forward. Curl both weights while keeping your elbows near your sides, then lower with control.',
    },
    {
      id: 10,
      name: 'Side neck hold against palm',
      video: '3Owy1hurobA',
      channel: 'Rehab My Patient',
      group: pull,
      muscles: 'Side of neck',
      equipment: 'Hand resistance',
      cue: 'Sit tall, press gently into your palm above one ear and breathe with your head still. Use hand pressure only and stop for pain, dizziness, tingling or numbness.',
    },
    {
      id: 11,
      name: 'Goblet squat',
      video: 'JxhPHvR88rw',
      channel: 'Red Dot Fitness',
      group: light,
      muscles: 'Quads · Glutes',
      equipment: 'Dumbbell',
      cue: 'Hold one weight close to your chest. Lower between your hips with heels grounded, then push through both feet to stand.',
    },
    {
      id: 12,
      name: 'Hamstring bridge walkout',
      video: 'MVX4zlXudEw',
      channel: 'Catalyst Athletics',
      group: light,
      muscles: 'Hamstrings · Glutes',
      equipment: 'Bodyweight',
      cue: 'Lie on your back with knees bent and lift your hips. Keeping your hips level, walk your heels out and back in small steps for one rep.',
    },
    {
      id: 13,
      name: 'Reverse crunch',
      video: 'XY8KzdDcMFg',
      channel: 'PureGym',
      group: light,
      muscles: 'Abs',
      equipment: 'Bodyweight',
      cue: 'Lie on your back with knees bent. Curl your hips off the floor without swinging your legs and lower slowly.',
    },
    {
      id: 14,
      name: 'Bodyweight split squat',
      video: 'REflwhg0jNs',
      channel: 'Horton Barbell',
      group: swaps,
      muscles: 'Quads · Glutes',
      equipment: 'Bodyweight',
      cue: 'Keep your feet in a split stance and lower your back knee toward the floor. Drive through your front foot to stand and repeat on the other side.',
    },
    {
      id: 15,
      name: 'Bulgarian split squat',
      video: 'hbw7hdyOpq0',
      channel: 'National Academy of Sports Medicine',
      group: swaps,
      muscles: 'Quads · Glutes',
      equipment: 'Bench + optional dumbbells',
      cue: 'Rest your rear foot on a stable bench and balance over the front leg. Lower slowly, then push through the front foot to rise.',
    },
    {
      id: 16,
      name: 'Staggered-stance dumbbell RDL',
      video: 'Th4QdA2BOyg',
      channel: 'Mike Dewar · J2FIT',
      group: swaps,
      muscles: 'Hamstrings · Glutes',
      equipment: 'Dumbbells',
      cue: 'Step one foot slightly back and use its toes for balance. Hinge at the hips with most of your weight over the front leg.',
    },
    {
      id: 17,
      name: 'Single-leg calf raise',
      video: 'IphGZ8OlfYg',
      channel: 'PureGym',
      group: swaps,
      muscles: 'Calves',
      equipment: 'Bodyweight',
      cue: 'Use a stable support for balance. Rise onto the ball of one foot, pause and slowly lower your heel.',
    },
  ];

  function slot(id, sets, min, max, rest, side = '', alternatives = []) {
    return { id, sets, min, max, side, unit: id === 10 ? 'sec' : 'reps', rest, alternatives };
  }

  function getSession(round, day, log) {
    if (!Number.isSafeInteger(round) || round < 1 || !Number.isInteger(day) || day < 0 || day > 6) {
      throw new RangeError('Invalid rotation or workout.');
    }
    // Finished sessions from the previous format keep their original prescription.
    const position = log?.template ?? round;
    const stage = position <= 2 ? 0 : position <= 4 ? 1 : 2;
    const priority = stage + 2;
    const regular = Math.min(priority, 3);
    const hold = stage === 2 ? 8 : 5;
    const phase = ['Learn the lifts', 'Build volume', 'Add reps or weight'][stage];
    const effort = ['3 reps in reserve', '2 reps in reserve', '1–2 reps in reserve'][stage];
    const session = (title, slots) => ({
      title,
      phase,
      effort,
      optional: false,
      slots,
    });

    if (day === 6) {
      // Keep optional exercises accessible on legacy recovery pages with records.
      if (stage === 0 || !Object.keys(log?.entries || {}).length)
        return { ...session('Recovery', []), effort: 'Recovery' };
      return {
        ...session(light, [slot(11, 2, 10, 20, 120), slot(12, 2, 4, 8, 90), slot(13, 2, 10, 20, 60)]),
        effort: '3 reps in reserve',
        optional: true,
      };
    }
    if (day % 3 === 0)
      return session(push, [
        slot(0, regular, 8, 12, 120),
        slot(1, priority, 12, 20, 90),
        slot(2, 2, 8, 20, 120, '', [slot(3, 2, 6, 12, 120)]),
      ]);
    if (day % 3 === 1)
      return session(legs, [
        slot(4, priority, 8, 12, 120, 'leg', [
          slot(14, priority, 8, 12, 120, 'leg'),
          slot(15, priority, 8, 12, 120, 'leg'),
        ]),
        slot(5, regular, 8, 15, 120, '', [slot(16, regular, 8, 15, 120, 'leg')]),
        slot(6, regular, 10, 20, 90, '', [slot(17, regular, 10, 20, 90, 'leg')]),
      ]);
    return session(pull, [
      slot(7, priority, 8, 15, 120, 'arm'),
      slot(8, 2, 10, 15, 120, 'arm'),
      slot(9, 2, 8, 15, 90),
      slot(10, regular, hold, hold, 30, 'side'),
    ]);
  }

  window.Program = { exercises, getSession };
})();
