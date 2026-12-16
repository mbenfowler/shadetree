/* 1980 Spirit AMX: the whole car as plain shapes. A schematic, not a drawing: positions and proportions are approximate and
   nothing here is copied from a manual. Same layout as data/model.js.
   Units are inches. x runs forward, y up, z across; the driver sits at negative z. Wheel centres are at x = +/-48.
   The engine, radiator, starter, exhaust and driveshaft come out and go back in: removedBy the teardown step, installedBy the step that refits them. */
(function (root) {
  var AUTO = { 'build.transmission': 'tf904' };
  var C = { frame: '#3b4048', body: '#17181b', flare: '#24262b', fire: '#d9601c', letter: '#d9d7cf', black: '#0c0d0f', tire: '#1c1c1e', rim: '#c9ccd1', iron: '#5c6672', stock: '#3f6b8f', alu: '#b9bec6', trans: '#8a8f98',
    shaft: '#d0b040', exh: '#8a5a3c', rad: '#2f3138', fuel: '#a03838', elec: '#3d8f6a', steer: '#7a57a8', dark: '#2a2d33', seat: '#2e2a26', bent: '#8a3b2e' };
  function box(p, s, c, rot) { return { t: 'box', p: p, s: s, c: c, rot: rot }; }
  function cyl(p, r, l, axis, c, r2) { return { t: 'cyl', p: p, r: r, l: l, axis: axis, c: c, r2: r2 }; }
  function tube(from, to, r, c) { return { t: 'tube', from: from, to: to, r: r, c: c }; }
  function row(o, d, n, count) { return { o: o, d: d, n: n, count: count }; }
  // A wide radial with raised white lettering, on a deep-dish alloy with eight fins.
  function wheel(x, z) {
    var s = z > 0 ? 1 : -1, out = [cyl([x, 12, z], 12, 9.6, 'z', C.tire), cyl([x, 12, z + s * 4.8], 10.5, 0.3, 'z', C.letter), cyl([x, 12, z + s * 4.9], 9.7, 0.3, 'z', C.tire),
      cyl([x, 12, z + s * 5], 7.7, 0.4, 'z', C.rim), cyl([x, 12, z + s * 5.15], 6.4, 0.3, 'z', C.dark), cyl([x, 12, z + s * 5.5], 1.9, 0.5, 'z', C.black)];
    [0, 45, 90, 135].forEach(function (a) { out.push(box([x, 12, z + s * 5.3], [1.2, 12.8, 0.3], C.rim, [0, 0, a])); });
    return out;
  }
  // The flare over a wheel arch: a flat top and two ends that follow the tire down.
  function flare(x, s) { return [box([x, 25.4, s * 33.3], [19, 2.2, 3.8], C.flare), box([x + 13, 21.6, s * 33.3], [11, 2.2, 3.8], C.flare, [0, 0, -45]), box([x - 13, 21.6, s * 33.3], [11, 2.2, 3.8], C.flare, [0, 0, 45])]; }
  // The bird on the hood, from the strips in the platform file.
  function decal(cx, y) { return ((root.ShadetreeAmx.car || {}).decal || []).map(function (d) { return box([cx + d[0], y + d[6] * 0.03, d[1]], [d[2], 0.2, d[3]], d[5], [0, d[4], 0]); }); }
  function both(f) { return f(-1).concat(f(1)); }
  function fix(job, stage, name, about, shapes, bolts) {
    var when = {}; when['job.' + job] = stage;
    return { id: 'r-' + job + (stage === 'strip' ? '-old' : ''), name: name, system: 'Road repair', stock: true, when: when, pull: [0, -6, 0], about: about, shapes: shapes,
      bolts: bolts.map(function (b) { return Object.assign({ step: 'x1', asFound: stage === 'strip' }, b); }) };
  }
  var TIE = [{ group: 'tienuts', place: [row([52, 12, -24], [0, 0, 48], [0, 1, 0], 2)] }, { group: 'tieclamp', place: [row([52, 10.1, -14], [0, 0, 28], [0, -1, 0], 2)] }];
  var LUGS = [{ group: 'lugs', tight: true, place: [{ c: [48, 12, -33], r: 2.25, n: [0, 0, -1], count: 5 }] }];
  var RADFIX = [{ group: 'radfix', place: [row([70, 33.4, -9], [0, 0, 6], [0, 1, 0], 4)] }];
  var UJ = [{ group: 'ujstraps', place: [row([-42.7, 10.6, -1.2], [0, 0, 2.4], [0, -1, 0], 2), row([-41.3, 10.6, -1.2], [0, 0, 2.4], [0, -1, 0], 2)] }];
  var PIPE = [{ group: 'pipeclamp', place: [row([-37.5, 7.6, -9.8], [0, 0, 1.6], [0, -1, 0], 2)] }];
  var BUMP = [{ group: 'bumper', tight: true, place: [row([80.7, 17, -15], [0, 0, 4], [1, 0, 0], 2), row([80.7, 17, 11], [0, 0, 4], [1, 0, 0], 2)] }];

  var HOT = { 'link.bat-neg': 'off' };
  var HOT_WHY = { stop: 'Battery negative off first.', mishap: { id: 'hot', text: 'A live wire was handled with the battery still connected.', minutes: 10 } };
  var WET = { 'flag.drained': true };
  var WET_WHY = { stop: 'Drain the coolant first.', mishap: { id: 'spill', text: 'A hose was pulled with the system full: coolant all over the floor.', minutes: 15 } };

  var parts = [
    // ---------- chassis: always there ----------
    { id: 'unibody', name: 'Floor, rails and crossmembers', system: 'Chassis', stock: true, pull: [0, 0, 0], steps: ['c1', 'c10'],
      about: 'No separate frame. The floor, two short rails under the engine bay and two under the trunk are welded into one shell. The engine sits on a crossmember between the front rails.',
      shapes: [box([-14, 11, 0], [92, 1.5, 56], C.frame), box([50, 16, -13], [56, 4, 3], C.frame), box([50, 16, 13], [56, 4, 3], C.frame),
        box([48, 10.5, 0], [6, 3, 40], C.frame), box([8, 9.4, 0], [3, 2, 30], C.frame),
        box([-60, 15, -17], [48, 3, 3], C.frame), box([-60, 15, 17], [48, 3, 3], C.frame),
        box([-8, 10, -31], [80, 4, 3], C.frame), box([-8, 10, 31], [80, 4, 3], C.frame),
        box([48, 27, -23], [12, 16, 5], C.frame), box([48, 27, 23], [12, 16, 5], C.frame)] },
    { id: 'wheels', name: 'Wheels and tires', system: 'Chassis', stock: true, pull: [0, 0, 0], rules: ['gearing'],
      about: 'Fourteen-inch wheels on low, wide tires. Tire diameter sets cruise revs along with the axle gears. Change it in the Garage tab.',
      shapes: [].concat(wheel(48, 28.5), wheel(48, -28.5), wheel(-48, 28.5), wheel(-48, -28.5)) },
    { id: 'fsusp', name: 'Front suspension', system: 'Chassis', stock: true, pull: [0, 0, 0],
      about: 'Two arms a side, with the coil spring sitting on top of the upper arm and reaching up into a tower in the inner fender.',
      shapes: both(function (s) { return [tube([48, 9, s * 11], [48, 9, s * 25], 1, C.iron), tube([48, 20, s * 17], [48, 20, s * 25], 0.9, C.iron),
        cyl([48, 26.5, s * 22], 2.6, 10, 'y', C.shaft), tube([48, 9, s * 25], [48, 20, s * 25], 1.1, C.iron)]; })
        .concat([tube([58, 10, -24], [58, 10, 24], 0.5, C.iron)]) },
    fix('tierod', 'strip', 'Bent tie rod', 'It ties the two front wheels together. Bent, they point different ways.', [tube([52, 11, -24], [50.5, 9.5, 2], 0.7, C.bent), tube([50.5, 9.5, 2], [52, 11, 24], 0.7, C.bent)], TIE),
    fix('tierod', 'fit', 'New tie rod', 'Set the toe, then the clamps, then the end nuts and new cotter pins.', [tube([52, 11, -24], [52, 11, 24], 0.7, C.alu)], TIE),
    fix('wheel', 'strip', 'Bent front wheel', 'The rim took the hit. It will never balance again.', [cyl([48, 12, -32.4], 7.2, 0.9, 'z', C.bent)], LUGS),
    fix('wheel', 'fit', 'Replacement front wheel', 'Run every nut in by hand first, then the star pattern.', [cyl([48, 12, -32.4], 7.2, 0.9, 'z', C.alu)], LUGS),
    fix('rad', 'strip', 'Holed radiator', 'Pushed back into the fan. The core is split.', [box([72.4, 24, 0], [0.9, 16, 22], C.bent)], RADFIX),
    fix('rad', 'fit', 'New radiator', 'Four screws along the top of the support.', [box([72.4, 24, 0], [0.9, 16, 22], C.alu)], RADFIX),
    fix('ujoint', 'strip', 'Worn rear U-joint', 'The cross that lets the driveshaft bend at the axle. Its bearings are dry and loose.', [cyl([-42, 12.3, 0], 1.6, 3.2, 'z', C.bent), cyl([-42, 12.3, 0], 1.6, 3.2, 'y', C.bent)], UJ),
    fix('ujoint', 'fit', 'New rear U-joint', 'Seat the caps square in the yoke, then bring the strap bolts up evenly.', [cyl([-42, 12.3, 0], 1.6, 3.2, 'z', C.alu), cyl([-42, 12.3, 0], 1.6, 3.2, 'y', C.alu)], UJ),
    fix('pipe', 'strip', 'Crushed tailpipe', 'Flattened shut. The engine cannot breathe out through it.', [tube([-36, 9, -9], [-56, 13, -14], 1.2, C.bent), tube([-56, 13, -14], [-80, 7, -22], 1.2, C.bent)], PIPE),
    fix('pipe', 'fit', 'New tailpipe', 'Slip it over the muffler outlet and bring the clamp up evenly.', [tube([-36, 9, -9], [-47, 17.5, -13], 1.2, C.alu), tube([-47, 17.5, -13], [-82, 10, -20], 1.2, C.alu)], PIPE),
    fix('bumper', 'strip', 'Bent front bumper', 'Pushed in and hanging by one end.', [box([78.5, 17, 0], [3, 4, 66], C.bent, [0, 8, 0])], BUMP),
    fix('bumper', 'fit', 'New front bumper', 'Four bolts into the brackets on the rail ends.', [box([79, 17, 0], [3, 4, 66], C.frame)], BUMP),
    { id: 'raxle', name: 'Rear axle and leaf springs', system: 'Driveline', stock: true, pull: [0, 0, 0], rules: ['gearing'],
      about: 'A solid axle hung on two leaf springs. It is the only driven axle: all the engine has goes through it.',
      shapes: [cyl([-48, 12, 0], 1.5, 50, 'z', C.iron), cyl([-48, 12, 0], 5, 7, 'z', C.iron), cyl([-43.5, 12.3, 0], 1.8, 5, 'x', C.iron)]
        .concat(both(function (s) { return [box([-48, 9.4, s * 20], [46, 1, 2.5], C.iron), tube([-50, 10.5, s * 17], [-44, 24, s * 15], 0.9, C.shaft)]; })) },
    { id: 'steering', name: 'Steering box, shaft and linkage', system: 'Chassis', stock: true, pull: [0, 0, -25],
      about: 'The shaft runs from the firewall down the driver side to the steering box on the rail, straight past the manifolds.',
      shapes: [box([56, 17, -15], [6, 5, 4], C.steer), tube([24, 31, -13], [55, 19.5, -15], 0.7, C.steer), tube([52, 11, -24], [52, 11, 24], 0.6, C.steer)] },
    { id: 'tank', name: 'Fuel tank', system: 'Fuel', stock: true, pull: [0, -10, 0], steps: ['c3', 'f2'], rules: ['carb'],
      about: 'Under the trunk floor. Nothing in it but a pickup and a gauge sender: the pump is on the engine.',
      shapes: [box([-68, 15, 0], [16, 7, 30], C.fuel)] },
    { id: 'battery', name: 'Battery', system: 'Electrical', stock: true, pull: [0, 20, 0], steps: ['c1', 'f4'],
      about: 'Disconnected first, negative cable first. Connected last, negative cable last.',
      shapes: [box([64, 30, 18], [9, 7, 7], C.elec)],
      links: [
        { id: 'bat-neg', name: 'Battery negative cable', kind: 'power', start: 'on', at: [61.5, 34.2, 18], onNeeds: { 'link.bat-pos': 'on' },
          onWhy: { stop: 'Positive on first. Negative goes on last.', mishap: { id: 'spark-on', text: 'Negative cable went on first: sparks when the positive touched down.', minutes: 5 } } },
        { id: 'bat-pos', name: 'Battery positive cable', kind: 'power', start: 'on', at: [66.5, 34.2, 18], offNeeds: { 'link.bat-neg': 'off' },
          offWhy: { stop: 'Negative first. A wrench on the positive that touches the body welds itself there.', mishap: { id: 'spark-off', text: 'Positive cable pulled first: the wrench arced against the fender.', minutes: 5 } } }
      ] },
    { id: 'mounts', name: 'Engine mounts', system: 'Mounts', stock: true, pull: [0, 0, 0], steps: ['c10', 'e2'],
      about: 'Two blocks of rubber bonded between steel plates, one each side. They carry the engine and soak up its shake.',
      shapes: [box([46, 13.6, -9.5], [4, 3, 4], C.dark), box([46, 13.6, 9.5], [4, 3, 4], C.dark)] },
    { id: 's-trans', name: 'Transmission and bellhousing', system: 'Drivetrain', stock: true, pull: [0, 0, 0], steps: ['c8', 'e2'], rules: ['auto-conv', 'man-clutch'],
      about: 'Stays in the car, held up at the back by its crossmember and at the front by your jack. The engine comes away from it and goes back onto it.',
      shapes: [cyl([27, 17, 0], 7.5, 6, 'x', C.alu, 5), box([16, 17, 0], [16, 8, 8], C.trans), cyl([4, 17, 0], 2.5, 8, 'x', C.trans)] },

    // ---------- body ----------
    { id: 'body', name: 'Body shell', system: 'Body', stock: true, body: true, pull: [0, 40, 0],
      about: 'A short liftback: long hood, two doors, and a hatch that runs from the roof to the tail. Shown see-through so the drivetrain is visible.',
      shapes: [box([26, 27, 0], [1.4, 26, 58], C.body), box([22, 40.5, 0], [9, 1.6, 58], C.body),                              // firewall and cowl
        box([-22, 51, 0], [44, 1.5, 50], C.body), box([-61, 42.6, 0], [1.4, 38, 50], C.body, [0, 0, -63]),                      // roof and hatch
        box([-80, 26, 0], [1.4, 16, 58], C.body), box([-78, 35.6, 0], [6, 1.2, 56], C.dark),                                    // tail panel and spoiler
        box([-83, 16, 0], [3, 4, 66], C.black),                                                                                  // rear bumper
        box([19, 34, 0], [4, 7, 54], C.dark), cyl([12, 37, -14], 7, 1, 'x', C.tire), tube([12, 37, -14], [19, 34, -14], 0.8, C.tire),   // dash and wheel
        box([-34, 17, 0], [14, 5, 44], C.seat), box([-42, 27, 0], [4, 16, 44], C.seat, [0, 0, 12])]                              // rear bench
        .concat(both(function (s) {
          return [box([-4, 24, s * 31.5], [58, 22, 1.4], C.body), box([-56, 26, s * 31.5], [46, 22, 1.4], C.body),              // doors and quarters
            box([10, 45.7, s * 27], [1.6, 22.6, 1.6], C.body, [0, 0, 62]), box([-22, 44, s * 28.6], [2.2, 14, 1.4], C.body),    // pillars
            box([-52, 40, s * 30], [28, 6, 1.4], C.body, [0, 0, -27]),
            box([-6, 17, s * 13], [18, 5, 17], C.seat), box([-15.5, 27, s * 13], [4, 18, 17], C.seat, [0, 0, 10]),              // front seats
            box([-27, 15.6, s * 32.3], [100, 1.1, 0.3], C.fire), box([-27, 17.4, s * 32.3], [100, 0.4, 0.3], C.fire)].concat(flare(-48, s));   // side stripe, rear flare
        })) },
    { id: 'hood', name: 'Hood', system: 'Body', stock: true, body: true, pull: [0, 30, 0], steps: ['c1'],
      about: 'Long, because the six is. It comes off for this job: scribe round the hinges first.',
      shapes: [box([50, 38, 0], [48, 1.2, 56], C.body)].concat(decal(50, 38.7)) },
    { id: 'front', name: 'Front panel, fenders and bumper', system: 'Body', stock: true, body: true, pull: [30, 0, 0],
      about: 'Front sheet metal. The radiator sits just behind the grille.',
      shapes: [box([75, 29, 0], [1.5, 14, 58], C.body), box([79, 17, 0], [3, 4, 66], C.black),
        box([75.9, 29.4, 0], [0.5, 8.4, 57], C.black),                                                                                    // blacked-out grille, set back
        box([76.3, 33.8, 0], [0.5, 0.5, 58], C.rim), box([76.3, 25, 0], [0.5, 0.5, 58], C.rim), box([76.4, 29.4, 0], [0.7, 8.6, 1.4], C.rim),   // bright surround, split down the middle
        box([76.2, 31.6, 7.6], [0.4, 0.5, 12.4], C.dark), box([76.2, 29.4, 7.6], [0.4, 0.5, 12.4], C.dark), box([76.2, 27.2, 7.6], [0.4, 0.5, 12.4], C.dark),
        box([76.2, 31.6, -7.6], [0.4, 0.5, 12.4], C.dark), box([76.2, 29.4, -7.6], [0.4, 0.5, 12.4], C.dark), box([76.2, 27.2, -7.6], [0.4, 0.5, 12.4], C.dark),
        box([76.3, 29.6, 17.4], [0.6, 4.6, 6.2], '#f5ecc8'), box([76.3, 29.6, 24.6], [0.6, 4.6, 6.2], '#f5ecc8'),                         // four rectangular lamps
        box([76.3, 29.6, -17.4], [0.6, 4.6, 6.2], '#f5ecc8'), box([76.3, 29.6, -24.6], [0.6, 4.6, 6.2], '#f5ecc8'),
        box([77.6, 10.6, 0], [1.2, 6.4, 60], C.black), box([78.6, 7.8, 0], [2.4, 0.8, 60], C.black),                                      // air dam with a lip
        box([78.3, 11.4, 22], [0.5, 2, 6], '#d98a2b'), box([78.3, 11.4, -22], [0.5, 2, 6], '#d98a2b')]
        .concat(both(function (s) { return [box([50, 31, s * 31], [48, 13, 2.4], C.body)].concat(flare(48, s)); })) },

    // ---------- parts that come out and go back ----------
    { id: 's-rad', name: 'Radiator and fan', system: 'Cooling', stock: true, removedBy: 'c4', installedBy: 'f1', showWhenReady: true, pull: [0, 34, 0], steps: ['c4', 'f1'],
      about: 'Four screws hold the radiator to its support. The fan bolts to the water pump hub and has to come off first, or it goes through the core on the way out.',
      shapes: [box([70, 24, 0], [2.5, 18, 24], C.rad), cyl([65, 23, 0], 8, 0.8, 'x', C.alu), cyl([64, 23, 0], 2.2, 2, 'x', C.alu)],
      bolts: [{ step: 'f1', group: 'radbolts', asFound: true, place: [row([70, 33.4, -9], [0, 0, 6], [0, 1, 0], 4)] },
        { step: 'f1', group: 'fan', asFound: true, place: [{ c: [65.6, 23, 0], r: 1.5, n: [1, 0, 0], count: 4 }] }],
      links: [
        { id: 'hose-up', name: 'Upper radiator hose', kind: 'hose', start: 'on', at: [68.4, 31.5, 8], offNeeds: WET, offWhy: WET_WHY },
        { id: 'hose-low', name: 'Lower radiator hose', kind: 'hose', start: 'on', at: [68.4, 16.5, -8], offNeeds: WET, offWhy: WET_WHY }
      ],
      actions: [
        { id: 'drain', label: 'Drain the coolant into a pan', when: { not: { 'flag.drained': true } }, set: { drained: true, filled: false }, minutes: 10, text: 'Drained into the pan. Lid on, and away from pets.' },
        { id: 'fill', label: 'Fill the cooling system', when: { 'flag.drained': true, 'link.hose-up': 'on', 'link.hose-low': 'on', 'link.heater-in': 'on', 'link.heater-out': 'on' }, set: { drained: false, filled: true }, minutes: 10,
          text: 'Filled to the neck. Heater on full, and squeeze the top hose to chase the air out.' }
      ] },
    { id: 's-engine', name: '258 cu in (4.2L) inline six', system: 'Engine', stock: true, removedBy: 'c9', installedBy: 'e2', showWhenReady: true, pull: [22, 44, 0],
      steps: ['c3', 'c5', 'c9', 'e2'], rules: ['why', 'carb', 'inch'],
      about: 'Seven main bearings and a cast iron head: long, heavy and hard to kill. Intake and exhaust are both on the driver side, with the carburetor on top; the distributor, fuel pump and starter are on the other side.',
      shapes: [box([45, 21, 0], [30, 12, 9], C.stock), box([45, 29.5, 0], [30, 5, 8], C.stock), box([45, 33.4, 0], [28, 2.8, 6.5], C.dark),      // block, head, valve cover
        box([47, 13.6, 0], [26, 3, 8], C.frame), box([36, 11, 0], [11, 4.6, 8], C.frame),                                                   // pan and its sump
        box([45, 27.5, -6.6], [24, 6, 4.4], C.exh), box([45, 32, -8.4], [5, 3.4, 4], C.alu), cyl([45, 35.4, -7.4], 6.5, 2.4, 'y', C.frame),   // manifolds, carburetor, air cleaner
        box([61.4, 22, 0], [2.8, 10, 9], C.alu), cyl([63.4, 17, 0], 3.6, 1.4, 'x', C.dark), cyl([57, 30.5, 8], 2.8, 5, 'x', C.alu),         // front cover, damper, alternator
        cyl([40, 26, 6.6], 1.8, 6, 'y', C.dark), cyl([34, 18, 6.6], 1.9, 4.2, 'z', '#d8d4c6'), box([50, 19, 5.6], [3, 4, 2.4], C.alu),      // distributor, oil filter, fuel pump
        box([46, 16.4, -6.8], [4, 2.6, 4.6], C.iron), box([46, 16.4, 6.8], [4, 2.6, 4.6], C.iron)],                                         // mount brackets
      bolts: [
        { step: 'e2', group: 'bell', asFound: true, tight: true, place: [{ c: [29.6, 17, 0], r: 7.9, n: [-1, 0, 0], count: 6 }] },
        { step: 'e2', group: 'mounts', asFound: true, tight: true, place: [row([46, 17.8, -9.5], [0, 0, 19], [0, 1, 0], 2)] },
        { step: 'e2', group: 'conv', asFound: true, when: AUTO, place: [row([28, 9.7, -2], [0, 0, 1.33], [0, -1, 0], 4)] }
      ],
      links: [
        { id: 'fuel-in', name: 'Fuel line at the pump', kind: 'fuel', start: 'on', at: [51.6, 19, 7.2] },
        { id: 'throttle', name: 'Throttle cable', kind: 'cable', start: 'on', at: [42.2, 32.6, -10.6] },
        { id: 'vac-brake', name: 'Brake booster vacuum hose', kind: 'hose', start: 'on', tag: true, at: [38, 30.8, -8] },
        { id: 'vac-dist', name: 'Distributor vacuum hose', kind: 'hose', start: 'on', tag: true, at: [41.8, 27.5, 8] },
        { id: 'heater-in', name: 'Heater hose at the water pump', kind: 'hose', start: 'on', at: [61.5, 27.6, 3], offNeeds: WET, offWhy: WET_WHY },
        { id: 'heater-out', name: 'Heater hose at the back of the head', kind: 'hose', start: 'on', at: [30.6, 32.4, 2.4], offNeeds: WET, offWhy: WET_WHY },
        { id: 'dist-plug', name: 'Distributor plug', kind: 'plug', start: 'on', tag: true, at: [38.4, 28, 8.6], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'coil-wire', name: 'Coil wires', kind: 'plug', start: 'on', tag: true, at: [53.5, 28, 5], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'temp-wire', name: 'Temperature sender wire', kind: 'plug', start: 'on', tag: true, at: [57, 32.4, -2.4], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'oil-wire', name: 'Oil pressure sender wire', kind: 'plug', start: 'on', tag: true, at: [37.5, 21.5, 5.2], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'alt-plug', name: 'Alternator plug', kind: 'plug', start: 'on', tag: true, at: [54.2, 32, 8], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'alt-b', name: 'Alternator output cable', kind: 'power', start: 'on', at: [54.2, 29.4, 10.4], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'gnd-eng', name: 'Ground strap to the firewall', kind: 'ground', start: 'on', at: [30.4, 30.4, -3.4] }
      ],
      actions: [
        { id: 'cap', label: 'Cap the open fuel line', when: { 'link.fuel-in': 'off', not: { 'flag.fuelCapped': true } }, set: { fuelCapped: true }, minutes: 1, text: 'Capped.' }
      ] },
    { id: 's-starter', name: 'Starter', system: 'Electrical', stock: true, removedBy: 'c8', installedBy: 'e3', showWhenReady: true, pull: [0, -8, 26], steps: ['c8', 'e3'],
      about: 'Low on the passenger side, its nose in the bellhousing. Two bolts and two wires.',
      shapes: [cyl([34.5, 14.5, 7.6], 2.2, 8, 'x', C.frame), cyl([35, 17.4, 7.6], 1, 4, 'x', C.alu)],
      bolts: [{ step: 'e3', group: 'starter', asFound: true, place: [row([30.9, 11.9, 7.6], [0, 5.2, 0], [1, 0, 0], 2)] }],
      links: [
        { id: 'starter-b', name: 'Starter battery cable', kind: 'power', start: 'on', at: [37.2, 17.6, 7.6], offNeeds: HOT, offWhy: HOT_WHY },
        { id: 'starter-s', name: 'Starter solenoid wire', kind: 'plug', start: 'on', tag: true, at: [35, 18.6, 9], offNeeds: HOT, offWhy: HOT_WHY }
      ] },
    { id: 's-exh', name: 'Exhaust', system: 'Exhaust', stock: true, removedBy: 'c6', installedBy: 'f3', showWhenReady: true, pull: [0, -10, -30], steps: ['c6', 'f3'],
      about: 'One pipe from the manifold outlet, down past the bellhousing, back to a muffler and over the axle. Two nuts hold it to the manifold and they have been red hot a few thousand times.',
      shapes: [tube([40, 23.6, -9], [31, 10, -9], 1.2, C.exh), tube([31, 10, -9], [-20, 9, -9], 1.2, C.exh), cyl([-28, 9, -9], 3, 16, 'x', C.exh),
        tube([-36, 9, -9], [-47, 17.5, -13], 1.2, C.exh), tube([-47, 17.5, -13], [-82, 10, -20], 1.2, C.exh)],
      bolts: [{ step: 'f3', group: 'exhflange', asFound: true, seized: [0, 1], heatOk: true, place: [row([40, 22.8, -11.2], [0, 0, 4.4], [0, -1, 0], 2)] }] },
    { id: 's-rshaft', name: 'Driveshaft', system: 'Driveline', stock: true, removedBy: 'c7', installedBy: 'e5', showWhenReady: true, pull: [0, -8, 30], steps: ['c7', 'e5'],
      about: 'One piece. Strapped to the axle yoke at the back; at the front it just slides into the transmission.',
      shapes: [tube([1, 17, 0], [-42, 12.3, 0], 1.3, C.shaft)],
      bolts: [{ step: 'e5', group: 'straps', asFound: true, place: [row([-42.7, 10.9, -1.2], [0, 0, 2.4], [0, -1, 0], 2), row([-41.3, 10.9, -1.2], [0, 0, 2.4], [0, -1, 0], 2)] }] }
  ];

  var data = { modelParts: parts };
  root.ShadetreeAmx = root.ShadetreeAmx || {};
  Object.assign(root.ShadetreeAmx, data);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
