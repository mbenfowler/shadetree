/* The driving test. A cramped yard, a shabby garage and a loop of road, drawn with three.js. Metres, y up, the Jeep's nose along +z.
   What goes wrong on the road is decided before you leave: Shadetree.driveCheck() turns the state of the work into a list of effects
   (data/drive.js), and this file plays them. It has its own renderer and scene; the garage view is paused while you drive. */
window.ShadetreeDrive = (function () {
  'use strict';
  var THREE = window.THREE, D = window.SwapData;
  var CARS = window.ShadetreeCars || null, CARID = CARS ? CARS.active : 'jeep', CARDEF = D.car || { id: 'jeep', name: 'Jeep', short: 'Jeep', noun: 'Jeep' };
  var MPH = 2.23694, L = 240, RAD = 45, HALF = 4;                      // straights, bend radius, half the road width
  var LOT = { x0: -73, x1: -52, z0: 56, z1: 72 }, WAY = { x0: -58.2, x1: -53.8, z0: 48.5, z1: 56 };
  var GAR = { x0: -70, x1: -63.6, z0: 64.5, z1: 71.5 }, DOOR = { x0: -68.4, x1: -65.2 };
  var START = { x: -66.8, z: 68.3, h: Math.PI };
  var STOP = { s0: L - 16, s1: L - 6 };
  var TASKS = [['out', 'Out of the yard without hitting anything'], ['speed', 'Reach 45 mph on the straight'], ['stop', 'Stop inside the box at the stop line'],
    ['bends', 'Stay on the road through both bends'], ['bump', 'Cross the speed bump at 15 mph or less'], ['home', 'Back into the garage and stop']];
  var TRAILTASKS = [['summit', 'Reach the flag at the top of the hill'], ['ledge', 'Climb the rock ledge'], ['back', 'Back onto the road']];
  var KEYS = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ' ': 'boost', x: 'hand', Shift: 'soft', h: 'horn' };
  // The trail leaves the near straight to the left, climbs the hill in the infield, drops to a rock ledge and comes back to the road.
  var TRAIL = [[60, 41], [58, 28], [44, 12], [25, 0], [8, -8], [-8, -8], [-26, -8], [-36, 6], [-40, 25], [-40, 41]];
  var HILL = { x: 25, z: 0, h: 6, s: 11 }, LEDGE = { x0: -22, x1: -10, z0: -12.5, z1: -3.5, h: 0.55 }, PATCH = { x0: -50, x1: 75, z0: -41, z1: 41 };
  var W = null, G = null;

  // ---------- places beyond the test loop ----------
  // Side roads: a list of points and a half width. Paved ones drive like the road, dirt ones like the trail.
  var SPURS = [{ id: 'town', paved: true, w: 3.4, pts: [[90, 49], [90, 87]] }, { id: 'east', paved: true, w: 3.4, pts: [[169, 0], [213, 0]] },
    { id: 'creek', paved: false, w: 3, pts: [[-40, -49], [-40, -64], [-36, -78], [-44, -96], [-40, -112], [-40, -125]] },
    { id: 'notch', paved: false, w: 2.6, pts: [[-44, -116], [-72, -128], [-72, -166]] }];
  var STORE = { x0: 76, x1: 104, z0: 86, z1: 110 }, YARD = { east: { x0: 212, x1: 262, z0: -24, z1: 24 }, creek: { x0: -66, x1: -14, z0: -162, z1: -124 } };
  var CREEK = { x0: -135, x1: 65, z0: -72, z1: -64 };
  var PLACES = [{ id: 'store', kind: 'store', zone: STORE, name: 'Parts counter' }, { id: 'east', kind: 'yard', zone: YARD.east, name: "Dusty's East Yard" }, { id: 'creek', kind: 'yard', zone: YARD.creek, name: "Dusty's Creek Yard" }];
  var ROCKS = (function () {
    var r = rng(55), list = [], i;
    for (i = 0; i < 30; i++) { var z = -83 - r() * 24, k = (z + 78) / -18, px = z > -96 ? -36 - 8 * clamp(k, 0, 1) : -44 + 4 * clamp((z + 96) / -16, 0, 1); list.push({ x: px + (r() - 0.5) * 6.5, z: z, r: 0.7 + r() * 0.7, h: 0.14 + r() * 0.17 }); }
    return list;
  })();
  function rockAt(x, z) {
    if (z > -81 || z < -109) return 0;
    var best = 0;
    for (var i = 0; i < ROCKS.length; i++) { var k = ROCKS[i], d = Math.hypot(x - k.x, z - k.z) / k.r; if (d < 1) best = Math.max(best, k.h * (1 - d * d)); }
    return best;
  }
  // ---------- the Notch: a trail for built rigs, round the back of the creek yard ----------
  // A rock garden too tall for a stock Jeep, a ford deeper than its air intake, an off-camber shelf, and a pitch that needs both axles locked.
  var NOTCH = { x0: -112, x1: -40, z0: -292, z1: -166 }, NTOP = { x: -80, z: -282 };
  var NPATH = [[-72, -166], [-70, -185], [-68, -202], [-66, -214], [-70, -228], [-76, -242], [-84, -256], [-84, -270], [-80, -282]];
  var POND = { x: -67, z: -221, rx: 12, rz: 6, d: 0.85 };
  function nearPath(pts, x, z) {                                // { d: distance to the line, x: where the line is, abreast }
    var best = { d: 1e9, x: x };
    for (var i = 0; i < pts.length - 1; i++) {
      var ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0] - ax, bz = pts[i + 1][1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
      var d = Math.hypot(x - ax - bx * t, z - az - bz * t);
      if (d < best.d) best = { d: d, x: ax + bx * t };
    }
    return best;
  }
  var NROCKS = (function () {
    var r = rng(91), list = [], i;
    for (i = 0; i < 46; i++) { var z = -177 - r() * 24, c = nearPath(NPATH, -70, z).x; list.push({ x: c + (r() - 0.5) * 9.5, z: z, r: 0.8 + r() * 0.8, h: 0.19 + r() * 0.17 }); }
    return list;
  })();
  function notchRock(x, z) {
    if (z > -175 || z < -203) return 0;
    var best = 0;
    for (var i = 0; i < NROCKS.length; i++) { var k = NROCKS[i], d = Math.hypot(x - k.x, z - k.z) / k.r; if (d < 1) best = Math.max(best, k.h * (1 - d * d)); }
    return best;
  }
  function pondAt(x, z) { var e = Math.pow((x - POND.x) / POND.rx, 2) + Math.pow((z - POND.z) / POND.rz, 2); return e < 1 ? POND.d * (1 - e) : 0; }
  function notchAt(x, z) {
    var t = -z, p = nearPath(NPATH, x, z), mask = clamp((26 - p.d) / 12, 0, 1) * clamp((291 - t) / 8, 0, 1);
    mask = mask * mask * (3 - 2 * mask);
    var h = t < 232 ? 0 : t < 252 ? (t - 232) * 0.12 : t < 266 ? 2.4 + (t - 252) * 0.55 : 10.1;
    var shelf = clamp((t - 233) / 3, 0, 1) * clamp((252 - t) / 3, 0, 1);         // the off-camber shelf: the ground leans hard to one side
    return Math.max(0, (h + (x - p.x) * 0.34 * shelf) * mask) - pondAt(x, z) + notchRock(x, z);   // never below the flat ground around it, or the Jeep sinks out of sight
  }
  function waterDepth(x, z) { return inside(NOTCH, x, z) ? pondAt(x, z) : inside(CREEK, x, z) ? 0.38 * Math.sin(Math.PI * (z - CREEK.z0) / (CREEK.z1 - CREEK.z0)) : 0; }
  // Day, dusk, night, and a foggy dawn. dark: how much the lamps matter.
  var TIMES = [{ n: 'Day', dark: 0, sky: 0x9fb0bd, fog: [140, 520] }, { n: 'Dusk', dark: 0.6, sky: 0xb9764f, fog: [110, 460] }, { n: 'Night', dark: 1, sky: 0x0a0d14, fog: [140, 520] }, { n: 'Dawn, and fog', dark: 0.4, sky: 0xaeb2ba, fog: [8, 85] }];

  function spurAt(x, z) {                                      // 'paved' | 'dirt' | null
    for (var j = 0; j < SPURS.length; j++) {
      var s = SPURS[j];
      for (var i = 0; i < s.pts.length - 1; i++) {
        var ax = s.pts[i][0], az = s.pts[i][1], bx = s.pts[i + 1][0] - ax, bz = s.pts[i + 1][1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
        if (Math.hypot(x - ax - bx * t, z - az - bz * t) < s.w) return s.paved ? 'paved' : 'dirt';
      }
    }
    return null;
  }
  function placeAt(x, z) { for (var i = 0; i < PLACES.length; i++) if (inside(PLACES[i].zone, x, z)) return PLACES[i]; return null; }
  // Dusty runs both yards, and is somehow always at the one you have just driven to.
  // What Dusty and the counter say when you pull in depends on what you have done to them, to the Jeep, and what the sky is doing.
  function greeting(place) {
    var d = REC.dusty = REC.dusty || { visits: 0, knocks: 0, late: 0, clean: 0 }, hurt = Object.keys(G.dmg).length, U = G.o.upgrades || {}, built = Object.keys(U).length, opts = [];
    if (place.kind === 'store') {
      if (G.rolls) opts.push('Is that grass in your roll bar? I am not asking.');
      if (hurt >= 3) opts.push('We sell a lot of front ends to you. Not complaining.');
      if (G.rain > 0.5) opts.push('Wipe your feet. Parts counter, not a creek.');
      if (TIMES[G.time].dark > 0.9) opts.push('Open late. Somebody always needs a bolt at midnight.');
      if (built >= 3) opts.push('That thing gets taller every time you come in.');
      if (d.late) opts.push('Dusty rang. He wants to know where his parts went. I said you looked lost.');
      opts.push(CLERK.hello, 'Counter is open. What broke?', 'Got the part number, or are we doing this by description?');
      return opts[Math.floor(Math.random() * Math.min(opts.length, 3))];
    }
    d.visits++; saveRec();
    if (d.visits === 1) return "New face. I'm Dusty. That's also the condition of the stock.";
    if (G.rolls) opts.push("You been on your side. I can tell by the mirror. And the everything.");
    if (d.knocks >= 2) opts.push("You're the one who rattles my carburetors. I counted. " + d.knocks + ' knocks.');
    if (d.late) opts.push('Still waiting on a delivery from ' + (d.late === 1 ? 'the other day' : 'several other days') + '. I have aged.');
    if (d.clean >= 3) opts.push('My best driver. My only driver. Same thing.');
    if (hurt >= 2) opts.push("I'd give you forty dollars for it. As it sits. Thirty-five if it drips.");
    if (G.muddy > 0.5) opts.push('You brought half the bog with you. Leave it by the gate, I can sell that.');
    if (G.rain > 0.5) opts.push('Good weather for rust. Best crop we grow.');
    if (TIMES[G.time].dark > 0.9) opts.push("We're closed. We're always closed. Come on in.");
    if (TIMES[G.time].n.indexOf('Dawn') === 0) opts.push("Can't see the geese in this fog. They can see you.");
    if (built >= 3) opts.push("Look at that. It's taller than my prices.");
    if (G.o.world && G.o.world.yard && G.o.world.yard(place.id).engine) opts.push("How's that motor I sold you? Don't tell me. I like you.");
    if (G.been.notch) opts.push('You been up the Notch. My granddaddy went up there once. Came down twice as fast.');
    if (d.visits > 6) opts.push('You again. I should charge rent.');
    if (!opts.length || Math.random() < 0.3) return pickLine(DUSTY.hello);
    return pickLine(opts);
  }
  var DUSTY = {
    hello: ["Don't ask how I beat you here.", 'Mind the geese. They ain\'t mine, they just work here.', 'Everything\'s for sale but the hat.', 'You want a engine or you want a GOOD engine? Costs the same.',
      'I knew you was coming. The knee told me.', 'Park anywhere. Not there.'],
    look: ['Look all you want. Lookin\'s free. Touchin\'s a dollar. I\'m joking. Am I?', 'That one ran when it was parked. Parked hard.', 'She\'ll tell you her secrets if you ask nice.',
      'My daddy sold that truck new. Twice.', 'Hm. Well. I wouldn\'t worry about that. I would, but I wouldn\'t.'],
    seen: ['You already looked. It ain\'t changed.'],
    haggleWin: ['Fine. FINE. You remind me of my sister. Take fifteen off.', 'Alright, but I\'m keeping the radiator cap. Sentimental.'],
    haggleLose: ['Now you\'ve gone and insulted the truck. Price went up.', 'For that, it\'s ten percent more. The geese agree.'],
    haggled: ['We done haggled. I got a memory like a steel trap. Rusty, but it shuts.'],
    bought: ['Sold! No refunds, no returns, no eye contact.', 'She\'s yours. I\'ll have the boy pull it. I\'m the boy.', 'Pleasure. If it knocks, that\'s just it saying hello.'],
    sold: ['That one\'s yours already. You forget quick.']
  };
  var CLERK = { hello: 'Parts counter. What do you need?', none: 'Nothing here under your name.', got: 'There you go. Sign here.', cb: 'Channel nineteen. Keep it clean.', have: 'You have one of those already.', up: 'It is in the back of your Jeep. Walt will make you fit it yourself, with a torque wrench.' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function inside(r, x, z, pad) { pad = pad || 0; return x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad; }
  function clock(min) { min = Math.round(min); return (min >= 60 ? Math.floor(min / 60) + ' h ' : '') + (min % 60) + ' min'; }

  // ---------- the road: a loop of two straights and two bends, driven with every bend to the left ----------
  // s = metres along the middle of the road from the west end of the near straight.
  function pathAt(s) {
    var c = Math.PI * RAD;
    if (s < L) return { x: -L / 2 + s, z: RAD, h: Math.PI / 2 };
    if (s < L + c) { var p = (s - L) / RAD; return { x: L / 2 + RAD * Math.sin(p), z: RAD * Math.cos(p), h: Math.PI / 2 + p }; }
    if (s < 2 * L + c) return { x: L / 2 - (s - L - c), z: -RAD, h: 1.5 * Math.PI };
    var q = (s - 2 * L - c) / RAD;
    return { x: -L / 2 - RAD * Math.sin(q), z: -RAD * Math.cos(q), h: 1.5 * Math.PI + q };
  }
  // Where a point is against the road: { seg: near | east | far | west, s, d: metres from the middle }.
  function roadAt(x, z) {
    var c = Math.PI * RAD;
    if (x > L / 2) return { seg: 'east', s: L + RAD * Math.atan2(x - L / 2, z), d: Math.abs(Math.hypot(x - L / 2, z) - RAD) };
    if (x < -L / 2) return { seg: 'west', s: 2 * L + c + RAD * Math.atan2(-(x + L / 2), -z), d: Math.abs(Math.hypot(x + L / 2, z) - RAD) };
    return z >= 0 ? { seg: 'near', s: x + L / 2, d: Math.abs(z - RAD) } : { seg: 'far', s: L + c + L / 2 - x, d: Math.abs(z + RAD) };
  }

  // ---------- jumps ----------
  // A ramp starts at (x, z), runs len metres along heading dir and rises to h at the lip. Most are dressed as something that belongs there.
  var JUMPS = [{ id: 'slab', x: -33.5, z: -55.5, dir: Math.PI, len: 8, w: 3.8, h: 1.15, p: 1.25 },        // a tilted rock slab on the creek bank: clear the water, if you are quick enough
    { id: 'trailer', x: 207, z: 7.5, dir: -Math.PI / 2, len: 9, w: 2.6, h: 1.2, p: 1 },                    // a tilt-bed trailer left on the verge outside Dusty's
    { id: 'hay', x: 95, z: -15, dir: Math.PI / 2, len: 7, w: 3.2, h: 1.0, p: 1 },                          // a barn door on hay bales, out in the field
    { id: 'berm', x: -10, z: 56.5, dir: Math.PI / 2, len: 14, w: 5, h: 1.3, p: 1.25 },                     // a grassy bank behind the power poles
    { id: 'kicker', x: 120, z: 22, dir: Math.PI, len: 6, w: 3.2, h: 1.3, p: 1 }];                          // and one that is not hiding
  JUMPS.forEach(function (j) { j.sin = Math.sin(j.dir); j.cos = Math.cos(j.dir); });
  function jumpHit(x, z) {
    for (var i = 0; i < JUMPS.length; i++) {
      var j = JUMPS[i], dx = x - j.x, dz = z - j.z, s = dx * j.sin + dz * j.cos;
      if (s >= 0 && s <= j.len && Math.abs(dx * j.cos - dz * j.sin) <= j.w / 2) return { j: j, y: j.h * Math.pow(s / j.len, j.p) };
    }
    return null;
  }
  function jumpAt(x, z) { if (x > -45 && x < 85 && Math.abs(z) < 40) return 0; var k = jumpHit(x, z); return k ? k.y : 0; }
  function nearJump(x, z) {                                    // the run-up and the landing: nothing grows there
    return JUMPS.some(function (j) { var dx = x - j.x, dz = z - j.z, s = dx * j.sin + dz * j.cos; return s > -26 && s < j.len + 34 && Math.abs(dx * j.cos - dz * j.sin) < 5.5; });
  }

  // ---------- mud ----------
  // Three bogs. High range will not pull out of one from a standstill: carry speed in, or use low range and a steady foot.
  var MUD = [{ x: 135, z: -28, r: 9 }, { x: -40, z: -117.5, r: 3.4 }, { x: 32, z: 57.5, r: 5.5 }];
  function mudAt(x, z, pad) { for (var i = 0; i < MUD.length; i++) if (Math.hypot(x - MUD[i].x, z - MUD[i].z) < MUD[i].r + (pad || 0)) return true; return false; }
  // What each surface gives: pull the tires can make in high and low range, the most it will corner and brake at, and what it costs to roll through (all m/s2).
  var GRIP = { road: { hi: 6.5, lo: 7, lat: 8.5, brake: 9.5, drag: 0 }, yard: { hi: 6.5, lo: 7, lat: 8.5, brake: 9.5, drag: 0 }, trail: { hi: 2.3, lo: 5.6, lat: 5.5, brake: 6.5, drag: 0.5 },
    grass: { hi: 3.2, lo: 5.6, lat: 5, brake: 6, drag: 0.9 }, water: { hi: 3.2, lo: 5.4, lat: 4, brake: 5, drag: 3.4 }, mud: { hi: 1.9, lo: 4.2, lat: 3.2, brake: 4, drag: 1.4 } };

  // ---------- records, and work for Dusty ----------
  // Kept on this computer, apart from the project: best jump off each ramp, best lap, best hill climb, parts runs done.
  var REC_KEY = 'shadetree.records', JUMPNAME = { slab: 'the rock slab', trailer: 'the trailer', hay: 'the barn door', berm: 'the berm', kicker: 'the dirt kicker' };
  function loadRec() { try { var r = JSON.parse(window.localStorage.getItem(REC_KEY)) || {}; r.jump = r.jump || {}; return r; } catch (e) { return { jump: {} }; } }
  function saveRec() { try { window.localStorage.setItem(REC_KEY, JSON.stringify(REC)); } catch (e) { /* private window */ } }
  var REC = loadRec();
  function mmss(s) { return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60).toFixed(1); }
  var CARGO = ['a crate of carburetors', 'a rebuilt alternator', 'four hubcaps, matching, nearly', 'a windshield for a truck nobody makes', 'a box of glass fuses', 'a radiator, mostly sealed', 'a transfer case shift knob collection'];
  var LAPX = -60;                                              // the lap line, across the straight past the shop

  // ---------- the ground off the road ----------
  // The ledge: a steep rock face on its east side, a flat top, and a long ramp down to the west.
  function ledgeAt(x, z) {
    if (x <= LEDGE.x0 || x >= LEDGE.x1 || z <= LEDGE.z0 || z >= LEDGE.z1) return 0;
    var k = x > LEDGE.x1 - 1 ? LEDGE.x1 - x : x < LEDGE.x0 + 5 ? (x - LEDGE.x0) / 5 : 1;
    return LEDGE.h * clamp(k, 0, 1) * clamp(Math.min(z - LEDGE.z0, LEDGE.z1 - z), 0, 1);
  }
  // The big hills round the edge of the map. They are real ground: you can drive up them.
  var BGH = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { var a = i / 10 * Math.PI * 2 + 0.3; return { x: 50 + Math.cos(a) * 480, z: -90 + Math.sin(a) * 400, R: 95 + 8 * ((i * 7) % 5), H: 12 + 4.5 * ((i * 3) % 5) }; });   // R: how far out the foot is; H: how tall
  function bigHill(x, z) {
    var best = 0;
    for (var i = 0; i < BGH.length; i++) { var b = BGH[i], dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz; if (d2 < b.R * b.R) { var c = Math.cos(Math.PI * Math.sqrt(d2) / (2 * b.R)); best = Math.max(best, b.H * c * c); } }   // a gentle foot, a steep middle, a round top
    return best;
  }
  function ground(x, z) {
    if (inside(NOTCH, x, z)) return notchAt(x, z);
    if (!inside(PATCH, x, z)) return bigHill(x, z) + jumpAt(x, z) + rockAt(x, z) - (inside(CREEK, x, z) ? 0.38 * Math.sin(Math.PI * (z - CREEK.z0) / (CREEK.z1 - CREEK.z0)) : 0);
    var dx = x - HILL.x, dz = z - HILL.z;
    return HILL.h * Math.exp(-(dx * dx + dz * dz) / (2 * HILL.s * HILL.s)) + ledgeAt(x, z);
  }
  function trailDist(x, z) {
    var best = 1e9;
    for (var i = 0; i < TRAIL.length - 1; i++) {
      var ax = TRAIL[i][0], az = TRAIL[i][1], bx = TRAIL[i + 1][0] - ax, bz = TRAIL[i + 1][1] - az;
      var t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t));
    }
    return best;
  }
  // What the wheels are on: road | yard | trail | grass.
  function surface(x, z) {
    if (roadAt(x, z).d < HALF + 0.5) return 'road';
    if (inside(LOT, x, z, 0.2) || inside(WAY, x, z, 0.4) || placeAt(x, z)) return 'yard';
    if (jumpAt(x, z) > 0) return 'trail';
    if (mudAt(x, z)) return 'mud';
    if (inside(NOTCH, x, z)) return pondAt(x, z) > 0.1 ? 'water' : nearPath(NPATH, x, z).d < 3.4 ? 'trail' : 'grass';
    if (inside(CREEK, x, z)) return 'water';
    var sp = spurAt(x, z);
    if (sp) return sp === 'paved' ? 'road' : 'trail';
    return inside(PATCH, x, z) && (trailDist(x, z) < 3 || ledgeAt(x, z) > 0) ? 'trail' : 'grass';
  }

  // ---------- building the world ----------
  function mat(color, o) { return new THREE.MeshLambertMaterial(Object.assign({ color: color }, o || {})); }
  function use(m) { return typeof m === 'number' ? mat(m) : m; }
  function box(parent, w, h, d, x, y, z, m) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), use(m));
    mesh.position.set(x, y, z); parent.add(mesh);
    return mesh;
  }
  function cyl(parent, r, h, x, y, z, m, r2, seg) {
    var mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2 == null ? r : r2, r, h, seg || 14), use(m));
    mesh.position.set(x, y, z); parent.add(mesh);
    return mesh;
  }
  function flat(parent, w, d, x, z, m, y) {
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), use(m));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y == null ? 0.02 : y, z); parent.add(mesh);
    return mesh;
  }
  function disc(parent, r, x, z, m, y) {
    var mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 16), use(m));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y || 0.03, z); parent.add(mesh);
    return mesh;
  }
  // A painted board: text drawn on a canvas.
  function board(parent, lines, w, h, bg, fg, x, y, z, turn, font) {
    var c = document.createElement('canvas'), k = 96;
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    var g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach(function (t, i) {
      var size = Math.min(c.height / lines.length * 0.78, c.width / Math.max(2, t.length) * 1.5);
      g.font = (font || 'bold') + ' ' + Math.round(size) + 'px Arial, sans-serif';
      g.fillText(t, c.width / 2, c.height * (i + 0.5) / lines.length);
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
    mesh.position.set(x, y, z); mesh.rotation.y = turn || 0; parent.add(mesh);
    return mesh;
  }
  function rng(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function buildRoad(sc) {
    var road = mat(0x2f3134), white = new THREE.MeshBasicMaterial({ color: 0xd8d8d0 }), i;
    flat(sc, L, HALF * 2, 0, RAD, road); flat(sc, L, HALF * 2, 0, -RAD, road);
    [[L / 2, -Math.PI / 2], [-L / 2, Math.PI / 2]].forEach(function (e) {
      var ring = new THREE.Mesh(new THREE.RingGeometry(RAD - HALF, RAD + HALF, 56, 1, e[1], Math.PI), road);
      ring.rotation.x = -Math.PI / 2; ring.position.set(e[0], 0.02, 0); sc.add(ring);
    });
    flat(sc, WAY.x1 - WAY.x0, WAY.z1 - WAY.z0, (WAY.x0 + WAY.x1) / 2, (WAY.z0 + WAY.z1) / 2, 0x77726a, 0.015);
    for (var s = 4; s < 2 * L + 2 * Math.PI * RAD; s += 9) {
      var p = pathAt(s), dash = flat(sc, 0.16, 3, p.x, p.z, white, 0.03);
      dash.rotation.z = p.h;
    }
    // stop line and box at the end of the near straight
    var x0 = -L / 2 + STOP.s0, x1 = -L / 2 + STOP.s1;
    flat(sc, 0.5, HALF * 2, x1 + 0.25, RAD, white, 0.03);
    flat(sc, x1 - x0, 0.14, (x0 + x1) / 2, RAD - HALF + 0.3, white, 0.03); flat(sc, x1 - x0, 0.14, (x0 + x1) / 2, RAD + HALF - 0.3, white, 0.03);
    flat(sc, 0.14, HALF * 2 - 0.6, x0, RAD, white, 0.03);
    var post = mat(0x8a8d90);
    cyl(sc, 0.05, 2.3, x1, 1.15, RAD + HALF + 1.2, post);
    var oct = cyl(sc, 0.42, 0.04, x1 - 0.05, 2.2, RAD + HALF + 1.2, new THREE.MeshBasicMaterial({ color: 0xb3261e }), null, 8);
    oct.rotation.z = Math.PI / 2; oct.rotation.x = Math.PI / 8;
    board(sc, ['STOP'], 0.62, 0.26, '#b3261e', '#ffffff', x1 - 0.08, 2.2, RAD + HALF + 1.2, -Math.PI / 2);
    cyl(sc, 0.05, 2.2, -28, 1.1, RAD + HALF + 1.2, post);
    board(sc, ['SPEED', '45'], 0.6, 0.8, '#f2f2ee', '#111111', -28.06, 2.2, RAD + HALF + 1.2, -Math.PI / 2);
    cyl(sc, 0.05, 2.2, 24, 1.1, -RAD - HALF - 1.2, post);
    board(sc, ['BUMP', '15'], 0.7, 0.8, '#e8b923', '#111111', 24.06, 2.2, -RAD - HALF - 1.2, Math.PI / 2);
    // speed bump across the far straight
    box(sc, 0.9, 0.12, HALF * 2, 0, 0.06, -RAD, 0xd9a514);
    for (i = -3; i <= 3; i += 2) box(sc, 0.92, 0.125, 0.5, 0, 0.06, -RAD + i, 0x1c1c1c);
  }

  function buildCones(sc) {
    var list = [], spots = [[1.4, -RAD - HALF - 0.5], [-1.4, -RAD - HALF - 0.5], [1.4, -RAD + HALF + 0.5], [-1.4, -RAD + HALF + 0.5],
      [-L / 2 + STOP.s0, RAD - HALF - 0.4], [-L / 2 + STOP.s1, RAD - HALF - 0.4], [WAY.x0 - 0.7, 49.6], [WAY.x1 + 0.7, 49.6]];
    spots.forEach(function (p) {
      var g = new THREE.Group();
      box(g, 0.42, 0.04, 0.42, 0, 0.02, 0, 0x1c1c1c);
      cyl(g, 0.17, 0.6, 0, 0.32, 0, 0xe8601c, 0.03);
      g.position.set(p[0], 0, p[1]); sc.add(g);
      list.push({ x: p[0], z: p[1], mesh: g, down: false });
    });
    return list;
  }

  function buildYard(sc, world) {
    var r = rng(7), i, shell = [];
    function wall(w, h, d, x, y, z, color) { var m = mat(color, { transparent: true }); shell.push(m); return box(sc, w, h, d, x, y, z, m); }
    flat(sc, LOT.x1 - LOT.x0, LOT.z1 - LOT.z0, (LOT.x0 + LOT.x1) / 2, (LOT.z0 + LOT.z1) / 2, 0x6c675e, 0.012);
    flat(sc, 9, 6.6, -66.8, 61.2, 0x86837b, 0.016);                                   // cracked concrete apron
    [[-64, 60, 0.2], [-68.5, 62.5, -0.5], [-66, 58.8, 1.1]].forEach(function (c) { var k = flat(sc, 0.06, 3.4, c[0], c[1], 0x4a4843, 0.02); k.rotation.z = c[2]; });
    [[-66.5, 63.2, 0.8], [-67.4, 66.5, 0.6], [-65.6, 60.4, 0.45], [-60.5, 59.5, 0.5]].forEach(function (o) { disc(sc, o[2], o[0], o[1], 0x2a2724, 0.024); });
    // the garage: a lean-to that has been patched more often than painted
    var gx = (GAR.x0 + GAR.x1) / 2, gz = (GAR.z0 + GAR.z1) / 2, gw = GAR.x1 - GAR.x0, gd = GAR.z1 - GAR.z0, H = 2.9;
    flat(sc, gw, gd, gx, gz, 0x5b5852, 0.018);
    wall(gw, H, 0.22, gx, H / 2, GAR.z1, 0xb3ac99);
    wall(0.22, H, gd, GAR.x0, H / 2, gz, 0xa9a28f); wall(0.22, H, gd, GAR.x1, H / 2, gz, 0xb9b2a0);
    wall(DOOR.x0 - GAR.x0, H, 0.22, (GAR.x0 + DOOR.x0) / 2, H / 2, GAR.z0, 0xb3ac99);
    wall(GAR.x1 - DOOR.x1, H, 0.22, (DOOR.x1 + GAR.x1) / 2, H / 2, GAR.z0, 0x8e9194);
    wall(DOOR.x1 - DOOR.x0, 0.6, 0.22, (DOOR.x0 + DOOR.x1) / 2, H - 0.3, GAR.z0, 0xa9a28f);
    wall(2.2, 1.3, 0.05, GAR.x1 + 0.13, 1.4, gz + 0.6, 0x7a4a2c).rotation.y = Math.PI / 2;    // rusty sheet screwed over a hole
    wall(1.6, 1.1, 0.05, GAR.x0 + 1.4, 1.9, GAR.z1 + 0.13, 0x8e9194);
    var roof = wall(gw + 0.9, 0.12, gd + 1.2, gx, H + 0.3, gz - 0.1, 0x6b4634); roof.rotation.z = 0.07;
    var tarp = wall(2.6, 0.05, 3, gx + 1.2, H + 0.3, gz + 1, 0x2f5fa8); tarp.rotation.z = 0.07;
    var tyre = cyl(sc, 0.36, 0.22, gx + 1.3, H + 0.5, gz + 1.2, mat(0x17181a, { transparent: true })); shell.push(tyre.material);
    board(sc, ["WALT'S"], 2.6, 0.55, '#d9d2bd', '#7a2a1c', (DOOR.x0 + DOOR.x1) / 2 + 0.1, H + 0.75, GAR.z0 - 0.14, Math.PI, 'italic bold').rotation.z = 0.045;
    box(sc, gw - 0.6, 0.9, 0.7, gx, 0.45, GAR.z1 - 0.5, 0x5a4632);                     // workbench across the back
    box(sc, 1.1, 0.25, 0.5, gx - 1.6, 1.05, GAR.z1 - 0.5, 0xb3261e);
    box(sc, 0.5, 1.7, 0.4, GAR.x0 + 0.45, 0.85, GAR.z1 - 1.6, 0x4c5a66);
    cyl(sc, 0.012, 0.7, gx, H - 0.35, gz, 0x1c1c1c);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
    bulb.position.set(gx, H - 0.75, gz); sc.add(bulb);
    var lamp = new THREE.PointLight(0xffd9a0, 0.7, 11); lamp.position.set(gx, H - 0.8, gz); sc.add(lamp);
    cyl(sc, 0.05, H, GAR.x1 + 0.2, H / 2, GAR.z0 + 0.1, 0x6f7479).rotation.z = 0.06;   // a downpipe that has given up
    world.boxes.push({ x0: GAR.x0 - 0.11, x1: GAR.x1 + 0.11, z0: GAR.z1 - 0.9, z1: GAR.z1 + 0.11 },
      { x0: GAR.x0 - 0.11, x1: GAR.x0 + 0.11, z0: GAR.z0, z1: GAR.z1 }, { x0: GAR.x1 - 0.11, x1: GAR.x1 + 0.11, z0: GAR.z0, z1: GAR.z1 },
      { x0: GAR.x0, x1: DOOR.x0, z0: GAR.z0 - 0.11, z1: GAR.z0 + 0.11 }, { x0: DOOR.x1, x1: GAR.x1, z0: GAR.z0 - 0.11, z1: GAR.z0 + 0.11 });
    // chain-link fence hard against everything, one gate
    var wire = mat(0x9aa0a6, { transparent: true, opacity: 0.32, side: THREE.DoubleSide }), postM = mat(0x6f7479);
    function fence(x0, z0, x1, z1) {
      var len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 3)), along = x0 !== x1;
      box(sc, along ? len : 0.04, 1.7, along ? 0.04 : len, (x0 + x1) / 2, 0.9, (z0 + z1) / 2, wire);
      box(sc, along ? len : 0.05, 0.05, along ? 0.05 : len, (x0 + x1) / 2, 1.76, (z0 + z1) / 2, postM);
      for (var k = 0; k <= n; k++) cyl(sc, 0.04, 1.85, x0 + (x1 - x0) * k / n, 0.92, z0 + (z1 - z0) * k / n, postM).rotation.z = (r() - 0.5) * 0.08;
      world.boxes.push({ x0: Math.min(x0, x1) - 0.1, x1: Math.max(x0, x1) + 0.1, z0: Math.min(z0, z1) - 0.1, z1: Math.max(z0, z1) + 0.1 });
    }
    fence(LOT.x0, LOT.z0, WAY.x0, LOT.z0); fence(WAY.x1, LOT.z0, LOT.x1, LOT.z0);
    fence(LOT.x0, LOT.z0, LOT.x0, LOT.z1); fence(LOT.x1, LOT.z0, LOT.x1, LOT.z1); fence(LOT.x0, LOT.z1, LOT.x1, LOT.z1);
    var gate = box(sc, 4.2, 1.6, 0.05, WAY.x1 + 1.9, 0.9, LOT.z0 - 1.0, wire); gate.rotation.y = 0.5;       // gate propped open
    // junk
    function drum(x, z, color) { cyl(sc, 0.3, 0.9, x, 0.45, z, color); world.rounds.push({ x: x, z: z, r: 0.34 }); }
    drum(-71.6, 58, 0x2f6f8f); drum(-71.5, 58.8, 0x7a4a2c); drum(-53, 60.6, 0x3f6b3a);
    for (i = 0; i < 4; i++) cyl(sc, 0.36, 0.22, -61.9 + (r() - 0.5) * 0.08, 0.11 + i * 0.22, 63.6 + (r() - 0.5) * 0.08, 0x17181a);
    world.rounds.push({ x: -61.9, z: 63.6, r: 0.4 });
    for (i = 0; i < 5; i++) box(sc, 1.2, 0.14, 1, -71.9, 0.07 + i * 0.15, 62.6 + (r() - 0.5) * 0.15, 0x8a6f4a).rotation.y = (r() - 0.5) * 0.3;
    world.boxes.push({ x0: -72.6, x1: -71.3, z0: 62, z1: 63.2 });
    // a parts car on blocks that is never going to be finished
    var hulk = new THREE.Group();
    box(hulk, 1.7, 0.6, 4.1, 0, 0.9, 0, 0x7d3b2a); box(hulk, 1.5, 0.55, 1.9, 0, 1.45, -0.3, 0x6f3626); box(hulk, 1.72, 0.1, 1.3, 0, 1.2, 1.4, 0x8e9194);
    [[-0.7, 1.4], [0.7, 1.4], [-0.7, -1.4], [0.7, -1.4]].forEach(function (b) { box(hulk, 0.4, 0.6, 0.4, b[0], 0.3, b[1], 0x8f8f8a); });
    hulk.position.set(-56.4, 0, 67.6); hulk.rotation.y = 0.12;
    if (!(CARS && CARS.order.length > 1)) sc.add(hulk);                                 // with two cars, the one you are not driving is parked in its place
    world.boxes.push({ x0: -57.5, x1: -55.3, z0: 65.4, z1: 69.8 });
    box(sc, 1.9, 1.2, 1.1, -61.2, 0.6, 70.9, 0x3a5a40); world.boxes.push({ x0: -62.2, x1: -60.2, z0: 70.3, z1: 71.5 });   // skip
    for (i = 0; i < 26; i++) {                                                         // weeds along the fence
      var side = i % 3, wx = side === 0 ? LOT.x0 + 0.3 : side === 1 ? LOT.x1 - 0.3 : LOT.x0 + r() * 20, wz = side === 2 ? LOT.z1 - 0.3 : LOT.z0 + r() * 15.5;
      cyl(sc, 0.16, 0.3 + r() * 0.4, wx, 0.2, wz, 0x55703a, 0.01, 6);
    }
    return shell;
  }

  function buildScenery(sc, world) {
    var r = rng(21), trunk = mat(0x4b3a2b), leaf = [mat(0x3f5a35), mat(0x4a6638), mat(0x36502f)], n = 0, i;
    while (n < 110) {
      var x = (r() - 0.5) * 520, z = (r() - 0.5) * 300;
      if (nearJump(x, z) || mudAt(x, z, 4) || inside(NOTCH, x, z, 3) || (x < -64 && x > -80 && z < -120 && z > -170) || roadAt(x, z).d < 10 || inside(LOT, x, z, 6) || inside(WAY, x, z, 8) || inside(PATCH, x, z, 2) || inside(STORE, x, z, 5) || inside(YARD.east, x, z, 5) || inside(YARD.creek, x, z, 5) || inside(CREEK, x, z, 2) ||
        (x > 80 && x < 100 && z > 45 && z < 90) || (x > 165 && x < 215 && Math.abs(z) < 9) || (x > -55 && x < -27 && z < -45 && z > -128)) continue;
      var h = 4 + r() * 5;
      cyl(sc, 0.25, h * 0.4, x, h * 0.2, z, trunk);
      world.rounds.push({ x: x, z: z, r: 0.3, a: true });
      cyl(sc, 1.4 + r() * 1.2, h, x, h * 0.4 + h / 2, z, leaf[n % 3], 0.05, 8);
      n++;
    }
    for (i = -110; i <= 110; i += 44) {                                                 // power poles along the near straight
      if (Math.abs(i + 56) < 12) continue;
      cyl(sc, 0.13, 8, i, 4, RAD + HALF + 3, 0x4b3a2b); world.rounds.push({ x: i, z: RAD + HALF + 3, r: 0.16 }); box(sc, 0.1, 0.1, 2, i, 7.6, RAD + HALF + 3, 0x4b3a2b);
    }
    box(sc, 264, 0.02, 0.025, 0, 7.5, RAD + HALF + 2.1, 0x1c1c1c); box(sc, 264, 0.02, 0.025, 0, 7.5, RAD + HALF + 3.9, 0x1c1c1c);
    BGH.forEach(function (b) {                                                          // the hills round the edge: the same shape the wheels feel
      var hg = new THREE.PlaneGeometry(2 * b.R, 2 * b.R, 44, 44), hp, hi;
      hg.rotateX(-Math.PI / 2); hp = hg.attributes.position;
      for (hi = 0; hi < hp.count; hi++) hp.setY(hi, bigHill(hp.getX(hi) + b.x, hp.getZ(hi) + b.z) + 0.02);
      hg.computeVertexNormals();
      var hill = new THREE.Mesh(hg, mat(0x566546)); hill.position.set(b.x, 0, b.z); sc.add(hill);
    });
  }

  function buildNotch(sc, world) {
    var w = NOTCH.x1 - NOTCH.x0, d = NOTCH.z1 - NOTCH.z0, cx = (NOTCH.x0 + NOTCH.x1) / 2, cz = (NOTCH.z0 + NOTCH.z1) / 2, r = rng(8), i;
    var geo = new THREE.PlaneGeometry(w, d, w, d);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (i = 0; i < pos.count; i++) {
      var x = pos.getX(i) + cx, z = pos.getZ(i) + cz, pd = nearPath(NPATH, x, z).d, steep = -z > 252 && -z < 266 && pd < 5 || pd > 5.5 && Math.max(Math.abs(notchAt(x + 1, z) - notchAt(x - 1, z)), Math.abs(notchAt(x, z + 1) - notchAt(x, z - 1))) > 1.3 && notchAt(x, z) > 0.5;
      pos.setY(i, notchAt(x, z) - notchRock(x, z) + 0.014);
      c.setHex(steep ? 0x8d8a84 : pd < 2.6 ? 0x8a6f4a : 0x5f6c47).multiplyScalar(0.92 + r() * 0.15);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    var nm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); nm.position.set(cx, 0, cz); sc.add(nm);   // the heights were worked out for the Notch: put the ground there too
    NROCKS.forEach(function (k) { var m = new THREE.Mesh(new THREE.SphereGeometry(k.r, 7, 5), mat(r() < 0.5 ? 0x77746c : 0x8a867b)); m.scale.y = k.h / k.r; m.position.set(k.x, 0, k.z); m.rotation.y = r() * 3; sc.add(m); });
    for (var z2 = -176; z2 > -204; z2 -= 2.4) [-1, 1].forEach(function (s) {       // walls of boulders: the garden cannot be driven round
      var bx = nearPath(NPATH, -70, z2).x + s * (7 + r() * 0.8), rr = 1.1 + r() * 0.5, m = new THREE.Mesh(new THREE.SphereGeometry(rr, 7, 5), mat(0x6c6a63));
      m.scale.y = 0.8; m.position.set(bx, 0.2, z2); m.rotation.y = r() * 3; sc.add(m); world.rounds.push({ x: bx, z: z2, r: rr * 0.9 });
    });
    var pond = new THREE.Mesh(new THREE.CircleGeometry(1, 24), mat(0x2f6680, { transparent: true, opacity: 0.86 }));
    pond.rotation.x = -Math.PI / 2; pond.scale.set(POND.rx * 0.97, POND.rz * 0.97, 1); pond.position.set(POND.x, 0.05, POND.z); sc.add(pond);
    signpost(sc, ['THE NOTCH', 'built rigs only'], -68, -168, Math.PI / 2);
    signpost(sc, ['DEEP WATER'], -60, -211, Math.PI / 2);
    // the top: a flag, a bench, and the whole valley
    var ty = notchAt(NTOP.x, NTOP.z);
    cyl(sc, 0.05, 4, NTOP.x + 3, ty + 2, NTOP.z - 3, 0xd8d8d8); box(sc, 1.1, 0.6, 0.03, NTOP.x + 3.55, ty + 3.6, NTOP.z - 3, 0xc9302a);
    box(sc, 1.8, 0.08, 0.45, NTOP.x - 3, ty + 0.5, NTOP.z - 4, 0x6b4a2e); box(sc, 1.8, 0.5, 0.08, NTOP.x - 3, ty + 0.8, NTOP.z - 4.25, 0x6b4a2e);
    box(sc, 0.1, 0.5, 0.4, NTOP.x - 3.8, ty + 0.25, NTOP.z - 4, 0x3a2a1c); box(sc, 0.1, 0.5, 0.4, NTOP.x - 2.2, ty + 0.25, NTOP.z - 4, 0x3a2a1c);
    world.rounds.push({ x: NTOP.x + 3, z: NTOP.z - 3, r: 0.2, a: true });
  }
  // Lamps that come on after dark: the shop, the parts counter, both yards. A fire in a drum at the creek yard.
  function buildLights(sc, world) {
    world.poles = [];
    function post(x, z, h) {
      cyl(sc, 0.07, h, x, h / 2, z, 0x4a4e54); box(sc, 0.9, 0.06, 0.06, x + 0.4, h, z, 0x4a4e54);
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0x77736a })); bulb.position.set(x + 0.8, h - 0.12, z); sc.add(bulb);
      var light = new THREE.PointLight(0xffd9a0, 0, 34, 1.4); light.position.set(x + 0.8, h - 0.4, z); sc.add(light);
      world.rounds.push({ x: x, z: z, r: 0.14 }); world.poles.push({ light: light, bulb: bulb, k: 1 });
    }
    post(LOT.x1 + 1.2, LOT.z0 + 2, 5.5); post(LOT.x0 - 1.2, LOT.z0 + 6, 5.5);
    post(STORE.x0 - 1, STORE.z0 + 1, 5.5); post(STORE.x1 + 1, STORE.z0 + 1, 5.5);
    post(YARD.east.x0 - 1.5, -7, 5.5); post(YARD.east.x0 + 24, 20, 5.5);
    post(YARD.creek.x0 + 30, YARD.creek.z1 + 1.5, 5.5);
    var fx = YARD.creek.x0 + 12, fz = YARD.creek.z1 - 8;                           // Dusty's fire drum
    cyl(sc, 0.32, 0.9, fx, 0.45, fz, 0x3a2a22); world.rounds.push({ x: fx, z: fz, r: 0.36 });
    var flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.6, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a })); flame.position.set(fx, 1.1, fz); sc.add(flame);
    var fire = new THREE.PointLight(0xff8a3a, 0.5, 20, 1.5); fire.position.set(fx, 1.4, fz); sc.add(fire);
    world.fire = { light: fire, flame: flame };
    // rain: streaks falling in a box that follows the camera
    var N = 420, rp = new Float32Array(N * 6), rr = rng(4);
    for (var i = 0; i < N; i++) { var x = (rr() - 0.5) * 44, y = rr() * 22, z = (rr() - 0.5) * 44; rp.set([x, y, z, x + 0.05, y - 0.7, z], i * 6); }
    world.rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rp, 3)), new THREE.LineBasicMaterial({ color: 0xc9d6de, transparent: true, opacity: 0 }));
    world.rain.frustumCulled = false; world.rain.visible = false; sc.add(world.rain);
  }

  function buildJumps(sc) {
    var r = rng(77);
    JUMPS.forEach(function (j) {
      var g = new THREE.Group(), tilt = -Math.atan(j.h / j.len), run = Math.hypot(j.len, j.h), i;
      g.position.set(j.x, 0, j.z); g.rotation.y = j.dir; sc.add(g);                  // inside the group: z runs up the ramp, x across it
      function wedge(color) {                                                        // a solid ramp that follows the real profile
        var v = [], n = 10, hw = j.w / 2;
        function quad(a, b, c, d) { v.push.apply(v, a.concat(b, c, a, c, d)); }
        for (i = 0; i < n; i++) {
          var z0 = j.len * i / n, z1 = j.len * (i + 1) / n, y0 = j.h * Math.pow(i / n, j.p), y1 = j.h * Math.pow((i + 1) / n, j.p);
          quad([-hw, y0, z0], [hw, y0, z0], [hw, y1, z1], [-hw, y1, z1]);
          quad([-hw, 0, z0], [-hw, y0, z0], [-hw, y1, z1], [-hw, 0, z1]); quad([hw, 0, z1], [hw, y1, z1], [hw, y0, z0], [hw, 0, z0]);
        }
        quad([hw, 0, j.len], [-hw, 0, j.len], [-hw, j.h, j.len], [hw, j.h, j.len]);
        var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
        var m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide, flatShading: true })); g.add(m); return m;
      }
      function deck(color, thick) { var m = box(g, j.w, thick, run, 0, j.h / 2 - thick / 2, j.len / 2, color); m.rotation.x = tilt; return m; }
      if (j.id === 'slab') {
        wedge(0x8d8a84);
        for (i = 0; i < 7; i++) { var k = new THREE.Mesh(new THREE.SphereGeometry(0.4 + r() * 0.5, 6, 5), mat(i % 2 ? 0x7d7a72 : 0x8f8b80)); k.position.set((i % 2 ? 1 : -1) * (j.w / 2 + 0.3 + r() * 0.8), 0.1, 1 + r() * 7); k.scale.y = 0.6; g.add(k); }
      } else if (j.id === 'berm') {
        wedge(0x5a6843);
        for (i = 0; i < 6; i++) { var b = new THREE.Mesh(new THREE.SphereGeometry(0.5 + r() * 0.4, 7, 5), mat(i % 2 ? 0x3f5a35 : 0x4a6638)); b.position.set(j.w / 2 + 0.2 + r() * 0.5, 0.3, 1 + i * 2.3 + r()); b.scale.y = 0.75; g.add(b); }
        for (i = 0; i < 5; i++) box(g, 0.1, 1.1, 0.1, j.w / 2 + 1.3, 0.55, i * 3.4, 0x6b5438);                  // what is left of a fence
        box(g, 0.05, 0.08, 13.6, j.w / 2 + 1.3, 0.9, 6.8, 0x6b5438);
      } else if (j.id === 'trailer') {
        deck(0x6b5438, 0.1);
        [-1, 1].forEach(function (sd) { var rail = box(g, 0.12, 0.16, run, sd * (j.w / 2 + 0.06), j.h / 2 - 0.05, j.len / 2, 0x9a5a22); rail.rotation.x = tilt;
          cyl(g, 0.36, 0.24, sd * (j.w / 2 + 0.2), 0.36, 4.6, 0x17181a, null, 12).rotation.z = Math.PI / 2; });
        box(g, j.w * 0.7, 0.12, 0.12, 0, 0.36, 4.6, 0x3a3a3a);
        box(g, 0.14, j.h - 0.1, 0.14, 0, (j.h - 0.1) / 2, j.len - 0.3, 0x6f7479); box(g, 0.5, 0.05, 0.5, 0, 0.03, j.len - 0.3, 0x6f7479);   // the jack holding the nose up
        box(g, 0.12, 0.12, 1.5, 0, j.h - 0.12, j.len + 0.7, 0x9a5a22);                                         // hitch
      } else if (j.id === 'hay') {
        deck(0x7a5a38, 0.08);
        [[-0.9, 3.3, 0.4], [0.9, 3.3, 0.4], [-0.9, 5.0, 0.62], [0.9, 5.0, 0.62]].forEach(function (b) { box(g, 1.2, b[2], 0.8, b[0], b[2] / 2, b[1], 0xc9a94e); });
        cyl(g, 0.47, j.w - 0.2, 0, 0.47, 6.45, 0xc4a246, null, 14).rotation.z = Math.PI / 2;
        [[2.6, 2], [3.1, 5.5], [-2.7, 6.5]].forEach(function (b) { cyl(g, 0.55, 1.2, b[0], 0.55, b[1], 0xc4a246, null, 14).rotation.x = Math.PI / 2; });
      } else {
        wedge(0x8a6f4a);
        [-1, 1].forEach(function (sd) { for (i = 0; i < 6; i++) box(g, 0.04, 0.2, 0.55, sd * (j.w / 2 + 0.02), j.h * (i + 0.5) / 6 * 0.8, (i + 0.5), i % 2 ? 0xe6e6e0 : 0xc0392b).rotation.x = tilt; });
        cyl(sc, 0.05, 2.6, j.x + 2.6, 1.3, j.z + 2, 0x6f7479);
        board(sc, ['JUMP', '>>>'], 1.6, 1, '#c0392b', '#f2e6c8', j.x + 2.6, 2.4, j.z + 2, 0); board(sc, ['JUMP', '>>>'], 1.6, 1, '#c0392b', '#f2e6c8', j.x + 2.6, 2.4, j.z + 2, Math.PI);
      }
    });
  }

  // The infield: a hill, a rock ledge and a dirt trail over both, drawn as one sheet of ground.
  function buildTrail(sc) {
    var w = PATCH.x1 - PATCH.x0, d = PATCH.z1 - PATCH.z0, cx = (PATCH.x0 + PATCH.x1) / 2, cz = (PATCH.z0 + PATCH.z1) / 2, r = rng(3);
    var geo = new THREE.PlaneGeometry(w, d, w, d);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
      pos.setY(i, ground(x, z) + 0.012);
      c.setHex(ledgeAt(x, z) > 0.03 ? 0x8d8a84 : trailDist(x, z) < 2.3 ? 0x8a6f4a : 0x5f6c47).multiplyScalar(0.93 + r() * 0.14);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.position.set(cx, 0, cz); sc.add(mesh);
    var top = ground(HILL.x, HILL.z);
    cyl(sc, 0.04, 2.6, HILL.x + 2.5, top + 1.3, HILL.z - 2.5, 0xd8d8d0);
    box(sc, 0.9, 0.5, 0.03, HILL.x + 2.95, top + 2.3, HILL.z - 2.5, new THREE.MeshBasicMaterial({ color: 0xc0392b }));
    cyl(sc, 0.05, 2.2, TRAIL[0][0] + 3.4, 1.1, RAD - HALF - 1.2, 0x8a8d90);
    board(sc, ['TRAIL', '4-LO'], 0.9, 0.8, '#5a4632', '#f2e6c8', TRAIL[0][0] + 3.34, 2.2, RAD - HALF - 1.2, -Math.PI / 2);
    for (i = 0; i < 9; i++) {                                                          // loose rocks beside the ledge
      var rx = LEDGE.x0 + r() * (LEDGE.x1 - LEDGE.x0), side = i % 2 ? LEDGE.z0 - 0.8 - r() * 1.5 : LEDGE.z1 + 0.8 + r() * 1.5;
      var rock = new THREE.Mesh(new THREE.SphereGeometry(0.3 + r() * 0.5, 6, 5), mat(0x7f7c76));
      rock.position.set(rx, 0.1, side); rock.scale.y = 0.6; sc.add(rock);
    }
  }

  // The second car: a low two-door liftback. Same named pieces as the Jeep, so dents, mud and broken lamps land on it the same way.
  function buildLiftback(sc) {
    var car = new THREE.Group(), body = new THREE.Group(), paint = mat(0x17181b), dark = mat(0x0c0d0f), flare = mat(0x24262b), i, P = {};
    car.rotation.order = 'YXZ';
    car.add(body);
    box(body, 1.56, 0.16, 4.0, 0, 0.36, 0, dark);
    box(body, 1.72, 0.4, 2.5, 0, 0.64, -0.85, paint);                         // doors and rear quarters
    box(body, 1.66, 0.38, 1.6, 0, 0.63, 1.2, paint);                          // nose
    box(body, 0.9, 0.26, 1.1, 0, 0.66, 1.2, 0x3f6b8f);                        // the six, long and narrow
    // wheel-arch flares: a flat top and two ends that follow the tire down. The front pair bend with the fenders.
    function arch(x, z) {
      var m = box(body, 0.13, 0.06, 0.5, x, 0.665, z, flare);
      box(m, 0.13, 0.06, 0.3, 0, -0.09, 0.35, flare).rotation.x = 0.8; box(m, 0.13, 0.06, 0.3, 0, -0.09, -0.35, flare).rotation.x = -0.8;
      return m;
    }
    P.fenderL = arch(0.86, 1.22); P.fenderR = arch(-0.86, 1.22); arch(0.86, -1.22); arch(-0.86, -1.22);
    P.grille = new THREE.Group(); P.grille.position.set(0, 0.66, 2.02); body.add(P.grille);
    box(P.grille, 1.6, 0.24, 0.05, 0, 0, 0, dark);                            // blacked out, split down the middle, bright bar above and below
    box(P.grille, 1.62, 0.015, 0.02, 0, 0.125, 0.035, 0xc9ccd1); box(P.grille, 1.62, 0.015, 0.02, 0, -0.125, 0.035, 0xc9ccd1); box(P.grille, 0.035, 0.24, 0.03, 0, 0, 0.035, 0xc9ccd1);
    for (i = 0; i < 3; i++) { box(P.grille, 0.34, 0.014, 0.02, 0.2, -0.06 + i * 0.06, 0.03, 0x2a2d33); box(P.grille, 0.34, 0.014, 0.02, -0.2, -0.06 + i * 0.06, 0.03, 0x2a2d33); }
    P.lightL = box(P.grille, 0.36, 0.12, 0.04, 0.58, 0, 0.035, new THREE.MeshBasicMaterial({ color: 0xf5ecc8 }));
    P.lightR = box(P.grille, 0.36, 0.12, 0.04, -0.58, 0, 0.035, new THREE.MeshBasicMaterial({ color: 0xf5ecc8 }));
    box(P.lightL, 0.02, 0.13, 0.045, 0, 0, 0, dark); box(P.lightR, 0.02, 0.13, 0.045, 0, 0, 0, dark);   // two rectangular lamps a side
    box(body, 1.56, 0.17, 0.04, 0, 0.3, 2.0, dark); box(body, 1.56, 0.025, 0.09, 0, 0.215, 2.03, dark);  // air dam with a lip
    box(body, 0.012, 0.03, 2.5, 0.866, 0.5, -0.75, 0xd9601c); box(body, 0.012, 0.03, 2.5, -0.866, 0.5, -0.75, 0xd9601c);   // side stripes
    box(body, 0.012, 0.012, 2.5, 0.866, 0.54, -0.75, 0xd9601c); box(body, 0.012, 0.012, 2.5, -0.866, 0.54, -0.75, 0xd9601c);
    P.bumperF = box(body, 1.76, 0.13, 0.14, 0, 0.44, 2.1, dark); P.bumperR = box(body, 1.76, 0.13, 0.14, 0, 0.44, -2.14, dark);
    P.brake = [box(body, 0.3, 0.1, 0.03, 0.6, 0.72, -2.11, new THREE.MeshBasicMaterial({ color: 0x5a0d0a })), box(body, 0.3, 0.1, 0.03, -0.6, 0.72, -2.11, new THREE.MeshBasicMaterial({ color: 0x5a0d0a }))];
    var dent = mat(0x3a3d44);
    P.dentL = box(body, 0.05, 0.26, 1.1, 0.86, 0.64, -0.5, dent); P.dentR = box(body, 0.05, 0.26, 1.1, -0.86, 0.64, -0.5, dent);
    P.cornerL = box(body, 0.3, 0.28, 0.3, 0.74, 0.64, -1.98, dent); P.cornerR = box(body, 0.3, 0.28, 0.3, -0.74, 0.64, -1.98, dent);
    var hood = new THREE.Group(); hood.position.set(0, 0.84, 0.5); body.add(hood);
    box(hood, 1.62, 0.05, 1.5, 0, 0.02, 0.75, paint);
    (CARS && CARS.data.amx && CARS.data.amx.car.decal || []).forEach(function (d) {   // the bird on the hood: the same strips as the bay model, inches to metres
      var k = 0.0254, m = box(hood, d[3] * k, 0.006, d[2] * k, d[1] * k, 0.047 + d[6] * 0.0012, 0.75 + d[0] * k, parseInt(d[5].slice(1), 16));
      m.rotation.y = -d[4] * Math.PI / 180;
    });
    var frame = new THREE.Group(); frame.position.set(0, 0.84, 0.48); frame.rotation.x = -0.75; body.add(frame);   // a raked windshield
    box(frame, 1.5, 0.05, 0.05, 0, 0.62, 0, dark); box(frame, 0.05, 0.62, 0.05, 0.74, 0.31, 0, dark); box(frame, 0.05, 0.62, 0.05, -0.74, 0.31, 0, dark);
    box(frame, 1.44, 0.58, 0.02, 0, 0.31, 0, mat(0x9fc4d6, { transparent: true, opacity: 0.22 }));
    box(body, 1.5, 0.05, 1.0, 0, 1.3, -0.47, paint);                                      // roof
    box(body, 0.05, 0.44, 0.07, 0.74, 1.08, -0.95, dark); box(body, 0.05, 0.44, 0.07, -0.74, 1.08, -0.95, dark);
    var hatch = box(body, 1.5, 0.05, 1.22, 0, 1.08, -1.52, paint); hatch.rotation.x = -0.38;   // the long hatch down to the tail
    box(hatch, 1.3, 0.02, 0.9, 0, 0.03, 0, mat(0x9fc4d6, { transparent: true, opacity: 0.3 }));
    box(body, 1.72, 0.3, 0.06, 0, 0.7, -2.08, paint);                                     // tail panel
    box(body, 1.5, 0.12, 0.1, 0, 0.82, 0.42, dark);                                       // dashboard
    P.wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 6, 18), dark);
    P.wheel.position.set(0.37, 0.94, 0.26); P.wheel.rotation.x = -0.3; body.add(P.wheel);
    box(P.wheel, 0.28, 0.03, 0.02, 0, 0, 0, dark);
    box(body, 0.46, 0.5, 0.12, 0.38, 0.86, -0.45, 0x2e2a26); box(body, 0.46, 0.5, 0.12, -0.38, 0.86, -0.45, 0x2e2a26);
    box(body, 0.46, 0.1, 0.46, 0.38, 0.6, -0.2, 0x2e2a26); box(body, 0.46, 0.1, 0.46, -0.38, 0.6, -0.2, 0x2e2a26);
    P.spare = box(body, 1.56, 0.05, 0.2, 0, 0.9, -2.04, dark);                            // the lip on the tail: it takes what the Jeep's spare takes
    P.paint = paint;
    P.snorkel = new THREE.Group(); body.add(P.snorkel); P.snorkel.visible = false;
    P.skid = new THREE.Group(); body.add(P.skid); P.skid.visible = false;
    P.pipe = new THREE.Group(); P.pipe.position.set(-0.5, 0.3, -1.5); body.add(P.pipe);
    cyl(P.pipe, 0.04, 0.7, 0, 0, -0.35, 0x6f7479, null, 8).rotation.x = Math.PI / 2;
    P.cracks = [[0.15, 0.36, 0.5, 0.5], [0.3, 0.26, 0.36, -0.7], [-0.05, 0.3, 0.45, 1.2], [0.22, 0.44, 0.28, 2.2], [-0.3, 0.26, 0.32, 0.2]].map(function (k) {
      var m = box(frame, k[2], 0.014, 0.012, k[0], k[1], 0.02, new THREE.MeshBasicMaterial({ color: 0xf2f6f8 })); m.rotation.z = k[3]; m.visible = false; return m; });
    var mudM = mat(0x4f3f2c);
    P.mud = [[0.87, 0.52, -0.5, 0.9], [-0.87, 0.52, -0.9, 0.8], [0.87, 0.54, -1.4, 0.6], [-0.87, 0.5, -0.2, 0.7], [0.84, 0.54, 1.3, 0.7], [-0.84, 0.54, 1.1, 0.8], [0.87, 0.7, -0.8, 1.1], [-0.87, 0.72, -0.6, 1.2],
      [0.84, 0.72, 1.2, 0.9], [-0.84, 0.7, 1.4, 0.6]].map(function (k, n) { var m = box(body, 0.03, n > 5 ? 0.16 : 0.22, k[3], k[0], k[1], k[2], mudM); m.visible = false; return m; });
    P.mud.push(box(body, 1.5, 0.22, 0.03, 0, 0.62, -2.12, mudM)); P.mud[10].visible = false;
    var wheels = [];
    [[0.76, 1.22, true], [-0.76, 1.22, true], [0.76, -1.22, false], [-0.76, -1.22, false]].forEach(function (p) {
      var pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(p[0], 0.31, p[1]); pivot.add(spin); car.add(pivot);
      cyl(spin, 0.31, 0.25, 0, 0, 0, mat(0x1c1c1e), null, 20).rotation.z = Math.PI / 2;        // a wide radial, white lettering on the sidewall
      cyl(spin, 0.272, 0.256, 0, 0, 0, 0xd9d7cf, null, 20).rotation.z = Math.PI / 2; cyl(spin, 0.25, 0.262, 0, 0, 0, 0x1c1c1e, null, 20).rotation.z = Math.PI / 2;
      cyl(spin, 0.2, 0.268, 0, 0, 0, 0xc9ccd1, null, 16).rotation.z = Math.PI / 2; cyl(spin, 0.165, 0.274, 0, 0, 0, 0x2a2d33, null, 16).rotation.z = Math.PI / 2;
      for (var a = 0; a < 4; a++) box(spin, 0.28, 0.33, 0.03, 0, 0, 0, 0xc9ccd1).rotation.x = a * Math.PI / 4;   // eight fins
      cyl(spin, 0.05, 0.29, 0, 0, 0, dark, null, 10).rotation.z = Math.PI / 2;
      wheels.push({ pivot: pivot, spin: spin, front: p[2], left: p[0] > 0 });
    });
    sc.add(car);
    var shaft = cyl(sc, 0.05, 1.1, 0, 0.06, 0, 0x8b8f92); shaft.rotation.z = Math.PI / 2; shaft.visible = false;
    return { group: car, body: body, hood: hood, wheels: wheels, shaft: shaft, P: P, kind: 'amx', hex: 0x17181b,
      B: { grilleZ: 2.02, bumpF: 2.1, bumpR: 2.14, bumpY: 0.44, fenderY: 0.665, spareY: 0.9, r: 0.31, eye: [0.37, 1.1, -0.3], look: [0.2, 0.95, 20], nose: 2.2 } };
  }
  function buildCar(sc, kind) {
    if ((kind || CARID) === 'amx') return buildLiftback(sc);
    var car = new THREE.Group(), body = new THREE.Group(), paint = mat(0x566b3e), dark = mat(0x1d1f22), primer = mat(0x8b8f92), i, P = {};
    car.rotation.order = 'YXZ';
    car.add(body);
    box(body, 1.5, 0.22, 3.7, 0, 0.52, 0, dark);
    box(body, 1.62, 0.56, 2.05, 0, 0.95, -0.72, paint);                        // tub
    box(body, 1.3, 0.48, 1.3, 0, 0.9, 0.95, paint);                           // engine bay
    box(body, 1.0, 0.3, 0.9, 0, 0.95, 0.95, 0x9a5a22);                        // something orange where the engine lives
    P.fenderL = box(body, 0.34, 0.07, 1.25, 0.83, 0.95, 1.1, dark); P.fenderR = box(body, 0.34, 0.07, 1.25, -0.83, 0.95, 1.1, primer);   // +x is the driver's side
    P.grille = new THREE.Group(); P.grille.position.set(0, 0.92, 1.63); body.add(P.grille);
    box(P.grille, 1.3, 0.56, 0.08, 0, 0, 0, paint);
    for (i = 0; i < 4; i++) box(P.grille, 0.62, 0.045, 0.03, 0, -0.14 + i * 0.1, 0.05, dark);   // a plain bar grille
    P.lightL = cyl(P.grille, 0.1, 0.05, 0.5, 0.08, 0.05, new THREE.MeshBasicMaterial({ color: 0xf5ecc8 })); P.lightL.rotation.x = Math.PI / 2;
    P.lightR = cyl(P.grille, 0.1, 0.05, -0.5, 0.08, 0.05, new THREE.MeshBasicMaterial({ color: 0xf5ecc8 })); P.lightR.rotation.x = Math.PI / 2;
    P.bumperF = box(body, 1.66, 0.14, 0.12, 0, 0.55, 1.83, dark); P.bumperR = box(body, 1.66, 0.14, 0.12, 0, 0.55, -1.83, dark);
    P.brake = [box(body, 0.14, 0.1, 0.03, 0.66, 0.9, -1.76, new THREE.MeshBasicMaterial({ color: 0x5a0d0a })), box(body, 0.14, 0.1, 0.03, -0.66, 0.9, -1.76, new THREE.MeshBasicMaterial({ color: 0x5a0d0a }))];
    var dent = mat(0x2c3620);
    P.dentL = box(body, 0.05, 0.34, 1.2, 0.8, 0.95, -0.7, dent); P.dentR = box(body, 0.05, 0.34, 1.2, -0.8, 0.95, -0.7, dent);
    P.cornerL = box(body, 0.3, 0.36, 0.3, 0.7, 0.95, -1.66, dent); P.cornerR = box(body, 0.3, 0.36, 0.3, -0.7, 0.95, -1.66, dent);
    var hood = new THREE.Group(); hood.position.set(0, 1.16, 0.3); body.add(hood);
    box(hood, 1.3, 0.07, 1.34, 0, 0.02, 0.67, paint);
    var frame = new THREE.Group(); frame.position.set(0, 1.2, 0.28); frame.rotation.x = -0.16; body.add(frame);
    box(frame, 1.5, 0.07, 0.06, 0, 0.72, 0, dark); box(frame, 0.06, 0.72, 0.06, 0.72, 0.36, 0, dark); box(frame, 0.06, 0.72, 0.06, -0.72, 0.36, 0, dark);
    box(frame, 1.4, 0.64, 0.02, 0, 0.36, 0, mat(0x9fc4d6, { transparent: true, opacity: 0.22 }));
    box(body, 1.5, 0.16, 0.12, 0, 1.14, 0.2, dark);                                       // dashboard
    P.wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 6, 18), dark);
    P.wheel.position.set(0.38, 1.3, 0.06); P.wheel.rotation.x = -0.35; body.add(P.wheel);
    box(P.wheel, 0.3, 0.03, 0.02, 0, 0, 0, dark);
    box(body, 0.06, 0.95, 0.06, 0.74, 1.68, -0.75, dark); box(body, 0.06, 0.95, 0.06, -0.74, 1.68, -0.75, dark); box(body, 1.54, 0.06, 0.06, 0, 2.14, -0.75, dark);
    box(body, 0.06, 0.06, 0.95, 0.74, 2.1, -1.2, dark).rotation.x = 0.5; box(body, 0.06, 0.06, 0.95, -0.74, 2.1, -1.2, dark).rotation.x = 0.5;
    box(body, 0.46, 0.6, 0.14, 0.4, 1.35, -0.62, 0x3a3027); box(body, 0.46, 0.6, 0.14, -0.4, 1.35, -0.62, 0x3a3027);
    box(body, 0.46, 0.12, 0.46, 0.4, 1.06, -0.36, 0x3a3027); box(body, 0.46, 0.12, 0.46, -0.4, 1.06, -0.36, 0x3a3027);
    P.spare = cyl(body, 0.37, 0.24, 0, 1.05, -1.9, dark); P.spare.rotation.x = Math.PI / 2;
    P.paint = paint;
    P.snorkel = new THREE.Group(); body.add(P.snorkel); box(P.snorkel, 0.09, 1.0, 0.09, -0.86, 1.6, 0.3, dark); box(P.snorkel, 0.09, 0.09, 0.6, -0.86, 1.14, 0.6, dark); box(P.snorkel, 0.14, 0.16, 0.14, -0.86, 2.14, 0.33, dark); P.snorkel.visible = false;
    P.skid = box(body, 1.1, 0.04, 1.5, 0, 0.38, 0.7, 0x9a9ea4); P.skid.visible = false;
    box(body, 0.44, 0.16, 0.2, 0, 0.7, 1.84, dark); cyl(body, 0.07, 0.3, 0, 0.7, 1.9, 0x8b8f92, null, 8).rotation.z = Math.PI / 2;            // winch
    P.pipe = new THREE.Group(); P.pipe.position.set(-0.52, 0.44, -1.2); body.add(P.pipe);                 // tailpipe, hinged where it leaves the muffler
    cyl(P.pipe, 0.045, 0.75, 0, 0, -0.37, 0x6f7479, null, 8).rotation.x = Math.PI / 2;
    P.cracks = [[0.15, 0.42, 0.55, 0.5], [0.3, 0.3, 0.4, -0.7], [-0.05, 0.36, 0.5, 1.2], [0.22, 0.5, 0.3, 2.2], [-0.3, 0.3, 0.35, 0.2]].map(function (k) {
      var m = box(frame, k[2], 0.014, 0.012, k[0], k[1], 0.02, new THREE.MeshBasicMaterial({ color: 0xf2f6f8 })); m.rotation.z = k[3]; m.visible = false; return m; });
    var mudM = mat(0x4f3f2c);
    P.mud = [[0.82, 0.78, -0.5, 0.9], [-0.82, 0.78, -0.9, 0.8], [0.82, 0.8, -1.3, 0.6], [-0.82, 0.76, -0.2, 0.7], [0.66, 0.8, 1.2, 0.7], [-0.66, 0.8, 1.0, 0.8], [0.82, 0.98, -0.8, 1.1], [-0.82, 1.0, -0.6, 1.2],
      [0.66, 1.0, 1.1, 0.9], [-0.66, 0.98, 1.3, 0.6]].map(function (k, n) { var m = box(body, 0.03, n > 5 ? 0.22 : 0.3, k[3], k[0], k[1], k[2], mudM); m.visible = false; return m; });
    P.mud.push(box(body, 1.5, 0.3, 0.03, 0, 0.8, -1.76, mudM)); P.mud[10].visible = false;
    var wheels = [];
    [[0.8, 1.22, true], [-0.8, 1.22, true], [0.8, -1.22, false], [-0.8, -1.22, false]].forEach(function (p) {
      var pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(p[0], 0.38, p[1]); pivot.add(spin); car.add(pivot);
      cyl(spin, 0.38, 0.27, 0, 0, 0, dark, null, 18).rotation.z = Math.PI / 2;
      cyl(spin, 0.2, 0.29, 0, 0, 0, 0x8b8f92, null, 6).rotation.z = Math.PI / 2;
      wheels.push({ pivot: pivot, spin: spin, front: p[2], left: p[0] > 0 });
    });
    sc.add(car);
    var shaft = cyl(sc, 0.05, 1.1, 0, 0.06, 0, 0x8b8f92); shaft.rotation.z = Math.PI / 2; shaft.visible = false;
    return { group: car, body: body, hood: hood, wheels: wheels, shaft: shaft, P: P, kind: 'jeep', hex: 0x566b3e,
      B: { grilleZ: 1.63, bumpF: 1.83, bumpR: 1.83, bumpY: 0.55, fenderY: 0.95, spareY: 1.05, r: 0.38, eye: [0.38, 1.56, -0.5], look: [0.2, 1.3, 20], nose: 1.9 } };
  }

  // Bend the sheet metal to match the damage. zones = { front: 0..3, frontL, frontR, sideL, sideR, rear, rearL, rearR }.
  function applyDents(z) {
    var P = W.car.P, B = W.car.B, f = z.front || 0, fl = z.frontL || 0, fr = z.frontR || 0, r = z.rear || 0, rl = z.rearL || 0, rr = z.rearR || 0;
    P.bumperF.rotation.y = [0, 0.05, 0.12, 0.2][f] + (fl - fr) * 0.05; P.bumperF.position.z = B.bumpF - [0, 0.03, 0.08, 0.15][f];
    P.bumperF.rotation.z = (fl - fr) * 0.04;
    P.grille.position.z = B.grilleZ - [0, 0, 0.07, 0.16][f]; P.grille.rotation.x = [0, 0, 0.07, 0.2][f];
    P.lightL.material.color.setHex(fl >= 2 || f >= 3 ? 0x2a2a2a : 0xf5ecc8); P.lightR.material.color.setHex(fr >= 2 || f >= 2 ? 0x2a2a2a : 0xf5ecc8);
    P.fenderL.rotation.z = [0, 0.15, 0.38, 0.6][fl]; P.fenderL.position.y = B.fenderY - [0, 0.02, 0.06, 0.1][fl]; P.fenderL.rotation.y = -fl * 0.06;
    P.fenderR.rotation.z = -[0, 0.15, 0.38, 0.6][fr]; P.fenderR.position.y = B.fenderY - [0, 0.02, 0.06, 0.1][fr]; P.fenderR.rotation.y = fr * 0.06;
    W.car.kink = -[0, 0, 0.05, 0.13][f];
    [[P.dentL, z.sideL || 0], [P.dentR, z.sideR || 0], [P.cornerL, rl], [P.cornerR, rr]].forEach(function (d) { d[0].visible = d[1] > 0; d[0].scale.set(1 + d[1] * 0.5, 0.7 + d[1] * 0.2, 0.6 + d[1] * 0.2); });
    P.bumperR.rotation.y = -[0, 0.06, 0.14, 0.22][r] + (rr - rl) * 0.05; P.bumperR.position.z = -B.bumpR + [0, 0.03, 0.08, 0.14][r]; P.bumperR.rotation.z = (rl - rr) * 0.04;
    P.spare.rotation.y = [0, 0.1, 0.25, 0.42][r]; P.spare.position.y = B.spareY - [0, 0.02, 0.07, 0.14][r];
    W.car.wheels.forEach(function (w) {
      var lv = w.front ? (w.left ? fl : fr) : (w.left ? rl : rr);
      w.pivot.rotation.z = lv >= 3 ? (w.left ? -0.16 : 0.16) : 0;
    });
    // the mechanical damage you can see from the driver's seat or the chase camera
    var d = G ? G.dmg : {}, c = W.car;
    P.pipe.rotation.x = d.tailpipe ? 0.42 : 0; P.pipe.rotation.y = d.tailpipe ? 0.25 : 0;                  // crushed and hanging
    P.cracks.forEach(function (m, n) { m.visible = f >= 3 || (f >= 2 && n < 2); });
    if (f >= 3) { P.bumperF.rotation.z += 0.24; P.bumperF.position.y = B.bumpY - 0.11; } else P.bumperF.position.y = B.bumpY;   // one end let go
    if (r >= 3) { P.bumperR.rotation.z += 0.2; P.bumperR.position.y = B.bumpY - 0.09; } else P.bumperR.position.y = B.bumpY;
    c.toeL = d.tierodL ? 0.14 : 0; c.toeR = d.tierodR ? -0.14 : 0;                                         // a bent tie rod: that wheel points its own way
    c.wobF = !!d.wheelF; c.wobR = !!d.axleR;
    c.crab = d.frameF ? 0.04 : 0;                                                                          // bent frame horns: the body sits crooked on the axles
  }

  // A person made of boxes, about 1.75 m tall, facing +z until turned.
  function person(sc, x, z, turn, look) {
    var g = new THREE.Group();
    box(g, 0.19, 0.8, 0.2, 0.12, 0.4, 0, look.legs); box(g, 0.19, 0.8, 0.2, -0.12, 0.4, 0, look.legs);
    box(g, 0.2, 0.1, 0.3, 0.12, 0.05, 0.04, look.boots); box(g, 0.2, 0.1, 0.3, -0.12, 0.05, 0.04, look.boots);
    box(g, 0.48, 0.62, 0.27, 0, 1.11, 0, look.body);
    box(g, 0.13, 0.6, 0.14, 0.31, 1.1, 0, look.arms); box(g, 0.13, 0.6, 0.14, -0.31, 1.1, 0.12, look.arms).rotation.x = -0.5;
    box(g, 0.28, 0.28, 0.27, 0, 1.58, 0, 0xd9a47a);
    box(g, 0.27, look.beard || 0.16, 0.08, 0, 1.5 - (look.beard || 0.16) / 2 + 0.06, 0.13, 0xe2e2e2);
    if (look.cap) { box(g, 0.31, 0.1, 0.3, 0, 1.76, 0, look.cap); box(g, 0.28, 0.03, 0.14, 0, 1.72, 0.2, look.cap); }
    if (look.dome) { var d = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(look.dome)); d.position.set(0, 1.7, 0); g.add(d); box(g, 0.5, 0.02, 0.5, 0, 1.71, 0, look.dome); }
    g.position.set(x, 0, z); g.rotation.y = turn; sc.add(g);
    return g;
  }
  function strip(sc, a, b, w, color, y) {
    var dx = b[0] - a[0], dz = b[1] - a[1], m = new THREE.Mesh(new THREE.PlaneGeometry(2 * w, Math.hypot(dx, dz) + w), use(color));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(dx, dz); m.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); sc.add(m);
  }
  function signpost(sc, lines, x, z, turn) { cyl(sc, 0.05, 2.6, x, 1.3, z, 0x6f7479); board(sc, lines, 2.2, 0.9, '#f2e6c8', '#3a2a1c', x, 2.3, z, turn); board(sc, lines, 2.2, 0.9, '#f2e6c8', '#3a2a1c', x, 2.3, z, turn + Math.PI); }
  function buildPlaces(sc, world) {
    var r = rng(91), i;
    SPURS.forEach(function (s) { for (var j = 0; j < s.pts.length - 1; j++) strip(sc, s.pts[j], s.pts[j + 1], s.w, s.paved ? 0x3d3f42 : 0x8a7350, s.paved ? 0.022 : 0.02); });
    signpost(sc, ['PARTS', 'IN TOWN'], 84.5, 50.6, -Math.PI / 2);
    signpost(sc, ["DUSTY'S", 'EAST YARD'], 171, -5.5, 0);
    signpost(sc, ["DUSTY'S", 'CREEK YARD'], -34.5, -50.6, Math.PI / 2);
    // town: one parts store and its lot
    flat(sc, STORE.x1 - STORE.x0, STORE.z1 - STORE.z0, 90, (STORE.z0 + STORE.z1) / 2, 0x55575a, 0.024);
    box(sc, 20, 4.2, 7, 90, 2.1, 106.5, 0xc9c2ae); box(sc, 20.6, 0.3, 7.6, 90, 4.3, 106.5, 0x7a2a1c);
    box(sc, 2.2, 2.6, 0.1, 86, 1.3, 102.95, 0x2b2d31); box(sc, 6, 1.6, 0.1, 94, 1.8, 102.95, mat(0x9fc4d6, { transparent: true, opacity: 0.5 }));
    board(sc, ['PARTS'], 7, 1.3, '#7a2a1c', '#f2e6c8', 90, 5.1, 102.9, Math.PI);
    world.boxes.push({ x0: 80, x1: 100, z0: 103, z1: 110 });
    [[79, 100], [101, 100]].forEach(function (p) { cyl(sc, 0.5, 1.1, p[0], 0.55, p[1], 0x2f5fa8); world.rounds.push({ x: p[0], z: p[1], r: 0.55 }); });
    // the creek and its ford
    flat(sc, CREEK.x1 - CREEK.x0, CREEK.z1 - CREEK.z0 + 3, (CREEK.x0 + CREEK.x1) / 2, (CREEK.z0 + CREEK.z1) / 2, 0x4c4a3c, 0.015);
    flat(sc, CREEK.x1 - CREEK.x0, CREEK.z1 - CREEK.z0, (CREEK.x0 + CREEK.x1) / 2, (CREEK.z0 + CREEK.z1) / 2, mat(0x3f7896, { transparent: true, opacity: 0.78 }), 0.05);
    ROCKS.forEach(function (k) { var m = new THREE.Mesh(new THREE.SphereGeometry(k.r, 7, 5), mat(r() < 0.5 ? 0x7d7a72 : 0x8f8b80)); m.scale.y = k.h / k.r; m.position.set(k.x, 0, k.z); m.rotation.y = r() * 3; sc.add(m); });
    // the two yards
    world.lots = {}; world.dusty = {};
    Object.keys(YARD).forEach(function (id) {
      var y = YARD[id], cx = (y.x0 + y.x1) / 2, cz = (y.z0 + y.z1) / 2, east = id === 'east', wire = mat(0x9aa0a6, { transparent: true, opacity: 0.3, side: THREE.DoubleSide });
      flat(sc, y.x1 - y.x0, y.z1 - y.z0, cx, cz, 0x6c675e, 0.02);
      // chain-link round three sides; the open side faces the way in
      [[y.x0, y.z0, y.x1, y.z0, !east && false], [y.x0, y.z1, y.x1, y.z1, !east], [y.x1, y.z0, y.x1, y.z1, false], [y.x0, y.z0, y.x0, y.z1, east]].forEach(function (f, n) {
        if ((east && n === 3) || (!east && n === 1)) return;
        var len = Math.hypot(f[2] - f[0], f[3] - f[1]), m = box(sc, f[0] === f[2] ? 0.04 : len, 1.8, f[0] === f[2] ? len : 0.04, (f[0] + f[2]) / 2, 0.9, (f[1] + f[3]) / 2, wire);
        world.boxes.push({ x0: Math.min(f[0], f[2]) - 0.1, x1: Math.max(f[0], f[2]) + 0.1, z0: Math.min(f[1], f[3]) - 0.1, z1: Math.max(f[1], f[3]) + 0.1 });
      });
      // the shack, the sign, and the man
      var sx = east ? y.x0 + 5 : y.x0 + 6, sz = east ? y.z0 + 5 : y.z0 + 7;
      box(sc, 3.4, 2.5, 3, sx, 1.25, sz, 0xa9a28f); box(sc, 4, 0.12, 3.6, sx, 2.6, sz, 0x6b4634).rotation.z = 0.08;
      world.boxes.push({ x0: sx - 1.8, x1: sx + 1.8, z0: sz - 1.6, z1: sz + 1.6 });
      board(sc, ["DUSTY'S"], 3, 0.7, '#2f5fa8', '#f2e6c8', sx, 3.1, sz + (east ? 0 : -1.6), east ? -Math.PI / 2 : Math.PI).position.x += east ? -1.75 : 0;
      world.dusty[id] = person(sc, east ? sx + 3 : sx + 4, east ? sz + 5 : sz - 2.5, east ? -Math.PI / 2 : 0, { legs: 0xd98fa8, boots: 0xd8c23a, body: 0xd98fa8, arms: 0xd98fa8, beard: 0.5, dome: 0xb9bec6 });
      // three trucks, hoods up, on blocks
      world.lots[id] = [];
      for (i = 0; i < 3; i++) {
        var tx = east ? y.x0 + 22 + i * 10 : y.x0 + 22 + i * 11, tz = east ? (i - 1) * 13 : y.z1 - 22 - (i % 2) * 5, t = new THREE.Group(), paint = mat(0x888888), rust = 0x5c4033;
        box(t, 1.9, 0.7, 5.2, 0, 0.95, 0, paint); box(t, 1.8, 0.75, 1.7, 0, 1.65, 0.2, paint); box(t, 1.7, 0.5, 1.5, 0, 1.7, 0.2, mat(0x9fc4d6, { transparent: true, opacity: 0.35 }));
        box(t, 1.86, 0.06, 1.5, 0, 1.95, 2.0, paint).rotation.x = -0.9; box(t, 1.2, 0.5, 1.0, 0, 1.0, 1.9, 0x9a5a22);
        [[0.95, 1.6], [-0.95, 1.6], [0.95, -1.7], [-0.95, -1.7]].forEach(function (w, n) { if (n === (i + 1) % 4) box(t, 0.4, 0.5, 0.4, w[0] * 0.8, 0.25, w[1], rust); else cyl(t, 0.4, 0.28, w[0], 0.4, w[1], 0x17181a, null, 12).rotation.z = Math.PI / 2; });
        t.position.set(tx, 0, tz); t.rotation.y = (r() - 0.5) * 0.7 + (east ? Math.PI / 2 : 0); sc.add(t);
        world.rounds.push({ x: tx, z: tz, r: 2.3 });
        world.lots[id].push({ group: t, paint: paint, x: tx, z: tz });
      }
      for (i = 0; i < 14; i++) {                                // the rest of the stock
        var jx = y.x0 + 3 + r() * (y.x1 - y.x0 - 6), jz = y.z0 + 3 + r() * (y.z1 - y.z0 - 6);
        if (world.lots[id].some(function (l) { return Math.hypot(l.x - jx, l.z - jz) < 5; }) || Math.hypot(jx - sx, jz - sz) < 7 || (east ? jx < y.x0 + 14 && Math.abs(jz) < 8 : jz > y.z1 - 12 && Math.abs(jx + 40) < 8)) continue;
        if (i % 3 === 0) { cyl(sc, 0.42, 0.9, jx, 0.45, jz, 0x17181a, null, 12); world.rounds.push({ x: jx, z: jz, r: 0.5 }); }
        else { var s1 = 0.8 + r() * 1.4; box(sc, s1, 0.5 + r() * 0.9, 0.8 + r() * 1.2, jx, 0.4, jz, [0x5c4033, 0x6f7479, 0x7a4a2c, 0x4c5a66][i % 4]).rotation.y = r() * 3; world.rounds.push({ x: jx, z: jz, r: s1 * 0.6 }); }
      }
    });
    // Walt, seeing you off
    person(sc, DOOR.x1 + 0.9, GAR.z0 - 0.9, Math.PI + 0.4, { legs: 0x45566b, boots: 0x2a2420, body: 0x45566b, arms: 0x8a4a3a, cap: 0xb3261e });
    // headlights: they only do anything after dark
    var lamps = [0.5, -0.5].map(function (x) {
      var l = new THREE.SpotLight(0xfff1cf, 0, 46, 0.5, 0.45, 1.2), aim = new THREE.Object3D();
      l.position.set(x, 0.98, 1.7); aim.position.set(x * 1.6, 0.1, 16); world.car.body.add(l); world.car.body.add(aim); l.target = aim;
      return l;
    });
    world.lamps = lamps;
  }

  function build() {
    var sc = new THREE.Scene(), world = { boxes: [], rounds: [] }, i;
    sc.background = new THREE.Color(0x9fb0bd);
    sc.fog = new THREE.Fog(0x9fb0bd, 140, 520);
    var hemi = new THREE.HemisphereLight(0xdfe8ee, 0x5a5648, 0.95); sc.add(hemi);
    var sun = new THREE.DirectionalLight(0xfff2dc, 0.75); sun.position.set(-60, 120, 40); sc.add(sun);
    world.hemi = hemi; world.sun = sun;
    flat(sc, 1400, 1400, 0, 0, 0x5f6c47, 0);
    buildRoad(sc);
    buildTrail(sc);
    buildScenery(sc, world);
    world.shell = buildYard(sc, world);
    world.cones = buildCones(sc);
    world.car = buildCar(sc);
    if (CARS && CARS.order.length > 1) {
      var pk = buildCar(sc, CARS.order.filter(function (id) { return id !== CARID; })[0]);
      pk.group.position.set(-56.4, 0, 67.6); pk.group.rotation.y = Math.PI + 0.12;      // nose to the gate, inside the box the parts car used to fill
      world.parked = pk;
    }
    buildPlaces(sc, world);
    buildJumps(sc);
    buildNotch(sc, world);
    buildLights(sc, world);
    world.line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0x1b1b1b }));
    world.line.frustumCulled = false; world.line.visible = false; sc.add(world.line);
    var mr = rng(13);
    MUD.forEach(function (m, n) {
      [0.6 + n, 3.6 + n].forEach(function (a) {                // a stout post either side of every bog: something to winch off
        var px = m.x + Math.cos(a) * (m.r + 7), pz = m.z + Math.sin(a) * (m.r + 7);
        if (roadAt(px, pz).d < HALF + 2 || spurAt(px, pz)) return;
        cyl(sc, 0.16, 1.5, px, 0.75, pz, 0x5b4630); cyl(sc, 0.2, 0.08, px, 1.5, pz, 0xc9302a); world.rounds.push({ x: px, z: pz, r: 0.22, a: true });
      });
      disc(sc, m.r, m.x, m.z, 0x4a3a28, 0.018);
      for (var i = 0; i < 5 + m.r; i++) { var a = mr() * 6.28, d = mr() * m.r * 0.8; disc(sc, 0.5 + mr() * m.r * 0.16, m.x + Math.cos(a) * d, m.z + Math.sin(a) * d, i % 2 ? 0x3b2e20 : mat(0x55483a, { transparent: true, opacity: 0.8 }), 0.022 + i * 0.0006); }
    });
    world.puffs = []; world.pools = [];
    for (i = 0; i < 44; i++) {
      var p = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      p.visible = false; sc.add(p); world.puffs.push({ mesh: p, life: 0 });
    }
    for (i = 0; i < 60; i++) {
      var d = disc(sc, 0.3, 0, 0, new THREE.MeshBasicMaterial({ color: 0x1b1612, transparent: true, opacity: 0.85 }), 0.035);
      d.visible = false; world.pools.push(d);
    }
    world.scene = sc;
    world.camera = new THREE.PerspectiveCamera(62, 1.6, 0.2, 900);
    world.renderer = new THREE.WebGLRenderer({ antialias: true });
    world.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    return world;
  }

  // ---------- one drive ----------
  function has(id) { return !!G.fx[id]; }
  function fwd() { return { x: Math.sin(G.h), z: Math.cos(G.h) }; }
  function tell(text) { if (text && !G.plan.silent) G.say = { text: text, until: G.t + 9 }; }
  function warn(text) { if (G.plan.level === 'apprentice') tell(text); }
  function once(key, fn) { if (G.said[key]) return; G.said[key] = true; fn(); }
  function status(text, cls) { G.status = { text: text, cls: cls || '', until: G.t + 8 }; }
  function line(id) { return (D.drive.lines || {})[id]; }

  // Something happened. kind: note (you notice it) | caught (you shut it off in time) | broke (it failed, and leaves damage behind).
  function incident(id, kind) {
    var def = D.drive.effects[id] || {}, old = G.inc[id];
    if (old && (old.kind === 'broke' || old.kind === kind || kind === 'note')) return;
    var fx = G.fx[id] || {};
    G.inc[id] = { effect: id, kind: kind, symptom: def.symptom || id, cause: fx.cause || '', known: fx.known !== false, part: fx.part || null,
      minutes: kind === 'caught' ? def.caught || 0 : 0 };
    if (!old) G.order.push(id);
    if (kind === 'caught') { status('Engine off. ' + (def.symptom || ''), 'warn'); tell(line('caught')); return; }
    status(def.symptom, kind === 'broke' ? 'bad' : 'warn');
    tell(fx.cause || null);
    if (kind === 'broke') {
      G.shake = 1; G.thump = 1;
      var left = (D.drive.breaks || {})[id];
      if (left) addDamage(left, 0, [], false);
    }
  }
  // Damage that stays on the Jeep. fx: it also starts doing its harm on this drive (a holed radiator starts leaking now).
  function addDamage(id, mph, got, fx) {
    var def = D.drive.damage[id];
    if (!def) return;
    var level = def.cosmetic ? (mph < 10 ? 1 : mph < 20 ? 2 : 3) : 1, old = G.dmg[id];
    if (old && old.level >= level) return;
    G.dmg[id] = { level: level, mph: Math.round(mph), cfg: G.plan.cfg };
    if (G.fresh.indexOf(id) === -1) G.fresh.push(id);
    if (def.zone) { G.dent[def.zone] = Math.max(G.dent[def.zone] || 0, level); applyDents(G.dent); }
    if (fx && def.effect && !G.fx[def.effect]) G.fx[def.effect] = { cause: def.name + '.', known: true, dir: def.dir || 0, part: G.o.partFor ? G.o.partFor(def.part) : null };
    got.push(def.name);
  }
  var ZONE = { front: 'head-on', frontL: 'front corner, driver side', frontR: 'front corner, passenger side', sideL: 'driver side', sideR: 'passenger side',
    rear: 'rear', rearL: 'rear corner, driver side', rearR: 'rear corner, passenger side', under: 'underneath', bump: 'the speed bump' };
  // A hit: where on the Jeep, and how hard. data/drive.js says what lives there and how much it takes.
  function crash(zone, mph, who) {
    var got = [];
    if (zone === 'under' && (G.o.upgrades || {}).skid) mph *= 0.5;                        // the skid plate takes it
    (D.drive.crash[zone] || []).forEach(function (row) { if (mph >= row[0]) addDamage(row[1], mph, got, true); });
    if (zone !== 'under' && zone !== 'bump') G.hits++;
    if (G.sfx) G.sfx.push(['crash', Math.min(1, 0.25 + mph / 30)]);
    G.shake = Math.max(G.shake, Math.min(1, mph / 12)); G.thump = Math.max(G.thump, Math.min(1, mph / 14)); G.sus.hv -= Math.min(2.5, mph / 8);
    status((who ? 'Hit ' + who + ' at ' : 'Hit at ') + Math.max(1, Math.round(mph)) + ' mph, ' + ZONE[zone] + '. ' + (got.length ? got.join('. ') + '.' : 'No damage.'), got.length ? 'bad' : 'warn');
    if (zone !== 'under' && zone !== 'bump') once('hit', function () { tell(line('hit')); });
    if (mph >= 12) warn(line('crash'));
  }
  function chain(from, to) { if (!G.fx[to]) G.fx[to] = { cause: G.fx[from].cause, known: G.fx[from].known, part: G.fx[from].part }; }
  function killEngine() { G.eng = 'dead'; G.jam = false; }
  function loseDrive(drag) { G.drive = false; G.dragging = drag !== false; }

  function begin(host, o) {
    if (!W) W = build();
    var ctx = o.ctx, v8 = o.plan.cfg === 'v8', trans = D.transmissions[v8 ? ctx.build.transmission : ctx.vehicle.transmission] || { gears: [3, 1.7, 1, 0.75] };
    var tcase = (D.transferCases || {})[ctx.vehicle.transferCase] || { low: 2.72 }, pw = CARDEF.power || null;
    G = { host: host, o: o, plan: o.plan, fx: {}, inc: {}, order: [], keys: {}, said: {}, t: 0, last: 0, over: false, result: null, showWhy: false,
      x: START.x, z: START.z, y: 0, h: START.h, v: 0, pv: 0, steer: 0, dir: 1, hold: 0, thr: 0, lat: 0, slide: 0, spin: false, rpm: 0, gear: 0, drive: true, dragging: false, jam: false,
      low: false, slope: 0, tilt: 0, surf: 'yard', braking: false,
      eng: 'crank', crank: 0, cut: 0, temp: 110, lvl: 1, dry: 0, psi: 0, shake: 0, jolt: 0, thump: 0, cam: 'chase', say: null, status: null, started: false, hot: false,
      stage: 0, left: false, hits: 0, cones: 0, off: 0, wasOn: true, onSurface: true, lastHit: -9, offBend: false, stopT: 0, homeT: 0, endAt: 0,
      tm: {}, drip: 0, pool: 0, moved: 0, tasks: {}, trail: {}, dmg: {}, fresh: [], dent: {},
      sus: { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 },
      pt: { watts: (pw ? pw.hp : v8 ? 285 : 190) * 745.7, grip: pw ? pw.grip : v8 ? 5.6 : 3.8, mass: pw ? pw.mass : 1650, gears: trans.gears, axle: ctx.vehicle.axleRatio || 3.07, tire: ctx.vehicle.tireDiameter || 31,
        cyl: pw ? pw.cyl : v8 ? 8 : 6, lowRatio: tcase.low || 2.72 } };
    TASKS.forEach(function (t) { G.tasks[t[0]] = 'todo'; });
    TRAILTASKS.forEach(function (t) { G.trail[t[0]] = 'todo'; });
    o.plan.effects.forEach(function (e) { G.fx[e.id] = { cause: e.cause, known: e.known, part: e.part || null, dir: e.dir || 0 }; });
    Object.keys(o.damage || {}).forEach(function (id) {
      var def = D.drive.damage[id], rec = o.damage[id];
      if (!def) return;
      G.dmg[id] = { level: rec.level || 1, mph: rec.mph || 0, cfg: rec.cfg || o.plan.cfg };
      if (def.zone) G.dent[def.zone] = Math.max(G.dent[def.zone] || 0, rec.level || 1);
    });
    if (has('seize')) G.lvl = 0;
    if (has('nomove')) G.drive = false;
    W.cones.forEach(function (c) { c.down = false; c.mesh.rotation.set(0, 0, 0); c.mesh.position.set(c.x, 0, c.z); });
    W.pools.forEach(function (p) { p.visible = false; });
    W.puffs.forEach(function (p) { p.life = 0; p.mesh.visible = false; });
    W.car.shaft.visible = false; W.car.hood.rotation.x = 0; W.car.kink = 0;
    G.w = 0; G.drift = 0; G.driftV = 0; G.loose = 0; G.sink = 0; G.muddy = 0; G.airPV = 0; G.bogT = 0;
    G.sfx = [];
    G.time = 0; G.lightsOn = false; G.rainOn = false; G.rain = 0; G.wet = 0; G.wxNext = 260 + Math.random() * 240; G.rolled = 0; G.rollA = 0; G.tipT = 0; G.righting = 0; G.hung = false;
    var Ub = o.upgrades || {}, car0 = W.car;
    car0.liftY = (Ub.lift ? 0.1 : 0) + (Ub.tires ? 0.045 : 0); car0.P.snorkel.visible = !!Ub.snorkel; car0.P.skid.visible = !!Ub.skid;
    car0.wheels.forEach(function (w) { var s = Ub.tires ? 1.12 : 1; w.pivot.scale.setScalar(s); w.pivot.position.y = car0.B.r * s; });
    G.winch = null; G.towed = null; G.towT = 0; G.lap = null; G.hill = null; G.run = null; G.earned = 0; G.runs = 0; G.lastLap = 0;
    applyDents(G.dent);
    host.innerHTML = '<div class="drv"><div class="drv-canvas"></div>' +
      '<div class="drv-left"><div class="card drv-tasks"></div></div>' +
      '<div class="v3d-mentor drv-mentor" aria-live="polite"></div>' +
      '<button type="button" class="drv-end" data-d="end">End the drive</button>' +
      '<div class="card drv-dash"><div class="g6">' +
      '<div><span class="k">mph</span><span class="v big" data-g="mph">0</span></div><div><span class="k">RPM</span><span class="v" data-g="rpm">0</span></div>' +
      '<div><span class="k">Gear</span><span class="v" data-g="gear">D</span></div><div><span class="k">Oil psi</span><span class="v" data-g="oil">0</span></div>' +
      '<div><span class="k">Coolant &deg;F</span><span class="v" data-g="temp">0</span></div>' +
      '<div class="lamps"><span class="lamp" data-g="cel">CHECK ENGINE</span><span class="lamp" data-g="oillamp">OIL</span><span class="lamp" data-g="lowlamp">4-LO</span><span class="lamp" data-g="boostlamp"></span></div></div>' +
      '<p class="drv-status" data-g="status" role="status"></p><p class="drv-radio"><button type="button" data-d="radioprev" aria-label="Previous station">&#9664;</button><span data-g="radio"></span><button type="button" data-d="radionext" aria-label="Next station">&#9654;</button><button type="button" data-d="radiotoggle">On / off</button></p></div>' +
      '<div class="drv-keys">W &uarr; gas &middot; S &darr; brake, then reverse &middot; A D &larr; &rarr; steer &middot; Shift light foot &middot; X handbrake' + (o.free ? ' &middot; Space boost' : '') + (CARDEF.lowRange === false ? '' : ' &middot; L low range') + ' &middot; E winch &middot; F lights &middot; M weather &middot; G race &middot; J jump-off &middot; I ignition &middot; H horn &middot; R radio &middot; N time of day &middot; Enter CB &middot; V talk &middot; C camera &middot; B back on the road &middot; Esc end</div>' +
      '<div class="drv-cb card" style="display:none"><div class="who sub"></div><div class="log"></div><input type="text" maxlength="140" placeholder="CB: Enter, type, Enter. Hold V to speak." aria-label="CB message"></div>' +
      '<div class="drv-place"></div><div class="drv-result"></div></div>';
    host.querySelector('.drv-canvas').appendChild(W.renderer.domElement);
    G.el = {};
    ['mph', 'rpm', 'gear', 'oil', 'temp', 'cel', 'oillamp', 'lowlamp', 'boostlamp', 'status', 'radio'].forEach(function (k) { G.el[k] = host.querySelector('[data-g=' + k + ']'); });
    host.onclick = onClick;
    host.querySelector('.drv-cb input').addEventListener('keydown', cbInput);
    host.querySelector('.drv-cb input').addEventListener('focus', function () { if (G) G.keys = {}; });
    G.cbKey = ''; G.sentAt = -1;
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('resize', resize);
    G.carHit = {}; G.nos = 1; G.nosOut = false; G.boosting = false; G.air = false; G.vy = 0; G.gy = 0; G.gvy = 0; G.gx = G.x; G.gz = G.z; G.airSlope = 0; G.airT = 0; G.jumped = {}; G.bestAir = 0; G.free = !!o.free; G.dark = 0; G.night = false; G.place = null; G.placeShut = null; G.placeSay = ''; G.wetUntil = 0; G.rockT = 0; G.been = {};
    if (G.free) G.stage = 9;                                   // no test: none of the stages apply
    if (o.world) Object.keys(W.lots).forEach(function (id) { o.world.yard(id).lots.forEach(function (l) { W.lots[id][l.lot].paint.color.setHex(l.hex); }); });
    G.snd = o.sound ? startSound() : null;
    if (RADIO) RADIO.place('car', carPower());
    resize();
    placeCamera(1);
    tell(G.free ? 'No test today. Parts counter is in town, and Dusty has two yards out past the loop. Bring it back in one piece.' : line('brief'));
    showTasks();
    G.raf = requestAnimationFrame(frame);
  }

  // Engine note from three detuned oscillators; tyres, wind, exhaust rumble and thumps from one loop of noise; a two-tone horn.
  function startSound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      var ac = new AC(), out = ac.createGain(), i;
      out.gain.value = 0.9; out.connect(ac.destination);
      function gain(v, to) { var g = ac.createGain(); g.gain.value = v; g.connect(to || out); return g; }
      function filter(type, f, q, to) { var b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 1; b.connect(to); return b; }
      function osc(type, f, to) { var o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; }
      var eng = gain(0), lp = filter('lowpass', 260, 1, eng), mix2 = gain(0.4, lp), mix3 = gain(0.5, lp);
      var o1 = osc('sawtooth', 40, lp), o2 = osc('square', 20, mix2), o3 = osc('sawtooth', 61, mix3);
      var buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), data = buf.getChannelData(0);
      for (i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      var noise = ac.createBufferSource(); noise.buffer = buf; noise.loop = true;
      var squeal = gain(0), wind = gain(0), rumble = gain(0), thump = gain(0);
      noise.connect(filter('bandpass', 1900, 9, squeal)); noise.connect(filter('lowpass', 420, 0.7, wind));
      noise.connect(filter('bandpass', 95, 1.2, rumble)); noise.connect(filter('lowpass', 240, 0.7, thump));
      noise.start();
      var horn = gain(0); osc('square', 415, filter('lowpass', 1500, 1, horn)); osc('square', 523, filter('lowpass', 1500, 1, horn));
      // what the tires are on: gravel hiss on dirt, a wet slop in mud, a rush in water, rain on the hood; and the winch motor
      var gravel = gain(0), slop = gain(0), wash = gain(0), rain = gain(0), winch = gain(0);
      noise.connect(filter('bandpass', 1100, 0.5, gravel)); noise.connect(filter('bandpass', 330, 2.5, slop)); noise.connect(filter('bandpass', 1700, 0.4, wash)); noise.connect(filter('highpass', 4200, 0.5, rain));
      var wlp = filter('bandpass', 620, 5, winch), w1 = osc('sawtooth', 148, wlp), w2 = osc('square', 297, gain(0.3, wlp));
      // one-off noises: a landing, a crash, a splash
      function hit(kind, vol) {
        var t = ac.currentTime, g = gain(0), src = ac.createBufferSource(), f = filter(kind === 'crash' ? 'bandpass' : 'lowpass', kind === 'crash' ? 900 : kind === 'splash' ? 1800 : 160, kind === 'crash' ? 0.6 : 0.8, g);
        src.buffer = buf; src.connect(f); src.start(t, Math.random()); src.stop(t + 0.9);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(1, vol), t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'splash' ? 0.8 : kind === 'crash' ? 0.5 : 0.28));
        if (kind === 'crash') f.frequency.exponentialRampToValueAtTime(220, t + 0.4);
        if (kind !== 'splash') { var o = ac.createOscillator(), og = gain(0); o.type = 'sine'; o.frequency.setValueAtTime(kind === 'crash' ? 110 : 70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.2); o.connect(og); og.gain.setValueAtTime(Math.min(0.9, vol), t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.35); }
      }
      return { ac: ac, out: out, eng: eng, lp: lp, o1: o1, o2: o2, o3: o3, squeal: squeal, wind: wind, rumble: rumble, thump: thump, horn: horn,
        gravel: gravel, slop: slop, wash: wash, rain: rain, winch: winch, w1: w1, w2: w2, hit: hit };
    } catch (err) { return null; }
  }

  // The set in the dash. It plays with the engine off, but not without a battery, and it drops out when the electrics do.
  var RADIO = window.ShadetreeRadio || null;
  function carPower() { return G.o.radio !== false && !(has('electrical') && G.cut > 0); }

  function radioKey(what) {
    if (!RADIO || G.over) return;
    if (!carPower()) { status('The radio is dead: no power.', 'warn'); return; }
    if (what === 'toggle') RADIO.toggle(); else RADIO.step(what === 'prev' ? -1 : 1);
  }

  // ---------- other people on the road, and the CB ----------
  var NET = window.ShadetreeNet || null, remote = {}, cbLog = [], TINTS = [0xa3332a, 0x2f5fa8, 0xc9b23a, 0x6b4a8a, 0xd8d4c6, 0xc8642a];
  // Round the shop nobody can touch anybody: everyone pulls out of the same door. Out past the gate, Jeeps are solid.
  function onPremises(x, z) { return inside(LOT, x, z, 0.2) || inside(WAY, x, z, 0.4) || inside(GAR, x, z, 0.5); }
  function online() { return !!NET && NET.state().status === 'open'; }
  function hasCb() { return !!(G && G.o.world && G.o.world.store().cb); }
  function cbLine(name, text, speak) {
    cbLog.push({ name: name, text: text });
    if (cbLog.length > 5) cbLog.shift();
    if (RADIO && RADIO.squelch) RADIO.squelch();
    if (speak && RADIO && RADIO.speak) RADIO.speak('cb', Math.min(4, 0.6 + text.length / 20), 95 + (name.length * 37 + name.charCodeAt(0) * 7) % 80);
    G.cbKey = '';
  }
  if (NET) {
    NET.on('pos', function (d, id, name) { if (d) remote[id] = { x: Number(d.x) || 0, z: Number(d.z) || 0, y: Number(d.y) || 0, h: Number(d.h) || 0, v: clamp(Number(d.v) || 0, -40, 40), n: !!d.n, c: d.c === 'amx' ? 'amx' : 'jeep', name: name, at: Date.now() }; });
    NET.on('away', function (d, id) { delete remote[id]; });
    // The other driver's side of a collision: they felt it first and are telling us.
    NET.on('bump', function (d, id, name) {
      if (!G || G.over || !d || d.to !== NET.state().id || onPremises(G.x, G.z) || G.t - (G.carHit[id] || -9) < 0.8) return;
      var f = fwd(), ux = Number(d.ux) || 0, uz = Number(d.uz) || 0, c = clamp(Number(d.c) || 0, 0, 40), along = ux * f.x + uz * f.z, lat = ux * Math.cos(G.h) - uz * Math.sin(G.h);
      var side = lat > 0 ? 'R' : 'L', wide = Math.abs(lat) > 0.5;
      G.carHit[id] = G.t; G.lastHit = G.t;
      crash(along < -0.5 ? (wide ? 'front' + side : 'front') : along > 0.5 ? (wide ? 'rear' + side : 'rear') : 'side' + side, c * MPH, name);
      G.v += (clamp((Number(d.vx) || 0) * f.x + (Number(d.vz) || 0) * f.z, -30, 30) - G.v) * 0.5;       // shoved along by whatever hit it
    });
    NET.on('gone', function (id) { delete remote[id]; });
    NET.on('tow', function (d, id, name) {
      if (!G || G.over || !d || d.to !== NET.state().id || onPremises(G.x, G.z)) return;
      if (!G.towed) status(name + ' is winching you in.', '');
      G.towed = { x: Number(d.x) || 0, z: Number(d.z) || 0, until: G.t + 0.4 };
    });
    NET.on('game', function (d, id, name) { if (G && !G.over && d && !(G.game && G.t < G.game.end)) gameStart(String(d.kind), name); });
    NET.on('gameres', function (d, id, name) { if (G && !G.over && d && G.game && G.game.kind === d.kind) gameResult(name, Number(d.v) || 0); });
    NET.on('rec', function (d, id, name) { if (G && !G.over && d && d.text) status(name + ': ' + String(d.text).slice(0, 90), ''); });
    NET.on('cb', function (d, id, name) { if (G && hasCb() && d && d.text) cbLine(name, String(d.text).slice(0, 140), true); });
    NET.on('ptt', function (d, id, name) { if (G && hasCb() && d && d.on) cbLine(name, 'is on the air.', false); });
  }
  function showCb() {
    var el = G.host.querySelector('.drv-cb'), on = online();
    if (!on) { if (G.cbKey !== 'off') { G.cbKey = 'off'; el.style.display = 'none'; } return; }
    var nowT = Date.now(), s = NET.state(), out = Object.keys(remote).filter(function (id) { return nowT - remote[id].at < 4000; }).length, cb = hasCb(), key = s.code + s.peers.length + '/' + out + cb + cbLog.length + (cbLog.length ? cbLog[cbLog.length - 1].text : '');
    if (key === G.cbKey) return;
    G.cbKey = key;
    el.style.display = '';
    el.querySelector('.who').textContent = 'Room ' + s.code + ' \u00b7 ' + (s.peers.length + 1) + ' in the room, ' + out + ' other' + (out === 1 ? '' : 's') + ' on the road';
    el.querySelector('.log').innerHTML = cb ? cbLog.map(function (l) { return '<div><strong>' + esc(l.name) + '</strong> ' + esc(l.text) + '</div>'; }).join('') : '<div class="sub">No CB radio. The parts counter in town sells one.</div>';
    el.querySelector('input').disabled = !cb;
  }
  function cbInput(e) {
    e.stopPropagation();
    if (e.key === 'Enter') {
      var t = e.target.value.trim();
      if (t && hasCb()) { NET.send('cb', { text: t.slice(0, 140) }); cbLine('You', t, false); }
      e.target.value = ''; e.target.blur();
    } else if (e.key === 'Escape') e.target.blur();
  }
  function label(text) {
    var c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 256; c.height = 64;
    x.fillStyle = 'rgba(20,23,28,.75)'; x.fillRect(0, 8, 256, 48); x.fillStyle = '#f2e6c8'; x.font = 'bold 30px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(text).slice(0, 14), 128, 33);
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); s.scale.set(3.2, 0.8, 1); s.renderOrder = 9; W.scene.add(s);
    return s;
  }
  // Everybody else's Jeep, moved towards where they last said they were.
  function drawOthers(dt) {
    W.ghosts = W.ghosts || {};
    var now = Date.now(), k = 1 - Math.exp(-dt * 9), live = online();
    Object.keys(remote).forEach(function (id, n) {
      if (W.ghosts[id]) return;
      var r = remote[id], car = buildCar(W.scene, r.c), hash = 0;
      for (var i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
      car.P.paint.color.setHex(TINTS[hash % TINTS.length]);
      W.ghosts[id] = { car: car, label: label(r.name), name: r.name, x: r.x, z: r.z, y: r.y, h: r.h };
    });
    Object.keys(W.ghosts).forEach(function (id) {
      var g = W.ghosts[id], r = remote[id], on = live && r && now - r.at < 4000;
      g.car.group.visible = g.label.visible = !!on;
      if (!on) return;
      var turn = ((r.h - g.h + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      if (Math.hypot(r.x - g.x, r.z - g.z) > 30) { g.x = r.x; g.z = r.z; g.y = r.y; g.h = r.h; }      // a long way: they were put back on the road
      g.x += (r.x - g.x) * k; g.z += (r.z - g.z) * k; g.y += (r.y - g.y) * k; g.h += turn * k;
      g.car.group.position.set(g.x, g.y, g.z); g.car.group.rotation.y = g.h;
      g.label.position.set(g.x, g.y + 2.9, g.z);
    });
  }

  function lightsWork() { return G.o.lights !== false && carPower(); }
  function pickLine(list) { return list[Math.floor(Math.random() * list.length)]; }
  function dustySays(kind) { G.placeSay = pickLine(DUSTY[kind] || DUSTY.hello); if (RADIO && RADIO.speak) RADIO.speak('dusty', Math.min(4, 0.8 + G.placeSay.length / 22)); }
  // The card that comes up when you stop at the parts counter or in one of the yards.
  function showPlace() {
    var el = G.host.querySelector('.drv-place'), p = PLACES.filter(function (x) { return x.id === G.place; })[0], Wd = G.o.world;
    if (!p || !Wd) { el.innerHTML = ''; return; }
    var m = Wd.money(), html = '<div class="card"><h2 class="v3d-name">' + esc(p.name) + '</h2><p class="sub">$' + m.spent + ' spent of a $' + m.budget + ' budget</p>';
    if (p.kind === 'store') {
      var s = Wd.store();
      html += '<p><strong>Counter</strong> ' + esc(G.placeSay) + '</p>' +
        '<div class="v3d-row"><span class="g">Ordered parts waiting<br><span class="sub">' + s.ordered + ' line' + (s.ordered === 1 ? '' : 's') + ' marked Ordered on the Parts tab</span></span><button type="button" data-d="place:pickup"' + (s.ordered ? '' : ' disabled') + '>Collect</button></div>' +
        '<div class="v3d-row"><span class="g">CB radio<br><span class="sub">Talk to other drivers who have one. $' + s.cbPrice + '</span></span>' + (s.cb ? '<span class="badge done">fitted</span>' : '<button type="button" data-d="place:cb">Buy</button>') + '</div>' +
        (s.upgrades || []).map(function (u) { return '<div class="v3d-row"><span class="g">' + esc(u.name) + '<br><span class="sub">' + esc(u.about) + ' $' + u.price + '</span></span>' + (u.state ? '<span class="badge ' + (u.state === 'fitted' ? 'done">fitted' : 'ready">in the box') + '</span>' : '<button type="button" data-d="place:up-' + u.id + '">Buy</button>') + '</div>'; }).join('');
    } else {
      var y = Wd.yard(p.id);
      html += '<p><strong>Dusty</strong> ' + esc(G.placeSay) + '</p>' + y.lots.map(function (l) {
        var looks = Object.keys(y.checks).filter(function (c) { return !l.seen.some(function (x) { return x.check === c; }); });
        return '<div class="drv-lot"><strong>The ' + esc(l.colour) + ' ' + l.year + ' ' + esc(l.truck) + '</strong><br><span class="sub">' + l.miles.toLocaleString() + ' miles showing &middot; engine $' + l.price + (l.haggled ? ' after haggling' : '') + '</span>' +
          l.seen.map(function (x) { return '<div class="clue">' + esc(y.checks[x.check].label) + ': ' + esc(x.text) + '</div>'; }).join('') +
          (l.sold ? '<div><span class="badge done">yours</span></div>' : '<div class="acts">' + looks.map(function (c) { return '<button type="button" data-d="place:' + c + ':' + l.lot + '">' + esc(y.checks[c].label) + ' (' + y.checks[c].minutes + ' min)</button>'; }).join('') +
            (l.haggled ? '' : '<button type="button" data-d="place:haggle:' + l.lot + '">Haggle</button>') + '<button type="button" class="primary" data-d="place:buy:' + l.lot + '">Buy it</button></div>') + '</div>';
      }).join('');
    }
    if (G.free && !G.run) { var ro = runOffer(p); html += '<div class="v3d-row"><span class="g">Parts run<br><span class="sub">' + esc(cap1(ro.cargo)) + ' to ' + esc(ro.toName) + '. ' + ro.secs + ' seconds, $' + ro.pay + ', less $10 for every knock.</span></span><button type="button" class="primary" data-d="place:run">Take it</button></div>'; }
    else if (G.run) html += '<p class="sub">On a run: ' + esc(G.run.cargo) + ' to ' + esc(G.run.toName) + '.</p>';
    el.innerHTML = html + '<div class="actions"><button type="button" data-d="place:leave">Drive on</button></div></div>';
  }
  function placeAct(what, lot) {
    var p = PLACES.filter(function (x) { return x.id === G.place; })[0], Wd = G.o.world;
    if (!p || !Wd) return;
    if (what === 'leave') { G.placeShut = G.place; G.place = null; showPlace(); return; }
    if (what === 'run') { runStart(p); return; }
    if (p.kind === 'store') { var n = Wd.storeDo(what).n; G.placeSay = /^up-/.test(what) ? CLERK.up : what === 'cb' ? (n ? CLERK.cb : CLERK.have) : n ? CLERK.got : CLERK.none; }
    else { var res = Wd.yardDo(p.id, Number(lot), what); dustySays(res.kind); }
    showPlace();
  }

  function onKey(e) {
    if (!G || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
    var key = e.key.length === 1 ? e.key.toLowerCase() : e.key, name = KEYS[key], down = e.type === 'keydown';
    if (name) { G.keys[name] = down; e.preventDefault(); return; }
    if (key === 'v' && online() && !G.over) {                   // hold to talk
      if (e.repeat) return;
      if (!hasCb()) { if (down) status('No CB radio. The parts counter in town sells one.', 'warn'); return; }
      var tk = NET.talk(down);
      if (down) status(tk === 'ok' ? 'On the air. Let go of V to listen.' : tk === 'asking' ? 'Allow the microphone, then hold V again.' : 'No microphone. Type instead: press Enter.', tk === 'ok' ? '' : 'warn');
      if (tk === 'ok' && RADIO && RADIO.squelch) RADIO.squelch();
      return;
    }
    if (!down || e.repeat) return;
    if (key === 'Enter' && online() && hasCb() && !G.over) { G.host.querySelector('.drv-cb input').focus(); e.preventDefault(); return; }
    if (key === 'Escape') { if (!G.over) finish('ended'); }
    else if (key === 'c') G.cam = G.cam === 'chase' ? 'dash' : 'chase';
    else if (key === 'i') ignition();
    else if (key === 'b') recover();
    else if (key === 'e') winchKey();
    else if (key === 'g') gameKey('lap');
    else if (key === 'j') gameKey('jump');
    else if (key === 'r') radioKey('toggle');
    else if (key === 'l') lowRange();
    else if (key === 'n' && !G.over) { G.time = (G.time + 1) % TIMES.length; G.night = TIMES[G.time].dark > 0.5; G.lightsOn = TIMES[G.time].dark > 0.3; status(TIMES[G.time].n + '.' + (G.lightsOn ? (lightsWork() ? ' Headlights on.' : ' No headlights: they are wired to nothing.') : ''), G.lightsOn && !lightsWork() ? 'warn' : ''); }
    else if (key === 'f' && !G.over) { G.lightsOn = !G.lightsOn; status(!lightsWork() ? 'No headlights: they are wired to nothing.' : G.lightsOn ? 'Headlights on.' : 'Headlights off.', lightsWork() ? '' : 'warn'); }
    else if (key === 'm' && !G.over) { G.rainOn = !G.rainOn; G.wxNext = G.t + 400; status(G.rainOn ? 'Rain coming in. The road will be slick and the creek will rise.' : 'Clearing up.', ''); }
    else if (key === 't') radioKey('next');
  }
  function onClick(e) {
    var el = e.target.closest('[data-d]');
    if (!el) return;
    var act = el.getAttribute('data-d');
    if (act === 'end') { if (!G.over) finish('ended'); }
    else if (/^place:/.test(act)) { var pa = act.split(':'); placeAct(pa[1], pa[2]); el.blur(); }
    else if (/^radio/.test(act)) { radioKey(act.slice(5)); el.blur(); }   // blur, or Space would press the button instead of the boost
    else if (act === 'why') { G.showWhy = true; if (G.o.onReveal) G.o.onReveal(); showResult(); }
    else if (act === 'back') { var o = G.o; stop(); if (o.onClose) o.onClose(); }
  }

  function ignition() {
    if (G.over) return;
    if (G.eng === 'on') {
      if ((has('coolantdump') || has('overheat')) && G.temp > 225) incident(has('coolantdump') ? 'coolantdump' : 'overheat', 'caught');
      if ((has('oilloss') || has('seize')) && (G.lvl < 0.5 || G.dry > 0)) incident(has('seize') ? 'seize' : 'oilloss', 'caught');
      if (G.jam) incident(has('engineshift') && G.inc.engineshift ? 'engineshift' : 'stuck', 'caught');
      G.eng = 'off'; G.jam = false;
      if (!G.status || G.status.cls !== 'warn') status('Ignition off.', '');
    } else if (G.eng === 'off') {
      if (G.t < G.wetUntil) { status('Still wet. Give it a moment.', 'warn'); return; }
      G.eng = 'crank'; G.crank = 0;
    }
  }
  // The transfer case lever: only at a standstill, the way the real one wants it.
  function lowRange() {
    if (G.over) return;
    if (CARDEF.lowRange === false) { status('No transfer case on this one. Rear-wheel drive is all there is.', ''); return; }
    if (Math.abs(G.v) > 0.5) { status('Stop first. The transfer case will not shift on the move.', 'warn'); return; }
    G.low = !G.low;
    status(G.low ? 'Low range: four-wheel drive, ' + G.pt.lowRatio + ' to 1.' : 'High range, rear-wheel drive.', '');
  }
  function recover() {
    if (G.over || G.stage === 0) return;
    G.place = null; G.winch = null; G.rolled = 0; G.righting = 0; G.hung = false; G.tipT = -1;
    if (inside(NOTCH, G.x, G.z, 6)) { G.x = -72; G.z = -160; G.h = Math.PI; G.v = 0; G.steer = 0; G.off++; status('Pushed back to the bottom of the Notch.', ''); return; }
    var r = roadAt(G.x, G.z), p = pathAt(clamp(r.s, 0, 2 * L + 2 * Math.PI * RAD - 0.01));
    G.x = p.x; G.z = p.z; G.h = p.h; G.v = 0; G.steer = 0; G.off++;
    status('Pushed back onto the road.', '');
  }

  // ----- going over -----
  // Cornering force, a side slope and a sideways slide all push the same way. Past the limit it lies down on its side.
  function tipCheck(dt, dirt, speed, U) {
    if (G.rolled) {
      G.rollA += (G.rolled * 1.48 - G.rollA) * Math.min(1, dt * 5);
      if (G.righting) { G.righting -= dt; if (G.righting <= 0) { G.rolled = 0; G.righting = 0; G.winch = null; G.tipT = -2; status('Back on its wheels. Check it over.', ''); } }
      if (G.eng === 'on' && (G.rollT += dt) > 2.5) { G.eng = 'off'; }
      return;
    }
    G.rollA += (0 - G.rollA) * Math.min(1, dt * 4);
    if (G.air || G.stage === 0) { G.tipT = Math.min(G.tipT, 0); return; }
    var limit = 0.8 - (U.lift ? 0.12 : 0) - (U.tires ? 0.03 : 0), T = 0.75 * G.lat / 9.81 + G.tilt + (dirt ? G.drift * Math.min(speed, 15) / 45 : 0);
    G.tipT = Math.abs(T) > limit && (speed > 1.5 || Math.abs(G.tilt) > limit) ? G.tipT + dt : Math.min(0, G.tipT + dt);
    if (Math.abs(T) > limit * 0.85 && G.tipT >= 0 && speed > 3) once('tippy', function () { tell('It is getting light on one side. Slow down or turn downhill.'); });
    if (G.tipT > 0.22) {
      G.rolled = T > 0 ? 1 : -1; G.rollT = 0; G.rolls = (G.rolls || 0) + 1; G.tipT = 0; G.winch = null;
      var mphNow = speed * MPH;
      crash(T > 0 ? 'sideR' : 'sideL', 6 + mphNow * 0.5);
      G.v *= 0.3; G.drift = 0; G.driftV = 0;
      status('It went over. Winch it back onto its wheels (E), or call for a push (B).', 'bad');
      once('rolled', function () { tell('Everybody does it once. Hook the winch to something and pull it back over.'); });
    }
  }

  // ----- the winch -----
  // E hooks the line to the nearest tree, post or Jeep and winds in. Hooked to another Jeep, hold the handbrake and it is them that moves.
  function winchKey() {
    if (G.over) return;
    if (G.righting) return;
    if (G.winch) { G.winch = null; status('Line stowed.', ''); return; }
    var f = fwd(), bx = G.x + f.x * 1.9, bz = G.z + f.z * 1.9, best = null;
    function offer(x, z, id, name) { var d = Math.hypot(x - bx, z - bz); if (d > 3.5 && d < 32 && (!best || d < best.d)) best = { x: x, z: z, d: d, id: id || null, name: name || '' }; }
    if (online() && W.ghosts) Object.keys(W.ghosts).forEach(function (id) { var g = W.ghosts[id]; if (remote[id] && g.car.group.visible && !onPremises(g.x, g.z)) offer(g.x, g.z, id, g.name); });
    if (!best) W.rounds.forEach(function (c) { if (c.a) offer(c.x, c.z); });                   // another Jeep first: that is who needs the help, or who can give it
    if (!best) { status('Nothing solid within reach of the line.' + (G.rolled ? ' B calls for a push.' : ''), 'warn'); return; }
    G.winch = best;
    if (G.rolled) { G.righting = 2.6; status('Hooked. Pulling it back over.', ''); return; }
    status(best.id ? 'Hooked to ' + best.name + '. Winding in. Hold X and it is them that moves.' : 'Hooked. Winding in. E lets go.', '');
  }
  function hauled(tx, tz, dt) {                                // dragged by a line towards a point: slowly, nose first, and up out of the mud
    var f = fwd(), bx = G.x + f.x * 1.9, bz = G.z + f.z * 1.9, d = Math.hypot(tx - bx, tz - bz);
    if (d < 0.01) return d;
    var ux = (tx - bx) / d, uz = (tz - bz) / d, turn = Math.atan2(ux, uz) - G.h;
    while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
    if (Math.abs(G.v) < 3) { G.x += ux * 1.3 * dt; G.z += uz * 1.3 * dt; G.h += clamp(turn, -0.5 * dt, 0.5 * dt); G.moved += 1.3 * dt; }
    G.sink = Math.max(0, G.sink - dt * 0.6); G.bogT = 0;
    return d;
  }
  function winchStep(dt, hand) {
    if (G.towed) { if (G.t > G.towed.until || G.air) G.towed = null; else hauled(G.towed.x, G.towed.z, dt); }
    var wn = G.winch;
    if (!wn || G.rolled) return;
    if (wn.id) { var g = W.ghosts && W.ghosts[wn.id]; if (!g || !remote[wn.id]) { G.winch = null; status('The line went slack.', ''); return; } wn.x = g.x; wn.z = g.z; }
    var f = fwd(), d = Math.hypot(wn.x - G.x - f.x * 1.9, wn.z - G.z - f.z * 1.9);
    if (d > 36) { G.winch = null; status('Out of line.', 'warn'); return; }
    if (wn.id && hand) {                                       // anchored: the other Jeep comes to us
      if (d < 4.5) { G.winch = null; status('Close enough. Line stowed.', ''); return; }
      if (G.t - G.towT > 0.1) { G.towT = G.t; NET.send('tow', { to: wn.id, x: Math.round((G.x + f.x * 1.9) * 10) / 10, z: Math.round((G.z + f.z * 1.9) * 10) / 10 }); }
      return;
    }
    if (hauled(wn.x, wn.z, dt) < (wn.id ? 4.5 : 3.2)) { G.winch = null; status('Winched in. Line stowed.', ''); }
  }

  // ----- games with whoever else is out here -----
  // G: a lap race (line up past the shop; the clock runs from GO to the end of your lap). J: a jump-off (ninety seconds, longest jump wins).
  var GAMES = { lap: { name: 'Lap race', secs: 240, unit: function (v) { return mmss(v); }, low: true }, jump: { name: 'Jump-off', secs: 90, unit: function (v) { return v.toFixed(0) + ' m'; }, low: false } };
  function gameKey(kind) {
    if (G.over || !G.free) return;
    if (G.game && G.t < G.game.end) { status(GAMES[G.game.kind].name + ' already running.', 'warn'); return; }
    if (online()) NET.send('game', { kind: kind });
    gameStart(kind, null);
  }
  function gameStart(kind, by) {
    if (!GAMES[kind] || !G.free) return;
    G.game = { kind: kind, go: G.t + 5, end: G.t + 5 + GAMES[kind].secs, res: {}, mine: null, sent: false, count: 4 };
    G.taskKey = '';
    status((by ? by + ' called a ' : '') + GAMES[kind].name.toLowerCase() + (by ? '. ' : ': ') + (kind === 'lap' ? 'line up past the shop. One lap from GO.' : 'ninety seconds from GO. Longest jump wins.'), '');
  }
  function gameResult(name, v) {
    var gm = G.game; if (!gm) return;
    gm.res[name] = v; G.taskKey = '';
    var rows = Object.keys(gm.res).sort(function (a, b) { return GAMES[gm.kind].low ? gm.res[a] - gm.res[b] : gm.res[b] - gm.res[a]; });
    gm.board = rows.map(function (n, i) { return (i + 1) + '. ' + n + ' ' + GAMES[gm.kind].unit(gm.res[n]); });
    status(GAMES[gm.kind].name + ': ' + gm.board.join('   '), '');
  }
  function gameDone(v) {
    var gm = G.game; if (!gm || gm.sent) return;
    gm.sent = true; gm.mine = v;
    if (online()) NET.send('gameres', { kind: gm.kind, v: Math.round(v * 10) / 10 });
    gameResult(online() ? NET.state().name || 'You' : 'You', v);
  }
  function gameStep() {
    var gm = G.game; if (!gm) return;
    var left = Math.ceil(gm.go - G.t);
    if (left > 0 && left < gm.count) { gm.count = left; status(left > 3 ? 'Get ready.' : String(left), ''); }
    if (left <= 0 && gm.count > 0) { gm.count = 0; status('GO!', ''); if (gm.kind === 'lap') G.lap = { t0: G.t, seg: 0, race: true }; else gm.best = 0; }
    if (gm.kind === 'jump' && gm.count === 0 && !gm.sent && G.t > gm.end) gameDone(gm.best || 0);
    if (G.t > gm.end + 25) { G.game = null; G.taskKey = ''; }
  }

  // ----- records and runs -----
  function shout(text) { status(text, ''); G.taskKey = ''; if (online()) NET.send('rec', { text: text }); }
  function challenges(surf, speed) {
    var r = roadAt(G.x, G.z), near = r.d < 12;
    // a lap of the loop: over the line past the shop, all the way round, over it again
    gameStep();
    if (G.lap && near) { var want = ['east', 'far', 'west'][G.lap.seg]; if (r.seg === want) G.lap.seg++; }
    if (r.seg === 'near' && r.d < HALF + 1 && G.px0 < LAPX && G.x >= LAPX) {
      if (G.lap && G.lap.seg === 3) {
        var lt = G.t - G.lap.t0, best = !REC.lap || lt < REC.lap;
        G.lastLap = lt;
        shout('Lap ' + mmss(lt) + (best ? (REC.lap ? '. New best, was ' + mmss(REC.lap) + '.' : '. First one on the board.') : '. Best is ' + mmss(REC.lap) + '.'));
        if (best) { REC.lap = Math.round(lt * 10) / 10; saveRec(); }
        if (G.lap.race) gameDone(lt);
      }
      if (!(G.lap && G.lap.race && G.lap.seg < 3)) G.lap = { t0: G.t, seg: 0 };               // mid-race, crossing the line early does not restart the clock
    }
    G.px0 = G.x;
    // the hill: from where the track leaves the road to the flag
    if (Math.hypot(G.x - TRAIL[0][0], G.z - TRAIL[0][1]) < 7) G.hill = { t0: G.t };
    else if (G.hill && G.t - G.hill.t0 > 90) G.hill = null;
    if (G.hill && Math.hypot(G.x - HILL.x, G.z - HILL.z) < 4.5) {
      var ht = G.t - G.hill.t0, hb = !REC.hill || ht < REC.hill;
      G.hill = null;
      shout('Hill climb ' + ht.toFixed(1) + ' s' + (hb ? (REC.hill ? '. New best, was ' + REC.hill.toFixed(1) + ' s.' : '. First one on the board.') : '. Best is ' + REC.hill.toFixed(1) + ' s.'));
      if (hb) { REC.hill = Math.round(ht * 10) / 10; saveRec(); }
    }
    // The Notch only counts up the trail: through the rocks, through the water, up the pitch, in that order.
    if (inside(NOTCH, G.x, G.z)) {
      var np = nearPath(NPATH, G.x, G.z), nt = -G.z;
      if (np.d < 7 && !G.air) {
        if (!G.nq && nt > 172 && nt < 200) G.nq = 1;
        else if (G.nq === 1 && nt > 212 && nt < 228) G.nq = 2;
        else if (G.nq === 2 && nt > 254 && nt < 264 && np.d < 5) G.nq = 3;
      }
    } else G.nq = 0;
    if (!G.been.notch && G.nq !== 3 && Math.hypot(G.x - NTOP.x, G.z - NTOP.z) < 5) once('notchside', function () { status('Not up the trail, so it does not count. Rocks, water, then the pitch.', 'warn'); });
    if (!G.been.notch && G.nq === 3 && Math.hypot(G.x - NTOP.x, G.z - NTOP.z) < 5) {
      G.been.notch = true; REC.notch = (REC.notch || 0) + 1; saveRec();
      shout('The top of the Notch.' + (REC.notch === 1 ? ' First time up.' : ''));
      tell('You can see the whole valley from up there. Not many rigs make it. Mind the way down: it is steeper than it looked coming up.');
    }
    // a parts run against the clock
    if (G.run && G.t > G.run.until) { status('Too slow. ' + cap1(G.run.cargo) + ' went to somebody else.', 'warn'); tell('Dusty will not be pleased. He will get over it.'); REC.dusty = REC.dusty || { visits: 0, knocks: 0, late: 0, clean: 0 }; REC.dusty.late++; saveRec(); G.run = null; G.taskKey = ''; }
  }
  function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function runOffer(from) {                                    // where it goes, how long you get, what it pays
    var to = PLACES.filter(function (p) { return p.id !== from.id; })[(G.runs + from.id.length) % 2];
    var c = function (p) { return { x: (p.zone.x0 + p.zone.x1) / 2, z: (p.zone.z0 + p.zone.z1) / 2 }; }, a = c(from), b = c(to), d = Math.hypot(a.x - b.x, a.z - b.z);
    return { from: from.id, to: to.id, toName: to.name, secs: Math.round(d / 7.5 + 30), pay: Math.round((20 + d / 6) / 5) * 5, cargo: CARGO[(G.runs * 3 + from.id.length + Math.floor(d)) % CARGO.length] };
  }
  function runStart(from) {
    var o = runOffer(from);
    G.run = Object.assign(o, { until: G.t + o.secs, hits0: G.hits, dmg0: Object.keys(G.dmg).length });
    G.taskKey = ''; G.placeShut = G.place; G.place = null; showPlace();
    status(cap1(o.cargo) + ' for ' + o.toName + '. ' + o.secs + ' seconds.', '');
    tell(from.kind === 'yard' ? 'Dusty: "It is fragile. Everything I own is fragile. Go."' : 'Counter: "Dusty has been waiting on this. Mind the bumps."');
  }
  function runArrive(place) {
    var rn = G.run, knocks = (G.hits - rn.hits0) + (Object.keys(G.dmg).length - rn.dmg0), pay = Math.max(5, rn.pay - knocks * 10), left = Math.round(rn.until - G.t);
    G.run = null; G.runs++; G.earned += pay; G.taskKey = '';
    REC.dusty = REC.dusty || { visits: 0, knocks: 0, late: 0, clean: 0 }; REC.dusty.knocks += knocks; if (!knocks) REC.dusty.clean++;
    REC.runs = (REC.runs || 0) + 1; REC.earned = (REC.earned || 0) + pay; saveRec();
    if (G.o.world && G.o.world.earn) G.o.world.earn(pay);
    G.placeSay = (place.kind === 'yard' ? 'There it is. ' : 'About time. ') + (knocks ? 'It rattles. It did not rattle before. $' + pay + '.' : 'Not a scratch on it. $' + pay + '.');
    status('Delivered with ' + left + ' s to spare. $' + pay + (knocks ? ', after $' + (rn.pay - pay) + ' off for the knocks.' : '.'), '');
  }

  // ----- physics and consequences, one time step -----
  function step(dt) {
    var k = G.keys, P = G.pt, T = G.tm, S = G.sus;
    G.t += dt;
    function acc(name, on) { T[name] = (T[name] || 0) + (on ? dt : 0); return T[name]; }

    // engine: cranking, running, cut out
    if (G.eng === 'crank') {
      G.crank += dt;
      if (has('noengine')) { incident('noengine', 'note'); G.eng = 'dead'; G.endAt = G.t + 3; }
      else if (has('dead')) { incident('dead', 'note'); G.eng = 'dead'; G.endAt = G.t + 3; }
      else if (G.crank > 1.3) {
        if (has('nostart')) { if (G.crank > 4) { incident('nostart', 'note'); G.eng = 'dead'; G.endAt = G.t + 3; } }
        else { G.eng = 'on'; G.started = true; }
      }
    }
    if (has('electrical') && G.eng === 'on') {
      if (acc('elec', true) > 9) { T.elec = 0; G.cut = 0.9; incident('electrical', 'note'); }
    }
    G.cut = Math.max(0, G.cut - dt);
    var running = G.eng === 'on' && G.cut <= 0;

    // weather: rain comes and goes; the ground stays wet for a while after
    var U = G.o.upgrades || {};
    if (G.free && G.t > G.wxNext) { G.rainOn = !G.rainOn; G.wxNext = G.t + 150 + Math.random() * 240; status(G.rainOn ? 'Rain coming in.' : 'Clearing up.', ''); }
    G.rain = clamp(G.rain + (G.rainOn ? dt : -dt) * 0.25, 0, 1);
    G.wet = clamp(G.wet + (G.rain > 0.5 ? dt / 45 : -dt / 120), 0, 1);
    // the ground under the axles
    var f = fwd(), hf = ground(G.x + f.x * 1.22, G.z + f.z * 1.22), hr = ground(G.x - f.x * 1.22, G.z - f.z * 1.22);
    var slope = (hf - hr) / 2.44, surf = surface(G.x, G.z), dirt = surf === 'trail' || surf === 'grass' || surf === 'water' || surf === 'mud', GR = GRIP[surf] || GRIP.road;
    // on the ground it follows the ground; when the ground drops away faster than it can fall, it flies
    var yg = (hf + hr) / 2, gvy = (yg - G.gy) / dt, hopped = Math.hypot(G.x - G.gx, G.z - G.gz) > 3;       // hopped: it was put somewhere else
    G.gy = yg; G.gx = G.x; G.gz = G.z;
    if (hopped) { G.air = false; G.y = yg; gvy = 0; }
    else if (G.air) {
      // in the air the wheels are the only thing you have: gas lifts the nose, the brake drops it
      var nose = G.dir > 0 ? (k.up ? 1 : 0) - (k.down ? 1 : 0) : 0;
      G.airPV += (nose > 0 ? 0.5 : nose < 0 ? -1.3 : -0.3) * dt;
      G.airSlope = clamp(G.airSlope + G.airPV * dt, -0.8, 0.8);
      G.vy -= 9.81 * dt; G.y += G.vy * dt; G.airT += dt;
      if (G.y <= yg) {
        var off = G.airSlope - slope, flat = Math.max(0, Math.abs(off) - 0.15), side = Math.abs(G.drift);
        var impact = (gvy - G.vy) * (1 + 1.5 * flat + 1.2 * side), far = Math.hypot(G.x - G.airFrom.x, G.z - G.airFrom.z);
        G.air = false; G.y = yg; G.landed = { off: off, impact: impact };
        S.pv += clamp(-off * 3, -1.5, 1.5); G.v *= 1 - Math.min(0.35, flat * 0.5 + side * 0.6);
        if (G.airT > 0.25) G.sfx.push(['land', Math.min(1, impact / 8)]);
        S.hv -= Math.min(3.2, impact * 0.5); G.thump = Math.max(G.thump, Math.min(1, impact / 7)); G.shake = Math.max(G.shake, Math.min(1, impact / 9));
        if (G.airT > 0.3) {
          G.bestAir = Math.max(G.bestAir, far); status('Air: ' + far.toFixed(0) + ' m, ' + G.airT.toFixed(1) + ' s.', ''); G.taskKey = '';
          if (G.game && G.game.kind === 'jump' && G.game.count === 0 && !G.game.sent) { G.game.best = Math.max(G.game.best || 0, far); G.taskKey = ''; }
          var was = G.airJump ? REC.jump[G.airJump] || 0 : 1e9;
          if (far > was + 0.5) { REC.jump[G.airJump] = Math.round(far * 10) / 10; saveRec(); shout(far.toFixed(0) + ' m off ' + JUMPNAME[G.airJump] + (was ? '. New best, was ' + was.toFixed(0) + ' m.' : '. First one on the board.')); }
        }
        if (off < -0.3 && impact > 4.5) crash('front', impact * MPH * 0.8);            // came down on its nose
        else if (off > 0.45 && impact > 6) crash('rear', impact * MPH * 0.6);          // or on its tail
        else if (impact > 7) crash('under', 7 + (impact - 7) * 6);
      }
    } else if (G.gvy - gvy > 3 && Math.abs(G.v) > 2.5) {
      var from = jumpHit(G.x - f.x * 1.5 * Math.sign(G.v), G.z - f.z * 1.5 * Math.sign(G.v));
      if (from) G.jumped[from.j.id] = true;
      G.airJump = from ? from.j.id : null;
      G.air = true; G.vy = G.gvy; G.airT = 0; G.airFrom = { x: G.x, z: G.z }; G.airSlope = G.slope; G.airPV = -0.15; G.y += G.vy * dt;
    } else G.y = yg;
    if (!G.air) G.gvy = gvy;
    if (G.air) slope = 0;
    G.slope = G.air ? G.airSlope : slope; G.surf = surf;
    G.tilt = (ground(G.x + f.z * 0.8, G.z - f.x * 0.8) - ground(G.x - f.z * 0.8, G.z + f.x * 0.8)) / 1.6;

    // pedals: gas ahead, brake behind; held at a standstill, the brake becomes reverse. Shift is a light foot.
    var soft = k.soft ? 0.5 : 1, up = k.up ? 1 : 0, down = k.down ? 1 : 0, stopped = Math.abs(G.v) < 0.3;
    var gas = (G.dir > 0 ? up : down) * soft, brake = G.dir > 0 ? down : up;
    if (stopped && brake && !gas && Math.abs(slope) < 0.08) { G.hold += dt; if (G.hold > 0.25) { G.dir = -G.dir; G.hold = 0; gas = brake * soft; brake = 0; } } else G.hold = 0;
    if (G.rolled) { gas = 0; brake = 1; }
    var hand = !!k.hand && !brake;                             // the handbrake only holds the back wheels
    if (hand) brake = 0.55;
    G.braking = brake > 0;
    G.thr += (gas - G.thr) * Math.min(1, dt * 7);
    if (has('stuck') && running && !G.jam) {
      if (G.thr > 0.9) T.floored = (T.floored || 0) + dt;
      if (T.floored > 0.8 && gas === 0) { G.jam = true; incident('stuck', 'note'); warn(line('stuck')); }
    }
    var thr = running ? (G.jam ? 1 : G.thr) : 0, speed = Math.abs(G.v);
    if (has('nothrottle')) { if (running && gas > 0.5 && acc('nothr', true) > 1.2) incident('nothrottle', 'note'); thr = 0; }
    var mul = (has('limp') ? 0.3 : 1) * (has('rough') ? 0.7 : 1) * (has('stumble') && thr > 0.7 ? 0.25 : 1);
    if (has('limp') || has('cel')) { if (running && acc('cel', true) > 2.5) incident(has('limp') ? 'limp' : 'cel', 'note'); }
    if (has('rough') && running && acc('rough', true) > 2) incident('rough', 'note');
    if (has('loud') && running && acc('loud', true) > 1.5) incident('loud', 'note');
    if (has('gaugesdead') && running && acc('gauges', true) > 2) incident('gaugesdead', 'note');
    if (has('stumble') && thr > 0.7 && acc('stumble', running) > 1.2) incident('stumble', 'note');

    // drive: what the engine can push, what the ground will take, and the hill
    var a = 0, gk = dirt ? 1 - 0.15 * G.rain : 1 - 0.28 * G.rain;                        // rain: slick on the road, greasy off it
    G.spin = false;
    if (running && G.drive) {
      a = thr * Math.min(P.grip * (G.low ? P.lowRatio : 1), P.watts * mul / (P.mass * Math.max(speed, 3)));
      var trac = ((G.low ? GR.lo : GR.hi) + (dirt ? (U.lockers ? 1.6 : 0) + (U.tires ? 0.5 : 0) : 0)) * gk - (surf === 'mud' ? G.sink * (G.low ? 0.6 : 1.2) : 0);
      if (surf === 'mud') { if (a > trac) { G.spin = thr > 0.7; a = trac * (G.spin ? 0.75 : 1); } }      // in mud a light foot hooks up and a heavy one digs
      else if (a > trac) { a = trac * 0.85; G.spin = true; }
      if (G.low && speed > 8.5) a = 0;
      a *= G.dir;
      if (!brake && thr < 0.05 && speed < 1.6) a += G.dir * 0.9;                       // an automatic creeps
    }
    if (G.spin && !G.low && slope * G.dir > 0.1 && surf === 'trail' && acc('spin', true) > 1.2) once('low', function () { tell(line('lowrange')); });
    if (running && !G.drive && thr > 0.3 && acc('nomove', true) > 1.5) incident(has('nomove') ? 'nomove' : G.order[G.order.length - 1] || 'nomove', 'note');
    a -= 9.81 * slope;
    if (G.air) a = 0;                                          // nothing to push against
    // boost: a bottle on a button, for playing in the sandbox. About three seconds of it, then it has to refill. It shoves regardless of grip, and a little in the air.
    if (G.nos <= 0) G.nosOut = true; else if (G.nos > 0.25) G.nosOut = false;
    G.boosting = !!k.boost && G.free && running && G.drive && G.dir > 0 && !G.nosOut && speed < 50;
    if (G.boosting) { a = G.air ? 4 : Math.max(a, 0) + 12; G.nos = Math.max(0, G.nos - dt / 3); once('boost', function () { tell('That is not in any manual. Point it at something first.'); }); }
    else if (!k.boost) G.nos = Math.min(1, G.nos + dt / 8);
    G.v += a * dt;
    // mud: sit and spin and it digs itself in; keep moving and it does not
    if (surf === 'mud') {
      G.sink = clamp(G.sink + (speed < 2 ? (G.spin ? 0.5 * (1 + G.wet) : -0.15) : -0.25) * dt, 0, 1);
      G.muddy = Math.min(1, G.muddy + (speed > 1 || G.spin ? 0.22 : 0.02) * dt);
      if (speed < 0.6 && thr > 0.5 && (G.bogT += dt) > 1.8) { G.bogT = -6; status(G.low ? 'Bogged. Ease off, then a steady foot.' : 'Bogged. Low range (L), and a steady foot.', 'warn'); once('bog', function () { tell('Mud wants momentum. Go in with some speed and do not lift. Stuck already? Low range, and do not spin it.'); }); }
    } else { G.sink = Math.max(0, G.sink - dt * 2); G.bogT = 0; }
    var longUse = Math.abs(a - 0) + brake * GR.brake;                                  // how much of the grip is spent going and stopping
    var res = 0.22 + 0.0008 * G.v * G.v + (surf === 'water' ? 0.2 + GR.drag * Math.min(1, speed / 5) : GR.drag) + (surf === 'mud' ? G.sink * 0.8 + 0.025 * G.v * G.v : 0) + (running && G.drive ? (G.low ? 1.6 : 0.5) * (1 - thr) : 0) +
      brake * GR.brake * gk + (G.hung ? 9 : 0) + (surf === 'mud' ? G.wet * 0.5 : 0) + (G.dragging ? 2.5 : 0) + (G.eng === 'dead' ? 1.2 : 0) + Math.abs(G.drift) * 5;
    if (G.air) res = 0.1;
    if (Math.abs(G.v) <= res * dt) { if (Math.abs(a) <= res) G.v = 0; } else G.v -= Math.sign(G.v) * res * dt;
    if (G.dir < 0) G.v = Math.max(G.v, -5.5);
    speed = Math.abs(G.v);
    if (speed > 0.5) G.moved += speed * dt;
    var along = (G.v - G.pv) / dt; G.pv = G.v;

    // the weak rear axle: a V8, low range, full throttle and a climb
    if (has('axlesnap') && running && G.drive && G.low && thr > 0.85 && slope * G.dir > 0.12 && speed < 7) {
      if (acc('axle', true) > 0.35) once('axle', function () { warn(line('axle')); });
      if (T.axle > 1.3) { incident('axlesnap', 'broke'); loseDrive(false); }
    }

    // steering
    var want = ((k.left ? 1 : 0) - (k.right ? 1 : 0)) * 0.6 / (1 + Math.pow(speed / 11, 2));
    if (G.rolled) want = 0;
    if (has('steerbind') && want > 0.035) { want = 0.035; if (speed > 2 && acc('bind', true) > 0.8) incident('steerbind', 'note'); }
    var rate = 2.4 * (has('heavysteer') ? 0.3 : 1) * dt;
    if (has('heavysteer') && want && speed > 2 && acc('heavy', true) > 1.5) incident('heavysteer', 'note');
    G.steer += clamp(want - G.steer, -rate, rate);
    var bias = has('pull') ? (G.fx.pull.dir || 1) * 0.014 * Math.min(1, speed / 6) : 0;
    if (bias && speed > 7 && acc('pull', true) > 2.5) incident('pull', 'note');
    // What the front tires are asked for, and what they have left after braking or driving: ask for more and it pushes wide.
    var ask = G.v / 2.4 * Math.tan(G.steer + bias), spent = Math.min(1, longUse / GR.brake), glat = (GR.lat + (dirt && U.tires ? 0.6 : 0)) * gk, have = glat * Math.sqrt(1 - 0.7 * spent * spent), lim = have / Math.max(speed, 0.1);
    var over = Math.abs(ask) * speed / glat, yaw = clamp(ask, -lim, lim);
    G.slide = Math.max(0, Math.min(1, (Math.abs(ask) / lim - 0.85) * 4)) * (speed > 5 ? 1 : 0);
    G.w += (yaw - G.w) * Math.min(1, dt * 8);                                          // it takes a moment to answer the wheel
    // The back end: it steps out when the rear tires are unloaded or overpowered in a corner, and comes back when you ease off the cause.
    var loose = (hand && speed > 4 ? 1.2 : 0) + (dirt ? 0.15 + (thr < 0.1 || brake ? 0.35 : 0) + (G.spin ? 0.45 : 0) : (G.spin ? 0.5 : 0) + (brake > 0.6 && speed > 9 ? 0.25 : 0));
    // The causes switch on and off; the car does not. Ease the cause in, then let the tail swing out and settle like a weight on a spring.
    G.loose += (loose - G.loose) * Math.min(1, dt * 5);
    G.overS = (G.overS || 0) + (clamp(over - 1, 0, 1.5) - (G.overS || 0)) * Math.min(1, dt * 6);
    var want2 = speed > 3 && G.v > 0 ? Math.sign(ask) * clamp(G.overS * G.loose * 0.5, 0, 0.5) : 0, was = G.drift;
    if (want2 * G.drift < 0 && Math.abs(G.drift) > 0.04) want2 = 0;                    // steering the other way catches the slide first; it does not snap across
    var kk = Math.abs(want2) > Math.abs(G.drift) ? 16 : 9;                             // out quicker than back
    G.driftV += ((want2 - G.drift) * kk - G.driftV * 2 * Math.sqrt(kk)) * dt;
    G.drift = clamp(G.drift + G.driftV * dt, -0.5, 0.5);
    if (Math.abs(G.drift) > 0.12) G.slide = Math.max(G.slide, Math.min(1, Math.abs(G.drift) * 3));
    if (G.air) { G.w = 0; G.slide = 0; G.drift = was; }
    G.h += G.w * dt + (G.drift - was); G.lat = G.w * G.v;
    tipCheck(dt, dirt, speed, U);
    var px = G.x, pz = G.z, pfx = G.x + f.x * 1.22, go = G.h - G.drift;                // it travels where the tires point it, not where the nose does
    G.x += Math.sin(go) * G.v * dt; G.z += Math.cos(go) * G.v * dt;
    // the tall end and the sides of a ramp are a wall
    var lead = 1.22 * Math.sign(G.v || 1);
    var fxw = G.x + Math.sin(G.h) * lead, fzw = G.z + Math.cos(G.h) * lead;
    var face = inside(NOTCH, fxw, fzw) && nearPath(NPATH, fxw, fzw).d > 5.5 && notchAt(fxw, fzw) - notchRock(fxw, fzw) - G.y > 0.9;   // the flanks of the Notch are rock faces: there is one way up
    var flank = inside(NOTCH, fxw, fzw) && nearPath(NPATH, fxw, fzw).d > 5.5 ? notchAt(fxw, fzw) - notchRock(fxw, fzw) - ground(G.x, G.z) + notchRock(G.x, G.z) : 0;
    if (flank > 0.4) G.v -= G.v * Math.min(1, 7 * dt);
    if (G.v > 6.7 && inside(NOTCH, fxw, fzw) && -fzw > 251 && -fzw < 256 && G.t - G.lastHit > 0.6) {          // the foot of the pitch is a wall at speed: it is a crawl or nothing
      crash('front', speed * MPH); G.lastHit = G.t; G.v *= 0.2; G.air = false; G.vy = 0; status('Too fast into the pitch. It is a crawl or nothing.', 'bad');
    }
    if (G.air && G.vy > 1.5 && inside(NOTCH, G.x, G.z) && nearPath(NPATH, G.x, G.z).d > 5.5) G.vy = 1.5;   // and nothing launches off the foot of a face   // loose scree under the faces: speed dies in it, so there is no running start
    if (face || !G.air && jumpAt(fxw, fzw) > 0.3 && jumpAt(fxw, fzw) - G.y > 0.55) {
      if (face) { G.air = false; G.vy = 0; once('face', function () { status('That is a rock face. The only way up is the trail.', 'warn'); }); }
      G.x = px; G.z = pz;
      if (speed > 0.9 && G.t - G.lastHit > 0.6) crash(G.v > 0 ? 'front' : 'rear', speed * MPH);
      G.lastHit = G.t; G.v *= -0.15;
    }
    winchStep(dt, hand);
    collide();
    speed = Math.abs(G.v);

    // springs: the body pitches, rolls and bounces on top of what the ground does
    function spring(x, v, target, kk, cc) { S[v] += (-kk * (S[x] - target) - cc * S[v]) * dt; S[x] += S[v] * dt; }
    spring('p', 'pv', clamp(-along * 0.009, -0.06, 0.06), 80, 13); spring('r', 'rv', clamp(G.lat * 0.008 + G.drift * 0.05, -0.075, 0.075), 95, 16); spring('h', 'hv', G.air ? 0.07 : 0, 70, 10);
    if (dirt && speed > 1 && !G.air) S.hv += (Math.random() - 0.5) * Math.min(speed, 10) * (surf === 'grass' ? 0.4 : surf === 'mud' ? 0.5 : 0.3) * dt * 8;
    S.h = clamp(S.h, -0.14, 0.14);

    // where it is
    var r = roadAt(G.x, G.z), onRoad = r.d < HALF + 0.5, yard = surf === 'yard';
    G.onSurface = surf !== 'grass';
    if (G.wasOn && !G.onSurface && G.stage > 0 && !G.free) { G.off++; status('Off the road.', 'warn'); }
    G.wasOn = G.onSurface;
    if (G.z < 60) G.left = true;
    var tk = G.tasks, mph = speed * MPH;
    // water and rocks
    if (surf === 'water' && !G.air) {
      if (speed > 1.5 && Math.random() < dt * 20) puff(G.x + (Math.random() - 0.5) * 1.6, G.y + 0.5, G.z + (Math.random() - 0.5) * 2, 0xdfeaf0, 0.5, 2.2, 0.6);
      var deep = inside(NOTCH, G.x, G.z) ? waterDepth(G.x, G.z) + G.wet * 0.25 : 0;        // only the pond in the Notch is deep enough to drown it standing still: the creek ford always goes at a crawl
      if (G.eng === 'on' && !U.snorkel && (deep > 0.6 || mph > 14 - 4 * G.wet)) { G.eng = 'off'; G.wetUntil = G.t + (deep > 0.6 ? 6 : 4); G.sfx.push(['splash', 0.8]); status(deep > 0.6 ? 'Water over the air intake. It drowned. Winch out (E) or call for a push (B).' : 'Too fast into the water. It drowned the ignition. Let it sit, then press I.', 'bad'); once('wet', function () { tell(deep > 0.6 ? 'That is deeper than the intake. Without a snorkel it stops right there, every time.' : 'Walking pace through water. Always.'); }); }
    }
    if (!G.air && rockAt(G.x + Math.sin(G.h) * 1.2, G.z + Math.cos(G.h) * 1.2) + notchRock(G.x + Math.sin(G.h) * 1.2, G.z + Math.cos(G.h) * 1.2) > 0.1) {
      G.jolt = Math.max(G.jolt || 0, Math.min(1, speed / 5));
      if (mph > 9 && G.t > G.rockT) { G.rockT = G.t + 1.5; crash('under', mph); status('That was a rock. Crawl through these.', 'warn'); }
    }
    // a rock taller than the belly: it sits on it, wheels hanging
    var clear = 0.22 + (U.lift ? 0.1 : 0) + (U.tires ? 0.04 : 0), under = G.air ? 0 : notchRock(G.x, G.z), wasHung = G.hung;
    G.hung = under > clear;
    if (G.hung && !wasHung) { if (mph > 4) crash('under', mph + 3); G.v *= 0.2; status('High-centred on a rock. Winch off it (E), or call for a push (B).', 'warn'); once('hung', function () { tell('That rock is taller than your belly. A lift and bigger tires, or a better line.'); }); }
    if (G.free) challenges(surf, speed);
    // stopping somewhere with a counter
    var here = placeAt(G.x, G.z);
    if (here) G.been[here.id] = true;
    if (!here) G.placeShut = null;
    if (G.o.world) {
      if (here && speed < 0.6 && !G.place && G.placeShut !== here.id) {
        G.place = here.id;
        G.placeSay = greeting(here);
        if (here.kind === 'yard' && RADIO && RADIO.speak) RADIO.speak('dusty', Math.min(4, 0.8 + G.placeSay.length / 22));
        if (G.run && G.run.to === here.id) runArrive(here);
        showPlace();
      } else if (G.place && (!here || speed > 2)) { G.place = null; showPlace(); }
    }
    if (G.free && G.left && inside(GAR, G.x, G.z)) {
      G.homeT = speed < 0.25 ? G.homeT + dt : 0;
      if (G.homeT > 0.5) { finish('home'); return; }
    }
    if (G.stage === 0 && onRoad) { G.stage = 1; tk.out = G.hits ? 'fail' : 'pass'; }
    else if (G.stage === 1 && r.seg === 'east') { G.stage = 2; if (tk.stop === 'todo') tk.stop = 'fail'; if (tk.speed === 'todo') tk.speed = 'fail'; }
    else if (G.stage === 2 && r.seg === 'far' && onRoad) G.stage = 3;
    else if (G.stage === 3 && r.seg === 'west') { G.stage = 4; if (tk.bump === 'todo') tk.bump = 'fail'; }
    else if (G.stage === 4 && r.seg === 'near' && onRoad) { G.stage = 5; tk.bends = G.offBend ? 'fail' : 'pass'; }
    if ((G.stage === 2 || G.stage === 4) && !G.onSurface) G.offBend = true;
    if (G.stage === 1 && tk.speed === 'todo' && mph >= 45 && onRoad) tk.speed = 'pass';
    if (G.stage === 1 && tk.stop === 'todo' && r.seg === 'near' && onRoad && r.s > STOP.s0 && r.s < STOP.s1 && r.d < HALF) {
      G.stopT = speed < 0.25 ? G.stopT + dt : 0;
      if (G.stopT > 0.4) tk.stop = 'pass';
    }
    if (G.stage === 3 && px > 0 && G.x <= 0 && Math.abs(G.z + RAD) < HALF + 1) {          // over the speed bump
      tk.bump = mph <= 15.5 ? 'pass' : 'fail';
      G.jolt = Math.min(1, speed / 7); S.hv += Math.min(3, speed / 4);
      if (mph > 25) warn(line('bump'));
      if (mph >= 30) crash('bump', mph);
      if (has('panstrike') && mph > 3) { incident('panstrike', 'broke'); chain('panstrike', 'oilloss'); }
    }
    if (G.stage === 5 && inside(GAR, G.x, G.z)) {
      G.homeT = speed < 0.25 ? G.homeT + dt : 0;
      if (G.homeT > 0.5) { tk.home = 'pass'; finish('home'); return; }
    }
    // the trail: optional, and it has its own rules
    var tr = G.trail, nfx = G.x + Math.sin(G.h) * 1.22;
    if (surf === 'trail' && inside(PATCH, G.x, G.z)) once('trail', function () { tell(line('trail')); });
    if (tr.summit === 'todo' && Math.hypot(G.x - HILL.x, G.z - HILL.z) < 4.5) { tr.summit = 'pass'; if (!G.free) status('Top of the hill.', ''); }
    if (G.z > LEDGE.z0 && G.z < LEDGE.z1 && G.v > 0 && pfx > LEDGE.x1 - 0.4 && nfx <= LEDGE.x1 - 0.4) {   // the front wheels meet the rock face
      S.hv += Math.min(3, speed); G.jolt = Math.min(1, speed / 4);
      if (mph > 7) crash('under', mph);
    }
    if (tr.ledge === 'todo' && ledgeAt(G.x, G.z) > LEDGE.h * 0.9 && G.x < LEDGE.x1 - 2.5) { tr.ledge = 'pass'; status('Up and over the ledge.', ''); }
    if (tr.back === 'todo' && tr.summit === 'pass' && tr.ledge === 'pass' && onRoad) tr.back = 'pass';

    // revs and gears
    var gears = P.gears, n = gears.length, range = G.low ? P.lowRatio : 1;
    function rpmIn(g) { return mph * P.axle * gears[g] * range * 336 / P.tire; }
    var shift = 2400 + 2600 * thr;
    if (G.gear < n - 1 && rpmIn(G.gear) > shift) G.gear++;
    else if (G.gear > 0 && rpmIn(G.gear - 1) < shift * 0.75) G.gear--;
    var want2 = G.eng === 'crank' ? 210 : !running ? 0 : !G.drive ? 680 + thr * 4300 :
      Math.max(680 + thr * (speed < 4 ? 1500 : 250) + (G.spin ? 1400 : 0), G.dir < 0 ? mph * P.axle * 2.3 * range * 336 / P.tire : rpmIn(G.gear));
    if (running && has('rough')) want2 += 90 * Math.sin(G.t * 9) + 40 * Math.sin(G.t * 23);
    G.rpm += (Math.min(5600, want2) - G.rpm) * Math.min(1, dt * 8);

    // heat
    if (running) {
      var heat = G.temp < 195 ? 3.4 : 0;
      if (has('coolantdump')) heat = 5 + 5 * thr;
      else if (has('overheat') && G.temp >= 190) heat = 0.9 + 0.9 * thr;
      G.temp = Math.min(275, G.temp + heat * dt);
      if (G.temp >= 190) G.hot = true;
      if (G.temp > 232 && !T.hotSaid) { T.hotSaid = true; warn(line('hot')); }
      if (G.temp >= 262) { incident(has('coolantdump') ? 'coolantdump' : 'overheat', 'broke'); killEngine(); }
    } else G.temp = Math.max(70, G.temp - 0.7 * dt);
    // oil
    if (running && has('oilloss')) G.lvl = Math.max(0, G.lvl - dt / 30 * (0.6 + thr));
    G.psi = running ? Math.min(62, 18 + G.rpm / 85) * Math.min(1, G.lvl * 2.5) : G.eng === 'crank' && G.lvl > 0 ? 5 : 0;
    if (running && G.psi < 12 && !T.oilSaid) { T.oilSaid = true; warn(line('oil')); }
    if (running && G.lvl <= 0) {
      G.dry += dt; G.shake = Math.max(G.shake, 0.35);
      if (G.dry > (has('seize') && !G.inc.panstrike ? 11 : 6)) { incident(has('seize') ? 'seize' : 'oilloss', 'broke'); killEngine(); }
    }
    // fire
    if (has('fire') && G.started) {
      var ft = acc('fire', G.eng === 'on');
      if (ft > 24 && !G.inc.fire) { incident('fire', 'broke'); killEngine(); G.endAt = G.t + 4; }
    }
    // things that fall off or break under load
    if (G.drive && running) {
      if (has('shaftdrop') && acc('shaft', speed > 12) > 3.5) { incident('shaftdrop', 'broke'); loseDrive(); W.car.shaft.visible = true; W.car.shaft.position.set(G.x, G.y + 0.06, G.z); W.car.shaft.rotation.y = G.h + 0.6; }
      if (has('transdrop') && acc('tdrop', thr > 0.5 && speed > 3) > 1.6) { incident('transdrop', 'broke'); loseDrive(); }
      if (has('transfail') && G.moved > 230) { incident('transfail', 'broke'); loseDrive(); }
      if (has('engineshift') && !G.inc.engineshift && acc('eshift', thr > 0.7) > 2.2) { incident('engineshift', 'broke'); G.jam = true; chain('engineshift', 'coolantdump'); warn(line('stuck')); }
      if (has('bang') && acc('bang', G.rpm > 3400) > 1.2) { incident('bang', 'broke'); killEngine(); }
    }
    if (has('lurch') && running && acc('lurch', Math.abs(gas - G.thr) > 0.3) > 0.6) { incident('lurch', 'note'); }
    if (has('lurch') && running && Math.abs(gas - G.thr) > 0.3) { G.shake = Math.max(G.shake, 0.3); S.pv += (gas > G.thr ? -1 : 1) * dt * 3; }
    if (has('vibration') && speed > 13) { G.shake = Math.max(G.shake, Math.min(0.5, (speed - 12) / 14)); if (acc('vib', true) > 1) incident('vibration', 'note'); }
    if (has('hoodup') && speed > 17 && !G.inc.hoodup) incident('hoodup', 'broke');
    if (has('rough') && running && speed < 2) G.shake = Math.max(G.shake, 0.12);
    G.shake = Math.max(0, G.shake - dt * 1.2); G.jolt = Math.max(0, G.jolt - dt * 3); G.thump = Math.max(0, G.thump - dt * 5);

    // a stranded Jeep ends the drive by itself
    if ((G.eng === 'dead' || (!G.drive && (G.dragging || G.inc.nomove || G.inc.axlesnap))) && G.started && speed < 0.2 && !G.endAt) G.endAt = G.t + (G.eng === 'dead' ? 3 : 7);
    if (G.endAt && G.t > G.endAt) finish('stranded');
  }

  function collide() {
    var f = fwd(), left = { x: Math.cos(G.h), z: -Math.sin(G.h) }, worst = null, v0 = G.v, solid = online() && W.ghosts && !onPremises(G.x, G.z);
    [-1.25, 0, 1.25].forEach(function (o) {
      var cx = G.x + f.x * o, cz = G.z + f.z * o, r = 0.8;
      function push(nx, nz, rr, car) {
        var dx = cx - nx, dz = cz - nz, d = Math.hypot(dx, dz);
        if (d >= rr) return;
        if (d < 0.001) { dx = -f.x; dz = -f.z; d = 1; }
        var ux = dx / d, uz = dz / d, closing = -(f.x * ux + f.z * uz) * G.v + (car ? car.vx * ux + car.vz * uz : 0);   // how fast the two were coming together
        G.x += ux * (rr - d); G.z += uz * (rr - d); cx += ux * (rr - d); cz += uz * (rr - d);
        if (!worst || closing > worst.c) worst = { c: closing, o: o, along: ux * f.x + uz * f.z, lat: ux * left.x + uz * left.z, car: car, ux: ux, uz: uz };
      }
      W.boxes.forEach(function (b) { if (Math.abs(b.x0 - cx) < 80) push(clamp(cx, b.x0, b.x1), clamp(cz, b.z0, b.z1), r); });
      W.rounds.forEach(function (c) { if (Math.abs(c.x - cx) < 2 && Math.abs(c.z - cz) < 2) push(c.x, c.z, r + c.r); });
      if (solid) Object.keys(W.ghosts).forEach(function (id) {                          // other people's Jeeps
        var g = W.ghosts[id], rm = remote[id];
        if (!rm || !g.car.group.visible || onPremises(g.x, g.z) || Math.hypot(g.x - cx, g.z - cz) > 5) return;
        var sx = Math.sin(g.h), sz = Math.cos(g.h), car = { id: id, name: g.name, vx: sx * rm.v, vz: sz * rm.v };
        [-1.25, 0, 1.25].forEach(function (q) { push(g.x + sx * q, g.z + sz * q, 2 * r, car); });
      });
    });
    if (worst) {
      if (worst.c > 0.9 && G.t - G.lastHit > 0.6) {
        var side = worst.lat > 0 ? 'R' : 'L', wide = Math.abs(worst.lat) > 0.5;
        var wc = worst.car, told = wc && G.t - (G.carHit[wc.id] || -9) < 0.8;       // they may have told us about this one already
        if (!told) crash(worst.o > 0 ? (wide ? 'front' + side : 'front') : worst.o < 0 ? (wide ? 'rear' + side : 'rear') : 'side' + side, worst.c * MPH, wc && wc.name);
        if (wc) {
          if (!told) { G.carHit[wc.id] = G.t; NET.send('bump', { to: wc.id, c: Math.round(worst.c * 10) / 10, ux: -worst.ux, uz: -worst.uz, vx: f.x * v0, vz: f.z * v0 }); }
          G.v += (wc.vx * f.x + wc.vz * f.z - G.v) * 0.5 * Math.abs(worst.along);
        } else G.v *= 1 - 0.9 * Math.abs(worst.along);
      }
      if (worst.c > 0.3) G.lastHit = G.t;
      G.v *= 0.93;
    }
    W.cones.forEach(function (c) {
      if (c.down || Math.hypot(c.x - G.x - f.x * 1.2, c.z - G.z - f.z * 1.2) > 1.1 && Math.hypot(c.x - G.x, c.z - G.z) > 1.1) return;
      c.down = true; c.mesh.rotation.z = Math.PI / 2; c.mesh.position.y = 0.17; c.mesh.position.x += f.x * 0.8; c.mesh.position.z += f.z * 0.8;
      G.cones++;
    });
  }

  // ----- the end of the drive -----
  function finish(why) {
    if (G.over) return;
    G.over = true; G.keys = {};
    var list = G.order.map(function (id) { return G.inc[id]; }), broke = list.filter(function (i) { return i.kind === 'broke'; });
    var away = G.left && !inside(GAR, G.x, G.z) && !(inside(LOT, G.x, G.z) && G.eng !== 'dead' && G.drive);
    var towed = away && (why !== 'ended' || G.eng === 'dead' || !G.drive || !inside(LOT, G.x, G.z, 12));
    var minutes = G.left ? 10 : 2;
    list.forEach(function (i) { minutes += i.minutes; });
    if (towed) minutes += 30;
    var tasks = TASKS.map(function (t) { return { id: t[0], label: t[1], state: G.tasks[t[0]] }; });
    var trail = TRAILTASKS.map(function (t) { return { id: t[0], label: t[1], state: G.trail[t[0]] }; });
    var passed = tasks.every(function (t) { return t.state === 'pass'; }) && !broke.length;
    var fresh = G.fresh.map(function (id) { return { id: id, name: D.drive.damage[id].name, level: G.dmg[id].level, cosmetic: !!D.drive.damage[id].cosmetic }; });
    if (G.free) passed = false;
    if (online()) { NET.talk(false); NET.send('away', {}); }
    G.result = { free: G.free, been: G.been, why: why, passed: passed, started: G.started, left: G.left, tasks: tasks, trail: trail, trailDone: trail.every(function (t) { return t.state === 'pass'; }),
      earned: G.earned, runs: G.runs, rolls: G.rolls || 0, notch: !!G.been.notch, bogged: !!G.said.bog, bestAir: Math.round(G.bestAir), muddy: G.muddy > 0.5, night: TIMES[G.time].dark > 0.9, rain: G.rain > 0.5, incidents: list, hits: G.hits, cones: G.cones, off: G.off, towed: towed, minutes: minutes, cost: 0, seconds: Math.round(G.t),
      damage: G.dmg, fresh: fresh, heat: G.plan.cfg === 'v8' && G.hot && G.moved > 300,
      // what the driver noticed, for working out the cause back in the garage
      symptoms: list.filter(function (i) { return i.cause; }).map(function (i) { return { effect: i.effect, symptom: i.symptom, cause: i.cause, part: i.part, known: i.known }; }) };
    G.say = null;
    tell(passed ? line('pass') : towed ? line('tow') : G.left && !G.free ? line('fail') : null);
    if (G.o.onDone) G.o.onDone(G.result);
    showResult();
  }

  function showResult() {
    var r = G.result, el = G.host.querySelector('.drv-result'), hide = G.plan.silent && !G.showWhy;
    var title = r.free ? (r.towed ? 'Towed home' : 'Back from a drive') : r.passed ? 'Passed the driving test' : !r.left ? 'It never left the garage' : r.incidents.some(function (i) { return i.kind === 'broke'; }) ? 'It did not make it home' : 'Not a pass';
    var html = '<div class="card v3d-report"><h2 class="v3d-name">' + title + '</h2>';
    function rows(list) {
      return list.map(function (t) {
        return '<div class="v3d-row"><span class="badge ' + (t.state === 'pass' ? 'done' : t.state === 'fail' ? 'error' : 'locked') + '">' + (t.state === 'todo' ? 'not done' : t.state) + '</span><span class="g">' + esc(t.label) + '</span></div>';
      }).join('');
    }
    if (r.left && r.free) html += '<p>' + (Object.keys(r.been).length ? 'Stopped at: ' + PLACES.filter(function (p) { return r.been[p.id]; }).map(function (p) { return esc(p.name); }).join(', ') + '.' : 'No stops.') + '</p>';
    if (r.left && !r.free) {
      html += rows(r.tasks);
      if (r.trail.some(function (t) { return t.state !== 'todo'; })) html += '<h3>Trail</h3>' + rows(r.trail);
      if (r.hits || r.cones || r.off) html += '<p class="sub">Hit something ' + r.hits + ' time' + (r.hits === 1 ? '' : 's') + ' &middot; cones flattened ' + r.cones + ' &middot; off the road ' + r.off + ' time' + (r.off === 1 ? '' : 's') + '</p>';
    }
    if (r.incidents.length) {
      html += '<h3>What happened</h3>' + r.incidents.map(function (i) {
        var note = i.kind === 'caught' ? ' <span class="sub">You shut it off in time: ' + clock(i.minutes) + ' lost, nothing broken.</span>' : '';
        return '<div class="v3d-row"><span class="g">' + esc(i.symptom) + note + (hide || !i.cause ? '' : '<br><span class="sub">' + (i.known ? '' : 'A gamble that lost. ') + esc(i.cause) + '</span>') + '</span></div>';
      }).join('');
      if (hide) html += '<p class="sub">The causes are yours to find. Back in the garage, the symptoms are listed on the Vehicle tab: pick the part you think is behind each one.</p>';
    } else if (r.left && !r.fresh.length) html += '<p>Nothing broke and nothing fell off.</p>';
    if (r.fresh.length) {
      html += '<h3>Damage to fix in the garage</h3>' + r.fresh.map(function (d) {
        return '<div class="v3d-row"><span class="badge ' + (d.cosmetic ? 'warning' : 'error') + '">' + (d.cosmetic ? ['', 'scuffed', 'bent', 'crushed'][d.level] : 'broken') + '</span><span class="g">' + esc(d.name) + '</span></div>';
      }).join('') + '<p class="sub">It stays on the ' + CARDEF.noun + ', and does what it does on every drive, until you repair it: Vehicle tab, click the part.</p>';
    }
    if (r.heat && !hide) html += '<p class="sub">That was a heat cycle. Joints torqued before it have relaxed.</p>';
    html += '<p class="sub">' + (r.towed ? 'Towed home. ' : '') + 'Shop time ' + clock(r.minutes) + ' added to the job.</p><div class="actions">' +
      (hide && r.incidents.length ? '<button type="button" data-d="why">Tell me why</button>' : '') +
      '<button type="button" class="primary" data-d="back">Back to the garage</button></div></div>';
    el.innerHTML = html;
    G.host.querySelector('.drv').classList.add('over');
    showMentor();
  }

  // ----- drawing -----
  function placeCamera(k) {
    var f = fwd(), cam = W.camera, yard = clamp((G.z - 52) / 8, 0, 1) * (inside(LOT, G.x, G.z, 3) ? 1 : 0);
    if (G.cam === 'dash') {
      W.car.group.updateMatrixWorld(true);
      var eye = W.car.body.localToWorld(new THREE.Vector3().fromArray(W.car.B.eye)), look = W.car.body.localToWorld(new THREE.Vector3().fromArray(W.car.B.look));
      cam.position.copy(eye); cam.lookAt(look);
    } else {
      var dist = 6 - yard * 0.8, high = 2.7 + yard * 5.4;
      var tx = G.x - f.x * dist, tz = G.z - f.z * dist, ty = Math.max(G.y + high, ground(tx, tz) + 1.2);
      cam.position.x += (tx - cam.position.x) * k; cam.position.y += (ty - cam.position.y) * k; cam.position.z += (tz - cam.position.z) * k;
      cam.lookAt(G.x + f.x * (3 - yard * 2), G.y + 0.9, G.z + f.z * (3 - yard * 2));
    }
    if (G.shake || G.jolt) { cam.position.x += (Math.random() - 0.5) * G.shake * 0.2; cam.position.y += (Math.random() - 0.5) * G.shake * 0.2 + G.jolt * 0.1; }
    return yard;
  }
  function puff(x, y, z, color, size, rise, life) {
    var p = W.puffs.filter(function (q) { return q.life <= 0; })[0];
    if (!p) return;
    p.life = p.max = life; p.rise = rise; p.size = size;
    p.mesh.material.color.setHex(color); p.mesh.position.set(x, y, z); p.mesh.visible = true;
  }
  function draw(dt) {
    var c = W.car, f = fwd(), speed = Math.abs(G.v), S = G.sus;
    c.group.position.set(G.x, G.y + G.jolt * 0.05 - G.sink * 0.13 + Math.abs(Math.sin(G.rollA)) * 0.55, G.z);
    c.group.rotation.set(-Math.atan(G.slope), G.h, Math.atan(G.tilt) + G.rollA);
    c.body.rotation.z = S.r; c.body.rotation.x = S.p; c.body.position.y = S.h + (G.dragging ? -0.06 : 0) + (c.liftY || 0);
    c.wheels.forEach(function (w) {
      w.spin.rotation.x += (G.spin && !w.front ? G.dir * 14 : G.v / c.B.r) * dt;
      var wob = (w.front ? c.wobF && w.left : c.wobR && !w.left) ? 0.09 * Math.sin(w.spin.rotation.x) : 0;       // a bent rim or axle shaft wobbles as it turns
      w.pivot.rotation.y = (w.front ? G.steer + (w.left ? c.toeL || 0 : c.toeR || 0) : 0) + wob;
    });
    c.body.rotation.y = c.crab || 0;
    W.line.visible = !!G.winch && !G.over;
    if (G.winch) { var lp = W.line.geometry.attributes.position; lp.setXYZ(0, G.x + f.x * 1.9, G.y + 0.72, G.z + f.z * 1.9); lp.setXYZ(1, G.winch.x, ground(G.winch.x, G.winch.z) + 0.9, G.winch.z); lp.needsUpdate = true; }
    if (G.muddy !== c.muddyShown) {
      c.muddyShown = G.muddy;
      c.P.paint.color.setHex(c.hex).lerp(new THREE.Color(0x5a4a36), G.muddy * 0.7);
      c.P.mud.forEach(function (m, n) { m.visible = G.muddy > 0.06 + n * 0.085; });
    }
    c.P.wheel.rotation.z = -G.steer * 5;
    c.hood.rotation.x += ((G.inc.hoodup ? -1.25 : c.kink || 0) - c.hood.rotation.x) * Math.min(1, dt * 6);
    c.P.brake.forEach(function (b) { b.material.color.setHex(G.braking ? 0xff2a1a : 0x5a0d0a); });
    var tm = TIMES[G.time], kk = Math.min(1, dt * 1.5), fogN = tm.fog[0] * (1 - 0.6 * G.rain), fogF = tm.fog[1] * (1 - 0.6 * G.rain);
    G.dark += (tm.dark - G.dark) * kk;
    W.skyC = W.skyC || new THREE.Color();
    W.skyC.setHex(tm.sky).lerp(new THREE.Color(tm.dark > 0.9 ? 0x07090d : 0x6d767d), G.rain * 0.65);
    W.scene.background.lerp(W.skyC, kk); W.scene.fog.color.copy(W.scene.background);
    W.scene.fog.near += (fogN - W.scene.fog.near) * kk; W.scene.fog.far += (fogF - W.scene.fog.far) * kk;
    W.hemi.intensity = 0.95 - 0.8 * G.dark - 0.12 * G.rain; W.sun.intensity = Math.max(0, 0.75 - 0.72 * G.dark - 0.3 * G.rain);
    W.poles.forEach(function (p) { p.light.intensity = 1.5 * clamp(G.dark * 1.6 - 0.3, 0, 1); p.bulb.material.color.setHex(G.dark > 0.25 ? 0xffe6b0 : 0x77736a); });
    W.fire.light.intensity = (0.25 + 1.2 * G.dark) * (0.8 + 0.2 * Math.sin(G.t * 13) + 0.1 * Math.sin(G.t * 31)); W.fire.flame.scale.y = 0.85 + 0.25 * Math.sin(G.t * 11);
    W.rain.visible = G.rain > 0.03;
    if (W.rain.visible) {
      var rp = W.rain.geometry.attributes.position, fall = 24 * dt;
      for (var ri = 0; ri < rp.count; ri += 2) { var ry = rp.getY(ri) - fall; if (ry < 0) ry += 22; rp.setY(ri, ry); rp.setY(ri + 1, ry - 0.7); }
      rp.needsUpdate = true; W.rain.material.opacity = 0.55 * G.rain; W.rain.position.set(W.camera.position.x, 0, W.camera.position.z);
    }
    var beam = (G.lightsOn && lightsWork() ? 1 : 0) * (0.3 + 0.7 * G.dark);
    W.lamps.forEach(function (l) { l.intensity = 2.4 * beam; });
    c.P.lightL.material.color.setHex(G.lightsOn && lightsWork() ? 0xfff8dc : 0x8f8a78); c.P.lightR.material.color.copy(c.P.lightL.material.color);
    drawOthers(dt);
    var yard = placeCamera(1 - Math.exp(-dt * 10));
    W.shell.forEach(function (m, i) { var o = 1 - yard * (i >= 8 ? 0.92 : 0.6); m.opacity = o; m.depthWrite = o > 0.95; });
    // smoke, steam, dust and what it leaves on the ground
    var hx = G.x + f.x * 1.1, hz = G.z + f.z * 1.1, on = G.eng === 'on', dirt = G.surf === 'trail' || G.surf === 'grass', mud = G.surf === 'mud' && !G.air;
    G.drip += dt;
    if (G.drip > 0.12) {
      G.drip = 0;
      if (mud && (speed > 1.5 || G.spin)) { var sd = Math.random() < 0.5 ? 1 : -1; puff(G.x - f.x * 1.4 + f.z * sd * 0.9, G.y + 0.3, G.z - f.z * 1.4 - f.x * sd * 0.9, 0x4f3f2c, G.spin ? 0.6 : 0.4, 1.6, 0.7); }
      if (on && G.dmg.radiator && G.temp < 262) puff(hx, G.y + 1.0, hz, 0xf2f2f2, 0.35, 2, 1.2);
      if (G.boosting) { puff(G.x - f.x * 2.2 - f.z * 0.5, G.y + 0.35, G.z - f.z * 2.2 + f.x * 0.5, Math.random() < 0.5 ? 0xff7a1a : 0x6fb8ff, 0.3, 0.6, 0.3); G.shake = Math.max(G.shake || 0, 0.35); }
      if (on && G.dmg.tailpipe && Math.random() < 0.6) puff(G.x - f.x * 1.9, G.y + 0.5, G.z - f.z * 1.9, 0x2a2a2a, 0.3, 1.2, 1);
      if (G.dmg.tailpipe && speed > 4 && !G.air && Math.random() < 0.5) puff(G.x - f.x * 1.9 - f.z * 0.5, G.y + 0.08, G.z - f.z * 1.9 + f.x * 0.5, 0xffd27a, 0.1, 0.5, 0.25);
      if (G.temp > 235 || (G.inc.coolantdump && G.inc.coolantdump.kind === 'broke') || (G.inc.overheat && G.inc.overheat.kind === 'broke')) puff(hx, G.y + 1.2, hz, 0xf2f2f2, 0.5, 2.2, 1.6);
      if (G.fx.fire && (G.tm.fire || 0) > 14) puff(hx, G.y + 1.2, hz, G.inc.fire ? 0xff7a1a : 0x333333, G.inc.fire ? 0.5 : 0.4, 2.6, 1.1);
      if (on && G.dry > 0) puff(G.x - f.x * 1.8, G.y + 0.4, G.z - f.z * 1.8, 0x6f7f96, 0.4, 0.8, 1.4);
      if (G.dragging && speed > 2) puff(G.x - f.x * 0.5, G.y + 0.15, G.z - f.z * 0.5, 0xffd27a, 0.12, 0.6, 0.3);
      if (dirt && !G.air && (speed > 4 || G.spin)) puff(G.x - f.x * 1.6, G.y + 0.25, G.z - f.z * 1.6, 0xa58c66, G.spin ? 0.5 : 0.3, 0.7, 0.9);
      if (!dirt && G.slide > 0.6) puff(G.x - f.x * 1.3, G.y + 0.2, G.z - f.z * 1.3, 0xd8d8d8, 0.3, 0.5, 0.6);
      var leak = G.dmg.tank ? 0xb08a2a : on && has('oilloss') && G.lvl > 0 ? 0x1b1612 : on && has('coolantdump') && G.temp < 262 && (G.tm.cool = (G.tm.cool || 0) + 0.12) < 9 ? 0x3fae5c : 0;
      if (leak && speed > 0.5) { var pool = W.pools[G.pool++ % W.pools.length]; pool.material.color.setHex(leak); pool.position.set(G.x, G.y + 0.035, G.z); pool.visible = true; }
    }
    W.puffs.forEach(function (p) {
      if (p.life <= 0) return;
      p.life -= dt;
      var k = 1 - p.life / p.max, s = p.size * (1 + k * 2.4) / 0.3;
      p.mesh.scale.set(s, s, s); p.mesh.position.y += p.rise * dt; p.mesh.material.opacity = 0.7 * (1 - k);
      if (p.life <= 0) p.mesh.visible = false;
    });
    W.renderer.render(W.scene, W.camera);
  }

  function showTasks() {
    var el = G.host.querySelector('.drv-tasks');
    if (G.free) {
      var fk = 'free' + Object.keys(G.been).join() + Object.keys(G.jumped).length + Math.round(G.bestAir) + (G.lap ? Math.floor(G.t - G.lap.t0) : '') + (G.run ? Math.floor(G.run.until - G.t) : '') + G.runs + (G.hill ? 'h' : '') + (G.game ? G.game.kind + Math.floor(G.game.end - G.t) + (G.game.board || []).length + Math.round(G.game.best || 0) : '');
      if (G.taskKey === fk) return;
      G.taskKey = fk;
      function seen(id) { return '<span class="badge ' + (G.been[id] ? 'done">been' : 'locked">go') + '</span> '; }
      el.innerHTML = '<h2 class="v3d-name">Out for a drive</h2>' +
        '<div class="drv-task">' + seen('store') + 'Parts counter in town: left off the first straight, at the PARTS sign</div>' +
        '<div class="drv-task">' + seen('east') + "Dusty's East Yard: straight on where the first bend turns</div>" +
        '<div class="drv-task">' + seen('creek') + "Dusty's Creek Yard: left off the back straight, through the creek and over the rocks</div>" +
        '<div class="drv-task">' + seen('notch') + 'The Notch: the track round the west side of the creek yard. Built rigs only</div>' +
        '<div class="drv-task"><span class="badge ' + (Object.keys(G.jumped).length === JUMPS.length ? 'done' : 'locked') + '">' + Object.keys(G.jumped).length + ' of ' + JUMPS.length + '</span> Jumps found' + (G.bestAir ? ' &middot; longest ' + Math.round(G.bestAir) + ' m' : '') + '</div>' +
        (G.run ? '<div class="drv-task drv-run"><span class="badge ' + (G.run.until - G.t < 15 ? 'failed' : 'ready') + '">' + mmss(Math.max(0, Math.floor(G.run.until - G.t))).replace(/\.0$/, '') + '</span> ' + esc(cap1(G.run.cargo)) + ' to <strong>' + esc(G.run.toName) + '</strong></div>' : '') +
        (G.game ? '<div class="drv-task drv-run"><span class="badge ready">' + (G.t < G.game.go ? 'ready' : G.t < G.game.end ? mmss(Math.floor(G.game.end - G.t)).replace(/\.0$/, '') : 'over') + '</span> ' + GAMES[G.game.kind].name + (G.game.kind === 'jump' && G.game.best ? ': your best ' + G.game.best.toFixed(0) + ' m' : '') + ((G.game.board || []).length ? '<br><span class="sub">' + esc(G.game.board.join('   ')) + '</span>' : '') + '</div>' : '') +
        '<h3>Records</h3>' +
        '<div class="drv-task">Lap ' + (G.lap ? '<strong>' + mmss(Math.floor(G.t - G.lap.t0)).replace(/\.0$/, '') + '</strong> &middot; ' : '') + 'best ' + (REC.lap ? mmss(REC.lap) : 'none yet') + '</div>' +
        '<div class="drv-task">Hill climb ' + (G.hill ? '<strong>on</strong> &middot; ' : '') + 'best ' + (REC.hill ? REC.hill.toFixed(1) + ' s' : 'none yet') + '</div>' +
        '<div class="drv-task">Longest jump ' + (Object.keys(REC.jump).length ? Math.max.apply(null, Object.keys(REC.jump).map(function (j) { return REC.jump[j]; })).toFixed(0) + ' m' : 'none yet') + ' &middot; runs for Dusty ' + (REC.runs || 0) + ' ($' + (REC.earned || 0) + ')</div>' +
        '<p class="sub">Stop at a place to do business or take a parts run. The lap clock starts over the line past the shop. E is the winch. G calls a lap race, J a jump-off.</p>';
      return;
    }
    var key = TASKS.map(function (t) { return G.tasks[t[0]]; }).join() + TRAILTASKS.map(function (t) { return G.trail[t[0]]; }).join() + G.hits + G.off + !!G.said.trail;
    if (G.taskKey === key) return;
    G.taskKey = key;
    function rows(list, from) {
      return list.map(function (t) {
        var s = from[t[0]];
        return '<div class="drv-task ' + s + '"><span class="badge ' + (s === 'pass' ? 'done' : s === 'fail' ? 'error' : 'locked') + '">' + (s === 'todo' ? 'to do' : s) + '</span> ' + esc(t[1]) + '</div>';
      }).join('');
    }
    var onTrail = G.said.trail || TRAILTASKS.some(function (t) { return G.trail[t[0]] !== 'todo'; });
    el.innerHTML = '<h2 class="v3d-name">Driving test</h2>' + rows(TASKS, G.tasks) +
      (onTrail ? '<h3>Trail</h3>' + rows(TRAILTASKS, G.trail) : '<p class="sub">Optional: a dirt trail leaves the first straight on the left, at the TRAIL sign.</p>') +
      (G.hits || G.off ? '<p class="sub">Hits ' + G.hits + ' &middot; off the road ' + G.off + '</p>' : '');
  }
  function showMentor() {
    var el = G.host.querySelector('.drv-mentor'), text = G.say ? G.say.text : '';
    if (G.sayKey === text) return;
    G.sayKey = text;
    el.innerHTML = text ? '<div class="card"><strong>' + esc((D.mentor || {}).name || 'Mentor') + '</strong> ' + esc(text) + '</div>' : '';
  }
  function hud() {
    var e = G.el, dead = has('gaugesdead') && G.eng === 'on', flick = has('electrical') && G.cut > 0, on = G.eng === 'on', speed = Math.abs(G.v);
    function put(el, v, cls) { if (el.textContent !== String(v)) el.textContent = v; if (cls != null && el.className !== cls) el.className = cls; }
    put(e.mph, Math.round(speed * MPH));
    if (online()) {
      NET.setCb(hasCb());
      var nowT = Date.now();
      if (nowT - G.sentAt > 100 && !G.over) { G.sentAt = nowT; NET.send('pos', { x: Math.round(G.x * 100) / 100, z: Math.round(G.z * 100) / 100, y: Math.round(G.y * 100) / 100, h: Math.round(G.h * 1000) / 1000, v: Math.round(G.v * 10) / 10, n: G.night && lightsWork(), c: CARID }); }
    }
    showCb();
    if (RADIO) { var pw = carPower(); RADIO.power(pw); RADIO.reception(0.12 + 0.88 * clamp(G.y / (HILL.h * 0.92), 0, 1));   // the far-off station comes in as you climb
      var rs = RADIO.state();
      put(e.radio, 'Radio: ' + (pw ? RADIO.describe(rs.car) + (rs.car === 'far' ? ' \u00b7 signal ' + Math.round(rs.signal * 100) + '%' : '') : 'no power')); }
    put(e.rpm, flick ? '--' : Math.round(G.rpm / 50) * 50);
    put(e.gear, G.eng !== 'on' ? (G.eng === 'crank' ? 'START' : 'OFF') : !G.drive ? 'N?' : G.dir < 0 ? 'R' : 'D' + (G.gear + 1));
    put(e.oil, dead || flick ? '--' : Math.round(G.psi), 'v' + (!dead && on && G.psi < 12 ? ' hot' : ''));
    put(e.temp, dead || flick ? '--' : Math.round(G.temp), 'v' + (!dead && G.temp > 230 ? ' hot' : ''));
    put(e.cel, 'CHECK ENGINE', 'lamp' + (on && (G.tm.cel || 0) > 2.5 ? ' on' : ''));
    put(e.oillamp, 'OIL', 'lamp' + (!dead && (G.eng === 'crank' || (on && G.psi < 12)) ? ' on red' : ''));
    put(e.lowlamp, CARDEF.lowRange === false ? '' : '4-LO', 'lamp' + (G.low ? ' on' : ''));
    put(e.boostlamp, G.free ? 'BOOST ' + Math.round(G.nos * 100) + '%' : '', 'lamp' + (G.boosting ? ' on red' : G.nosOut ? '' : ' on'));
    if (G.status && G.t > G.status.until) G.status = null;
    if (G.say && G.t > G.say.until && !G.over) G.say = null;
    var hint = G.eng === 'crank' ? 'Cranking…' : G.eng === 'off' ? 'Engine off. Press I to start it.' : !G.over && G.started && (G.eng === 'dead' || !G.drive) ? 'Going nowhere. Press Esc to end the drive.' : '';
    put(e.status, G.status ? G.status.text : hint, 'drv-status ' + (G.status ? G.status.cls : ''));
    showTasks(); showMentor();
    if (G.snd) {
      var a = G.snd, at = a.ac.currentTime, fire = Math.max(18, G.rpm / 60 * G.pt.cyl / 2), run = on && G.cut <= 0, loud = has('loud'), rough = has('rough');
      function set(p, v, tc) { p.setTargetAtTime(v, at, tc || 0.04); }
      set(a.o1.frequency, fire); set(a.o2.frequency, fire / 2); set(a.o3.frequency, fire * 1.5 * (rough ? 0.97 : 1.004));
      set(a.lp.frequency, loud ? 1100 : 220 + G.rpm * 0.09 + G.thr * 320, 0.05);
      set(a.eng.gain, G.over ? 0 : run ? ((loud ? 0.2 : 0.07) + G.thr * 0.08) * (rough ? 0.75 + 0.25 * Math.sin(G.t * 31) : 1) : G.eng === 'crank' ? 0.05 * (0.6 + 0.4 * Math.sin(G.t * 22)) : 0);
      set(a.rumble.gain, G.over || !run ? 0 : (loud ? 0.5 : 0.12) + G.thr * (loud ? 0.5 : 0.22));
      set(a.wind.gain, G.over ? 0 : Math.min(0.3, speed * speed / 2600) + (G.surf === 'trail' || G.surf === 'grass' ? Math.min(0.12, speed / 60) : 0), 0.1);
      set(a.squeal.gain, G.over ? 0 : Math.max(G.slide * 0.22, G.braking && speed > 9 && G.surf === 'road' ? 0.1 : 0), 0.03);
      set(a.thump.gain, G.thump * 0.9, 0.01);
      set(a.horn.gain, G.keys.horn && !G.over ? 0.09 : 0, 0.01);
      var roll = G.over || G.air ? 0 : Math.min(1, speed / 14), spinning = G.spin && !G.over ? 1 : 0;
      set(a.gravel.gain, (G.surf === 'trail' || G.surf === 'grass' ? 0.1 * roll + 0.16 * spinning : 0) + (G.surf !== 'mud' && G.surf !== 'water' && Math.abs(G.drift) > 0.12 ? 0.12 : 0), 0.06);
      set(a.slop.gain, G.surf === 'mud' && !G.air ? (0.12 * roll + 0.3 * spinning) * (0.7 + 0.3 * Math.sin(G.t * 17)) : 0, 0.05);
      set(a.wash.gain, G.surf === 'water' && !G.air ? Math.min(0.4, speed / 14) : 0, 0.08);
      set(a.rain.gain, G.over ? 0 : (G.rain || 0) * 0.07, 0.5);
      var winding = !G.over && (G.winch || G.towed) ? 1 : 0;
      set(a.winch.gain, winding * 0.06, 0.05); set(a.w1.frequency, 148 + (G.sink || 0) * -30 + Math.sin(G.t * 9) * 3, 0.1); set(a.w2.frequency, 297 + (G.sink || 0) * -60, 0.1);
      while (G.sfx && G.sfx.length) { var sx = G.sfx.shift(); a.hit(sx[0], sx[1]); }
    }
  }

  function frame(now) {
    if (!G) return;
    G.raf = requestAnimationFrame(frame);
    var dt = G.last ? Math.min(0.05, (now - G.last) / 1000) : 0.016;
    G.last = now;
    if (!G.over) step(dt);
    if (!G) return;
    draw(dt); hud();
  }
  function resize() {
    if (!G) return;
    var wrap = G.host.querySelector('.drv-canvas');
    if (!wrap) return;
    var w = Math.max(320, wrap.clientWidth), h = Math.max(320, wrap.clientHeight);
    W.renderer.setSize(w, h);
    W.camera.aspect = w / h; W.camera.updateProjectionMatrix();
  }
  function stop() {
    if (!G) return;
    cancelAnimationFrame(G.raf);
    window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('resize', resize);
    if (G.snd) { try { G.snd.ac.close(); } catch (err) { /* already closed */ } }
    if (RADIO) RADIO.place('shop');
    if (online()) { NET.talk(false); NET.send('away', {}); }
    G.host.onclick = null; G.host.innerHTML = '';
    G = null;
  }

  return { start: begin, stop: stop, active: function () { return !!G; },
    // for tests: read the drive, press keys, and run time forward without waiting for frames
    _state: function () { return G; }, _w: function () { return W; }, _keys: function (k) { if (G) G.keys = k; },
    _run: function (seconds, dt, blind) { dt = dt || 1 / 60; for (var t = 0; G && !G.over && t < seconds; t += dt) step(dt); if (G && !blind) { draw(dt); hud(); } },
    _path: pathAt, _notch: { NOTCH: NOTCH, NPATH: NPATH, POND: POND, NTOP: NTOP, rock: notchRock, at: notchAt }, _game: function (k) { gameKey(k); }, _greet: function (id) { return greeting(PLACES.filter(function (p) { return p.id === id; })[0]); }, _mud: MUD, _winch: function () { winchKey(); }, _rec: function () { return REC; }, _place: function (a) { placeAct(a); }, _dents: function () { applyDents(G.dent); }, _jumps: JUMPS, _remote: remote, _onPremises: onPremises,
    _places: { PLACES: PLACES, YARD: YARD, STORE: STORE, CREEK: CREEK, ROCKS: ROCKS, rockAt: rockAt, spurAt: spurAt },
    _road: { pathAt: pathAt, roadAt: roadAt, ground: ground, surface: surface, L: L, RAD: RAD, STOP: STOP, START: START, GAR: GAR, WAY: WAY, TRAIL: TRAIL, HILL: HILL, LEDGE: LEDGE } };
})();
