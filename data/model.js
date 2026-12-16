/* Schematic 3D model: every part is built from boxes, cylinders and tubes.
   Units are inches. x = forward, y = up, z = passenger side (driver side is negative z). Ground is y = 0.
   Sizes and positions are APPROXIMATE, for orientation only. Do not take measurements from this model.

   Part fields:
     stock        true if it is on the Jeep before the swap
     removedBy    step id that takes it off
     installedBy  step id (or list; any one) that puts it on
     when         condition on the project (same syntax as rules)
     pull         how far and which way "Pull out" moves it
     steps/rules  ids shown in the part's panel
   Shapes: box { p: center, s: [length x, height y, width z], rot: [rx, ry, rz] degrees }
           cyl { p: center, r, l, axis: 'x' | 'y' | 'z', r2: far-end radius }
           tube { from, to, r } */
(function (root) {
  var AUTO = { 'build.transmission': '4l60e' }, MANUAL = { 'build.transmission': 'ax15' };
  var C = { frame: '#3b4048', body: '#7d8a5c', tire: '#1c1c1e', rim: '#9aa0a8', iron: '#5c6672', stock: '#4a6fa5', v8: '#c8642a',
    alu: '#b9bec6', trans: '#8a8f98', shaft: '#d0b040', exh: '#8a5a3c', rad: '#2f3138', fuel: '#a03838', elec: '#3d8f6a', steer: '#7a57a8' };
  function box(p, s, c, rot) { return { t: 'box', p: p, s: s, c: c, rot: rot }; }
  function cyl(p, r, l, axis, c, r2) { return { t: 'cyl', p: p, r: r, l: l, axis: axis, c: c, r2: r2 }; }
  function tube(from, to, r, c) { return { t: 'tube', from: from, to: to, r: r, c: c }; }
  function wheel(x, z) { return [cyl([x, 15.5, z], 15.5, 10.5, 'z', C.tire), cyl([x, 15.5, z + (z > 0 ? 1 : -1) * 5.4], 8, 0.6, 'z', C.rim)]; }

  C.bent = '#8a3b2e'; C.up = '#d98a2b';
  function up(id, name, about, shapes, bolts) {
    var a = {}, b = {}; a['job.up-' + id] = 'fit'; b['up.' + id] = 'fitted';
    return { id: 'r-up-' + id, name: name, system: 'Upgrades', stock: true, when: { any: [a, b] }, pull: [0, -6, 0], about: about, shapes: shapes,
      bolts: bolts.map(function (x) { return Object.assign({ step: 'x1', holds: false }, x); }) };
  }
  function fix(job, stage, name, about, shapes, bolts) {
    var when = {}; when['job.' + job] = stage;
    return { id: 'r-' + job + (stage === 'strip' ? '-old' : ''), name: name, system: 'Road repair', stock: true, when: when, pull: [0, -6, 0], about: about, shapes: shapes,
      bolts: bolts.map(function (b) { return Object.assign({ step: 'x1', asFound: stage === 'strip' }, b); }) };
  }
  var TIE = [{ group: 'tienuts', place: [row([43, 14, -24], [0, 0, 48], [0, 1, 0], 2)] }, { group: 'tieclamp', place: [row([43, 13.9, -15], [0, 0, 3], [0, 1, 0], 2)] }];
  var LUGS = [{ group: 'lugs', tight: true, place: [{ c: [46.5, 15.5, -35.5], r: 2.3, n: [0, 0, -1], count: 5 }] }];
  var RADFIX = [{ group: 'radfix', place: [row([65.4, 47, -10], [0, 0, 4], [0, 1, 0], 6)] }];
  var UJ = [{ group: 'ujstraps', place: [row([-39.9, 13.6, -1.3], [0, 0, 2.6], [0, -1, 0], 2), row([-38.1, 13.6, -1.3], [0, 0, 2.6], [0, -1, 0], 2)] }];
  var AXC = [{ group: 'axlecover', place: [{ c: [-51.1, 15.5, 0], r: 4.5, n: [-1, 0, 0], count: 10 }] }];
  var PIPE = [{ group: 'pipeclamp', place: [row([-39, 15.5, 11.2], [0, 0, 1.6], [0, -1, 0], 2)] }];
  var TANK = [{ group: 'tankskid', place: [row([-62, 17, -11], [0, 0, 22], [0, -1, 0], 2), row([-52, 17, -11], [0, 0, 22], [0, -1, 0], 2)] }, { group: 'tankstrap', place: [row([-57, 17, -6], [0, 0, 12], [0, -1, 0], 2)] }];
  var BUMP = [{ group: 'bumper', tight: true, place: [row([77.4, 23, -15], [0, 0, 4], [1, 0, 0], 2), row([77.4, 23, 11], [0, 0, 4], [1, 0, 0], 2)] }];

  // Drivetrain positions depend on the transmission, so build them from the lengths.
  // Engine rear face sits at x = 27. Everything behind it is measured back from there.
  function row(o, d, n, count) { return { o: o, d: d, n: n, count: count }; }
  // fast: the fastener groups for a driveline that gets bolted in: { bell: [step, group], conv: [step, group] | null, tcase: [step, group] }
  function driveline(prefix, name, bellLen, caseLen, adapterLen, when, installTrans, installCase, isAuto, fast) {
    var bellFront = 27, bellRear = 27 - bellLen, caseRear = bellRear - caseLen, tcFront = caseRear - adapterLen, tcRear = tcFront - 13;
    var transShapes = [cyl([(bellFront + bellRear) / 2, 26, 0], 8.5, bellLen, 'x', C.alu, 5.5),
      box([(bellRear + caseRear) / 2, 26, 0], [caseLen, 9, 9], C.trans)];
    if (isAuto) transShapes.push(box([(bellRear + caseRear) / 2, 20.6, 0], [caseLen - 4, 1.8, 10], C.frame));
    if (adapterLen) transShapes.push(cyl([caseRear - adapterLen / 2, 26, 0], 4.5, adapterLen, 'x', C.alu));
    var tb = null, cb = null, sb = null;
    if (fast) {
      tb = [{ step: fast.bell[0], group: fast.bell[1], place: [{ c: [bellFront - 0.4, 26, 0], r: 8.9, n: [-1, 0, 0], count: 6 }] }];
      if (fast.conv) tb.push({ step: fast.conv[0], group: fast.conv[1], place: [row([25, 17.3, -2], [0, 0, 2], [0, -1, 0], 3)] });
      // nuts along the underside of the joint, reached from below once the skid plate is off
      cb = [{ step: fast.tcase[0], group: fast.tcase[1], place: [row([tcFront + 0.8, 21.45, -3.75], [0, 0, 1.5], [0, -1, 0], 6)] }];
      sb = fast.stock ? [{ step: 'c7', group: 'rstraps', asFound: true, place: [row([-39.6, 13.9, -1.2], [0, 0, 2.4], [0, -1, 0], 2), row([-38.3, 13.9, -1.2], [0, 0, 2.4], [0, -1, 0], 2)] }] :
        [{ step: 'e5', group: 'straps', place: [row([tcRear - 2.9, 23.7, -1.2], [0, 0, 2.4], [0, -1, 0], 2), row([tcRear - 1.5, 23.7, -1.2], [0, 0, 2.4], [0, -1, 0], 2),
        row([-39.6, 13.9, -1.2], [0, 0, 2.4], [0, -1, 0], 2), row([-38.3, 13.9, -1.2], [0, 0, 2.4], [0, -1, 0], 2)] }];
    }
    var fb = fast && fast.stock ? [{ step: 'c7', group: 'fstraps', asFound: true, place: [row([38.7, 13.9, -9.2], [0, 0, 2.4], [0, -1, 0], 2), row([40, 13.9, -9.2], [0, 0, 2.4], [0, -1, 0], 2)] },
      { step: 'c7', group: 'fflange', asFound: true, place: [{ c: [tcFront + 0.6, 21.9, -7.5], r: 1.9, n: [1, 0, 0], count: 4 }] }] : null;
    if (fast && fast.stock) { tb[0].asFound = true; tb[0].tight = true; cb[0].asFound = true; }
    var ready = !!fast && !fast.stock;
    return {
      trans: { id: prefix + 'trans', name: name, system: 'Drivetrain', when: when, installedBy: installTrans, showWhenReady: ready, bolts: tb, pull: [0, -4, 45], shapes: transShapes },
      tcase: { id: prefix + 'tcase', name: 'Transfer case', system: 'Drivetrain', when: when, installedBy: installCase, showWhenReady: ready, bolts: cb, pull: [-10, -4, 45],
        shapes: [box([(tcFront + tcRear) / 2, 24.5, -2.5], [13, 10, 13], C.alu), cyl([tcRear - 1.5, 26, 0], 2.2, 3, 'x', C.trans)] },
      rear: { id: prefix + 'rshaft', name: 'Rear driveshaft', system: 'Driveline', when: when, installedBy: 'e5', showWhenReady: ready, bolts: sb, pull: [0, -8, 40],
        shapes: [tube([tcRear - 3, 26, 0], [-37, 16.5, 0], 1.4, C.shaft)] },
      front: { id: prefix + 'fshaft', name: 'Front driveshaft', system: 'Driveline', when: when, installedBy: 'e5', showWhenReady: ready, bolts: fb, pull: [0, -8, -40],
        shapes: [tube([tcFront, 22, -7.5], [38, 16.5, -8], 1.2, C.shaft)] }
    };
  }

  var stockLine = driveline('s-', 'Five-speed manual gearbox', 7, 16.5, 0, null, null, null, false, { stock: true, bell: ['c8', 'sbell'], tcase: ['c8', 'stcase'] });
  var autoLine = driveline('a-', 'Four-speed automatic', 7, 20, 3, AUTO, 'e1', 'e3', true, { bell: ['e1', 'bell'], conv: ['e1', 'conv'], tcase: ['e3', 'tcase'] });
  var manLine = driveline('m-', 'Five-speed manual with adapter bellhousing', 8, 16.5, 0, MANUAL, 'e1m', 'e3m', false, { bell: ['e1m', 'bellm'], tcase: ['e3m', 'tcasem'] });

  function describe(part, extra) { return Object.assign(part, extra); }

  // Electrical connectors come apart and go together with the battery off.
  var HOT = { 'link.bat-neg': 'off' };
  var HOT_WHY = { stop: 'Battery negative off first.', mishap: { id: 'hot', text: 'A harness connector was handled with the battery still connected.', minutes: 5 } };
  var PAINT_WHY = { stop: 'Bare metal first. Grind the paint off where the strap lands.', mishap: { id: 'paint', text: 'Ground strap bolted down over paint.', minutes: 2 } };
  var WET_WHY = { stop: 'Drain the coolant first.', mishap: { id: 'spill', text: 'Radiator hose pulled with the system full: coolant all over the floor.', minutes: 20 } };

  var parts = [
    // ---------- chassis: always there ----------
    { id: 'frame', name: 'Frame', system: 'Chassis', stock: true, pull: [0, 0, 0], steps: ['c10', 'd1', 'd2'], rules: ['mounts'],
      about: 'Two rails front to back. The new engine mounts attach to the rails either side of the engine bay.',
      shapes: [box([3, 25, -15], [134, 5, 3], C.frame), box([3, 25, 15], [134, 5, 3], C.frame),
        box([66, 25, 0], [3, 4, 30], C.frame), box([-62, 25, 0], [3, 4, 30], C.frame), box([-25, 25, 0], [3, 3, 30], C.frame),
        box([72, 24, 0], [3, 5, 56], C.frame), box([-68, 24, 0], [3, 5, 56], C.frame)] },
    { id: 'wheels', name: 'Wheels and tires', system: 'Chassis', stock: true, pull: [0, 0, 0], rules: ['gearing-low-rpm'],
      about: 'Tire diameter sets cruise revs and crawl ratio along with the axle gears. Change it in the Garage tab.',
      shapes: [].concat(wheel(46.5, 29), wheel(46.5, -29), wheel(-46.5, 29), wheel(-46.5, -29)) },
    { id: 'faxle', name: 'Front axle', system: 'Driveline', stock: true, pull: [0, 0, 0], rules: ['oil-pan'],
      about: 'The differential sits on the driver side, right under the front of the engine. The oil pan has to clear it when the suspension is fully compressed.',
      shapes: [cyl([46.5, 15.5, 0], 1.6, 50, 'z', C.iron), cyl([46.5, 15.5, -8], 5.5, 7, 'z', C.iron), cyl([41.5, 16, -8], 2, 6, 'x', C.iron)] },
    // Road repairs: the damaged part is there while its job is being stripped, the new one once it has been fitted.
    fix('tierod', 'strip', 'Bent tie rod', 'It ties the two front wheels together. Bent, they point different ways.', [tube([43, 13, -24], [41.6, 11.4, 2], 0.7, C.bent), tube([41.6, 11.4, 2], [43, 13, 24], 0.7, C.bent)], TIE),
    fix('tierod', 'fit', 'New tie rod', 'Set the toe, then the clamps, then the end nuts and new cotter pins.', [tube([43, 13, -24], [43, 13, 24], 0.7, C.alu)], TIE),
    fix('wheel', 'strip', 'Bent front wheel', 'The rim took the hit. It will never balance again.', [cyl([46.5, 15.5, -34.9], 8.4, 0.9, 'z', C.bent)], LUGS),
    fix('wheel', 'fit', 'Replacement front wheel', 'Run every nut in by hand first, then the star pattern.', [cyl([46.5, 15.5, -34.9], 8.4, 0.9, 'z', C.alu)], LUGS),
    fix('rad', 'strip', 'Holed radiator', 'Pushed back into the fan. The core is split.', [box([65.4, 38, 0], [0.9, 17, 23], C.bent)], RADFIX),
    fix('rad', 'fit', 'New radiator', 'Six bolts into clips, in inch-pounds.', [box([65.4, 38, 0], [0.9, 17, 23], C.alu)], RADFIX),
    fix('ujoint', 'strip', 'Worn rear U-joint', 'The cross that lets the driveshaft bend at the axle. Its bearings are dry and loose.', [cyl([-39, 15.2, 0], 1.7, 3.4, 'z', C.bent), cyl([-39, 15.2, 0], 1.7, 3.4, 'y', C.bent)], UJ),
    fix('ujoint', 'fit', 'New rear U-joint', 'Seat the caps square in the yoke, then bring the strap bolts up evenly.', [cyl([-39, 15.2, 0], 1.7, 3.4, 'z', C.alu), cyl([-39, 15.2, 0], 1.7, 3.4, 'y', C.alu)], UJ),
    fix('axle', 'strip', 'Bent rear axle shaft', 'It carries the wheel and turns it. Bent, the wheel wobbles on it.', [tube([-46.5, 15.5, 2], [-45.6, 15.1, 27], 1.1, C.bent)], AXC),
    fix('axle', 'fit', 'New rear axle shaft', 'Slide it in through the seal without nicking it, C-clip on, then the cover.', [tube([-46.5, 15.5, 2], [-46.5, 15.5, 27], 1.1, C.alu)], AXC),
    fix('pipe', 'strip', 'Crushed tailpipe', 'Flattened shut. The engine cannot breathe out through it.', [tube([-38, 17, 12], [-58, 15, 13], 1.3, C.bent), tube([-58, 15, 13], [-70, 11.5, 16], 1.3, C.bent)], PIPE),
    fix('pipe', 'fit', 'New tailpipe', 'Slip it over the muffler outlet and bring the clamp up evenly.', [tube([-38, 17, 12], [-72, 17, 13], 1.3, C.alu)], PIPE),
    fix('tank', 'strip', 'Split fuel tank and skid plate', 'The skid plate is what holds the tank up. Support it before the last nut.', [box([-57, 17.4, 0], [11, 0.9, 26], C.bent, [0, 0, 5])], TANK),
    fix('tank', 'fit', 'New fuel tank and skid plate', 'Strap nuts are barely more than snug.', [box([-57, 17.6, 0], [11, 0.9, 26], C.alu)], TANK),
    fix('bumper', 'strip', 'Bent front bumper', 'Pushed in and hanging by one end.', [box([75.5, 23, 0], [2.5, 4.5, 60], C.bent, [0, 9, 0])], BUMP),
    fix('bumper', 'fit', 'New front bumper', 'Four screws into the frame horns.', [box([76, 23, 0], [2.5, 4.5, 60], C.frame)], BUMP),
    // Upgrades: there once the job is open, and from then on.
    up('lift', 'Lift: spring spacers and longer shocks', 'Two inches. Clears taller rocks, and tips over sooner.', [cyl([46.5, 23, -19], 2.6, 3, 'y', C.up), cyl([46.5, 23, 19], 2.6, 3, 'y', C.up), cyl([-46.5, 23, -19], 2.6, 3, 'y', C.up), cyl([-46.5, 23, 19], 2.6, 3, 'y', C.up),
      tube([50, 15, -21], [50, 30, -17], 0.9, C.up), tube([50, 15, 21], [50, 30, 17], 0.9, C.up), tube([-43, 15, -21], [-40, 30, -17], 0.9, C.up), tube([-43, 15, 21], [-40, 30, 17], 0.9, C.up)],
      [{ group: 'shockF', place: [row([49.2, 14.6, -22], [1.6, 0, 0], [0, 0, -1], 2), row([49.2, 14.6, 22], [1.6, 0, 0], [0, 0, 1], 2)] }, { group: 'shockR', place: [row([-43, 14.4, -21], [0, 0, 42], [0, -1, 0], 2)] }]),
    up('tires', '33-inch mud tires', 'More bite off the road and a little more room under the axles.', [cyl([46.5, 15.5, 29], 17.2, 11.6, 'z', C.tire), cyl([46.5, 15.5, -29], 17.2, 11.6, 'z', C.tire), cyl([-46.5, 15.5, 29], 17.2, 11.6, 'z', C.tire), cyl([-46.5, 15.5, -29], 17.2, 11.6, 'z', C.tire)],
      [{ group: 'lugs20', place: [{ c: [46.5, 15.5, -35.7], r: 2.3, n: [0, 0, -1], count: 5 }, { c: [46.5, 15.5, 35.7], r: 2.3, n: [0, 0, 1], count: 5 }, { c: [-46.5, 15.5, -35.7], r: 2.3, n: [0, 0, -1], count: 5 }, { c: [-46.5, 15.5, 35.7], r: 2.3, n: [0, 0, 1], count: 5 }] }]),
    up('lockers', 'Locking differentials', 'Both wheels on an axle turn together. It climbs what it used to spin on.', [cyl([50.4, 15.5, -8], 5.2, 1.2, 'x', C.up), cyl([-50.4, 15.5, 0], 5.2, 1.2, 'x', C.up)],
      [{ group: 'diffF', place: [{ c: [51.1, 15.5, -8], r: 4.5, n: [1, 0, 0], count: 10 }] }, { group: 'diffR', place: [{ c: [-51.1, 15.5, 0], r: 4.5, n: [-1, 0, 0], count: 10 }] }]),
    up('skid', 'Engine skid plate', 'Steel between the rocks and the oil pan.', [box([44, 17.6, 0], [22, 0.8, 24], C.alu)],
      [{ group: 'engskid', place: [row([35, 17.1, -11], [0, 0, 22], [0, -1, 0], 2), row([53, 17.1, -11], [0, 0, 22], [0, -1, 0], 2)] }]),
    up('snorkel', 'Snorkel', 'The engine breathes from roof height. Deep water stops being the end of the day.', [tube([42, 43, 27.5], [26, 45, 27.5], 1.7, C.tire), tube([26, 45, 27.5], [17, 68, 27.5], 1.7, C.tire), box([17, 70, 27.5], [3.4, 3.4, 3.4], C.tire)],
      [{ group: 'snorkel', place: [row([40, 43, 29.3], [-5, 0, 0], [0, 0, 1], 3), row([22.5, 53, 29.3], [-2, 5, 0], [0, 0, 1], 3)] }]),
    { id: 'raxle', name: 'Rear axle', system: 'Driveline', stock: true, pull: [0, 0, 0], rules: ['d35'],
      about: 'Takes all the torque in two-wheel drive. The stock light-duty axle is the first thing a V8 breaks.',
      shapes: [cyl([-46.5, 15.5, 0], 1.6, 50, 'z', C.iron), cyl([-46.5, 15.5, 0], 5.5, 7, 'z', C.iron), cyl([-41, 16, 0], 2, 6, 'x', C.iron)] },
    { id: 'steering', name: 'Steering box and shaft', system: 'Chassis', stock: true, pull: [0, 0, -25], steps: ['f8'], rules: ['steering-shaft', 'ps'],
      about: 'The shaft runs from the firewall down the driver side to the steering box, straight past where the driver-side exhaust manifold exits.',
      shapes: [box([57, 25, -17.5], [7, 6, 4], C.steer), tube([22, 37, -13], [56, 27, -17], 0.7, C.steer)] },
    { id: 'tank', name: 'Fuel tank and pump', system: 'Fuel', stock: true, pull: [0, -10, 0], steps: ['c3', 'f2'], rules: ['fuel-pressure', 'evap'],
      about: 'The pump and pressure regulator are inside the tank. It regulates lower than the V8 wants.',
      shapes: [box([-57, 23, 0], [9, 9, 24], C.fuel)] },
    { id: 'battery', name: 'Battery', system: 'Electrical', stock: true, pull: [0, 20, 0], steps: ['c1', 'f4'], rules: ['harness'],
      about: 'Disconnected first, negative cable first. New ground straps run from here to the engine and frame.',
      shapes: [box([30, 44, 18], [9, 7, 7], C.elec)],
      links: [
        { id: 'bat-neg', name: 'Battery negative cable', kind: 'power', start: 'on', at: [27.5, 48.2, 18], onNeeds: { 'link.bat-pos': 'on' },
          onWhy: { stop: 'Positive on first. Negative goes on last.', mishap: { id: 'spark-on', text: 'Negative cable went on first: sparks when the positive touched down.', minutes: 5 } } },
        { id: 'bat-pos', name: 'Battery positive cable', kind: 'power', start: 'on', at: [32.5, 48.2, 18], offNeeds: { 'link.bat-neg': 'off' },
          offWhy: { stop: 'Negative first. A wrench on the positive that touches the body welds itself there.', mishap: { id: 'spark-off', text: 'Positive cable pulled first: the wrench arced against the fender.', minutes: 5 } } }
      ] },
    { id: 'skid', name: 'Skid plate and transmission mount', system: 'Drivetrain', stock: true, removedBy: 'c8', installedBy: 'e4', showWhenReady: true, pull: [0, -15, -78], steps: ['c8', 'e4'],
      about: 'Carries the back of the transmission. Six bolts into threaded inserts in the frame, and the inserts seize. Four nuts underneath hold the transmission mount to it, and they come off first. It comes off to drop the drivetrain and has to be modified for the new mount position.',
      bolts: [{ step: 'e4', group: 'skid', asFound: true, seized: [0, 3], heatOk: true, tight: true,
        place: [row([-11, 16.7, -13.5], [14, 0, 0], [0, -1, 0], 3), row([-11, 16.7, 13.5], [14, 0, 0], [0, -1, 0], 3)] },
        { step: 'c8', group: 'smount', asFound: true, place: [row([1.5, 16.7, -1.6], [0, 0, 3.2], [0, -1, 0], 2), row([4.5, 16.7, -1.6], [0, 0, 3.2], [0, -1, 0], 2)] }],
      shapes: [box([3, 17.2, 0], [38, 1, 30], C.frame)] },

    // ---------- body ----------
    { id: 'tub', name: 'Body tub', system: 'Body', stock: true, body: true, pull: [0, 40, 0],
      about: 'Shown see-through so the drivetrain is visible. The transmission lives under the floor tunnel.',
      shapes: [box([-20, 29, 0], [84, 2, 60], C.body), box([-10, 33, 0], [62, 7, 13], C.body),                 // floor and the tunnel over the gearbox
        box([-42, 40, 29.4], [40, 22, 1.4], C.body), box([-42, 40, -29.4], [40, 22, 1.4], C.body),               // rear quarters
        box([0, 34, 29.4], [44, 10, 1.4], C.body), box([0, 34, -29.4], [44, 10, 1.4], C.body),                   // door sills: no doors on this one
        box([-62, 40, 0], [1.4, 22, 60], C.body), box([21.5, 40, 0], [1.4, 24, 60], C.body), box([18, 52.5, 0], [9, 2, 60], C.body),   // tailgate, firewall, cowl
        box([15.5, 64, 28.6], [1.6, 23, 1.6], C.frame, [0, 0, 12]), box([15.5, 64, -28.6], [1.6, 23, 1.6], C.frame, [0, 0, 12]), box([13.2, 75, 0], [1.6, 1.6, 58.8], C.frame),   // windshield frame
        box([-24, 64, 28.6], [1.8, 26, 1.8], C.frame), box([-24, 64, -28.6], [1.8, 26, 1.8], C.frame), box([-24, 77, 0], [1.8, 1.8, 59], C.frame),               // roll bar
        box([-42, 66.5, 28.6], [40, 1.8, 1.8], C.frame, [0, 0, 32]), box([-42, 66.5, -28.6], [40, 1.8, 1.8], C.frame, [0, 0, 32]),
        box([16, 47, 0], [4, 8, 57], '#2b2d31'), cyl([9, 51, -13], 7, 1, 'x', '#1c1c1e'), tube([9, 51, -13], [16, 47, -13], 0.8, '#1c1c1e'),                      // dash and wheel
        box([-8, 34, 13], [18, 5, 18], '#3a3027'), box([-17.5, 45, 13], [4, 20, 18], '#3a3027', [0, 0, 8]),                                                        // seats
        box([-8, 34, -13], [18, 5, 18], '#3a3027'), box([-17.5, 45, -13], [4, 20, 18], '#3a3027', [0, 0, 8]),
        box([-44, 34, 0], [15, 5, 40], '#3a3027'), box([-52, 44, 0], [4, 18, 40], '#3a3027', [0, 0, 8]),
        box([-66.5, 23, 0], [4, 5, 66], C.frame), cyl([-67.5, 42, 0], 14.5, 9, 'x', C.tire), cyl([-72.2, 42, 0], 7.5, 0.6, 'x', C.rim)] },                         // rear bumper and the spare
    { id: 'hood', name: 'Hood', system: 'Body', stock: true, body: true, pull: [0, 30, 0], steps: ['d1'], rules: ['hood'],
      about: 'The truck intake manifold is tall. Check the hood closes at mock-up, before the mounts are welded.',
      shapes: [box([44, 51, 0], [44, 1.5, 48], C.body)] },
    { id: 'front', name: 'Grille panel and fenders', system: 'Body', stock: true, body: true, pull: [30, 0, 0],
      about: 'Front sheet metal. The radiator sits just behind the grille panel.',
      shapes: [box([67, 40, 0], [2, 22, 48], C.body), box([46, 41, 28.5], [40, 2, 9], C.body), box([46, 41, -28.5], [40, 2, 9], C.body),
        box([65.5, 35.5, 28.5], [3, 10, 9], C.body), box([65.5, 35.5, -28.5], [3, 10, 9], C.body), box([27, 36, 28.5], [3, 9, 9], C.body), box([27, 36, -28.5], [3, 9, 9], C.body),   // fender ends
        box([68.2, 34, 0], [0.5, 1.6, 24], '#1d1f22'), box([68.2, 37.5, 0], [0.5, 1.6, 24], '#1d1f22'), box([68.2, 41, 0], [0.5, 1.6, 24], '#1d1f22'), box([68.2, 44.5, 0], [0.5, 1.6, 24], '#1d1f22'),   // plain bar grille
        cyl([68.4, 42, 18], 4, 1, 'x', '#f5ecc8'), cyl([68.4, 42, -18], 4, 1, 'x', '#f5ecc8'), box([68.3, 34.5, 18], [0.6, 2, 4], '#d98a2b'), box([68.3, 34.5, -18], [0.6, 2, 4], '#d98a2b'),
        box([72, 23, 0], [4, 5, 66], C.frame), tube([68, 23, 14], [70, 23, 14], 1.4, C.frame), tube([68, 23, -14], [70, 23, -14], 1.4, C.frame)] },                  // front bumper

    // ---------- stock parts that come out ----------
    { id: 's-engine', name: 'Original 4.0L (242 cu in) inline six', system: 'Engine', stock: true, removedBy: 'c9', pull: [25, 45, 0], steps: ['c3', 'c4', 'c5', 'c9'],
      about: 'Long and narrow, with intake and exhaust both on the driver side. Sell it complete; these engines have a following.',
      shapes: [box([42, 33, 0], [30, 18, 10], C.stock), box([42, 44.5, 0], [29, 5, 8], C.stock), box([42, 37, -7.5], [24, 8, 5], C.alu),
        box([33.5, 20.5, 0], [13, 7, 9], C.frame), box([48.5, 22.5, 0], [17, 3, 9], C.frame), box([58.5, 33, 0], [3, 14, 16], C.alu)],
      under: ['s-trans'],
      bolts: [{ step: 'c9', group: 'smounts', asFound: true, tight: true, place: [row([42, 28.05, -11.6], [0, 0, 0], [0, 1, 0], 1), row([42, 28.05, 11.6], [0, 0, 0], [0, 1, 0], 1)] }],
      links: [
        { id: 'plug-a', name: 'Main engine harness plug', kind: 'plug', start: 'on', tag: true, at: [28, 44.8, 3.5], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'plug-b', name: 'Injector harness plug', kind: 'plug', start: 'on', tag: true, at: [40, 47.8, -2], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'plug-c', name: 'Sensor harness plug', kind: 'plug', start: 'on', tag: true, at: [52, 47.8, 2.5], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'fuel-old', name: 'Fuel line at the rail', kind: 'fuel', start: 'on', at: [36, 41.6, -10.6], offNeeds: { 'flag.fuelRelieved': true },
          offWhy: { stop: 'Relieve the pressure at the test port first.', mishap: { id: 'spray', text: 'Fuel line opened under pressure: fuel sprayed across the engine bay.', minutes: 20 } } },
        { id: 'gnd-old', name: 'Ground strap to the firewall', kind: 'ground', start: 'on', at: [27.2, 39, -4.2] }
      ],
      actions: [
        { id: 'relieve', label: 'Relieve fuel pressure at the test port, rag around it', when: { not: { 'flag.fuelRelieved': true } }, set: { fuelRelieved: true }, minutes: 3, text: 'A short hiss into the rag. The rail is dead.' },
        { id: 'cap', label: 'Cap the open fuel line', when: { 'link.fuel-old': 'off', not: { 'flag.fuelCapped': true } }, set: { fuelCapped: true }, minutes: 1, text: 'Capped.' }
      ] },
    { id: 's-mounts', name: 'Original engine mounts', system: 'Mounts', stock: true, removedBy: 'c10', pull: [0, -10, 0], steps: ['c10'],
      about: 'The old frame brackets usually have to come off to make room for the new ones.',
      shapes: [box([42, 26, 9.5], [4, 4, 8], C.frame), box([42, 26, -9.5], [4, 4, 8], C.frame)],
      under: ['s-engine'],
      bolts: [{ step: 'c10', group: 'sbrackets', asFound: true, place: [row([40.5, 27.55, -15], [3, 0, 0], [0, 1, 0], 2), row([40.5, 27.55, 15], [3, 0, 0], [0, 1, 0], 2)] }] },
    { id: 's-rad', name: 'Original radiator and engine-driven fan', system: 'Cooling', stock: true, removedBy: 'c4', pull: [-20, -22, 72], steps: ['c4'], rules: ['radiator', 'fan'],
      about: 'Too small for the V8 and its hose connections are in the wrong places.',
      shapes: [box([63, 37, 0], [2.5, 22, 22], C.rad), cyl([60.5, 34, 0], 8, 1, 'x', C.alu)],
      bolts: [{ step: 'c4', group: 'radbolts', asFound: true, place: [row([63, 48, -10], [0, 0, 4], [0, 1, 0], 6)] }],
      links: [
        { id: 'hose-up-old', name: 'Upper radiator hose', kind: 'hose', start: 'on', at: [63, 45, 11.7], offNeeds: { 'flag.drained': true }, offWhy: WET_WHY },
        { id: 'hose-low-old', name: 'Lower radiator hose', kind: 'hose', start: 'on', at: [63, 28.5, 11.7], offNeeds: { 'flag.drained': true }, offWhy: WET_WHY }
      ],
      actions: [{ id: 'drain', label: 'Drain the coolant into a pan', when: { not: { 'flag.drained': true } }, set: { drained: true }, minutes: 10, text: 'Drained into the pan. Lid on, and away from pets.' }] },
    { id: 's-exh', name: 'Original exhaust', system: 'Exhaust', stock: true, removedBy: 'c6', pull: [0, -12, -80], steps: ['c6'],
      about: 'Comes off before the transmission can drop. Soak the fasteners first.',
      shapes: [tube([32, 33, -10], [22, 17.5, -10], 1.2, C.exh), tube([22, 17.5, -10], [-22, 19, 12], 1.2, C.exh),
        tube([-22, 19, 12], [-46, 24, 12], 1.2, C.exh), tube([-46, 24, 12], [-62, 20, 12], 1.2, C.exh), cyl([-4, 18.5, 3], 3, 12, 'x', C.exh)],
      bolts: [{ step: 'c6', group: 'exhflange', asFound: true, seized: [0, 1], heatOk: true, place: [row([29.9, 31, -11.25], [1.6, 0, 0], [0, 0, -1], 2)] }] },
    describe(stockLine.trans, { stock: true, installedBy: null, removedBy: 'c8', when: null, steps: ['c8'],
      about: 'Comes out with the transfer case. If you are fitting the automatic it does not go back.' }),
    describe(stockLine.tcase, { name: 'Transfer case, original position', stock: true, installedBy: null, removedBy: 'c8', when: null, steps: ['c8'],
      about: 'Stays with the Jeep. With the automatic it needs a different input gear and moves rearward.' }),
    describe(stockLine.rear, { name: 'Original rear driveshaft', stock: true, installedBy: null, removedBy: 'c7', when: null, steps: ['c7'],
      about: 'Already short on this Jeep. Compare its length with the new one in the Finished view.' }),
    describe(stockLine.front, { name: 'Original front driveshaft', stock: true, installedBy: null, removedBy: 'c7', when: null, steps: ['c7'],
      about: 'Runs forward along the driver side, beside the oil pan.' }),

    // ---------- swap parts that go in ----------
    { id: 'v8', name: '5.3L V8', system: 'Engine', installedBy: ['e1', 'e1m', 'e2'], showWhenReady: true, pull: [25, 45, 0],
      actions: [{ id: 'rebuild', label: 'Strip it and rebuild the bottom end: bearings, rings, head gaskets', when: { not: { 'flag.rebuilt': true } }, set: { rebuilt: true }, minutes: 480, cost: 1400,
        text: 'Fresh bearings, rings and gaskets. Whatever it was before, it is a known quantity now.' }],
      steps: ['b1', 'b4', 'b5', 'b7', 'b8', 'b9', 'b10', 'b12', 'd1', 'e2', 'g3'], rules: ['mounts', 'oil-pan', 'hood', 'steering-shaft'],
      about: 'Shorter than the six but twice as wide. The deep rear of the oil pan, the tall intake and the driver-side manifold are the three clearances to check.',
      shapes: [box([37, 27, 0], [20, 10, 10], C.v8), box([37, 33.5, 6.5], [20, 10, 7], C.v8, [45, 0, 0]), box([37, 33.5, -6.5], [20, 10, 7], C.v8, [-45, 0, 0]),
        box([37, 40.5, 0], [19, 7, 11], C.frame), box([32, 18, 0], [10, 8, 9], C.frame), box([42, 20.5, 0], [10, 3, 9], C.frame),
        box([49.5, 31, 0], [5, 17, 19], C.alu), box([37, 28.5, 12], [18, 3, 1.5], C.exh), box([37, 28.5, -12], [18, 3, 1.5], C.exh)] },
    { id: 'n-mounts', name: 'Swap engine mounts', system: 'Mounts', installedBy: 'd2', showWhenReady: true, pull: [0, -10, 0], steps: ['b12', 'd1', 'd2', 'e2'], rules: ['mounts'],
      bolts: [{ step: 'd2', group: 'frame', place: [row([35.5, 27.55, -15], [3, 0, 0], [0, 1, 0], 2), row([35.5, 27.55, 15], [3, 0, 0], [0, 1, 0], 2)] },
        { step: 'e2', group: 'mounts', place: [row([39.05, 25.5, -11], [0, 0, 0], [1, 0, 0], 1), row([39.05, 25.5, 11], [0, 0, 0], [1, 0, 0], 1)] }],
      about: 'Plates on the block and brackets on the frame. Where these go decides every other clearance, so they are tacked first and welded last.',
      shapes: [box([37, 25.5, 9.5], [4, 4, 8], C.shaft), box([37, 25.5, -9.5], [4, 4, 8], C.shaft)] },
    { id: 'n-rad', name: 'Swap radiator and electric fan', system: 'Cooling', installedBy: 'f1', showWhenReady: true,
      bolts: [{ step: 'f1', group: 'nrad', place: [row([63, 48.6, -9], [0, 0, 6], [0, 1, 0], 4)] },
        { step: 'f1', group: 'fan', holds: false, place: [{ c: [61.4, 37, 0], r: 9.7, n: [-1, 0, 0], count: 4 }] },
        { step: 'f1', group: 'hclamps', holds: false, place: [row([60.8, 46.6, 12.7], [0, 0, 0], [0, 1, 0], 1), row([53.2, 39.3, 6.9], [0, 0, 0], [0, 1, 0], 1), row([60.8, 26.9, 12.8], [0, 0, 0], [0, -1, 0], 1), row([53.2, 25.3, 7.8], [0, 0, 0], [0, -1, 0], 1)] }],
      links: [{ id: 'hose-up', name: 'Upper radiator hose', kind: 'hose', start: 'off', at: [63, 46, 13.7] }, { id: 'hose-low', name: 'Lower radiator hose', kind: 'hose', start: 'off', at: [63, 28, 13.7] },
        { id: 'fan-plug', name: 'Fan plug to its relay harness', kind: 'plug', start: 'off', at: [59.4, 46.6, -4] }], pull: [0, 30, 0], steps: ['f1'], rules: ['radiator', 'fan'],
      about: 'Bigger core, both hose connections on the passenger side, and a small port for the steam line.',
      shapes: [box([63, 37, 0], [3, 23, 26], C.rad), cyl([60, 37, 0], 8.5, 1.5, 'x', C.frame),
        tube([52, 37, 6], [61.5, 46, 13.2], 0.9, C.frame), tube([52, 26, 7], [61.5, 28, 13.2], 0.9, C.frame)] },
    { id: 'steam', name: 'Steam vent line', system: 'Cooling', installedBy: 'f1', showWhenReady: true,
      links: [{ id: 'steam', name: 'Steam vent line at the radiator port', kind: 'hose', start: 'off', at: [62, 48.3, 10] }], pull: [0, 12, 0], steps: ['f1'], rules: ['steam'],
      about: 'A thin hose from the front of the cylinder heads to the radiator. It must run uphill the whole way and must never be capped.',
      shapes: [tube([47, 38, 5], [54, 46, 9], 0.4, C.fuel), tube([54, 46, 9], [62, 47.5, 10], 0.4, C.fuel)] },
    { id: 'n-exh', name: 'Custom exhaust with catalytic converters', system: 'Exhaust', installedBy: 'f3', showWhenReady: true,
      bolts: [
        { step: 'f3', group: 'manflange-l', place: [row([28.5, 25.6, -13.5], [0, 0, 0], [1, 1, 0], 1), row([29.7, 24.4, -12], [0, 0, 0], [1, 1, 0], 1), row([28.5, 25.6, -10.3], [0, 0, 0], [1, 1, 0], 1)] },
        { step: 'f3', group: 'manflange-r', place: [row([28.5, 25.6, 13.5], [0, 0, 0], [1, 1, 0], 1), row([29.7, 24.4, 12], [0, 0, 0], [1, 1, 0], 1), row([28.5, 25.6, 10.3], [0, 0, 0], [1, 1, 0], 1)] },
        { step: 'f3', group: 'o2s', holds: false, style: 'sensor', place: [row([23.5, 22.6, -11.3], [0, 0, 0], [0, 1, 0], 1), row([4.5, 19.3, -7.7], [0, 0, 0], [0, 1, 0], 1), row([23.5, 22.6, 11.3], [0, 0, 0], [0, 1, 0], 1), row([4.5, 19.5, 11.4], [0, 0, 0], [0, 1, 0], 1)] },
        { step: 'f3', group: 'yclamp', place: [row([-20.5, 18.2, 11], [0, 0, 2], [0, -1, 0], 2)] },
        { step: 'f3', group: 'hangers', place: [row([-28, 21.7, 12], [0, 0, 0], [0, 1, 0], 1), row([-44, 25.1, 12], [0, 0, 0], [0, 1, 0], 1), row([-58, 22.5, 12], [0, 0, 0], [0, 1, 0], 1)] }],
      links: [{ id: 'o2-1', name: 'Oxygen sensor, driver side, before the converter', kind: 'plug', start: 'off', at: [20.5, 19.6, -11] }, { id: 'o2-2', name: 'Oxygen sensor, driver side, after the converter', kind: 'plug', start: 'off', at: [8, 19.6, -11] },
        { id: 'o2-3', name: 'Oxygen sensor, passenger side, before the converter', kind: 'plug', start: 'off', at: [20.5, 19.6, 11] }, { id: 'o2-4', name: 'Oxygen sensor, passenger side, after the converter', kind: 'plug', start: 'off', at: [8, 19.8, 11.3] }], pull: [0, -10, 30], steps: ['f3'], rules: ['exhaust', 'emis-equipment'],
      about: 'One pipe down from each side, a converter in each, then joined. Oxygen sensors go before and after each converter.',
      shapes: [tube([30, 27, 12], [20, 18, 11], 1.2, C.exh), tube([30, 27, -12], [20, 18, -11], 1.2, C.exh),
        cyl([14, 18, 11], 2.6, 9, 'x', C.alu), cyl([14, 18, -11], 2.6, 9, 'x', C.alu), tube([20, 18, -11], [9, 18, -11], 1.2, C.exh),
        tube([9, 18, -11], [-22, 19, 12], 1.2, C.exh), tube([20, 18, 11], [-22, 19, 12], 1.2, C.exh),
        tube([-22, 19, 12], [-46, 24, 12], 1.3, C.exh), tube([-46, 24, 12], [-62, 20, 12], 1.3, C.exh)] },
    { id: 'pcm', name: 'Engine computer and harness', system: 'Electrical', installedBy: 'f4', showWhenReady: true,
      bolts: [{ step: 'f4', group: 'pcmbracket', place: [row([24.5, 48.7, 8.5], [0, 0, 2.5], [0, 1, 0], 3)] }],
      links: [{ id: 'pcm-main', name: 'Blue harness plug at the computer', kind: 'plug', start: 'off', at: [25.9, 46.6, 11], onNeeds: HOT, onWhy: HOT_WHY },
        { id: 'pcm-red', name: 'Red harness plug at the computer', kind: 'plug', start: 'off', at: [25.9, 43.2, 11], onNeeds: HOT, onWhy: HOT_WHY },
        { id: 'gnd-frame', name: 'Ground strap, engine to frame', kind: 'ground', start: 'off', at: [43, 28.2, 15], onNeeds: { 'flag.bareFrame': true }, onWhy: PAINT_WHY },
        { id: 'gnd-body', name: 'Ground strap, engine to body', kind: 'ground', start: 'off', at: [26.4, 40, 6], onNeeds: { 'flag.bareBody': true }, onWhy: PAINT_WHY }],
      actions: [
        { id: 'bare-frame', label: 'Grind the paint off the frame where the ground strap lands', when: { not: { 'flag.bareFrame': true } }, set: { bareFrame: true }, minutes: 5, text: 'Bright steel the size of a coin.' },
        { id: 'bare-body', label: 'Grind the paint off the firewall where the ground strap lands', when: { not: { 'flag.bareBody': true } }, set: { bareBody: true }, minutes: 5, text: 'Bright steel the size of a coin.' },
        { id: 'tune', label: 'Send the computer out: anti-theft off, tire size and gears set, fan temperatures set', when: { not: { 'flag.tuned': true } }, set: { tuned: true }, minutes: 30, cost: 150,
          text: 'Back from the tuner with a note of what was changed.' }
      ], pull: [0, 18, 0], steps: ['f4', 'f5'], rules: ['harness', 'vats', 'speed-signal'],
      about: 'Mounted high on the firewall away from heat and water. It must be reprogrammed before the engine will run in this Jeep.',
      shapes: [box([24.5, 45, 11], [2, 7, 8], C.elec), tube([25, 43, 8], [36, 44, 3], 0.6, C.elec)] },
    { id: 'fuelreg', name: 'Fuel filter, regulator and lines', system: 'Fuel', installedBy: 'f2', showWhenReady: true,
      bolts: [{ step: 'f2', group: 'regbracket', place: [row([-45.2, 28.7, -12], [2.4, 0, 0], [0, 1, 0], 2)] },
        { step: 'f2', group: 'fuelclips', holds: false, place: [row([-30, 27.4, -11.4], [15, 0.45, 0], [0, 0, 1], 4)] }],
      links: [{ id: 'fuel-new', name: 'Fuel line at the rail', kind: 'fuel', start: 'off', at: [30, 42.6, -5] }, { id: 'purge', name: 'Purge line at the canister', kind: 'hose', start: 'off', at: [-40, 31, -12] },
        { id: 'fuel-feed', name: 'Feed line from the tank, at the regulator', kind: 'fuel', start: 'off', at: [-47.6, 27, -12] },
        { id: 'fuel-return', name: 'Return line to the tank, at the regulator', kind: 'fuel', start: 'off', at: [-44, 24.8, -12] }], pull: [0, -10, -20], steps: ['f2', 'g2'], rules: ['fuel-pressure', 'fuel-return'],
      about: 'Raises pressure to what the V8 expects. Measured at the rail before first start.',
      shapes: [cyl([-44, 27, -12], 1.6, 6, 'x', C.fuel), tube([-52, 25, -10], [-44, 27, -12], 0.45, C.fuel),
        tube([-41, 27, -12], [24, 29, -12], 0.45, C.fuel), tube([24, 29, -12], [30, 42, -5], 0.45, C.fuel)] },
    { id: 'intake', name: 'Air intake and filter', system: 'Accessories', installedBy: 'f9', showWhenReady: true, pull: [0, 15, 0], steps: ['f9'], rules: ['air-intake'],
      bolts: [{ step: 'f9', group: 'iclamps', place: [row([47.2, 44.3, 0], [0, 0, 0], [0, 1, 0], 1), row([54, 46.3, -6], [0, 0, 0], [0, 1, 0], 1), row([58, 46.3, -15.5], [0, 0, 0], [0, 1, 0], 1)] }],
      links: [{ id: 'maf', name: 'Airflow sensor plug', kind: 'plug', start: 'off', at: [56.2, 46.4, -10.5] }],
      about: 'The airflow sensor needs a straight run of tube ahead of it.',
      shapes: [tube([46.5, 42, 0], [54, 44, -6], 2, C.frame), tube([54, 44, -6], [58, 44, -16], 2, C.frame), cyl([58, 44, -20], 3.2, 7, 'z', C.fuel)] },
    { id: 'ac', name: 'Air conditioning compressor', system: 'Accessories', installedBy: 'f10', showWhenReady: true, when: { 'vehicle.hasAC': true }, pull: [10, -8, 20], steps: ['c2', 'f10'], rules: ['ac'],
      bolts: [{ step: 'f10', group: 'acbolts', place: [row([46.5, 26.8, 10.8], [2.5, 0, 0], [0, 1, 0], 3)] },
        { step: 'f10', group: 'aclines', holds: false, place: [row([45.4, 23.5, 9], [0, 0, 2], [-1, 0, 0], 2)] }],
      links: [{ id: 'ac-clutch', name: 'Compressor clutch plug', kind: 'plug', start: 'off', at: [52.9, 23.5, 9.5] }],
      about: 'On the truck it sits low on the passenger side, which in this Jeep is where the frame rail is. Look how close it is.',
      shapes: [cyl([49, 23.5, 9.5], 3.4, 7, 'x', C.alu)] },
    { id: 'harness', name: 'Engine harness, on the engine', system: 'Electrical', installedBy: 'f4', showWhenReady: true, pull: [0, 16, 0], steps: ['f4', 'f7'], rules: ['harness'],
      about: 'One plug for every injector, one for each bank of coils, and one for each sensor. The starter and alternator carry the heavy cables. Cylinders are numbered from the front: odd on the driver side, even on the passenger side.',
      shapes: [tube([28, 44.5, -3.2], [46, 44.5, -3.2], 0.35, C.elec), tube([28, 44.5, 3.2], [46, 44.5, 3.2], 0.35, C.elec), tube([28, 44.5, 0], [25.5, 44, 8], 0.5, C.elec),
        cyl([31, 21, 7], 1.7, 6.5, 'x', C.iron), cyl([50, 38, -5.5], 2.6, 4, 'x', C.alu)],
      links: [1, 3, 5, 7, 2, 4, 6, 8].map(function (n, i) {
        return { id: 'inj-' + n, name: 'Injector plug, cylinder ' + n, kind: 'plug', start: 'off', at: [43.4 - (i % 4) * 4.3, 38.3, i < 4 ? -6.5 : 6.5] };
      }).concat([
        { id: 'coil-l', name: 'Coil pack plug, driver bank', kind: 'plug', start: 'off', at: [37, 39.4, -10.6] },
        { id: 'coil-r', name: 'Coil pack plug, passenger bank', kind: 'plug', start: 'off', at: [37, 39.4, 10.6] },
        { id: 'crank', name: 'Crankshaft position sensor plug', kind: 'plug', start: 'off', at: [27.4, 25.5, 5.6] },
        { id: 'cam', name: 'Camshaft position sensor plug', kind: 'plug', start: 'off', at: [27, 36.5, 0] },
        { id: 'ect', name: 'Coolant temperature sensor plug', kind: 'plug', start: 'off', at: [45.6, 39.2, -10] },
        { id: 'tbody', name: 'Throttle body plug', kind: 'plug', start: 'off', at: [47.3, 44.8, 2.2] },
        { id: 'map', name: 'Manifold pressure sensor plug', kind: 'plug', start: 'off', at: [30.5, 44.9, 0] },
        { id: 'knock-plug', name: 'Knock sensor harness plug', kind: 'plug', start: 'off', at: [27, 41.2, -3.4] },
        { id: 'oilpsi-plug', name: 'Oil pressure sensor plug', kind: 'plug', start: 'off', at: [27, 39.4, 3.6] },
        { id: 'gauge-oil', name: 'Oil pressure sender wire for the gauge', kind: 'plug', start: 'off', at: [27, 43.2, 4.6] },
        { id: 'gauge-temp', name: 'Temperature sender wire for the gauge', kind: 'plug', start: 'off', at: [29.5, 36.8, 10.6] },
        { id: 'alt-plug', name: 'Alternator plug', kind: 'plug', start: 'off', at: [50, 41, -7.6] },
        { id: 'alt-b', name: 'Alternator charge cable', kind: 'power', start: 'off', at: [50, 41, -3.6], onNeeds: HOT, onWhy: HOT_WHY },
        { id: 'starter-b', name: 'Battery cable at the starter', kind: 'power', start: 'off', at: [33.6, 23, 7.2], onNeeds: HOT, onWhy: HOT_WHY },
        { id: 'starter-s', name: 'Starter solenoid wire', kind: 'plug', start: 'off', at: [28.6, 21.2, 8.4] }
      ]) },
    { id: 'fusebox', name: 'Swap fuse and relay block', system: 'Electrical', installedBy: 'f4', showWhenReady: true, pull: [0, 18, 0], steps: ['f4'], rules: ['harness'],
      about: 'Everything the new engine draws comes through here: one fused feed from the battery, one from the ignition switch, and the relays for the fuel pump and the fan.',
      bolts: [{ step: 'f4', group: 'fusebox', place: [row([24.5, 48.7, 19], [0, 0, 4], [0, 1, 0], 2)] }],
      shapes: [box([24.5, 45, 21], [2, 7, 8], C.elec)],
      links: [
        { id: 'pwr-batt', name: 'Fused battery feed', kind: 'power', start: 'off', at: [25.9, 46.6, 19], onNeeds: HOT, onWhy: HOT_WHY },
        { id: 'pwr-ign', name: 'Ignition-switched feed', kind: 'power', start: 'off', at: [25.9, 46.6, 23] },
        { id: 'pump-trig', name: 'Fuel pump relay wire', kind: 'plug', start: 'off', at: [25.9, 43.2, 19] },
        { id: 'fan-trig', name: 'Fan relay wire', kind: 'plug', start: 'off', at: [25.9, 43.2, 23] }
      ] },
    { id: 'throttle', name: 'Throttle cable and bracket', system: 'Accessories', installedBy: 'f6', showWhenReady: true, pull: [0, 12, 0], steps: ['f6'], rules: ['auto-pedal'],
      about: 'The bracket holds the cable housing still so the pedal pulls the throttle and nothing else. If the bracket moves, the throttle does not close.',
      bolts: [{ step: 'f6', group: 'tbracket', place: [row([43.6, 46.3, -4.4], [0, 0, 1.8], [0, 1, 0], 2)] }],
      shapes: [tube([22, 45, -7], [43, 45.6, -3.5], 0.3, C.frame), box([43.6, 45.4, -3.5], [1.6, 1.4, 3], C.alu)],
      links: [{ id: 'tcable', name: 'Throttle cable at the throttle body', kind: 'plug', start: 'off', at: [46.4, 46, -2.6] }] },
    { id: 'pshose', name: 'Power steering hoses', system: 'Chassis', installedBy: 'f8', showWhenReady: true, pull: [8, 6, -14], steps: ['f8'], rules: ['ps'],
      about: 'The pressure hose is custom: the pump end fits the V8, the other end fits the Jeep steering box. The return hose is plain hose and two clamps.',
      bolts: [{ step: 'f8', group: 'psfit', place: [row([52.4, 36, -8.5], [0, 0, 0], [1, 0, 0], 1), row([58.5, 28.4, -17.5], [0, 0, 0], [0, 1, 0], 1)] },
        { step: 'f8', group: 'psclamp', place: [row([52.4, 33, -8.5], [0, 0, 0], [1, 0, 0], 1), row([55.4, 28.4, -17.5], [0, 0, 0], [0, 1, 0], 1)] }],
      shapes: [tube([52, 36, -8.5], [58.5, 28.2, -17.5], 0.5, C.steer), tube([52, 33, -8.5], [55.4, 28.2, -17.5], 0.6, C.frame)] },
    { id: 'cooler', name: 'Transmission cooler, lines and shifter cable', system: 'Drivetrain', when: AUTO, installedBy: 'f11', showWhenReady: true, pull: [0, -8, 20], steps: ['f11'], rules: ['trans-computer'],
      about: 'The automatic makes heat and needs its own cooler ahead of the radiator. The cable tells it which gear you picked, the plug lets the computer shift it, and the switch stops the starter working in gear.',
      bolts: [{ step: 'f11', group: 'coolermount', place: [row([65.3, 33.8, -4], [0, 0, 8], [0, 1, 0], 2)] },
        { step: 'f11', group: 'coolerfit', holds: false, place: [row([15, 25, 4.6], [2.6, 0, 0], [0, 0, 1], 2)] }],
      shapes: [box([65.3, 30, 0], [0.8, 7, 12], C.alu), tube([65, 28, 5], [42, 20, 11.5], 0.3, C.alu), tube([42, 20, 11.5], [17, 24.5, 5], 0.3, C.alu), tube([22, 34, -6], [10, 28, -5], 0.3, C.frame)],
      links: [
        { id: 'shift-cable', name: 'Shifter cable at the transmission lever', kind: 'plug', start: 'off', at: [9.5, 28, -5.2] },
        { id: 'nss-plug', name: 'Neutral safety switch plug', kind: 'plug', start: 'off', at: [14, 30.8, -4.6] },
        { id: 'trans-plug', name: 'Transmission plug', kind: 'plug', start: 'off', at: [6, 28, 5.2], onNeeds: HOT, onWhy: HOT_WHY }
      ] },
    { id: 'clutchhyd', name: 'Clutch slave cylinder and line', system: 'Drivetrain', when: MANUAL, installedBy: 'f11m', showWhenReady: true, pull: [0, -6, -16], steps: ['f11m'],
      about: 'The slave cylinder pushes the clutch fork. Air in the line means the pedal goes down and the clutch stays engaged.',
      bolts: [{ step: 'f11m', group: 'slave', place: [row([22.5, 25.6, -8.8], [3, 0, 0], [0, 1, 0], 2)] }],
      shapes: [cyl([24, 24.2, -8.8], 1.2, 5, 'x', C.alu), tube([26.5, 24.5, -9], [22.5, 40, -12], 0.3, C.frame)],
      links: [{ id: 'clutch-line', name: 'Clutch line at the slave cylinder', kind: 'hose', start: 'off', at: [27.2, 24.2, -8.8] }] },
    describe(autoLine.trans, { steps: ['b11', 'e1', 'f11'], rules: ['auto-tcase', 'auto-pedal', 'trans-computer'],
      about: 'Longer than the manual it replaces, which pushes the transfer case rearward. The torque converter must be fully seated before it meets the engine.' }),
    describe(autoLine.tcase, { name: 'Transfer case, refitted further back', steps: ['e3'], rules: ['auto-tcase', 'sye'],
      about: 'Same transfer case with a new input gear and an adapter, sitting further back than before.' }),
    describe(autoLine.rear, { name: 'New rear driveshaft', steps: ['e5'], rules: ['sye', 'shafts-length'],
      about: 'Shorter than the original, at a steeper angle. This is why a slip-yoke eliminator and a double-jointed shaft are needed.' }),
    describe(autoLine.front, { name: 'New front driveshaft', steps: ['e5'], rules: ['shafts-length'],
      about: 'Longer than the original because the transfer case moved back.' }),
    describe(manLine.trans, { steps: ['b11m', 'e1m', 'f11m'], rules: ['manual-adapter', 'manual-strength'],
      about: 'The original gearbox on an adapter bellhousing. Everything behind it stays close to where it was.' }),
    describe(manLine.tcase, { name: 'Transfer case, refitted', steps: ['e3m'], about: 'Goes back on unchanged.' }),
    describe(manLine.rear, { name: 'Rear driveshaft, refitted or remade', steps: ['e5'], rules: ['shafts-length'], about: 'Close to the original length. Measure before reusing the old one.' }),
    describe(manLine.front, { name: 'Front driveshaft, refitted or remade', steps: ['e5'], rules: ['shafts-length'], about: 'Close to the original length. Measure before reusing the old one.' })
  ];

  // What is in the way of what, coming out.
  var STACK = { 's-tcase': ['skid', 's-rshaft', 's-fshaft'], 's-trans': ['s-tcase'] };
  parts.forEach(function (p) { if (STACK[p.id]) p.under = STACK[p.id]; });

  // Mock-up: how each clearance changes as the engine is moved. dx = inches forward, dy = inches up, tilt = degrees, rear down.
  // A GAME model built to have real trade-offs. Every number is invented; measure the real thing.
  var mockup = {
    range: { dx: [-2, 3], dy: [-1, 2], tilt: [0, 6] }, step: { dx: 0.25, dy: 0.25, tilt: 0.5 }, pivot: [37, 27, 0],
    moves: ['v8', 'a-trans', 'm-trans', 'n-mounts'],
    shows: ['v8', 'a-trans', 'm-trans', 'n-mounts', 'n-rad'],
    checks: [
      { id: 'firewall', label: 'Engine to firewall', base: 1.5, dx: 1, dy: 0, tilt: -0.15, min: 1, part: 'tub', fail: 'The back of the engine touches the firewall.' },
      { id: 'pan', label: 'Oil pan to front axle, suspension compressed', base: 0.5, dx: -0.3, dy: 1, tilt: 0, min: 1, part: 'faxle', fail: 'The oil pan hits the front axle when the suspension compresses.' },
      { id: 'hood', label: 'Intake to hood', base: 1.5, dx: 0, dy: -1, tilt: 0, min: 0.5, part: 'hood', fail: 'The hood will not close over the intake.' },
      { id: 'steer', label: 'Driver-side manifold to steering shaft', base: 0.6, dx: 0.35, dy: -0.2, tilt: 0, min: 0.75, part: 'steering', fail: 'The steering shaft rubs on the driver-side exhaust manifold.' },
      { id: 'rad', label: 'Room for the radiator and fan', base: 4, dx: -1, dy: 0, tilt: 0, min: 2.5, part: 'n-rad', fail: 'There is no room left for the radiator and fan.' },
      { id: 'tunnel', label: 'Transmission to floor tunnel', base: 0.75, dx: 0, dy: -1, tilt: 0.2, min: 0.5, part: 'tub', fail: 'The transmission knocks on the floor tunnel.' },
      { id: 'angle', label: 'Driveline tilt', base: 0, dx: 0, dy: 0, tilt: 1, min: 3, max: 5, unit: 'deg', part: null, fail: 'The driveline angle is wrong and it will vibrate.' }
    ]
  };

  var data = { modelParts: parts, mockup: mockup };
  root.SwapData = root.SwapData || {};
  Object.assign(root.SwapData, data);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
