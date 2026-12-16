/* The 258 six on the stand, broken into the parts you take off and put back.
   Shapes are schematic: positions and proportions are approximate, and bolt counts are the draft counts from data/amx/steps.js.
   Same layout as data/bench.js. The front of the engine is toward +x; the manifolds are on the driver side (negative z). */
(function (root) {
  var AUTO = { 'build.transmission': 'tf904' }, MANUAL = { 'build.transmission': 'sr4' };
  var C = { iron: '#3f6b8f', dark: '#3b4048', alu: '#b9bec6', exh: '#8a5a3c', steel: '#8a8f98', black: '#2a2d33', cream: '#d8d4c6' };
  function box(p, s, c, rot) { return { t: 'box', p: p, s: s, c: c, rot: rot }; }
  function cyl(p, r, l, axis, c, r2) { return { t: 'cyl', p: p, r: r, l: l, axis: axis, c: c, r2: r2 }; }
  function tube(from, to, r, c) { return { t: 'tube', from: from, to: to, r: r, c: c }; }
  function row(o, d, n, count) { return { o: o, d: d, n: n, count: count }; }
  var BORES = [24.5, 29.5, 34.5, 39.5, 44.5, 49.5];

  var parts = [
    { id: 'e-cradle', name: 'Engine cradle', system: 'Bench', stock: true, pull: [0, 0, 0],
      about: 'Stands in for the engine stand. A real stand bolts to the back of the block, which is why the flywheel goes on last, with the engine hanging from the hoist.',
      shapes: [box([37, 6, -9], [36, 2, 3], C.dark), box([37, 6, 9], [36, 2, 3], C.dark), box([21, 12, 0], [2, 12, 21], C.dark), box([56.5, 9, 0], [2, 8, 21], C.dark)] },

    { id: 'e-block', name: 'Cylinder block', system: 'Engine', stock: true, pull: [0, 0, 0], steps: ['b1', 'b5', 'b6'],
      about: 'Cast iron, six bores in a row and seven main bearings underneath. Everything else on this bench bolts to it.',
      shapes: [box([37, 24, 0], [30, 12, 9], C.iron), cyl([22, 22, 0], 5.6, 0.6, 'x', C.iron), cyl([30, 21, 5.4], 1.9, 4.2, 'z', C.cream)]
        .concat(BORES.map(function (x) { return cyl([x, 30.05, 0], 1.8, 0.1, 'y', C.black); })),
      bolts: [{ step: 'b6', group: 'maincap', place: [row([24.5, 18.2, -2.4], [0, 0, 4.8], [0, -1, 0], 2)] }] },

    { id: 'e-head', name: 'Cylinder head', system: 'Engine', stock: true, pull: [0, 16, 0], steps: ['b3', 'b5', 'b8', 'b11'],
      about: 'One long iron casting with all twelve valves in it. Fourteen bolts in two rows clamp it to the block through the head gasket. The spark plugs screw into the passenger side.',
      shapes: [box([37, 32.5, 0], [30, 5, 8], C.iron)],
      bolts: [
        { step: 'b8', group: 'head', place: [row([23.5, 35.05, -2.9], [4.5, 0, 0], [0, 1, 0], 7), row([23.5, 35.05, 2.9], [4.5, 0, 0], [0, 1, 0], 7)] },
        { step: 'b11', group: 'plugs', style: 'plug', place: [row([24.5, 32.2, 4.2], [5, 0, 0], [0, 0.3, 0.95], 6)] }
      ] },

    { id: 'e-rockers', name: 'Rocker arms and pushrods', system: 'Engine', stock: true, pull: [0, 12, 0], steps: ['b3', 'b9'],
      about: 'Each cylinder has a pair of rockers held down by one bridge and two bolts. Twelve pushrods run down through the head to the lifters. Every piece goes back where it came from.',
      shapes: BORES.map(function (x) { return box([x, 35.7, 0], [3.4, 1, 5.4], C.steel); })
        .concat(BORES.map(function (x) { return tube([x - 1, 35.4, 2.2], [x - 1, 31, 3.2], 0.25, C.cream); }))
        .concat(BORES.map(function (x) { return tube([x + 1, 35.4, 2.2], [x + 1, 31, 3.2], 0.25, C.cream); })),
      bolts: [{ step: 'b9', group: 'rockers', place: [row([23.6, 36.25, 0], [5, 0, 0], [0, 1, 0], 6), row([25.4, 36.25, 0], [5, 0, 0], [0, 1, 0], 6)] }] },

    { id: 'e-vcover', name: 'Valve cover', system: 'Engine', stock: true, pull: [0, 10, 0], steps: ['b3', 'b9'],
      about: 'A pressed steel lid over the rockers. Small screws round the edge, and a gasket that leaks when they are overdone.',
      shapes: [box([37, 37, 0], [28.6, 3, 7], C.black)],
      bolts: [{ step: 'b9', group: 'vcover', place: [row([24.5, 35.7, -3.7], [8.3, 0, 0], [0, 0.4, -0.9], 4), row([24.5, 35.7, 3.7], [8.3, 0, 0], [0, 0.4, 0.9], 4)] }] },

    { id: 'e-manifold', name: 'Intake and exhaust manifolds', system: 'Engine', stock: true, pull: [0, 0, -14], steps: ['b2', 'b10'],
      about: 'Both on the driver side, intake above and exhaust below, sharing one gasket and one row of fasteners. The carburetor sits on top of the intake.',
      shapes: [box([37, 33.6, -6.6], [22, 2.6, 4.6], C.alu), box([37, 30.2, -6.4], [25, 3.4, 4.2], C.exh), tube([30, 29, -7], [30, 24.5, -9], 1.4, C.exh)]
        .concat(BORES.map(function (x) { return box([x, 32, -5], [2.2, 4.4, 1.6], C.exh); })),
      bolts: [{ step: 'b10', group: 'manifold', place: [row([24.5, 32, -9.05], [2.5, 0, 0], [0, 0, -1], 11)] }] },

    { id: 'e-carb', name: 'Carburetor', system: 'Fuel', stock: true, pull: [0, 12, -10], steps: ['b2', 'b10'],
      about: 'Two barrels, four nuts and a soft base that warps if they are tightened unevenly.',
      shapes: [box([37, 37, -6.8], [5, 4, 4.2], C.alu), cyl([37, 39.6, -6.8], 2.2, 1.2, 'y', C.steel)],
      bolts: [{ step: 'b10', group: 'carb', place: [{ c: [37, 35.1, -6.8], r: 2.9, n: [0, 1, 0], count: 4 }] }] },

    { id: 'e-pump', name: 'Water pump', system: 'Cooling', stock: true, pull: [12, 0, 0], steps: ['b2', 'b11'],
      about: 'Bolted to the front of the block, with the fan on its hub. A weep hole underneath drips when its seal is finished.',
      shapes: [box([53.4, 28.5, 0], [2.6, 6.5, 7], C.alu), cyl([55.6, 28.5, 0], 2, 2, 'x', C.steel)],
      bolts: [{ step: 'b11', group: 'pump', place: [row([54.75, 26.2, -2.8], [0, 0, 5.6], [1, 0, 0], 2), row([54.75, 30.8, -2.8], [0, 0, 5.6], [1, 0, 0], 2)] }] },

    { id: 'e-tstat', name: 'Thermostat housing', system: 'Cooling', stock: true, pull: [6, 10, 0], steps: ['b2', 'b11'],
      about: 'A small cast elbow on the front of the head. The thermostat sits under it, spring toward the engine.',
      shapes: [box([50, 35.8, 0], [3.4, 1.6, 4.6], C.alu), tube([50, 36, 0], [53.5, 38.5, 0], 1.1, C.alu)],
      bolts: [{ step: 'b11', group: 'tstat', place: [row([50, 36.65, -1.7], [0, 0, 3.4], [0, 1, 0], 2)] }] },

    { id: 'e-fpump', name: 'Fuel pump', system: 'Fuel', stock: true, pull: [0, 0, 14], steps: ['b2', 'b11'],
      about: 'Worked by a lobe on the camshaft through an arm that reaches into the block. Two bolts and a gasket.',
      shapes: [box([44, 22, 5.8], [3.4, 4.4, 2.6], C.alu), cyl([44, 19.4, 6.2], 1.5, 1.6, 'y', C.steel)],
      bolts: [{ step: 'b11', group: 'fpump', place: [row([42.6, 23.2, 7.15], [2.8, -2.4, 0], [0, 0, 1], 2)] }] },

    { id: 'e-dist', name: 'Distributor', system: 'Ignition', stock: true, pull: [0, 8, 14], steps: ['b2', 'b11'],
      about: 'Driven off the camshaft, held by one clamp and one bolt. Where it points is the ignition timing.',
      shapes: [cyl([34, 27, 6.2], 1.2, 5, 'y', C.steel), cyl([34, 30.6, 6.2], 2.1, 2.6, 'y', C.black)],
      bolts: [{ step: 'b11', group: 'dist', place: [row([36, 24.6, 5.4], [0, 0, 0], [0, 0.6, 0.8], 1)] }] },

    { id: 'e-damper', name: 'Vibration damper', system: 'Engine', stock: true, pull: [14, 0, 0], steps: ['b4', 'b7'],
      about: 'A heavy ring on rubber on the nose of the crankshaft, with the belt pulley on it. One big bolt, and a puller to get it off.',
      shapes: [cyl([55.4, 20, 0], 3.6, 1.6, 'x', C.dark), cyl([56.4, 20, 0], 2.6, 0.6, 'x', C.steel)],
      bolts: [{ step: 'b7', group: 'damper', place: [row([56.75, 20, 0], [0, 0, 0], [1, 0, 0], 1)] }] },

    { id: 'e-tcover', name: 'Timing cover', system: 'Engine', stock: true, pull: [10, -6, 0], steps: ['b4', 'b7'],
      about: 'Covers the timing chain and carries the front crankshaft seal. It is thin aluminium: easy to crack, easy to strip.',
      shapes: [box([53, 21.5, 0], [1.8, 8.6, 9], C.alu)],
      bolts: [{ step: 'b7', group: 'tcover', place: [row([53.95, 24.9, -3.8], [0, 0, 2.53], [1, 0, 0], 4), row([53.95, 18.1, -3.8], [0, 0, 2.53], [1, 0, 0], 4)] }] },

    { id: 'e-pan', name: 'Oil pan', system: 'Engine', stock: true, pull: [0, -10, 0], steps: ['b1', 'b4', 'b6'],
      about: 'Pressed steel, with a four-piece gasket: two long sides and a seal at each end. The drain plug is in the sump.',
      shapes: [box([37, 16.6, 0], [30, 2.8, 9], C.dark), box([28.5, 13.4, 0], [12, 3.8, 8.4], C.dark)],
      bolts: [
        { step: 'b6', group: 'pan', place: [row([23.5, 17.6, -4.55], [4.5, 0, 0], [0, -0.3, -0.95], 7), row([23.5, 17.6, 4.55], [4.5, 0, 0], [0, -0.3, 0.95], 7)] },
        { step: 'b6', group: 'pan-ends', place: [row([22.4, 15.2, -2.4], [0, 0, 4.8], [-0.2, -1, 0], 2), row([51.6, 15.2, -2.4], [0, 0, 4.8], [0.2, -1, 0], 2)] },
        { step: 'b1', group: 'drain', place: [row([28.5, 11.5, 0], [0, 0, 0], [0, -1, 0], 1)] }
      ] },

    { id: 'e-flex', name: 'Flexplate', system: 'Drivetrain', when: AUTO, installedBy: 'b12', showWhenReady: true, pull: [-12, 0, 0], steps: ['b12'],
      about: 'A thin steel disc on the back of the crankshaft that the torque converter bolts to.',
      shapes: [cyl([21.4, 22, 0], 6.6, 0.5, 'x', C.steel)],
      bolts: [{ step: 'b12', group: 'flex', place: [{ c: [21.15, 22, 0], r: 2.3, n: [-1, 0, 0], count: 6 }] }] },
    { id: 'e-fly', name: 'Flywheel', system: 'Drivetrain', when: MANUAL, installedBy: 'b12m', showWhenReady: true, pull: [-10, 0, 0], steps: ['b12m'],
      about: 'Heavy disc on the back of the crankshaft. Star pattern, then the clutch goes over it.',
      shapes: [cyl([21.2, 22, 0], 6.8, 1, 'x', C.steel)],
      bolts: [{ step: 'b12m', group: 'fly', place: [{ c: [20.7, 22, 0], r: 2.3, n: [-1, 0, 0], count: 6 }] }] },
    { id: 'e-pp', name: 'Clutch cover', system: 'Drivetrain', when: MANUAL, installedBy: 'b12m', showWhenReady: true, afterGroup: { step: 'b12m', group: 'fly' },
      pull: [-16, 0, 0], steps: ['b12m'],
      about: 'Appears once the flywheel bolts are torqued, because it covers them. Brought down a turn at a time, all the way round.',
      shapes: [cyl([19.8, 22, 0], 5.8, 1.6, 'x', C.dark)],
      bolts: [{ step: 'b12m', group: 'pp', place: [{ c: [19, 22, 0], r: 5, n: [-1, 0, 0], count: 6 }] }] }
  ];

  var GROUPS = {
    'b1/drain': { asFound: true, holds: false, kind: 'oil', leak: 'A steady drip from the drain plug, and an oil level that keeps falling.' },
    'b6/maincap': { asFound: true, holds: false, kind: 'mech', leak: 'A deep knock from the back of the engine: the rear main cap is not clamped.' },
    'b6/pan': { asFound: true, kind: 'oil', leak: 'Oil dripping from the pan rail.' },
    'b6/pan-ends': { asFound: true, kind: 'oil', leak: 'Oil dripping from the end of the pan.' },
    'b7/tcover': { asFound: true, kind: 'oil', leak: 'Oil thrown round the front of the engine by the belt: the timing cover is leaking.' },
    'b7/damper': { asFound: true, tight: true, kind: 'mech', leak: 'The front pulley wobbles and rattles: the damper is loose on the crankshaft.' },
    'b8/head': { asFound: true, tight: true, kind: 'coolant', leak: 'White smoke, bubbles in the radiator and coolant going missing: the head is not clamped evenly on its gasket.' },
    'b9/rockers': { asFound: true, kind: 'misfire', leak: 'A loud clatter from under the valve cover and a dead cylinder: a rocker is loose.' },
    'b9/vcover': { asFound: true, kind: 'oil', leak: 'Oil running down the side of the head from under the valve cover.' },
    'b10/manifold': { asFound: true, seized: [0, 10], heatOk: true, kind: 'exhaust', leak: 'A sharp tick that fades as it warms, and an idle that hunts: the manifolds are not sealed to the head.' },
    'b10/carb': { asFound: true, kind: 'air', leak: 'It idles fast and will not settle: air is getting in under the carburetor.' },
    'b11/pump': { asFound: true, kind: 'coolant', leak: 'Coolant running down the front of the block from the water pump.' },
    'b11/tstat': { asFound: true, kind: 'coolant', leak: 'Coolant weeping from the thermostat housing and crusting green on the head.' },
    'b11/fpump': { asFound: true, kind: 'oil', leak: 'Oil weeping down the side of the block from behind the fuel pump.' },
    'b11/dist': { asFound: true, kind: 'misfire', leak: 'The timing wanders and it pings under load: the distributor is turning in its hole.' },
    'b11/plugs': { asFound: true, holds: false, kind: 'misfire', leak: 'Misfire and a chuffing sound from one cylinder: a spark plug is not sealing.' },
    'b12/flex': { leak: 'A knock from the back of the engine that follows engine speed: the flexplate is loose on the crank.' },
    'b12m/fly': { leak: 'A heavy vibration through the whole engine: the flywheel is loose on the crank.' },
    'b12m/pp': { leak: 'Clutch judder: the cover is not clamped evenly.' }
  };
  // What is stacked on what.
  var STACK = { 'e-block': { fixed: true }, 'e-head': { under: ['e-vcover', 'e-rockers'] }, 'e-rockers': { under: ['e-vcover'], needsOn: ['e-head'] }, 'e-vcover': { needsOn: ['e-rockers'] },
    'e-manifold': { needsOn: ['e-head'] }, 'e-carb': { needsOn: ['e-manifold'] }, 'e-tstat': { needsOn: ['e-head'] },
    'e-tcover': { under: ['e-damper'] }, 'e-damper': { needsOn: ['e-tcover'] }, 'e-fly': { under: ['e-pp'] }, 'e-pp': { needsOn: ['e-fly'] } };
  // Where a part goes when it is lifted off: clear of the engine and off the main sight lines.
  var ASIDE = { 'e-head': [-40, -14, 44], 'e-rockers': [-40, -22, -26], 'e-vcover': [-40, -24, -46], 'e-manifold': [0, -18, -40], 'e-carb': [26, -24, -34],
    'e-pump': [34, -14, -34], 'e-tstat': [40, -24, -22], 'e-fpump': [20, -8, 40], 'e-dist': [34, -14, 36], 'e-damper': [36, -6, 30], 'e-tcover': [36, -8, 44], 'e-pan': [0, 0, 44],
    'e-flex': [-14, -10, 40], 'e-fly': [-14, -10, 40], 'e-pp': [-18, -10, -40] };
  // Gaskets: disturbed when the part comes off, and they do not seal twice. cost and minutes are GAME values, not prices.
  var GASKET = {
    'e-head': { name: 'head gasket', cost: 45, minutes: 15, kind: 'coolant', leak: 'White smoke and coolant going missing: the old head gasket is not sealing.' },
    'e-vcover': { name: 'valve cover gasket', cost: 15, minutes: 5, kind: 'oil', leak: 'Oil running down the side of the head from the old valve cover gasket.' },
    'e-manifold': { name: 'manifold gasket', cost: 20, minutes: 10, kind: 'exhaust', leak: 'A sharp tick and a hunting idle: the old manifold gasket is blowing.' },
    'e-carb': { name: 'carburetor base gasket', cost: 5, minutes: 3, kind: 'air', leak: 'A fast idle that will not settle: air past the old carburetor gasket.' },
    'e-pump': { name: 'water pump gasket', cost: 5, minutes: 5, kind: 'coolant', leak: 'Coolant running down the front of the block from behind the water pump.' },
    'e-tstat': { name: 'thermostat housing gasket', cost: 3, minutes: 5, kind: 'coolant', leak: 'Coolant weeping from under the thermostat housing.' },
    'e-fpump': { name: 'fuel pump gasket', cost: 3, minutes: 3, kind: 'oil', leak: 'Oil weeping from behind the fuel pump.' },
    'e-tcover': { name: 'timing cover gasket and seal', cost: 20, minutes: 15, kind: 'oil', leak: 'Oil thrown round the front of the engine from the old timing cover seal.' },
    'e-pan': { name: 'oil pan gasket set', cost: 30, minutes: 20, kind: 'oil', leak: 'Oil weeping all the way round the pan rail.' }
  };
  var ACTIONS = {
    'e-pan': [{ id: 'oilseen', label: 'Look at the drained oil', when: { 'out.b1/drain': true, not: { 'flag.oilseen': true } }, set: { oilseen: true }, minutes: 3,
      text: 'Black and thin, with a smell of fuel. No glitter, no milkiness. This one is worth resealing.' }],
    'e-dist': [{ id: 'mark', label: 'Mark where the rotor points and where the body sits', when: { not: { 'flag.distMarked': true } }, set: { distMarked: true }, minutes: 2,
      text: 'A scratch on the block, a dab of paint on the body, a note of where the rotor points.' }],
    'e-rockers': [{ id: 'keep', label: 'Lay the pushrods and rockers out in order', when: { not: { 'flag.rodsKept': true } }, set: { rodsKept: true }, minutes: 5,
      text: 'Twelve holes in a strip of cardboard, numbered from the front.' }],
    'e-block': [
      { id: 'scrape', label: 'Scrape the gasket faces clean', when: { 'off.e-head': true, 'off.e-pan': true, not: { 'flag.facesClean': true } }, set: { facesClean: true }, minutes: 40,
        text: 'Rags in the bores, tape over the lifters, and an hour with a blade held flat. Bare, clean iron.' },
      { id: 'seal-front', label: 'Fit a new rear main seal, lip toward the front of the engine', when: { 'off.e-pan': true, not: { 'flag.seal': { in: ['front', 'back'] } } }, set: { seal: 'front' }, minutes: 25, cost: 20,
        text: 'Both halves in, lip toward the oil, a smear of oil on the lip and a dab of sealer where the cap meets the block.' },
      { id: 'seal-back', label: 'Fit a new rear main seal, lip toward the flywheel', when: { 'off.e-pan': true, not: { 'flag.seal': { in: ['front', 'back'] } } }, set: { seal: 'back' }, minutes: 25, cost: 20,
        text: 'Both halves in, lip toward the flywheel.', wrong: 'The lip faces the oil it is holding back, and the oil is in front of it. That way round it pumps the oil out.' }
    ]
  };
  var FAULTS = {
    'e-block': [
      { when: { 'flag.seal': 'back' }, text: 'rear main seal fitted backwards', kind: 'oil', step: 'b6', leak: 'Oil pouring from between the engine and the transmission: the rear main seal is in backwards.' },
      { when: { 'wasOff.e-head': true, not: { 'flag.facesClean': true } }, text: 'new head gasket laid on a dirty face', kind: 'coolant', step: 'b8', leak: 'Coolant seeping from the joint between the head and the block: the gasket is sitting on old gasket.' }
    ],
    'e-dist': [
      { when: { 'wasOff.e-dist': true, not: { 'flag.distMarked': true } }, text: 'distributor went back in with nothing to line it up by', kind: 'misfire', step: 'b11', leak: 'It coughs back through the carburetor and will not idle: the distributor is a tooth out.' }
    ],
    'e-rockers': [
      { when: { 'wasOff.e-rockers': true, not: { 'flag.rodsKept': true } }, text: 'pushrods and rockers mixed up', kind: 'misfire', step: 'b9', leak: 'A tapping from under the valve cover that was not there before: the valve gear went back in the wrong places.' }
    ]
  };

  parts.forEach(function (p) {
    if (GASKET[p.id]) p.gasket = GASKET[p.id];
    if (ACTIONS[p.id]) p.actions = ACTIONS[p.id];
    if (FAULTS[p.id]) p.faults = FAULTS[p.id];
    if (ASIDE[p.id]) p.pull = ASIDE[p.id];
    Object.assign(p, STACK[p.id] || {});
    (p.bolts || []).forEach(function (b) { Object.assign(b, GROUPS[b.step + '/' + b.group] || {}); });
    p.scene = 'bench';
  });

  root.ShadetreeAmx = root.ShadetreeAmx || {};
  root.ShadetreeAmx.modelParts = (root.ShadetreeAmx.modelParts || []).concat(parts);
  if (typeof module !== 'undefined' && module.exports) module.exports = { benchParts: parts };
})(typeof window !== 'undefined' ? window : globalThis);
