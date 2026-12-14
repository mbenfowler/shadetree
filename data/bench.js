/* The V8 broken into sub-parts, for the "Engine on the bench" view. Loaded after model.js and added to its part list.
   Same conventions as model.js: inches, x = front of engine, y = up, z = passenger side. APPROXIMATE shapes and positions.

   A part's bolts link it to a fastener group in data/steps.js:
     { step, group, style, place: [segment, ...] }
   Segments are laid end to end and must add up to that group's qty, in the same index order as the Plan's diagram
   (row by row for grid patterns, clockwise from the top for circles).
     row segment     { o: first bolt, d: step to the next bolt, n: direction the bolt head faces, count }
     circle segment  { c: center, r: radius, n: direction, count }   (circle lies in the plane facing n, which must be along x)
   Bench parts appear once the step that fits them is unlocked (showWhenReady), so they are there to be torqued.
   afterGroup hides a part until that fastener group is fully torqued. */
(function (root) {
  var AUTO = { 'build.transmission': '4l60e' }, MANUAL = { 'build.transmission': 'ax15' };
  var C = { iron: '#c8642a', dark: '#3b4048', alu: '#b9bec6', exh: '#8a5a3c', steel: '#8a8f98', plate: '#d0b040', black: '#2a2d33' };
  function box(p, s, c, rot) { return { t: 'box', p: p, s: s, c: c, rot: rot }; }
  function cyl(p, r, l, axis, c, r2) { return { t: 'cyl', p: p, r: r, l: l, axis: axis, c: c, r2: r2 }; }
  function row(o, d, n, count) { return { o: o, d: d, n: n, count: count }; }

  var parts = [
    { id: 'e-cradle', name: 'Engine cradle', system: 'Bench', stock: true, pull: [0, 0, 0],
      about: 'Stands in for the engine stand. A real stand bolts to the back of the block, which is why the flexplate goes on last, with the engine hanging from the hoist.',
      shapes: [box([37, 6, -8], [26, 2, 3], C.dark), box([37, 6, 8], [26, 2, 3], C.dark), box([28, 10, 0], [2, 8, 19], C.dark), box([46, 12, 0], [2, 12, 19], C.dark)] },

    { id: 'e-block', name: 'Block and cylinder heads', system: 'Engine', stock: true, pull: [0, 0, 0],
      steps: ['b1', 'b4', 'b6', 'b9'],
      about: 'The iron block with an aluminum head on each side. The spark plugs go in from the sides, and the oil pressure sensor stands at the back behind the intake.',
      shapes: [box([37, 27, 0], [20, 10, 10], C.iron), box([37, 33.5, 6.5], [20, 10, 7], C.alu, [45, 0, 0]), box([37, 33.5, -6.5], [20, 10, 7], C.alu, [-45, 0, 0]),
        box([37, 37.8, 10.6], [19, 2.4, 5.5], C.black, [45, 0, 0]), box([37, 37.8, -10.6], [19, 2.4, 5.5], C.black, [-45, 0, 0])],
      bolts: [
        { step: 'b9', group: 'plugs', style: 'plug', place: [row([31, 31.6, -9.6], [4, 0, 0], [0, -0.7, -0.7], 4), row([31, 31.6, 9.6], [4, 0, 0], [0, -0.7, 0.7], 4)] },
        { step: 'b4', group: 'oilpsi', style: 'sensor', place: [row([28, 36.6, 2.2], [0, 0, 0], [0, 1, 0], 1)] }
      ] },

    { id: 'e-intake', name: 'Intake manifold', system: 'Engine', stock: true, removedBy: 'b3', installedBy: 'b5', showWhenReady: true, pull: [0, 14, 0],
      steps: ['b3', 'b5'],
      about: 'Plastic, held by ten small bolts. It comes off to reach the sensors underneath and goes back on in two light passes from the middle outward.',
      shapes: [box([37.75, 40.5, 0], [17.5, 7, 11], C.black), cyl([47.4, 41, 0], 2, 1.8, 'x', C.alu)],
      bolts: [{ step: 'b5', group: 'intake', place: [row([30.5, 44, -3.6], [3.6, 0, 0], [0, 1, 0], 5), row([30.5, 44, 3.6], [3.6, 0, 0], [0, 1, 0], 5)] }] },

    { id: 'e-valley', name: 'Valley cover and knock sensors', system: 'Engine', stock: true, pull: [0, 8, 0], steps: ['b4'],
      about: 'A flat plate in the valley between the heads, hidden by the intake. The two knock sensors sit in wells on top of it, where water collects.',
      shapes: [box([37, 36.2, 0], [18, 0.8, 7], C.alu)],
      bolts: [
        { step: 'b4', group: 'valley', place: [row([29.6, 36.6, -2.9], [3.7, 0, 0], [0, 1, 0], 5), row([29.6, 36.6, 2.9], [3.7, 0, 0], [0, 1, 0], 5)] },
        { step: 'b4', group: 'knock', style: 'sensor', place: [row([33, 36.6, 0], [8, 0, 0], [0, 1, 0], 2)] }
      ] },

    { id: 'e-exh-l', name: 'Driver-side exhaust manifold', system: 'Engine', stock: true, removedBy: 'b2', installedBy: 'b10', showWhenReady: true, pull: [0, 0, -12],
      steps: ['b2', 'b10'],
      about: 'Six bolts into the aluminum head. The end ones snap. On the Jeep this manifold sits right beside the steering shaft.',
      shapes: [box([37, 29, -8.4], [18, 3, 1.5], C.exh), cyl([33, 26.5, -8.6], 1.4, 4, 'y', C.exh)],
      bolts: [{ step: 'b10', group: 'exh-l', place: [row([29.5, 29, -9.15], [3, 0, 0], [0, 0, -1], 6)] }] },
    { id: 'e-exh-r', name: 'Passenger-side exhaust manifold', system: 'Engine', stock: true, removedBy: 'b2', installedBy: 'b10', showWhenReady: true, pull: [0, 0, 12],
      steps: ['b2', 'b10'],
      about: 'Mirror of the driver side. Two passes, working from the middle bolts outward.',
      shapes: [box([37, 29, 8.4], [18, 3, 1.5], C.exh), cyl([33, 26.5, 8.6], 1.4, 4, 'y', C.exh)],
      bolts: [{ step: 'b10', group: 'exh-r', place: [row([29.5, 29, 9.15], [3, 0, 0], [0, 0, 1], 6)] }] },

    { id: 'e-pan', name: 'Oil pan', system: 'Engine', stock: true, pull: [0, -12, 0], steps: ['b1', 'b7'],
      about: 'Deep at the back, shallow at the front. Orbit underneath to reach its bolts and the drain plug. Whether this pan clears the front axle is decided at mock-up.',
      shapes: [box([37, 21.8, 0], [20, 0.5, 11], C.dark), box([32, 18, 0], [10, 7.2, 9], C.dark), box([42, 20.3, 0], [10, 2.6, 9], C.dark)],
      bolts: [
        { step: 'b7', group: 'pan', place: [row([29, 21.55, -5], [4, 0, 0], [0, -1, 0], 5), row([29, 21.55, 5], [4, 0, 0], [0, -1, 0], 5)] },
        { step: 'b7', group: 'pan-rear', place: [row([27, 19.2, -2.5], [0, 0, 5], [-1, 0, 0], 2)] },
        { step: 'b1', group: 'drain', style: 'sensor', place: [row([32, 14.4, 0], [0, 0, 0], [0, -1, 0], 1)] }
      ] },

    { id: 'e-pump', name: 'Water pump', system: 'Cooling', stock: true, pull: [12, 0, 0], steps: ['b8'],
      about: 'Bolts to the front of the block with a gasket each side. Six bolts in two passes.',
      shapes: [box([48, 33, 0], [2, 8, 12], C.alu), cyl([49.6, 33, 0], 2.6, 1.2, 'x', C.steel)],
      bolts: [{ step: 'b8', group: 'pump', place: [row([49, 36, -4.6], [0, 0, 4.6], [1, 0, 0], 3), row([49, 30, -4.6], [0, 0, 4.6], [1, 0, 0], 3)] }] },

    { id: 'e-acc', name: 'Pulleys and accessories', system: 'Engine', stock: true, pull: [14, 6, 0],
      about: 'Crank pulley, alternator and power steering pump. Hide this to get a clear view of the water pump.',
      shapes: [cyl([49.2, 24, 0], 3.6, 2, 'x', C.steel), cyl([50.5, 40, -8], 2.6, 5, 'x', C.alu), cyl([50.5, 39, 8.5], 2.4, 4, 'x', C.alu)] },

    { id: 'e-plates', name: 'Engine mount plates', system: 'Mounts', installedBy: 'b12', showWhenReady: true, pull: [0, -6, 0], steps: ['b12'], rules: ['mounts'],
      about: 'The swap kit\'s plates, one on each side of the block. The frame brackets meet these in the Jeep.',
      shapes: [box([37, 25.5, -5.6], [7, 5.5, 1], C.plate), box([37, 25.5, 5.6], [7, 5.5, 1], C.plate)],
      bolts: [{ step: 'b12', group: 'plates', place: [row([35, 27, -6.1], [4, 0, 0], [0, 0, -1], 2), row([35, 24, -6.1], [4, 0, 0], [0, 0, -1], 2),
        row([35, 27, 6.1], [4, 0, 0], [0, 0, 1], 2), row([35, 24, 6.1], [4, 0, 0], [0, 0, 1], 2)] }] },

    { id: 'e-flex', name: 'Flexplate', system: 'Drivetrain', when: AUTO, installedBy: 'b11', showWhenReady: true, pull: [-12, 0, 0], steps: ['b11', 'e1'],
      about: 'A thin steel disc on the back of the crankshaft that the torque converter bolts to. Three passes in a star pattern.',
      shapes: [cyl([26.5, 27, 0], 6.6, 0.5, 'x', C.steel)],
      bolts: [{ step: 'b11', group: 'flex', place: [{ c: [26.25, 27, 0], r: 2.3, n: [-1, 0, 0], count: 6 }] }] },
    { id: 'e-fly', name: 'Flywheel', system: 'Drivetrain', when: MANUAL, installedBy: 'b11m', showWhenReady: true, pull: [-10, 0, 0], steps: ['b11m'],
      about: 'Heavy disc on the back of the crankshaft. Three passes in a star pattern, then the clutch goes over it.',
      shapes: [cyl([26.3, 27, 0], 6.8, 1, 'x', C.steel)],
      bolts: [{ step: 'b11m', group: 'fly', place: [{ c: [25.8, 27, 0], r: 2.3, n: [-1, 0, 0], count: 6 }] }] },
    { id: 'e-pp', name: 'Clutch pressure plate', system: 'Drivetrain', when: MANUAL, installedBy: 'b11m', showWhenReady: true, afterGroup: { step: 'b11m', group: 'fly' },
      pull: [-16, 0, 0], steps: ['b11m'],
      about: 'Appears once the flywheel bolts are torqued, because it covers them. Its torque figure comes from the clutch maker.',
      shapes: [cyl([24.9, 27, 0], 5.8, 1.6, 'x', C.dark)],
      bolts: [{ step: 'b11m', group: 'pp', place: [{ c: [24.1, 27, 0], r: 5, n: [-1, 0, 0], count: 6 }] }] }
  ];

  // How each fastener group behaves on the bench.
  //   asFound  already tight on the donor engine, so it has to be undone first
  //   seized   bolt indexes that will snap if loosened without penetrating oil
  //   holds    false if the fastener does not hold its part on
  //   leak     what you notice on a test run if this joint was done badly
  var GROUPS = {
    'b9/plugs': { asFound: true, holds: false, leak: 'Misfire and a chuffing sound from one cylinder: a spark plug is not sealing.' },
    'b4/oilpsi': { asFound: true, holds: false, leak: 'Oil weeping down the back of the block from the pressure sensor.' },
    'b5/intake': { asFound: true, leak: 'Rough, hunting idle and a hiss: the intake is sucking air past its gaskets.' },
    'b4/valley': { asFound: true, leak: 'Oil seeping out of the valley and pooling under the intake.' },
    'b4/knock': { asFound: true, leak: 'Knock sensor fault code and the timing pulled back: the sensor is not seated right.' },
    'b10/exh-l': { asFound: true, seized: [0, 5], leak: 'Sharp ticking from the driver side that fades as it warms: exhaust leaking at the manifold.' },
    'b10/exh-r': { asFound: true, seized: [5], leak: 'Sharp ticking from the passenger side that fades as it warms: exhaust leaking at the manifold.' },
    'b7/pan': { asFound: true, leak: 'Oil dripping from the pan rail.' },
    'b7/pan-rear': { asFound: true, leak: 'Oil dripping from the back of the pan.' },
    'b1/drain': { asFound: true, holds: false, leak: 'A steady drip from the drain plug, and an oil level that keeps falling.' },
    'b8/pump': { asFound: true, leak: 'Coolant running down the front of the block from the water pump.' },
    'b12/plates': { leak: 'A clunk when the throttle is blipped: a mount plate is moving on the block.' },
    'b11/flex': { leak: 'A knock from the back of the engine that follows engine speed: the flexplate is loose on the crank.' },
    'b11m/fly': { leak: 'A heavy vibration through the whole engine: the flywheel is loose on the crank.' },
    'b11m/pp': { leak: 'Clutch judder: the pressure plate is not clamped evenly.' }
  };
  // What is stacked on what.
  var STACK = { 'e-valley': { under: ['e-intake'] }, 'e-fly': { under: ['e-pp'] }, 'e-intake': { needsOn: ['e-valley'] }, 'e-pp': { needsOn: ['e-fly'] }, 'e-block': { fixed: true } };
  // Where a part goes when it is lifted off: well clear of the engine and off the main sight lines, so it never hides the work.
  var ASIDE = { 'e-intake': [-34, -4, -40], 'e-valley': [-36, -14, 40], 'e-exh-l': [-42, -8, -30], 'e-exh-r': [-42, -8, 30], 'e-pan': [40, 2, 38],
    'e-pump': [38, -12, -38], 'e-acc': [36, -8, 40], 'e-plates': [0, -14, 44], 'e-flex': [-12, -14, 42], 'e-fly': [-12, -14, 42], 'e-pp': [-16, -14, -42] };
  parts.forEach(function (p) {
    if (ASIDE[p.id]) p.pull = ASIDE[p.id];
    Object.assign(p, STACK[p.id] || {});
    (p.bolts || []).forEach(function (b) { Object.assign(b, GROUPS[b.step + '/' + b.group] || {}); });
  });

  parts.forEach(function (p) { p.scene = 'bench'; });
  root.SwapData = root.SwapData || {};
  root.SwapData.modelParts = (root.SwapData.modelParts || []);
  Array.prototype.push.apply(root.SwapData.modelParts, parts);
  if (typeof module !== 'undefined' && module.exports) module.exports = { benchParts: parts };
})(typeof window !== 'undefined' ? window : globalThis);
