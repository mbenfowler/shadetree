/* The driving test. A cramped yard, a shabby garage and a loop of road, drawn with three.js. Metres, y up, the Jeep's nose along +z.
   What goes wrong on the road is decided before you leave: Shadetree.driveCheck() turns the state of the work into a list of effects
   (data/drive.js), and this file plays them. It has its own renderer and scene; the garage view is paused while you drive. */
window.ShadetreeDrive = (function () {
  'use strict';
  var THREE = window.THREE, D = window.SwapData;
  var MPH = 2.23694, L = 240, RAD = 45, HALF = 4;                      // straights, bend radius, half the road width
  var LOT = { x0: -73, x1: -52, z0: 56, z1: 72 }, WAY = { x0: -58.2, x1: -53.8, z0: 48.5, z1: 56 };
  var GAR = { x0: -70, x1: -63.6, z0: 64.5, z1: 71.5 }, DOOR = { x0: -68.4, x1: -65.2 };
  var START = { x: -66.8, z: 68.3, h: Math.PI };
  var STOP = { s0: L - 16, s1: L - 6 };
  var TASKS = [['out', 'Out of the yard without hitting anything'], ['speed', 'Reach 45 mph on the straight'], ['stop', 'Stop inside the box at the stop line'],
    ['bends', 'Stay on the road through both bends'], ['bump', 'Cross the speed bump at 15 mph or less'], ['home', 'Back into the garage and stop']];
  var TRAILTASKS = [['summit', 'Reach the flag at the top of the hill'], ['ledge', 'Climb the rock ledge'], ['back', 'Back onto the road']];
  var KEYS = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ' ': 'hand', Shift: 'soft', h: 'horn' };
  // The trail leaves the near straight to the left, climbs the hill in the infield, drops to a rock ledge and comes back to the road.
  var TRAIL = [[60, 41], [58, 28], [44, 12], [25, 0], [8, -8], [-8, -8], [-26, -8], [-36, 6], [-40, 25], [-40, 41]];
  var HILL = { x: 25, z: 0, h: 6, s: 11 }, LEDGE = { x0: -22, x1: -10, z0: -12.5, z1: -3.5, h: 0.55 }, PATCH = { x0: -50, x1: 75, z0: -41, z1: 41 };
  var W = null, G = null;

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

  // ---------- the ground off the road ----------
  // The ledge: a steep rock face on its east side, a flat top, and a long ramp down to the west.
  function ledgeAt(x, z) {
    if (x <= LEDGE.x0 || x >= LEDGE.x1 || z <= LEDGE.z0 || z >= LEDGE.z1) return 0;
    var k = x > LEDGE.x1 - 1 ? LEDGE.x1 - x : x < LEDGE.x0 + 5 ? (x - LEDGE.x0) / 5 : 1;
    return LEDGE.h * clamp(k, 0, 1) * clamp(Math.min(z - LEDGE.z0, LEDGE.z1 - z), 0, 1);
  }
  function ground(x, z) {
    if (!inside(PATCH, x, z)) return 0;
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
    if (inside(LOT, x, z, 0.2) || inside(WAY, x, z, 0.4)) return 'yard';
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
    hulk.position.set(-56.4, 0, 67.6); hulk.rotation.y = 0.12; sc.add(hulk);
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
      if (roadAt(x, z).d < 10 || inside(LOT, x, z, 6) || inside(WAY, x, z, 8) || inside(PATCH, x, z, 2)) continue;
      var h = 4 + r() * 5;
      cyl(sc, 0.25, h * 0.4, x, h * 0.2, z, trunk);
      world.rounds.push({ x: x, z: z, r: 0.3 });
      cyl(sc, 1.4 + r() * 1.2, h, x, h * 0.4 + h / 2, z, leaf[n % 3], 0.05, 8);
      n++;
    }
    for (i = -110; i <= 110; i += 44) {                                                 // power poles along the near straight
      if (Math.abs(i + 56) < 12) continue;
      cyl(sc, 0.13, 8, i, 4, RAD + HALF + 3, 0x4b3a2b); world.rounds.push({ x: i, z: RAD + HALF + 3, r: 0.16 }); box(sc, 0.1, 0.1, 2, i, 7.6, RAD + HALF + 3, 0x4b3a2b);
    }
    box(sc, 264, 0.02, 0.025, 0, 7.5, RAD + HALF + 2.1, 0x1c1c1c); box(sc, 264, 0.02, 0.025, 0, 7.5, RAD + HALF + 3.9, 0x1c1c1c);
    for (i = 0; i < 9; i++) {                                                           // low hills to stop the world ending
      var a = i / 9 * Math.PI * 2, hill = new THREE.Mesh(new THREE.SphereGeometry(90 + r() * 60, 12, 8), mat(0x566546));
      hill.position.set(Math.cos(a) * 430, -45, Math.sin(a) * 330); hill.scale.y = 0.5; sc.add(hill);
    }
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

  function buildCar(sc) {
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
    return { group: car, body: body, hood: hood, wheels: wheels, shaft: shaft, P: P };
  }

  // Bend the sheet metal to match the damage. zones = { front: 0..3, frontL, frontR, sideL, sideR, rear, rearL, rearR }.
  function applyDents(z) {
    var P = W.car.P, f = z.front || 0, fl = z.frontL || 0, fr = z.frontR || 0, r = z.rear || 0, rl = z.rearL || 0, rr = z.rearR || 0;
    P.bumperF.rotation.y = [0, 0.05, 0.12, 0.2][f] + (fl - fr) * 0.05; P.bumperF.position.z = 1.83 - [0, 0.03, 0.08, 0.15][f];
    P.bumperF.rotation.z = (fl - fr) * 0.04;
    P.grille.position.z = 1.63 - [0, 0, 0.07, 0.16][f]; P.grille.rotation.x = [0, 0, 0.07, 0.2][f];
    P.lightL.material.color.setHex(fl >= 2 || f >= 3 ? 0x2a2a2a : 0xf5ecc8); P.lightR.material.color.setHex(fr >= 2 || f >= 2 ? 0x2a2a2a : 0xf5ecc8);
    P.fenderL.rotation.z = [0, 0.15, 0.38, 0.6][fl]; P.fenderL.position.y = 0.95 - [0, 0.02, 0.06, 0.1][fl]; P.fenderL.rotation.y = -fl * 0.06;
    P.fenderR.rotation.z = -[0, 0.15, 0.38, 0.6][fr]; P.fenderR.position.y = 0.95 - [0, 0.02, 0.06, 0.1][fr]; P.fenderR.rotation.y = fr * 0.06;
    W.car.kink = -[0, 0, 0.05, 0.13][f];
    [[P.dentL, z.sideL || 0], [P.dentR, z.sideR || 0], [P.cornerL, rl], [P.cornerR, rr]].forEach(function (d) { d[0].visible = d[1] > 0; d[0].scale.set(1 + d[1] * 0.5, 0.7 + d[1] * 0.2, 0.6 + d[1] * 0.2); });
    P.bumperR.rotation.y = -[0, 0.06, 0.14, 0.22][r] + (rr - rl) * 0.05; P.bumperR.position.z = -1.83 + [0, 0.03, 0.08, 0.14][r]; P.bumperR.rotation.z = (rl - rr) * 0.04;
    P.spare.rotation.y = [0, 0.1, 0.25, 0.42][r]; P.spare.position.y = 1.05 - [0, 0.02, 0.07, 0.14][r];
    W.car.wheels.forEach(function (w) {
      var lv = w.front ? (w.left ? fl : fr) : (w.left ? rl : rr);
      w.pivot.rotation.z = lv >= 3 ? (w.left ? -0.16 : 0.16) : 0;
    });
  }

  function build() {
    var sc = new THREE.Scene(), world = { boxes: [], rounds: [] }, i;
    sc.background = new THREE.Color(0x9fb0bd);
    sc.fog = new THREE.Fog(0x9fb0bd, 140, 520);
    sc.add(new THREE.HemisphereLight(0xdfe8ee, 0x5a5648, 0.95));
    var sun = new THREE.DirectionalLight(0xfff2dc, 0.75); sun.position.set(-60, 120, 40); sc.add(sun);
    flat(sc, 1400, 1400, 0, 0, 0x5f6c47, 0);
    buildRoad(sc);
    buildTrail(sc);
    buildScenery(sc, world);
    world.shell = buildYard(sc, world);
    world.cones = buildCones(sc);
    world.car = buildCar(sc);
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
  function crash(zone, mph) {
    var got = [];
    (D.drive.crash[zone] || []).forEach(function (row) { if (mph >= row[0]) addDamage(row[1], mph, got, true); });
    if (zone !== 'under' && zone !== 'bump') G.hits++;
    G.shake = Math.max(G.shake, Math.min(1, mph / 12)); G.thump = Math.max(G.thump, Math.min(1, mph / 14)); G.sus.hv -= Math.min(2.5, mph / 8);
    status('Hit at ' + Math.max(1, Math.round(mph)) + ' mph, ' + ZONE[zone] + '. ' + (got.length ? got.join('. ') + '.' : 'No damage.'), got.length ? 'bad' : 'warn');
    if (zone !== 'under' && zone !== 'bump') once('hit', function () { tell(line('hit')); });
    if (mph >= 12) warn(line('crash'));
  }
  function chain(from, to) { if (!G.fx[to]) G.fx[to] = { cause: G.fx[from].cause, known: G.fx[from].known, part: G.fx[from].part }; }
  function killEngine() { G.eng = 'dead'; G.jam = false; }
  function loseDrive(drag) { G.drive = false; G.dragging = drag !== false; }

  function begin(host, o) {
    if (!W) W = build();
    var ctx = o.ctx, v8 = o.plan.cfg === 'v8', trans = D.transmissions[v8 ? ctx.build.transmission : ctx.vehicle.transmission] || { gears: [3, 1.7, 1, 0.75] };
    var tcase = (D.transferCases || {})[ctx.vehicle.transferCase] || { low: 2.72 };
    G = { host: host, o: o, plan: o.plan, fx: {}, inc: {}, order: [], keys: {}, said: {}, t: 0, last: 0, over: false, result: null, showWhy: false,
      x: START.x, z: START.z, y: 0, h: START.h, v: 0, pv: 0, steer: 0, dir: 1, hold: 0, thr: 0, lat: 0, slide: 0, spin: false, rpm: 0, gear: 0, drive: true, dragging: false, jam: false,
      low: false, slope: 0, tilt: 0, surf: 'yard', braking: false,
      eng: 'crank', crank: 0, cut: 0, temp: 110, lvl: 1, dry: 0, psi: 0, shake: 0, jolt: 0, thump: 0, cam: 'chase', say: null, status: null, started: false, hot: false,
      stage: 0, left: false, hits: 0, cones: 0, off: 0, wasOn: true, onSurface: true, lastHit: -9, offBend: false, stopT: 0, homeT: 0, endAt: 0,
      tm: {}, drip: 0, pool: 0, moved: 0, tasks: {}, trail: {}, dmg: {}, fresh: [], dent: {},
      sus: { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 },
      pt: { watts: (v8 ? 285 : 190) * 745.7, grip: v8 ? 5.6 : 3.8, mass: 1650, gears: trans.gears, axle: ctx.vehicle.axleRatio || 3.07, tire: ctx.vehicle.tireDiameter || 31,
        cyl: v8 ? 8 : 6, lowRatio: tcase.low || 2.72 } };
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
    applyDents(G.dent);
    host.innerHTML = '<div class="drv"><div class="drv-canvas"></div>' +
      '<div class="drv-left"><div class="card drv-tasks"></div></div>' +
      '<div class="v3d-mentor drv-mentor" aria-live="polite"></div>' +
      '<button type="button" class="drv-end" data-d="end">End the drive</button>' +
      '<div class="card drv-dash"><div class="g6">' +
      '<div><span class="k">mph</span><span class="v big" data-g="mph">0</span></div><div><span class="k">RPM</span><span class="v" data-g="rpm">0</span></div>' +
      '<div><span class="k">Gear</span><span class="v" data-g="gear">D</span></div><div><span class="k">Oil psi</span><span class="v" data-g="oil">0</span></div>' +
      '<div><span class="k">Coolant &deg;F</span><span class="v" data-g="temp">0</span></div>' +
      '<div class="lamps"><span class="lamp" data-g="cel">CHECK ENGINE</span><span class="lamp" data-g="oillamp">OIL</span><span class="lamp" data-g="lowlamp">4-LO</span></div></div>' +
      '<p class="drv-status" data-g="status" role="status"></p><p class="drv-radio"><button type="button" data-d="radioprev" aria-label="Previous station">&#9664;</button><span data-g="radio"></span><button type="button" data-d="radionext" aria-label="Next station">&#9654;</button><button type="button" data-d="radiotoggle">On / off</button></p></div>' +
      '<div class="drv-keys">W &uarr; gas &middot; S &darr; brake, then reverse &middot; A D &larr; &rarr; steer &middot; Shift light foot &middot; Space handbrake &middot; L low range &middot; I ignition &middot; H horn &middot; R radio &middot; C camera &middot; B back on the road &middot; Esc end</div>' +
      '<div class="drv-result"></div></div>';
    host.querySelector('.drv-canvas').appendChild(W.renderer.domElement);
    G.el = {};
    ['mph', 'rpm', 'gear', 'oil', 'temp', 'cel', 'oillamp', 'lowlamp', 'status', 'radio'].forEach(function (k) { G.el[k] = host.querySelector('[data-g=' + k + ']'); });
    host.onclick = onClick;
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('resize', resize);
    G.snd = o.sound ? startSound() : null;
    if (RADIO) RADIO.place('car', carPower());
    resize();
    placeCamera(1);
    tell(line('brief'));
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
      return { ac: ac, out: out, eng: eng, lp: lp, o1: o1, o2: o2, o3: o3, squeal: squeal, wind: wind, rumble: rumble, thump: thump, horn: horn };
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

  function onKey(e) {
    if (!G || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
    var key = e.key.length === 1 ? e.key.toLowerCase() : e.key, name = KEYS[key], down = e.type === 'keydown';
    if (name) { G.keys[name] = down; e.preventDefault(); return; }
    if (!down || e.repeat) return;
    if (key === 'Escape') { if (!G.over) finish('ended'); }
    else if (key === 'c') G.cam = G.cam === 'chase' ? 'dash' : 'chase';
    else if (key === 'i') ignition();
    else if (key === 'b') recover();
    else if (key === 'r') radioKey('toggle');
    else if (key === 'l') lowRange();
    else if (key === 't') radioKey('next');
  }
  function onClick(e) {
    var el = e.target.closest('[data-d]');
    if (!el) return;
    var act = el.getAttribute('data-d');
    if (act === 'end') { if (!G.over) finish('ended'); }
    else if (/^radio/.test(act)) { radioKey(act.slice(5)); el.blur(); }   // blur, or Space would press the button instead of the handbrake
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
    } else if (G.eng === 'off') { G.eng = 'crank'; G.crank = 0; }
  }
  // The transfer case lever: only at a standstill, the way the real one wants it.
  function lowRange() {
    if (G.over) return;
    if (Math.abs(G.v) > 0.5) { status('Stop first. The transfer case will not shift on the move.', 'warn'); return; }
    G.low = !G.low;
    status(G.low ? 'Low range: four-wheel drive, ' + G.pt.lowRatio + ' to 1.' : 'High range, rear-wheel drive.', '');
  }
  function recover() {
    if (G.over || G.stage === 0) return;
    var r = roadAt(G.x, G.z), p = pathAt(clamp(r.s, 0, 2 * L + 2 * Math.PI * RAD - 0.01));
    G.x = p.x; G.z = p.z; G.h = p.h; G.v = 0; G.steer = 0; G.off++;
    status('Pushed back onto the road.', '');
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

    // the ground under the axles
    var f = fwd(), hf = ground(G.x + f.x * 1.22, G.z + f.z * 1.22), hr = ground(G.x - f.x * 1.22, G.z - f.z * 1.22);
    var slope = (hf - hr) / 2.44, surf = surface(G.x, G.z), dirt = surf === 'trail' || surf === 'grass';
    G.slope = slope; G.y = (hf + hr) / 2; G.surf = surf;
    G.tilt = (ground(G.x + f.z * 0.8, G.z - f.x * 0.8) - ground(G.x - f.z * 0.8, G.z + f.x * 0.8)) / 1.6;

    // pedals: gas ahead, brake behind; held at a standstill, the brake becomes reverse. Shift is a light foot.
    var soft = k.soft ? 0.5 : 1, up = k.up ? 1 : 0, down = k.down ? 1 : 0, stopped = Math.abs(G.v) < 0.3;
    var gas = (G.dir > 0 ? up : down) * soft, brake = G.dir > 0 ? down : up;
    if (stopped && brake && !gas && Math.abs(slope) < 0.08) { G.hold += dt; if (G.hold > 0.25) { G.dir = -G.dir; G.hold = 0; gas = brake * soft; brake = 0; } } else G.hold = 0;
    if (k.hand) brake = 1;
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
    var a = 0;
    G.spin = false;
    if (running && G.drive) {
      a = thr * Math.min(P.grip * (G.low ? P.lowRatio : 1), P.watts * mul / (P.mass * Math.max(speed, 3)));
      var trac = dirt ? (G.low ? 5.6 : 2.3) : (G.low ? 7 : 6.5);
      if (a > trac) { a = trac * 0.85; G.spin = true; }
      if (G.low && speed > 8.5) a = 0;
      a *= G.dir;
      if (!brake && thr < 0.05 && speed < 1.6) a += G.dir * 0.9;                       // an automatic creeps
    }
    if (G.spin && !G.low && slope * G.dir > 0.1 && surf === 'trail' && acc('spin', true) > 1.2) once('low', function () { tell(line('lowrange')); });
    if (running && !G.drive && thr > 0.3 && acc('nomove', true) > 1.5) incident(has('nomove') ? 'nomove' : G.order[G.order.length - 1] || 'nomove', 'note');
    a -= 9.81 * slope;
    G.v += a * dt;
    var res = 0.22 + 0.0008 * G.v * G.v + (surf === 'grass' ? 2.4 : surf === 'trail' ? 0.5 : 0) + (running && G.drive ? (G.low ? 1.6 : 0.5) * (1 - thr) : 0) +
      brake * 9.5 + (G.dragging ? 2.5 : 0) + (G.eng === 'dead' ? 1.2 : 0);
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
    if (has('steerbind') && want > 0.035) { want = 0.035; if (speed > 2 && acc('bind', true) > 0.8) incident('steerbind', 'note'); }
    var rate = 2.4 * (has('heavysteer') ? 0.3 : 1) * dt;
    if (has('heavysteer') && want && speed > 2 && acc('heavy', true) > 1.5) incident('heavysteer', 'note');
    G.steer += clamp(want - G.steer, -rate, rate);
    var bias = has('pull') ? (G.fx.pull.dir || 1) * 0.014 * Math.min(1, speed / 6) : 0;
    if (bias && speed > 7 && acc('pull', true) > 2.5) incident('pull', 'note');
    var yaw = G.v / 2.4 * Math.tan(G.steer + bias), lim = (dirt ? 5.5 : 8.5) / Math.max(speed, 0.1);
    G.slide = Math.max(0, Math.min(1, (Math.abs(yaw) / lim - 0.85) * 4)) * (speed > 5 ? 1 : 0);
    if (Math.abs(yaw) > lim) yaw = Math.sign(yaw) * lim;
    G.h += yaw * dt; G.lat = yaw * G.v;
    var px = G.x, pfx = G.x + f.x * 1.22;
    G.x += Math.sin(G.h) * G.v * dt; G.z += Math.cos(G.h) * G.v * dt;
    collide();
    speed = Math.abs(G.v);

    // springs: the body pitches, rolls and bounces on top of what the ground does
    function spring(x, v, target) { S[v] += (-70 * (S[x] - target) - 9 * S[v]) * dt; S[x] += S[v] * dt; }
    spring('p', 'pv', clamp(-along * 0.011, -0.07, 0.07)); spring('r', 'rv', clamp(G.lat * 0.013, -0.1, 0.1)); spring('h', 'hv', 0);
    if (dirt && speed > 1) S.hv += (Math.random() - 0.5) * Math.min(speed, 12) * (surf === 'grass' ? 1.1 : 0.6) * dt * 8;
    S.h = clamp(S.h, -0.14, 0.14);

    // where it is
    var r = roadAt(G.x, G.z), onRoad = r.d < HALF + 0.5, yard = surf === 'yard';
    G.onSurface = surf !== 'grass';
    if (G.wasOn && !G.onSurface && G.stage > 0) { G.off++; status('Off the road.', 'warn'); }
    G.wasOn = G.onSurface;
    if (G.z < 60) G.left = true;
    var tk = G.tasks, mph = speed * MPH;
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
    if (surf === 'trail') once('trail', function () { tell(line('trail')); });
    if (tr.summit === 'todo' && Math.hypot(G.x - HILL.x, G.z - HILL.z) < 4.5) { tr.summit = 'pass'; status('Top of the hill.', ''); }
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
    var f = fwd(), left = { x: Math.cos(G.h), z: -Math.sin(G.h) }, worst = null;
    [-1.25, 0, 1.25].forEach(function (o) {
      var cx = G.x + f.x * o, cz = G.z + f.z * o, r = 0.8;
      function push(nx, nz, rr) {
        var dx = cx - nx, dz = cz - nz, d = Math.hypot(dx, dz);
        if (d >= rr) return;
        if (d < 0.001) { dx = -f.x; dz = -f.z; d = 1; }
        var ux = dx / d, uz = dz / d, closing = -(f.x * ux + f.z * uz) * G.v;            // how fast it was going into the thing
        G.x += ux * (rr - d); G.z += uz * (rr - d); cx += ux * (rr - d); cz += uz * (rr - d);
        if (!worst || closing > worst.c) worst = { c: closing, o: o, along: ux * f.x + uz * f.z, lat: ux * left.x + uz * left.z };
      }
      W.boxes.forEach(function (b) { if (Math.abs(b.x0 - cx) < 80) push(clamp(cx, b.x0, b.x1), clamp(cz, b.z0, b.z1), r); });
      W.rounds.forEach(function (c) { if (Math.abs(c.x - cx) < 2 && Math.abs(c.z - cz) < 2) push(c.x, c.z, r + c.r); });
    });
    if (worst) {
      if (worst.c > 0.9 && G.t - G.lastHit > 0.6) {
        var side = worst.lat > 0 ? 'R' : 'L', wide = Math.abs(worst.lat) > 0.5;
        crash(worst.o > 0 ? (wide ? 'front' + side : 'front') : worst.o < 0 ? (wide ? 'rear' + side : 'rear') : 'side' + side, worst.c * MPH);
        G.v *= 1 - 0.9 * Math.abs(worst.along);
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
    G.result = { why: why, passed: passed, started: G.started, left: G.left, tasks: tasks, trail: trail, trailDone: trail.every(function (t) { return t.state === 'pass'; }),
      incidents: list, hits: G.hits, cones: G.cones, off: G.off, towed: towed, minutes: minutes, cost: 0, seconds: Math.round(G.t),
      damage: G.dmg, fresh: fresh, heat: G.plan.cfg === 'v8' && G.hot && G.moved > 300,
      // what the driver noticed, for working out the cause back in the garage
      symptoms: list.filter(function (i) { return i.cause; }).map(function (i) { return { effect: i.effect, symptom: i.symptom, cause: i.cause, part: i.part, known: i.known }; }) };
    G.say = null;
    tell(passed ? line('pass') : towed ? line('tow') : G.left ? line('fail') : null);
    if (G.o.onDone) G.o.onDone(G.result);
    showResult();
  }

  function showResult() {
    var r = G.result, el = G.host.querySelector('.drv-result'), hide = G.plan.silent && !G.showWhy;
    var title = r.passed ? 'Passed the driving test' : !r.left ? 'It never left the garage' : r.incidents.some(function (i) { return i.kind === 'broke'; }) ? 'It did not make it home' : 'Not a pass';
    var html = '<div class="card v3d-report"><h2 class="v3d-name">' + title + '</h2>';
    function rows(list) {
      return list.map(function (t) {
        return '<div class="v3d-row"><span class="badge ' + (t.state === 'pass' ? 'done' : t.state === 'fail' ? 'error' : 'locked') + '">' + (t.state === 'todo' ? 'not done' : t.state) + '</span><span class="g">' + esc(t.label) + '</span></div>';
      }).join('');
    }
    if (r.left) {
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
      }).join('') + '<p class="sub">It stays on the Jeep, and does what it does on every drive, until you repair it: Vehicle tab, click the part.</p>';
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
      var eye = W.car.body.localToWorld(new THREE.Vector3(0.38, 1.56, -0.5)), look = W.car.body.localToWorld(new THREE.Vector3(0.2, 1.3, 20));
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
    c.group.position.set(G.x, G.y + G.jolt * 0.05, G.z);
    c.group.rotation.set(-Math.atan(G.slope), G.h, Math.atan(G.tilt));
    c.body.rotation.z = S.r; c.body.rotation.x = S.p; c.body.position.y = S.h + (G.dragging ? -0.06 : 0);
    c.wheels.forEach(function (w) { if (w.front) w.pivot.rotation.y = G.steer; w.spin.rotation.x += (G.spin && !w.front ? G.dir * 14 : G.v / 0.38) * dt; });
    c.P.wheel.rotation.z = -G.steer * 5;
    c.hood.rotation.x += ((G.inc.hoodup ? -1.25 : c.kink || 0) - c.hood.rotation.x) * Math.min(1, dt * 6);
    c.P.brake.forEach(function (b) { b.material.color.setHex(G.braking ? 0xff2a1a : 0x5a0d0a); });
    var yard = placeCamera(1 - Math.exp(-dt * 10));
    W.shell.forEach(function (m, i) { var o = 1 - yard * (i >= 8 ? 0.92 : 0.6); m.opacity = o; m.depthWrite = o > 0.95; });
    // smoke, steam, dust and what it leaves on the ground
    var hx = G.x + f.x * 1.1, hz = G.z + f.z * 1.1, on = G.eng === 'on', dirt = G.surf === 'trail' || G.surf === 'grass';
    G.drip += dt;
    if (G.drip > 0.12) {
      G.drip = 0;
      if (G.temp > 235 || (G.inc.coolantdump && G.inc.coolantdump.kind === 'broke') || (G.inc.overheat && G.inc.overheat.kind === 'broke')) puff(hx, G.y + 1.2, hz, 0xf2f2f2, 0.5, 2.2, 1.6);
      if (G.fx.fire && (G.tm.fire || 0) > 14) puff(hx, G.y + 1.2, hz, G.inc.fire ? 0xff7a1a : 0x333333, G.inc.fire ? 0.5 : 0.4, 2.6, 1.1);
      if (on && G.dry > 0) puff(G.x - f.x * 1.8, G.y + 0.4, G.z - f.z * 1.8, 0x6f7f96, 0.4, 0.8, 1.4);
      if (G.dragging && speed > 2) puff(G.x - f.x * 0.5, G.y + 0.15, G.z - f.z * 0.5, 0xffd27a, 0.12, 0.6, 0.3);
      if (dirt && (speed > 4 || G.spin)) puff(G.x - f.x * 1.6, G.y + 0.25, G.z - f.z * 1.6, 0xa58c66, G.spin ? 0.5 : 0.3, 0.7, 0.9);
      if (!dirt && G.slide > 0.6) puff(G.x - f.x * 1.3, G.y + 0.2, G.z - f.z * 1.3, 0xd8d8d8, 0.3, 0.5, 0.6);
      var leak = on && has('oilloss') && G.lvl > 0 ? 0x1b1612 : on && has('coolantdump') && G.temp < 262 && (G.tm.cool = (G.tm.cool || 0) + 0.12) < 9 ? 0x3fae5c : 0;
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
    if (RADIO) { var pw = carPower(); RADIO.power(pw); RADIO.reception(0.12 + 0.88 * clamp(G.y / (HILL.h * 0.92), 0, 1));   // the far-off station comes in as you climb
      var rs = RADIO.state();
      put(e.radio, 'Radio: ' + (pw ? RADIO.describe(rs.car) + (rs.car === 'far' ? ' \u00b7 signal ' + Math.round(rs.signal * 100) + '%' : '') : 'no power')); }
    put(e.rpm, flick ? '--' : Math.round(G.rpm / 50) * 50);
    put(e.gear, G.eng !== 'on' ? (G.eng === 'crank' ? 'START' : 'OFF') : !G.drive ? 'N?' : G.dir < 0 ? 'R' : 'D' + (G.gear + 1));
    put(e.oil, dead || flick ? '--' : Math.round(G.psi), 'v' + (!dead && on && G.psi < 12 ? ' hot' : ''));
    put(e.temp, dead || flick ? '--' : Math.round(G.temp), 'v' + (!dead && G.temp > 230 ? ' hot' : ''));
    put(e.cel, 'CHECK ENGINE', 'lamp' + (on && (G.tm.cel || 0) > 2.5 ? ' on' : ''));
    put(e.oillamp, 'OIL', 'lamp' + (!dead && (G.eng === 'crank' || (on && G.psi < 12)) ? ' on red' : ''));
    put(e.lowlamp, '4-LO', 'lamp' + (G.low ? ' on' : ''));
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
    G.host.onclick = null; G.host.innerHTML = '';
    G = null;
  }

  return { start: begin, stop: stop, active: function () { return !!G; },
    // for tests: read the drive, press keys, and run time forward without waiting for frames
    _state: function () { return G; }, _keys: function (k) { if (G) G.keys = k; },
    _run: function (seconds, dt, blind) { dt = dt || 1 / 60; for (var t = 0; G && !G.over && t < seconds; t += dt) step(dt); if (G && !blind) { draw(dt); hud(); } },
    _road: { pathAt: pathAt, roadAt: roadAt, ground: ground, surface: surface, L: L, RAD: RAD, STOP: STOP, START: START, GAR: GAR, WAY: WAY, TRAIL: TRAIL, HILL: HILL, LEDGE: LEDGE } };
})();
