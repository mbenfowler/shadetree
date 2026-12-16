/* 3D view. Draws data/model.js and data/bench.js with three.js.
   Two scenes share one canvas: the whole vehicle, and the engine on the bench where the work is done by hand:
   pick a tool and socket, set the torque wrench, undo, lift off, refit and torque every fastener on the model.
   All rules live in engine.js; this file draws, animates and passes clicks on.
   The scene is built once and kept alive between tab switches so the camera does not reset. */
window.ShadetreeView = (function () {
  'use strict';
  var THREE = window.THREE, E = window.Shadetree, D = window.SwapData;
  var S = null;          // scene singleton
  var api = null;        // hooks into the app
  var host = null, running = false;
  var view = { scene: 'vehicle', mode: 'now', seeThrough: true, explode: 0, selected: null, hover: null, hoverBolt: null,
    group: null, pulled: {}, hidden: {}, cams: {}, toast: null, report: null, showCauses: false,
    tool: { type: 'ratchet', socket: '10', setting: 18, unit: 'lb-ft', ext: false }, predrive: null, askWalt: false, driving: false, diag: null, say: null, tipIdx: {}, seen: {}, run: null, sound: true };
  var MODES = [['before', 'As it sits'], ['now', 'Right now'], ['mock', 'Mock-up'], ['after', 'Finished']];
  if (!D.mockup || !D.mockup.checks.length) MODES = MODES.filter(function (m) { return m[0] !== 'mock'; });   // nothing to mock up when the same engine goes back
  if (!E.socketById(view.tool.socket) && E.SOCKETS.length) view.tool.socket = E.SOCKETS[1].id;
  var CAR = D.car || { id: 'jeep', name: 'Jeep', short: 'Jeep', noun: 'Jeep' };
  var TRUCK = CAR.id === 'jeep' ? 'truck' : 'car';   // what a customer leaves: something like yours
  var LINKCOLOR = { plug: 0x3fbf7f, hose: 0x3f86c9, fuel: 0xd04a3a, power: 0xe6c530, ground: 0xb07a40, cable: 0xc9ccd1 };
  var NOTE = 'Schematic only: shapes and positions are approximate. Drag to orbit, scroll to zoom, right-drag to pan.';
  var SCENES = { vehicle: { label: 'Whole vehicle', cam: [118, 78, 132], target: [5, 26, 0], center: [5, 20, 0], spread: 42 },
    bench: { label: 'Engine on the bench', cam: [78, 50, -44], target: [37, 28, 0], center: [37, 27, 0], spread: 13 } };
  var BOLT = { bolt: { r: 0.72, h: 0.55 }, sensor: { r: 0.8, h: 1.5 }, plug: { r: 0.45, h: 1.9 } };
  var COLOR = { fresh: 0xb9bec6, found: 0x7d7468, oiled: 0x3f86c9, hand: 0xe6e9ee, hole: 0x0d0e10, part: 0xf0a030, full: 0x4fb477, bad: 0xe5534b, prep: 0x5b7fe0, heat: 0xff6a2a };
  var TOOLS = [['hand', 'Hand'], ['ratchet', 'Ratchet'], ['breaker', 'Breaker bar'], ['torque', 'Torque wrench'], ['oil', 'Penetrating oil'], ['heat', 'Torch'], ['locker', 'Thread locker'], ['tag', 'Number tape']];
  var LEVELS = [['apprentice', 'stops mistakes'], ['journeyman', 'checks finished steps'], ['master', 'stays silent']];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function sceneOf(part) { return part.scene || 'vehicle'; }
  function partById(id) { return D.modelParts.filter(function (p) { return p.id === id; })[0]; }
  function lower(name) { return name.charAt(0).toLowerCase() + name.slice(1); }

  // Everything about the project that the view needs, worked out once per repaint.
  function snapshot() {
    var st = api.state(), ctx = api.ctx(), steps = E.activeSteps(ctx, D.steps, true);
    var byId = {}, status = {}, ready = {};
    steps.forEach(function (s) {
      byId[s.id] = s;
      status[s.id] = E.stepStatus(s, st);
      if (status[s.id].status !== 'locked') ready[s.id] = true;
    });
    return { st: st, ctx: ctx, byId: byId, status: status, ready: ready, done: st.done || {}, off: (st.phys || {}).off || {},
      level: st.level || 'journeyman', damage: D.drive ? E.damageList(ctx, D, st).filter(function () { var cu = api.cust().active; return !cu || cu.share.found; }) : [] };   // a customer's fault stays hidden until it is found
  }

  function groupOf(snap, stepId, groupId) {
    var step = snap.byId[stepId];
    return step ? step.fasteners.filter(function (f) { return f.id === groupId; })[0] : null;
  }
  function hostOf(stepId, groupId) { return E.boltHost(D, stepId, groupId, api ? api.ctx() : null); }
  function boltsOf(snap, stepId, g) {
    var where = hostOf(stepId, g.id);
    return E.boltsFor(snap.st, stepId, g, !!(where && where.spec.asFound));
  }
  function working() { return view.mode === 'now'; }
  function clock(min) { min = Math.round(min); return (min >= 60 ? Math.floor(min / 60) + ' h ' : '') + (min % 60) + ' min'; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // A car whose own engine goes on the stand has nothing there until it has come out.
  function benchEmpty(snap) { return view.scene === 'bench' && !!D.benchWhen && !api.cust().active && !E.matches(D.benchWhen, { done: snap.done }); }
  function present(part, snap) {
    if (sceneOf(part) !== view.scene) return false;
    if (benchEmpty(snap) && part.id !== 'e-cradle') return false;   // this car's own engine is still in it
    if (view.mode === 'mock') {   // the bare bay with the new engine hanging in it
      return E.matches(part.when, snap.ctx) && (D.mockup.shows.indexOf(part.id) !== -1 || (!!part.stock && !part.removedBy));
    }
    if (working() && view.scene === 'bench') {
      // on the bench, what you see is what is physically there: donor parts always, new parts once their step is open
      if (!E.matches(part.when, snap.ctx)) return false;
      if (!part.stock && !E.partVisible(part, 'now', snap.ctx, snap.done, snap.ready)) return false;
      if (part.afterGroup) {
        var g = groupOf(snap, part.afterGroup.step, part.afterGroup.group);
        if (g && !E.groupComplete(g, boltsOf(snap, part.afterGroup.step, g))) return false;
      }
      return true;
    }
    return E.partVisible(part, view.mode, snap.ctx, snap.done, snap.ready);
  }
  function isOn(part, snap) { return present(part, snap) && !(working() && snap.off[part.id]); }
  function bolted(part) { return !part.fixed && (part.bolts || []).some(function (b) { return b.holds !== false; }); }

  // ---------- building meshes ----------
  function makeMesh(sh) {
    var geo, mesh, mat = new THREE.MeshLambertMaterial({ color: sh.c });
    if (sh.t === 'box') {
      geo = new THREE.BoxGeometry(sh.s[0], sh.s[1], sh.s[2]);
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(sh.p[0], sh.p[1], sh.p[2]);
      if (sh.rot) mesh.rotation.set(sh.rot[0] * Math.PI / 180, sh.rot[1] * Math.PI / 180, sh.rot[2] * Math.PI / 180);
    } else if (sh.t === 'cyl') {
      geo = new THREE.CylinderGeometry(sh.r, sh.r2 == null ? sh.r : sh.r2, sh.l, 28);
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(sh.p[0], sh.p[1], sh.p[2]);
      if (sh.axis === 'x') mesh.rotation.z = -Math.PI / 2;
      if (sh.axis === 'z') mesh.rotation.x = Math.PI / 2;
    } else {
      var a = new THREE.Vector3(sh.from[0], sh.from[1], sh.from[2]), b = new THREE.Vector3(sh.to[0], sh.to[1], sh.to[2]);
      var dir = b.clone().sub(a), len = dir.length();
      geo = new THREE.CylinderGeometry(sh.r, sh.r, len, 14);
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    }
    return mesh;
  }

  // Where each bolt of a fastener group sits: list of { p: Vector3, n: Vector3 } in the group's index order.
  function boltPoints(place) {
    var out = [];
    place.forEach(function (seg) {
      var n = new THREE.Vector3(seg.n[0], seg.n[1], seg.n[2]).normalize(), i;
      if (seg.c) {
        for (i = 0; i < seg.count; i++) {
          var a = i * 2 * Math.PI / seg.count;   // clockwise from the top when looking at the face
          out.push({ p: new THREE.Vector3(seg.c[0], seg.c[1] + seg.r * Math.cos(a), seg.c[2] + seg.r * Math.sin(a) * (n.x < 0 ? 1 : -1)), n: n });
        }
      } else {
        for (i = 0; i < seg.count; i++) {
          out.push({ p: new THREE.Vector3(seg.o[0] + seg.d[0] * i, seg.o[1] + seg.d[1] * i, seg.o[2] + seg.d[2] * i), n: n });
        }
      }
    });
    return out;
  }

  var labelCache = {};
  function labelSprite(text) {
    if (!labelCache[text]) {
      var c = document.createElement('canvas');
      c.width = c.height = 64;
      var g = c.getContext('2d');
      g.fillStyle = 'rgba(20,23,28,0.85)';
      g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.font = 'bold 34px Segoe UI, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(text), 32, 34);
      labelCache[text] = new THREE.CanvasTexture(c);
    }
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelCache[text], transparent: true }));
    sp.scale.set(1.25, 1.25, 1);
    sp.renderOrder = 5;
    return sp;
  }

  // ---------- the shop: the inside of the patched lean-to the driving test starts from ----------
  // Inches, like the model. The Jeep's nose points at the door; the workbench runs across the back wall behind it.
  // Walls, floor and roof are drawn on one face only, so the camera can stand outside and still see in.
  var ROOM = { x0: -126, x1: 150, z: 126, h: 114, door: 63 };
  function sheet(light, dark, speck) {
    var c = document.createElement('canvas'), x = c.getContext('2d'), i;
    c.width = c.height = 128;
    x.fillStyle = light; x.fillRect(0, 0, 128, 128);
    if (speck) {
      for (i = 0; i < 900; i++) { x.fillStyle = i % 3 ? dark : 'rgba(255,255,255,.07)'; x.globalAlpha = 0.25; x.fillRect((i * 53) % 128, (i * 97 + (i * i) % 31) % 128, 1 + i % 2, 1 + i % 2); }
    } else {
      for (i = 0; i < 8; i++) { var gr = x.createLinearGradient(i * 16, 0, i * 16 + 16, 0); gr.addColorStop(0, dark); gr.addColorStop(0.5, light); gr.addColorStop(1, dark); x.fillStyle = gr; x.globalAlpha = 0.55; x.fillRect(i * 16, 0, 16, 128); }
      x.globalAlpha = 0.18; x.fillStyle = '#6b3a1c';
      for (i = 0; i < 14; i++) x.fillRect((i * 41) % 128, (i * 67) % 128, 3 + i % 5, 8 + (i * 13) % 30);     // rust runs
    }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  function buildShop(scene) {
    var g = new THREE.Group(), tin = sheet('#ffffff', '#b9b9b9'), crete = sheet('#ffffff', '#8a8a8a', true), W = ROOM.z, H = ROOM.h, L = ROOM.x1 - ROOM.x0, cx = (ROOM.x0 + ROOM.x1) / 2;
    function lam(c, o) { return new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {})); }
    function box(w, h, d, x, y, z, c) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? lam(c) : c); m.position.set(x, y, z); g.add(m); return m; }
    function cyl(r, h, x, y, z, c, seg) { var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg || 18), typeof c === 'number' ? lam(c) : c); m.position.set(x, y, z); g.add(m); return m; }
    function pane(w, h, x, y, z, rx, ry, c, tex, rep) {
      var map = null;
      if (tex) { map = tex.clone(); map.needsUpdate = true; map.repeat.set(Math.max(1, Math.round(w / (rep || 48))), Math.max(1, Math.round(h / (rep || 48)))); }
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lam(c, { map: map })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); g.add(m); return m;
    }
    var UP = -Math.PI / 2;
    pane(1600, 1600, cx, -0.6, 0, UP, 0, 0x4a463f);                                     // the yard outside
    pane(260, 2 * ROOM.door + 130, ROOM.x1 + 130, -0.4, 0, UP, 0, 0x76736b, crete, 60); // cracked apron in front of the door
    pane(L, 2 * W, cx, 0, 0, UP, 0, 0x6a665f, crete, 60);                               // the floor
    [[30, 8, 13], [-52, -20, 9], [60, -44, 7], [-10, 60, 11], [96, 30, 6]].forEach(function (s) {
      var d = new THREE.Mesh(new THREE.CircleGeometry(s[2], 20), lam(0x2a2724, { transparent: true, opacity: 0.55 })); d.rotation.x = UP; d.position.set(s[0], 0.15, s[1]); g.add(d);
    });
    [[-70, 40, 0.3, 90], [70, -70, -0.5, 70], [110, 80, 1.1, 60]].forEach(function (k) { var m = pane(1.3, k[3], k[0], 0.12, k[1], UP, 0, 0x3d3a35); m.rotation.z = k[2]; });
    pane(2 * W, H, ROOM.x0, H / 2, 0, 0, Math.PI / 2, 0xb3ac99, tin);                   // back wall
    pane(L, H, cx, H / 2, -W, 0, 0, 0xa9a28f, tin);                                     // driver's side
    pane(L, H, cx, H / 2, W, 0, Math.PI, 0xb9b2a0, tin);                                // passenger side
    pane(W - ROOM.door, H, ROOM.x1, H / 2, -(W + ROOM.door) / 2, 0, -Math.PI / 2, 0xb3ac99, tin);   // either side of the door
    pane(W - ROOM.door, H, ROOM.x1, H / 2, (W + ROOM.door) / 2, 0, -Math.PI / 2, 0x8e9194, tin);
    pane(2 * ROOM.door, 24, ROOM.x1, H - 12, 0, 0, -Math.PI / 2, 0xa9a28f, tin);
    pane(87, 51, -12, 55, W - 0.6, 0, Math.PI, 0x7a4a2c, tin);                          // the rusty sheet screwed over a hole
    pane(63, 43, ROOM.x0 + 0.6, 75, -71, 0, Math.PI / 2, 0x8e9194, tin);
    var roof = pane(L + 20, 2 * W + 20, cx, H + 6, 0, Math.PI / 2, 0, 0x6b4634, tin); roof.rotation.y = 0.07;
    [-84, 0, 84].forEach(function (z) { box(L, 5, 3, cx, H - 2.5 + z * -0.07, z, 0x4a3a2a); });   // rafters
    // the workbench across the back, with the red toolbox on it
    var bx = ROOM.x0 + 20;
    box(28, 3, 2 * W - 24, bx, 33.5, 0, 0x6b5438);
    box(24, 32, 2 * W - 30, bx - 1, 16, 0, 0x5a4632);
    box(20, 10, 43, bx, 40, -63, 0xb3261e); box(20.4, 1, 43.4, bx, 42, -63, 0x7d1a15);
    box(1, 34, 96, ROOM.x0 + 1, 68, 6, 0x8a6f4a);                                        // pegboard
    [[-30, 20, 0.2], [-18, 16, -0.15], [-8, 22, 0.1], [4, 12, 0], [14, 18, -0.3], [28, 14, 0.25], [40, 24, 0]].forEach(function (t) {
      var m = box(0.8, t[1], 2.2, ROOM.x0 + 2, 70, t[0], 0xb8bcc2); m.rotation.x = t[2];
    });
    box(16, 67, 20, -63, 33.5, -W + 12, 0x4c5a66); box(0.6, 60, 0.8, -54.8, 34, -W + 12, 0x39444e);   // steel cabinet
    box(64, 1.5, 10, 40, 60, -W + 6, 0x6b5438);                                          // shelf of cans
    [[16, 0xc9b23a, 4, 9], [26, 0x2f5fa8, 3.4, 7], [34, 0xb3261e, 3.4, 7], [44, 0xd8d4c6, 4.4, 10], [56, 0x3c7a4a, 3.6, 8], [64, 0x222222, 3, 6]].forEach(function (c) { cyl(c[2], c[3], c[0], 60.75 + c[3] / 2, -W + 6, c[1]); });
    [5, 14.5, 24].forEach(function (y, i) { cyl(14, 9, ROOM.x1 - 22 + i, y, W - 24 - i * 1.5, 0x17181a, 20); });   // old tyres in the corner
    cyl(11.5, 34, -58, 17, W - 18, 0x2f5fa8, 20); cyl(11.9, 1, -58, 34.2, W - 18, 0x24497f, 20);                  // oil drum
    box(30, 3, 14, 96, 3.5, -W + 26, 0x8a2a20); [[84, -W + 21], [84, -W + 31], [108, -W + 21], [108, -W + 31]].forEach(function (w) { cyl(1.6, 1.4, w[0], 1.4, w[1], 0x111111, 10).rotation.x = Math.PI / 2; });   // creeper
    // one bulb on a cord
    cyl(0.25, 26, 12, H - 13, 0, 0x1c1c1c, 6);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); bulb.position.set(12, H - 27, 0); g.add(bulb);
    var lamp = new THREE.PointLight(0xffd9a0, 0.45, 420); lamp.position.set(12, H - 30, 0); g.add(lamp);
    // the radio on the bench: click it to go round the dial
    var rz = 52, dial = new THREE.MeshBasicMaterial({ color: 0x3a3323 });
    var body = box(7, 9, 17, bx + 3, 39.5, rz, 0x3a2f28);
    box(0.4, 6.4, 7.5, bx + 6.6, 39.6, rz - 4, 0x8c7a5a);                                // speaker cloth
    var strip = box(0.4, 1.8, 6.6, bx + 6.6, 41.6, rz + 4.2, dial);
    [2.4, 6].forEach(function (o) { cyl(0.9, 0.8, bx + 6.9, 38, rz + o, 0xd8d4c6, 12).rotation.z = Math.PI / 2; });
    var aerial = cyl(0.14, 20, bx + 1, 52, rz + 9.5, 0xc8ccd2, 6); aerial.rotation.x = 0.35;
    // the tools, laid out on the bench: click one to pick it up
    var tools = [], ty = 35.3;
    function tool(id, z, parts) { parts.forEach(function (m) { m.position.x += bx + 2; m.position.y += ty; m.position.z += z; m.userData = { tool: id }; tools.push(m); }); }
    function rel(m, x, y, z) { m.position.set(x, y, z); return m; }
    tool('hand', -34, [rel(box(6, 1.2, 4, 0, 0, 0, 0xc9a66b), 0, 0.6, 0), rel(box(6, 1.2, 4, 0, 0, 0, 0xb8955c), 1.5, 1.2, 3)]);
    tool('ratchet', -24, [rel(box(10, 0.8, 1.1, 0, 0, 0, 0xd8dce2), 0, 0.5, 0), rel(cyl(1.3, 1.4, 0, 0, 0, 0xb9bec6, 12), 5.4, 0.7, 0)]);
    tool('breaker', -15, [rel(box(19, 0.9, 1, 0, 0, 0, 0xb9bec6), 0, 0.5, 0), rel(cyl(1.1, 1.6, 0, 0, 0, 0x8a8f98, 12), 9.6, 0.8, 0)]);
    tool('torque', -6, [rel(box(16, 1, 1.2, 0, 0, 0, 0xd8dce2), 1, 0.6, 0), rel(box(6, 1.5, 1.7, 0, 0, 0, 0xc0392b), -9, 0.75, 0), rel(cyl(1.2, 1.5, 0, 0, 0, 0xb9bec6, 12), 9.6, 0.8, 0)]);
    tool('oil', 3, [rel(cyl(1.5, 6.5, 0, 0, 0, 0x2f5fa8, 12), 0, 3.25, 0), rel(cyl(0.6, 1.4, 0, 0, 0, 0xb3261e, 8), 0, 7.2, 0)]);
    tool('heat', 10, [rel(cyl(1.6, 8, 0, 0, 0, 0xc9b23a, 12), 0, 4, 0), rel(cyl(0.5, 4, 0, 0, 0, 0x8a8f98, 8), 0.8, 9.5, 0)]);
    tool('locker', 17, [rel(cyl(1, 3.4, 0, 0, 0, 0xb3261e, 10), 0, 1.7, 0), rel(cyl(0.4, 1.2, 0, 0, 0, 0xe6e9ee, 8), 0, 4, 0)]);
    tool('tag', 24, [rel(cyl(1.9, 1.2, 0, 0, 0, 0xe6e9ee, 14), 0, 0.6, 0)]);
    scene.add(g);
    return { meshes: [body, strip], dial: dial, tools: tools };
  }

  // ---------- on foot: walk the shop, crouch, get under it on the creeper ----------
  var EYE = { stand: 64, crouch: 34, creeper: 10 }, PACE = { stand: 72, crouch: 38, creeper: 32 }, REACH = 62;
  var NOTE_FOOT = 'W A S D to walk, drag to look. C crouches, X gets you on the creeper. You can only work on what you can reach.';
  var feet = { x: 118, z: 46, yaw: Math.PI / 2 + 0.4, pitch: -0.1, stance: 'stand', y: 64, placed: false, keys: {} };
  // The car that is not in the bay, as it was left, parked on the apron outside the door.
  function buildParked(scene) {
    var o = api && api.otherCar ? api.otherCar() : null;
    if (!o) return null;
    var g = new THREE.Group(), ctx = E.buildContext(o.state.profile, o.data), done = o.state.done || {}, off = (o.state.phys || {}).off || {};
    o.data.modelParts.forEach(function (part) {
      if ((part.scene || 'vehicle') !== 'vehicle' || /^r-/.test(part.id)) return;
      if (!E.partVisible(part, 'now', ctx, done, {}) || off[part.id]) return;
      part.shapes.forEach(function (sh) { var m = makeMesh(sh); m.userData.parked = o.id; g.add(m); });
    });
    g.position.set(ROOM.x1 + 150, 0, -64);
    g.rotation.y = 0.62;
    scene.add(g);
    return g;
  }
  function underCar(x, z) { return view.scene === 'vehicle' ? x > -74 && x < 78 && Math.abs(z) < 36 : Math.hypot(x - 37, z) < 24; }
  function blocked(x, z) {
    var m = 9, A = Math.abs(z);
    if (x > ROOM.x1 + m) return x > ROOM.x1 + 230 || A > 190;                        // out on the apron
    if (x > ROOM.x1 - m) return A > ROOM.door - m;                                    // the door
    if (x < ROOM.x0 + 34 + m || A > ROOM.z - m) return true;                          // bench and walls
    if (x > -72 - m && x < -55 + m && z < -ROOM.z + 22 + m) return true;              // cabinet
    if (Math.hypot(x + 58, z - ROOM.z + 18) < 12 + m || Math.hypot(x - ROOM.x1 + 22, z - ROOM.z + 24) < 15 + m) return true;   // drum, tyres
    return feet.stance !== 'creeper' && underCar(x, z);
  }
  function setStance(s) {
    if (s !== 'creeper' && feet.stance === 'creeper' && underCar(feet.x, feet.z)) { toast('No room to get up under here. Roll out first.', 'bad'); showToast(); return; }
    feet.stance = s; feet.placed = false;
    if (s === 'creeper') feet.pitch = Math.max(feet.pitch, 0.9);
    else if (feet.pitch > 0.6) feet.pitch = 0;
  }
  function setWalk(on) {
    view.walk = !!on;
    S.controls.enabled = !on;
    S.camera.fov = on ? 64 : 40; S.camera.near = on ? 0.3 : 0.5; S.camera.updateProjectionMatrix();
    feet.keys = {}; feet.placed = false;
    if (!on) { S.camera.rotation.order = 'XYZ'; applyCamera(); }
  }
  function footKey(e) {
    if (!host || !S || !view.walk || view.driving || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key, down = e.type === 'keydown';
    if (k === 'w' || k === 'a' || k === 's' || k === 'd') { feet.keys[k] = down; e.preventDefault(); }
    else if (down && !e.repeat && k === 'c') setStance(feet.stance === 'crouch' ? 'stand' : 'crouch');
    else if (down && !e.repeat && k === 'x') setStance(feet.stance === 'creeper' ? 'stand' : 'creeper');
  }
  function walkStep(dt) {
    var k = feet.keys, f = (k.w ? 1 : 0) - (k.s ? 1 : 0), s = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    if (f || s) {
      var sp = PACE[feet.stance] * dt / Math.hypot(f, s), sin = Math.sin(feet.yaw), cos = Math.cos(feet.yaw);
      var dx = (-sin * f + cos * s) * sp, dz = (-cos * f - sin * s) * sp, stuck = blocked(feet.x, feet.z);
      if (stuck || !blocked(feet.x + dx, feet.z)) feet.x += dx;
      if (stuck || !blocked(feet.x, feet.z + dz)) feet.z += dz;
      feet.placed = false;
    }
    if (!feet.placed) feet.y += (EYE[feet.stance] - feet.y) * Math.min(1, dt * 8);
    S.camera.position.set(feet.x, feet.y, feet.z);
    S.camera.rotation.set(feet.pitch, feet.yaw, 0, 'YXZ');
  }
  // Go to a job on foot: you end up leaning in where the overview camera would have been.
  function standAt(eye, look) {
    var d = look.clone().sub(eye);
    feet.x = eye.x; feet.z = eye.z; feet.y = Math.max(6, Math.min(70, eye.y)); feet.placed = true;
    feet.yaw = Math.atan2(-d.x, -d.z); feet.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    feet.stance = feet.y < 20 ? 'creeper' : feet.y < 48 ? 'crouch' : 'stand';
  }

  // ---------- Walt: he putters at the workbench, glances back at you, walks round to whatever he is talking about and points,
  // and dances when his station is on ----------
  var RING = { vehicle: [-90, 94, -54, 54], bench: [4, 72, -38, 38] }, WALT_HOME = { vehicle: [-90, -30], bench: [4, -26] };
  var WALT_X = -90, WALT_SPOTS = [-32, -18, -4, 10, 24, 36], WALT_FAV = 'grass';   // where he stands at the workbench; his station is the bluegrass one
  function wrap(a) { return ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; }
  function favOn() { if (!RADIO || view.driving) return false; var s = RADIO.state(); return s.place === 'shop' && s.shop === WALT_FAV && s.volume > 0; }
  function ringLen(r) { return 2 * (r[1] - r[0] + r[3] - r[2]); }
  function ringAt(r, s) {
    var w = r[1] - r[0], d = r[3] - r[2], P = 2 * (w + d);
    s = ((s % P) + P) % P;
    if (s < w) return [r[0] + s, r[2]];
    if (s < w + d) return [r[1], r[2] + s - w];
    if (s < 2 * w + d) return [r[1] - (s - w - d), r[3]];
    return [r[0], r[3] - (s - 2 * w - d)];
  }
  function ringNear(r, x, z) {
    var P = ringLen(r), best = 0, far = Infinity;
    for (var i = 0; i < 160; i++) { var p = ringAt(r, i * P / 160), dd = (p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z); if (dd < far) { far = dd; best = i * P / 160; } }
    return best;
  }
  function buildWalt(scene) {
    var g = new THREE.Group(), skin = 0xd9a47a, cover = 0x45566b;
    function bit(w, h, d, x, y, z, c, to) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); (to || g).add(m); return m; }
    function limb(x, y) { var l = new THREE.Group(); l.position.set(x, y, 0); g.add(l); return l; }
    var legL = limb(4.6, 32), legR = limb(-4.6, 32), armL = limb(11.6, 54), armR = limb(-11.6, 54);
    [legL, legR].forEach(function (l) { bit(7, 30, 7.5, 0, -15, 0, cover, l); bit(7.4, 4, 11, 0, -30, 1.6, 0x2a2420, l); });
    [armL, armR].forEach(function (a) { bit(5, 22, 5.6, 0, -11, 0, 0x8a4a3a, a); bit(4.6, 5, 5, 0, -24.5, 0, skin, a); });
    bit(18, 24, 10.5, 0, 44, 0, cover); bit(15, 11, 3.5, 0, 39, 6, cover); bit(18.4, 6, 10.9, 0, 54.5, 0, 0x8a4a3a);
    var head = new THREE.Group(); head.position.set(0, 57, 0); g.add(head);           // the head turns on its own, to look back over a shoulder
    bit(11, 11, 10.5, 0, 5.5, 0, skin, head); bit(12, 3.6, 11.6, 0, 12.3, 0, 0xb3261e, head); bit(11, 1, 5.5, 0, 10.9, 7.6, 0x8a1c16, head);
    bit(10.4, 6, 3, 0, 1.6, 4.8, 0xdcdcdc, head); bit(1.4, 1.4, 0.6, 2.6, 7, 5.3, 0x1c1c1e, head); bit(1.4, 1.4, 0.6, -2.6, 7, 5.3, 0x1c1c1e, head);
    bit(1.1, 9, 1.1, 0, -29, 2.5, 0xb9bec6, armR); bit(2.6, 2, 1.3, 0, -33.5, 2.5, 0xb9bec6, armR);   // the wrench that never leaves his hand
    g.rotation.order = 'YXZ';
    scene.add(g);
    return { g: g, head: head, legL: legL, legR: legR, armL: armL, armR: armR, s: 0, out: 0, scene: null, point: null, phase: 0, mode: 'work', t: 4, spot: 1, fav: false, glance: 5, beat: 0 };
  }
  // Left alone he works along the bench: a spell at one spot, a look over his shoulder at you, a move to the next.
  function waltMind(dt, atSpot) {
    var w = S.walt, fav = favOn();
    if (fav && !w.fav && w.mode !== 'dance') { w.mode = 'hear'; w.t = 0.9; }        // somebody found his station
    w.fav = fav;
    if (w.mode === 'dance' && !fav) { w.mode = 'work'; w.t = 3; }
    if (!atSpot) return;
    w.t -= dt;
    if (w.mode === 'work') {
      w.glance -= dt;
      if (w.glance <= 0) { w.mode = 'check'; w.back = w.t; w.t = 1.8 + Math.random() * 1.4; w.glance = 7 + Math.random() * 11; return; }
    }
    if (w.t > 0) return;
    if (w.mode === 'check') { w.mode = 'work'; w.t = Math.max(2, w.back || 0); }
    else if (w.mode === 'hear' || (w.mode === 'work' && fav && Math.random() < 0.6)) { w.mode = 'dance'; w.t = 6 + Math.random() * 5; w.beat = 0; }
    else {                                                                           // on to another job along the bench
      var next = w.spot;
      while (next === w.spot) next = Math.floor(Math.random() * WALT_SPOTS.length);
      w.spot = next; w.mode = 'work'; w.t = 6 + Math.random() * 9;
    }
  }
  function waltStep(dt) {
    var w = S.walt, r = RING[view.scene], P = ringLen(r);
    if (w.scene !== view.scene) { w.scene = view.scene; w.s = ringNear(r, r[0], WALT_SPOTS[w.spot]); w.out = r[0] - WALT_X; }
    var talking = !!view.say, pointing = talking && !!w.point;
    // where he is headed: a place on the ring round the work, and how far off it towards the workbench
    var goal = pointing ? ringNear(r, w.point.x, w.point.z) : ringNear(r, r[0], WALT_SPOTS[w.spot]), far = pointing ? 0 : r[0] - WALT_X;
    var diff = ((goal - w.s) % P + P) % P, pace = 62 * dt, before = ringAt(r, w.s), bx0 = before[0] - w.out;
    if (diff > P / 2) diff -= P;
    if (talking && !pointing) { diff = 0; far = w.out; }                              // he stops where he is and turns to you
    if (Math.abs(diff) > 0.6 && w.out > 0) w.out = Math.max(0, w.out - pace);       // back to the ring first
    else if (Math.abs(diff) > 0.6) w.s += (diff < 0 ? -1 : 1) * Math.min(Math.abs(diff), pace);
    else if (Math.abs(far - w.out) > 0.01) w.out += Math.max(-pace, Math.min(pace, far - w.out));
    var p = ringAt(r, w.s), x = p[0] - w.out, z = p[1], moving = Math.hypot(x - bx0, z - before[1]) > 0.001;
    if (!talking) waltMind(dt, !moving); else if (w.mode === 'dance' || w.mode === 'check' || w.mode === 'hear') { w.mode = 'work'; w.t = 4; }
    var mode = talking ? (pointing ? 'point' : 'talk') : moving ? 'walk' : w.mode, cam = S.camera.position, toYou = Math.atan2(cam.x - x, cam.z - z), bench = -Math.PI / 2;
    w.phase += dt * 9;
    var face, headYaw = 0, headNod = 0, lean = 0, sway = 0, hop = 0, k = Math.min(1, dt * 7);
    var legL = 0, legR = 0, armL = 0, armR = 0;
    if (moving) { face = Math.atan2(x - bx0, z - before[1]); var sw = Math.sin(w.phase) * 0.55; legL = sw; legR = -sw; armL = -sw * 0.7; armR = sw * 0.7; }
    else if (mode === 'point') { face = Math.atan2(w.point.x - x, w.point.z - z); armR = -1.35 + Math.sin(w.phase * 0.5) * 0.06; }
    else if (mode === 'talk') face = toYou;
    else if (mode === 'dance') {
      w.beat += dt * 2.3;
      var bt = w.beat * Math.PI, step = Math.sin(bt);
      face = toYou + 0.55 * Math.sin(w.beat * 0.5) + (w.beat > 8 && w.beat < 10 ? (w.beat - 8) * Math.PI : 0);   // one turn on the spot, part way through
      hop = Math.abs(step) * 2.4; sway = 0.09 * step; headNod = 0.14 * Math.sin(2 * bt);
      legL = -Math.max(0, step) * 0.75; legR = -Math.max(0, -step) * 0.75;
      armL = -1.25 + 0.5 * step; armR = -1.25 - 0.5 * step;
    } else {
      var d = wrap(toYou - bench), look = mode === 'check' || mode === 'hear', body = look ? Math.max(-0.9, Math.min(0.9, d * 0.4)) : 0;
      face = bench + body; lean = look ? 0.03 : 0.13;
      headYaw = look ? Math.max(-1.45, Math.min(1.45, d - body)) : Math.sin(w.phase * 0.07) * 0.25;
      headNod = look ? 0 : 0.22;
      armL = -0.95; armR = look ? -0.5 : -1.0 + Math.sin(w.phase * 0.75) * 0.24 * (Math.sin(w.phase * 0.09) > -0.3 ? 1 : 0);   // a few turns of the wrench, then a look at it
    }
    w.g.position.set(x, hop, z);
    w.g.rotation.y += wrap(face - w.g.rotation.y) * Math.min(1, dt * (mode === 'dance' ? 12 : 9));
    w.g.rotation.x += (lean - w.g.rotation.x) * k; w.g.rotation.z += (sway - w.g.rotation.z) * Math.min(1, dt * 14);
    w.head.rotation.y += (headYaw - w.head.rotation.y) * Math.min(1, dt * 6); w.head.rotation.x += (headNod - w.head.rotation.x) * k;
    var kk = moving || mode === 'dance' ? 1 : k;
    w.legL.rotation.x += (legL - w.legL.rotation.x) * kk; w.legR.rotation.x += (legR - w.legR.rotation.x) * kk;
    w.armL.rotation.x += (armL - w.armL.rotation.x) * kk; w.armR.rotation.x += (armR - w.armR.rotation.x) * kk;
    w.doing = mode;
    w.g.visible = !view.walk || Math.hypot(x - feet.x, z - feet.z) > 14;             // never fill the whole view with his overalls
  }

  function init() {
    var renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x14171c);
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(40, 1.6, 0.5, 2000);
    var controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.97;
    controls.minDistance = 10; controls.maxDistance = 600;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4e58, 1.0));
    var sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(120, 200, 90);
    scene.add(sun);
    var shop = buildShop(scene);
    var parked = buildParked(scene);

    var groups = {}, pickable = [], bolts = [], links = [];
    D.modelParts.forEach(function (part) {
      var conf = SCENES[sceneOf(part)];
      var g = new THREE.Group();
      part.shapes.forEach(function (sh) {
        var m = makeMesh(sh);
        m.userData.id = part.id;
        g.add(m);
        pickable.push(m);
      });
      var center = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
      var dir = part.body ? new THREE.Vector3(0, 1, 0) : center.clone().sub(new THREE.Vector3(conf.center[0], conf.center[1], conf.center[2]));
      if (dir.length() < 0.001) dir.set(0, 1, 0);
      dir.normalize();
      g.userData.explode = dir.multiplyScalar(part.body ? 70 : conf.spread);
      g.userData.pull = new THREE.Vector3(part.pull[0], part.pull[1], part.pull[2]);
      if (g.userData.pull.length() === 0) g.userData.pull.copy(g.userData.explode).multiplyScalar(0.6);

      (part.bolts || []).forEach(function (spec) {
        var style = BOLT[spec.style || 'bolt'];
        boltPoints(spec.place).forEach(function (pt, index) {
          var m = new THREE.Mesh(new THREE.CylinderGeometry(style.r, style.r, style.h, 6), new THREE.MeshLambertMaterial({ color: COLOR.fresh }));
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pt.n);
          m.userData = { id: part.id, bolt: { step: spec.step, group: spec.group, index: index }, n: pt.n.clone(),
            home: pt.p.clone().addScaledVector(pt.n, style.h / 2), seat: pt.p.clone().addScaledVector(pt.n, 0.06),
            labelAt: pt.p.clone().addScaledVector(pt.n, style.h + 0.9) };
          m.position.copy(m.userData.home);
          g.add(m);
          pickable.push(m);
          bolts.push(m);
        });
      });
      // connectors, hoses, cables and straps: a ball you click with your hand
      (part.links || []).forEach(function (link) {
        var m = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), new THREE.MeshLambertMaterial({ color: 0xffffff }));
        m.position.set(link.at[0], link.at[1], link.at[2]);
        m.userData = { id: part.id, link: link };
        g.add(m);
        pickable.push(m);
        links.push(m);
      });
      scene.add(g);
      groups[part.id] = g;
    });

    // the tool in your hand, shown on the bolt while it works (local y = bolt axis)
    var wrench = new THREE.Group(), steel = new THREE.MeshLambertMaterial({ color: 0xd8dce2 }), grip = new THREE.MeshLambertMaterial({ color: 0xc0392b });
    var head = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.9, 20), steel);
    head.position.y = 0.45;
    var shaft = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 0.8), steel);
    shaft.position.set(4.2, 0.45, 0);
    var handle = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 4, 12), grip);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(9.5, 0.45, 0);
    wrench.add(head, shaft, handle);
    wrench.visible = false;
    scene.add(wrench);

    // floating label that shows the torque for the bolt to do next (only while the mentor is helping)
    var specCanvas = document.createElement('canvas');
    specCanvas.width = 512; specCanvas.height = 128;
    var spec = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(specCanvas), depthTest: false, transparent: true }));
    spec.scale.set(6.4, 1.6, 1);
    spec.renderOrder = 10;
    spec.visible = false;
    scene.add(spec);

    S = { renderer: renderer, scene: scene, camera: camera, controls: controls, groups: groups, pickable: pickable, bolts: bolts, links: links,
      ray: new THREE.Raycaster(), down: null, wrench: wrench, grip: grip, spec: spec, specCanvas: specCanvas, specText: '', specAt: null,
      anims: [], off: {}, radio: shop, overRadio: false, benchTools: shop.tools, walt: buildWalt(scene), last: 0, hitDist: 0, hitPoint: null, lastPoint: null, look: null };
    applyCamera(); showRadio();

    var el = renderer.domElement;
    el.addEventListener('pointerdown', function (e) { S.down = [e.clientX, e.clientY]; S.look = [e.clientX, e.clientY]; });
    el.addEventListener('pointermove', function (e) {
      if (!view.walk || !(e.buttons & 1) || !S.look) return;
      feet.yaw -= (e.clientX - S.look[0]) * 0.0042; feet.pitch = Math.max(-1.45, Math.min(1.45, feet.pitch - (e.clientY - S.look[1]) * 0.0042));
      S.look = [e.clientX, e.clientY];
    });
    el.addEventListener('pointerup', function (e) {
      if (!S.down) return;
      var moved = Math.abs(e.clientX - S.down[0]) + Math.abs(e.clientY - S.down[1]);
      S.down = null;
      if (moved > 6) return;
      var hit = pick(e);
      if (view.walk && hit && S.hitDist > REACH) { toast('Too far away. Walk up to it.', 'bad'); showToast(); return; }
      if (hit && hit.tool) { takeTool(hit.tool); return; }
      if (hit && hit.radio) { turnDial(); return; }
      if (hit && S.hitPoint) S.lastPoint = { p: S.hitPoint, at: performance.now() };
      if (hit && hit.bolt) clickBolt(hit.bolt, hit.id);
      else if (hit && hit.link) clickLink(hit.link, hit.id);
      else { view.selected = hit ? hit.id : null; view.group = null; refresh(); }
    });
    el.addEventListener('pointermove', function (e) {
      if (e.buttons) return;
      var hit = pick(e), over = hit && hit.radio ? 'radio' : hit && hit.tool ? hit.tool : false, tip = host && host.querySelector('.v3d-note');
      if (over !== S.overRadio) {
        S.overRadio = over; el.style.cursor = over ? 'pointer' : 'grab';
        if (tip) tip.textContent = over === 'radio' ? 'Radio: ' + radioText() + '. Click for the next station.' : over ? toolName(over) + '. Click to pick it up.' : view.walk ? NOTE_FOOT : NOTE;
      }
      if (over) return;
      var id = hit ? hit.id : null, bolt = hit ? hit.bolt || null : null, link = hit ? hit.link || null : null;
      if (id !== view.hover || bolt !== view.hoverBolt || link !== view.hoverLink) {
        view.hover = id; view.hoverBolt = bolt; view.hoverLink = link;
        var note = host && host.querySelector('.v3d-note');
        if (note) note.textContent = link ? link.name + (E.linkOn(link, api.state()) ? ': connected' : ': apart') + '. Click with Hand.' : NOTE;
        el.style.cursor = id ? 'pointer' : 'grab';
        paint();
      }
    });
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', footKey); window.addEventListener('keyup', footKey);
  }

  function applyCamera() {
    if (view.walk) return;
    var saved = view.cams[view.scene], conf = SCENES[view.scene];
    var p = saved ? saved.p : conf.cam, t = saved ? saved.t : conf.target;
    S.camera.position.set(p[0], p[1], p[2]);
    S.controls.target.set(t[0], t[1], t[2]);
    S.controls.update();
  }
  function setScene(name) {
    if (name === view.scene) return;
    if (S) view.cams[view.scene] = { p: S.camera.position.toArray(), t: S.controls.target.toArray() };
    view.scene = name; view.selected = null; view.group = null; view.hover = null;
    if (name === 'bench' && view.mode === 'mock') view.mode = 'now';
    if (S) applyCamera();
  }

  function pick(e) {
    var r = S.renderer.domElement.getBoundingClientRect();
    var v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    S.ray.setFromCamera(v, S.camera);
    var list = S.pickable.filter(function (m) {
      return m.visible && m.parent.visible && !(view.seeThrough && partById(m.userData.id).body);
    });
    var hit = S.ray.intersectObjects(list, false)[0], extra = S.ray.intersectObjects(S.radio.meshes.concat(S.benchTools.filter(function (m) { return m.visible; })), false)[0];
    var best = extra && (!hit || extra.distance < hit.distance) ? extra : hit;
    S.hitDist = best ? best.distance : 0; S.hitPoint = best ? best.point.clone() : null;
    if (best && best === extra) return extra.object.userData.tool ? { tool: extra.object.userData.tool } : { radio: true };
    return hit ? hit.object.userData : null;
  }

  // ---------- the radio on the bench ----------
  var RADIO = window.ShadetreeRadio || null;
  function radioText() { return RADIO ? RADIO.describe(RADIO.state().shop) : 'off'; }
  function showRadio() { if (S) S.radio.dial.color.setHex(RADIO && RADIO.state().shop ? 0xffc861 : 0x3a3323); }
  function toolName(id) { var t = TOOLS.filter(function (x) { return x[0] === id; })[0]; return t ? t[1] : id; }
  function showBench() { if (S) S.benchTools.forEach(function (m) { m.visible = m.userData.tool !== view.tool.type; }); }
  function takeTool(id) { view.tool.type = id; toast('In your hand: ' + lower(toolName(id)) + '.', 'ok'); refresh(); }
  function turnDial() {
    if (!RADIO) return;
    RADIO.next();
    showRadio(); toast('Radio: ' + radioText() + '.', 'ok'); refresh();
  }

  function boltMesh(b, partId) {
    return S.bolts.filter(function (m) { var x = m.userData.bolt; return m.userData.id === partId && x.step === b.step && x.group === b.group && x.index === b.index; })[0];
  }

  // ---------- the mentor ----------
  function say(text) {
    if (!text || !api || (api.state().level || 'journeyman') === 'master') return;
    view.say = { text: text, until: performance.now() + 11000 };
    if (S) {
      // he goes to what was just touched, or to the part in question
      var at = S.lastPoint && performance.now() - S.lastPoint.at < 1500 ? S.lastPoint.p : null;
      if (!at && view.selected && S.groups[view.selected]) at = new THREE.Box3().setFromObject(S.groups[view.selected]).getCenter(new THREE.Vector3());
      S.walt.point = at;
    }
    if (RADIO && RADIO.speak && !view.driving) RADIO.speak('walt', Math.min(4.5, 0.7 + text.length / 24));
  }
  // What Walt says when the Jeep comes back, going by the state of it.
  function waltReturn(res) {
    var n = (res.fresh || []).length, pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
    if (res.towed) return pick(['I have towed that ' + CAR.noun + ' more miles than you have driven it.', 'The tow truck knows the way by itself now.']);
    if (res.rolls) return pick(['There is grass in the roll bar. And the door. And, somehow, the glovebox.', 'It has two sides and a top. You only want the wheels on the ground.']);
    if (n >= 3) return pick(['What did you hit? No. What did you NOT hit?', 'I can hear it ticking from here. Bring it in, we will make a list.']);
    if (n) return pick(['What did you hit?', 'That was straight when it left. It is on the Damage to repair card now. You can fix it yourself for the price of the part.']);
    if (res.notch) return pick(['You took it up the Notch. I saw the flag from here. Check every bolt underneath before it goes out again.']);
    if (res.muddy) return pick(['Hose it off before that sets. Mud holds water against steel and steel does not forgive.', 'You are not bringing that in here like that.']);
    if (res.bestAir >= 12) return pick([res.bestAir + ' metres. I am not paying for the shocks.', 'Springs are for bumps. That was not a bump.']);
    if (res.runs) return pick(['Dusty rang. He says you can drive. From him that is a marriage proposal.', '$' + res.earned + ' from Dusty. Put it toward parts before he changes his mind.']);
    if (res.rain) return pick(['Dry the distributor cap if it starts missing. Rain finds every bad connection you made.']);
    if (res.night) return pick(['Still in one piece, and in the dark too.']);
    return res.free ? pick(['Back in one piece. Suspicious.', 'No new noises? Listen again tomorrow, cold.', 'Good. Now look underneath anyway.']) : null;
  }
  // What he tells you as a repair or an upgrade starts: the thing a manual assumes you already know.
  var JOBTIP = { tierod: 'Count the turns as the old tie rod end comes out. Put the new one in the same number and the toe will be close enough to drive to an alignment.',
    wheel: 'Run all five nuts in by hand, snug them in a star with the wheel in the air, then torque it with the tire on the ground.',
    rad: 'Those are six-millimetre bolts into clips. Inch-pounds. A foot-pound wrench will strip every one before it clicks.',
    pipe: 'Bring the two clamp nuts up a little at a time, side to side, or the saddle goes on crooked and it leaks.',
    tank: 'Run a tank nearly empty before you drop it. Fuel is six pounds a gallon and it sloshes.',
    bumper: 'Chase the threads in the frame before the new screws go in. They rust from the inside.',
    'up-lift': 'Torque suspension with the weight on the springs. Do it hanging and the bushings are wound up before you drive an inch.',
    'up-tires': 'Bigger tires make the speedometer read low and the gearing taller. It will feel lazier on the road.',
    'up-lockers': 'A locked axle does not want to turn on pavement. You will feel it push in tight corners. That is normal.',
    'up-skid': 'A skid plate saves the pan. It also hides a leak, so look above it now and then.',
    'up-snorkel': 'A snorkel keeps water out of the intake. It does nothing for the ignition or the axle breathers. Still cross slow.' };
  function sayOnce(key, text) { if (view.seen[key]) return; view.seen[key] = true; say(text); }
  // First time you turn to a fastener group: what he would tell you before you start.
  function introduce(snap, stepId, g) {
    var key = stepId + '/' + g.id;
    if (view.seen[key]) return;
    view.seen[key] = true;
    var where = hostOf(stepId, g.id), spec = where ? where.spec : {}, lines = [], step = snap.byId[stepId], m = D.mentor || {};
    if (spec.seized && boltsOf(snap, stepId, g).some(function (b) { return b.s === 'found'; })) lines.push('Some of these are rusted in. Soak them and give the oil fifteen minutes, or use heat.');
    if (spec.tight) lines.push('These are in hard. Breaker bar to crack them loose.');
    if (spec.reach) lines.push('You will want an extension to get down to these.');
    if (g.handStart) lines.push('Start these with your fingers.');
    if (g.prep) lines.push('Thread locker on these before they go in.');
    var tips = (step && step.tips) || [], i = view.tipIdx[stepId] || 0;
    if (tips[i]) { lines.push(tips[i]); view.tipIdx[stepId] = i + 1; }
    if (lines.length && m.name) say(lines.join(' '));
  }
  function animate(mesh, type) {
    if (!mesh) return;
    S.anims = S.anims.filter(function (a) { return a.mesh !== mesh; });
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), mesh.userData.n);
    S.anims.push({ type: type, mesh: mesh, t0: performance.now(), dur: type === 'deny' ? 520 : 420, base: mesh.quaternion.clone() });
  }
  // Shop noises, made on the spot: the ratchet, the torque wrench's click, a bolt cracking loose, a job finished.
  var sfxAc = null, sfxBuf = null;
  function sfx(kind) {
    if (!view.sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!sfxAc) { sfxAc = new AC(); sfxBuf = sfxAc.createBuffer(1, sfxAc.sampleRate, sfxAc.sampleRate); var d = sfxBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      if (sfxAc.state === 'suspended') sfxAc.resume();
      var ac = sfxAc, t = ac.currentTime + 0.01;
      function tick(at, f, q, vol, len, type) {
        var s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = sfxBuf; b.type = type || 'bandpass'; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len); s.start(at, Math.random() * 0.8); s.stop(at + len + 0.02);
      }
      function note(at, f, vol, len, type) {
        var o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len); o.start(at); o.stop(at + len + 0.02);
      }
      var n;
      if (kind === 'ratchet') for (n = 0; n < 6; n++) tick(t + n * 0.055, 3200, 4, 0.16, 0.025);
      else if (kind === 'loosen') { tick(t, 1400, 1.5, 0.4, 0.07); note(t, 190, 0.2, 0.09, 'triangle'); for (n = 0; n < 5; n++) tick(t + 0.12 + n * 0.05, 3000, 4, 0.14, 0.025); }
      else if (kind === 'click') { for (n = 0; n < 3; n++) tick(t + n * 0.07, 2800, 4, 0.1, 0.02); tick(t + 0.26, 2100, 7, 0.55, 0.035); note(t + 0.26, 1250, 0.18, 0.05, 'square'); }
      else if (kind === 'hand') for (n = 0; n < 3; n++) tick(t + n * 0.09, 900, 1, 0.06, 0.05);
      else if (kind === 'oil') tick(t, 5200, 0.7, 0.14, 0.45, 'highpass');
      else if (kind === 'heat') tick(t, 700, 0.5, 0.2, 0.9, 'lowpass');
      else if (kind === 'deny') { note(t, 105, 0.3, 0.12, 'triangle'); tick(t, 400, 1, 0.15, 0.06); }
      else if (kind === 'snap') { tick(t, 2400, 1, 0.7, 0.05); note(t, 320, 0.35, 0.18, 'sawtooth'); note(t + 0.02, 140, 0.3, 0.25, 'triangle'); }
      else if (kind === 'off') { note(t, 150, 0.3, 0.22, 'triangle'); tick(t + 0.05, 600, 0.8, 0.2, 0.18); }
      else if (kind === 'done') { note(t, 660, 0.16, 0.25); note(t + 0.14, 880, 0.16, 0.25); note(t + 0.28, 1320, 0.16, 0.45); }
    } catch (err) { /* no sound, no harm */ }
  }
  function toast(text, kind) { view.toast = { text: text, kind: kind, until: performance.now() + (kind === 'bad' ? 4500 : 1700) }; }

  // ---------- doing things ----------
  function liftOff(part, snap, quiet) {
    var can = E.canLift(part, D, snap.byId, snap.st, function (id) { var p = partById(id); return !!p && isOn(p, snap); });
    if (!can.ok) {
      if (!quiet) {
        toast(can.reason, 'bad');
        S.bolts.forEach(function (m) {
          if (m.userData.id !== part.id) return;
          var b = m.userData.bolt, g = groupOf(snap, b.step, b.group), where = hostOf(b.step, b.group);
          if (g && where.spec.holds !== false && boltsOf(snap, b.step, g)[b.index].s !== 'out') animate(m, 'deny');
        });
      }
      return false;
    }
    api.setOff(part.id, true);
    if (part.gasket && D.mentor) sayOnce('gasket/' + part.id, D.mentor.gasket);
    return true;
  }
  function refit(part, snap) {
    var need = (part.needsOn || []).map(partById).filter(function (p) { return p && !isOn(p, snap); })[0];
    if (need) { toast('Fit the ' + lower(need.name) + ' first.', 'bad'); return false; }
    if (snap.level === 'apprentice') {   // the strict mentor will not let it go back on wrong
      if (part.gasket && !part.gasket.reusable && snap.st.phys.gasket[part.id] === 'used') { toast('Fit the new ' + part.gasket.name + ' first.', 'bad'); return false; }
      var pc = E.physCtx(snap.st), no = (part.refitNeeds || []).filter(function (n) { return E.matches(n.when, pc); })[0];
      if (no) { toast(no.text, 'bad'); return false; }
    }
    api.setOff(part.id, false);
    return true;
  }

  function clickBolt(b, hostId) {
    var snap = snapshot(), part = partById(hostId), g = groupOf(snap, b.step, b.group), tool = view.tool;
    view.selected = hostId;
    view.group = { step: b.step, group: b.group };
    if (!g) return refresh();
    if (!working()) { toast('Switch to Right now to turn wrenches.', 'bad'); return refresh(); }
    var cuB = api.cust().active;
    if (cuB && cuB.bench && !cuB.share.found) { toast('Find the cause first. Then put a wrench on it.', 'bad'); sfx('deny'); return refresh(); }
    if (cuB && (cuB.bench ? hostId !== cuB.part : b.step !== 'x1')) { toast('Leave that alone. The customer is paying for one thing.', 'bad'); sfx('deny'); return refresh(); }
    introduce(snap, b.step, g);
    var hs = hostOf(b.step, b.group), loose = !!hs && hs.spec.holds === false;   // a plug or a drain: on the part, but nothing that covers the part covers it
    var above = loose ? null : (part.under || []).map(partById).filter(function (p) { return p && isOn(p, snap); })[0];
    if (above) { toast('The ' + lower(above.name) + ' is in the way.', 'bad'); return refresh(); }
    if (snap.off[hostId] && tool.type !== 'oil') {
      if (!snap.st.smart) { toast('The ' + lower(part.name) + ' is set aside. Refit it first.', 'bad'); return refresh(); }
      if (!refit(part, snap)) return refresh();
    }
    var r = api.act(b.step, b.group, b.index, tool), mesh = boltMesh(b, hostId), m = D.mentor || {};
    if (r.kind === 'damage' && m.damage) say(m.damage[r.bolts[b.index].dmg]);
    else if (r.ok && tool.type === 'oil') sayOnce('soak', m.soak);
    else if (r.ok && tool.type === 'heat') sayOnce('heat', m.heat);
    animate(mesh, r.anim || (r.ok ? 'turn' : 'deny'));
    sfx(r.jobDone ? 'done' : r.kind === 'damage' ? 'snap' : !r.ok ? 'deny' : tool.type === 'torque' ? 'click' : r.anim === 'loosen' ? 'loosen' : tool.type === 'ratchet' || tool.type === 'breaker' ? 'ratchet' : tool.type);
    var text = r.text, kind = r.kind === 'ok' ? 'ok' : 'bad';
    if (r.ok && E.groupComplete(g, r.bolts)) text = g.name + (g.remove ? ': all out.' : ': every one has had its passes.');
    if (r.jobDone) { text = r.jobDone; kind = 'ok'; view.group = null; }
    if (r.cust) { text = custPaid(r.cust); view.selected = null; view.diag = null; }
    toast(text, kind);
    // smart parts: the moment the last fastener is out, the part comes off by itself
    if (r.ok && r.anim === 'loosen' && snap.st.smart && bolted(part) && !snap.off[hostId]) {
      var s2 = snapshot(), can = E.canLift(part, D, s2.byId, s2.st, function (id) { var p = partById(id); return !!p && isOn(p, s2); });
      if (can.ok) { sfx('off'); liftOff(part, s2, true); toast('The ' + lower(part.name) + ' is free. Lifted off and set aside.', 'ok'); }
      else if (!can.held) toast('The bolts are out, but it is not free. ' + can.reason, 'bad');
    }
    api.refreshTabs();
    refresh();
  }

  function clickLink(link, hostId) {
    view.selected = hostId; view.group = null;
    if (!working()) { toast('Switch to Right now to work on it.', 'bad'); return refresh(); }
    var r = api.link(hostId, link.id, view.tool), m = (D.mentor || {}).mishap || {};
    toast(r.mishap ? r.mishap.text : link.name + '. ' + r.text, r.ok && !r.mishap ? 'ok' : 'bad');
    if (r.mishap) say(m[r.mishap.id] || 'That one goes on your scorecard.');
    api.refreshTabs();
    refresh();
  }

  // ---------- mock-up: move the engine until everything clears ----------
  function nudge(axis, dir) {
    var st = api.state(), mk = Object.assign({}, st.mock), range = D.mockup.range[axis];
    if (mk.tacked) { toast('The brackets are tacked. Cut the tacks to move it.', 'bad'); return; }
    mk[axis] = Math.max(range[0], Math.min(range[1], Math.round((mk[axis] + dir * D.mockup.step[axis]) * 100) / 100));
    api.set('mock', mk);
    api.spend(2, 0);
  }
  function tack(on) {
    var snap = snapshot(), mk = Object.assign({}, snap.st.mock), bad = E.mockEval(D.mockup, mk).filter(function (c) { return !c.ok; });
    if (on && snap.level === 'apprentice' && bad.length) { toast('Not yet. ' + bad[0].fail, 'bad'); return; }
    mk.tacked = on;
    api.set('mock', mk);
    api.spend(on ? 20 : 30, 0);
    toast(on ? 'Brackets tacked to the frame.' : 'Tacks cut. The engine is loose on the hoist again.', 'ok');
    if (on) say('Now check it all again with the suspension compressed and the steering lock to lock. Tacks are cheap. Welds are not.');
    api.refreshTabs();
  }
  function onKey(e) {
    if (!host || view.driving || view.mode !== 'mock' || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
    var k = { ArrowLeft: ['dx', -1], ArrowRight: ['dx', 1], ArrowUp: ['dy', 1], ArrowDown: ['dy', -1], q: ['tilt', -1], e: ['tilt', 1] }[e.key];
    if (!k) return;
    e.preventDefault();
    nudge(k[0], k[1]);
    refresh();
  }
  function mockCard(snap) {
    var mk = snap.st.mock, list = E.mockEval(D.mockup, mk), st = snap.status.d1 ? snap.status.d1.status : 'locked';
    function row(axis, label, less, more, unit) {
      return '<div class="v3d-row"><span class="g">' + label + ' <strong>' + mk[axis] + ' ' + unit + '</strong></span>' +
        '<button type="button" data-v="nudge" data-id="' + axis + '/-1">' + less + '</button><button type="button" data-v="nudge" data-id="' + axis + '/1">' + more + '</button></div>';
    }
    var html = '<div class="card"><h2 class="v3d-name">Mock-up</h2><p class="sub">The engine and transmission hang on the hoist. Move them until every clearance is good, then tack the brackets. Arrow keys move it, Q and E tilt it.</p>' +
      row('dx', 'Forward', 'Back', 'Forward', 'in') + row('dy', 'Height', 'Down', 'Up', 'in') + row('tilt', 'Tilt, rear down', 'Less', 'More', 'deg') +
      '<h3>Clearances</h3>' + list.map(function (c) {
        return '<div class="v3d-row">' + badge(c.ok ? 'done' : 'failed', c.ok ? 'good' : 'bad') + '<span class="g">' + esc(c.label) + '<br><span class="sub">needs ' +
          (c.max != null ? c.min + ' to ' + c.max : 'at least ' + c.min) + ' ' + c.unit + '</span></span><strong>' + c.value + ' ' + c.unit + '</strong></div>';
      }).join('');
    if (mk.tacked) html += '<p class="wait">Brackets tacked at this position.</p><div class="actions"><button type="button" data-v="untack">Cut the tacks &middot; 30 min</button></div>';
    else html += '<div class="actions"><button type="button" class="primary" data-v="tack"' + (st === 'locked' ? ' disabled' : '') + '>Tack the brackets here &middot; 20 min</button>' +
      '<span class="why">' + (st === 'locked' ? 'Opens when the bay is clean and the engine is built. You can still try positions.' : '') + '</span></div>';
    return html + '<p class="sub">A simplified model for the game. On the real Jeep, measure.</p></div>';
  }

  // Select a fastener group and swing the camera round to face its bolts.
  function focusGroup(stepId, groupId) {
    var where = hostOf(stepId, groupId);
    if (!where) return;
    if (!S) { view.pending = [stepId, groupId]; return; }
    var part = where.part;
    if (view.scene !== sceneOf(part)) setScene(sceneOf(part));
    view.mode = 'now';
    view.selected = part.id;
    view.group = { step: stepId, group: groupId };
    delete view.hidden[part.id];
    var c = new THREE.Vector3(), n = new THREE.Vector3(), count = 0, first = null;
    S.bolts.forEach(function (m) {
      var b = m.userData.bolt;
      if (m.userData.id !== part.id || b.step !== stepId || b.group !== groupId) return;
      c.add(m.userData.labelAt); n.add(m.userData.n); count++;
      if (!first) first = m.userData.n;
    });
    if (!count) return;
    c.multiplyScalar(1 / count);
    n.multiplyScalar(1 / count);
    if (n.length() < 0.8) n.copy(first);   // bolts on both sides of the engine: look at the first side
    n.normalize();
    var reach = 0;   // stand far enough back to see the whole group
    S.bolts.forEach(function (m) {
      var b = m.userData.bolt;
      if (m.userData.id === part.id && b.step === stepId && b.group === groupId) reach = Math.max(reach, m.userData.labelAt.distanceTo(c));
    });
    var eye = c.clone().addScaledVector(n, Math.max(34, reach * 3.4));
    if (Math.abs(n.y) > 0.9) eye.x += 10; else eye.y += 7;
    if (view.walk) standAt(eye, c);
    else { S.camera.position.copy(eye); S.controls.target.copy(c); S.controls.update(); }
    var snap = snapshot(), g = groupOf(snap, stepId, groupId);
    if (g) introduce(snap, stepId, g);
  }

  function drawSpec(text) {
    if (text === S.specText) return;
    S.specText = text;
    var g = S.specCanvas.getContext('2d');
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = 'rgba(20,23,28,0.9)';
    g.strokeStyle = '#f0a030'; g.lineWidth = 6;
    g.beginPath(); g.rect(8, 8, 496, 112); g.fill(); g.stroke();
    g.fillStyle = '#ffffff';
    g.font = 'bold 54px Segoe UI, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 256, 68);
    S.spec.material.map.needsUpdate = true;
  }

  // ---------- applying view state to the scene ----------
  function paint() {
    if (!S || !api) return;
    var snap = snapshot(), live = working(), mockBad = {}, hurt = {};
    if (live) snap.damage.forEach(function (x) { hurt[x.part] = true; });
    S.off = live ? snap.off : {};
    if (view.mode === 'mock') E.mockEval(D.mockup, snap.st.mock).forEach(function (c) { if (!c.ok && c.part) mockBad[c.part] = true; });
    S.links.forEach(function (m) {
      var l = m.userData.link, on = E.linkOn(l, snap.st), c = new THREE.Color(LINKCOLOR[l.kind] || 0xffffff);
      m.visible = live;
      m.material.color.copy(on ? c : c.multiplyScalar(0.3));
      m.material.emissive.setHex(view.hoverLink === l ? 0x444444 : on && snap.st.phys.tags[l.id] ? 0x554400 : 0x000000);
      m.scale.setScalar(on ? 1 : 0.7);
    });
    var tint = (api.cust().active || {}).tint || null;                 // a customer's truck or engine wears its own colours
    D.modelParts.forEach(function (part) {
      var g = S.groups[part.id];
      g.visible = present(part, snap) && !view.hidden[part.id];
      var ghost = !!part.body && view.seeThrough;
      g.children.forEach(function (m) {
        if (m.userData.bolt || m.userData.link || m.isSprite) return;
        if (m.userData.c0 === undefined) m.userData.c0 = m.material.color.getHex();
        m.material.color.setHex(tint && tint[m.userData.c0] !== undefined && !/^r-/.test(part.id) ? tint[m.userData.c0] : m.userData.c0);
        m.material.transparent = ghost;
        m.material.opacity = ghost ? (mockBad[part.id] ? 0.4 : 0.13) : 1;
        m.material.depthWrite = !ghost;
        m.material.emissive.setHex(mockBad[part.id] ? 0x8a1410 : part.id === view.selected ? 0x3a2100 : (part.id === view.hover && !view.hoverBolt) ? 0x2a2a2a : hurt[part.id] ? 0x5a0f0a : 0x000000);
        if (ghost && hurt[part.id]) m.material.opacity = 0.4;
      });
    });
    var guides = live && snap.level !== 'master', cache = {}, specTarget = null;
    S.bolts.forEach(function (m) {
      var b = m.userData.bolt, key = b.step + '/' + b.group, g = groupOf(snap, b.step, b.group);
      if (!g || b.index >= g.qty) { m.visible = false; if (m.userData.label) m.userData.label.visible = false; return; }
      if (!cache[key]) {
        var recs = boltsOf(snap, b.step, g);
        cache[key] = { recs: recs, order: E.torqueOrder(g), next: E.nextInOrder(g, recs) };
      }
      var c = cache[key], rec = c.recs[b.index], flat = false, color;
      var active = !!view.group && view.group.step === b.step && view.group.group === b.group;
      if (!live) color = view.mode === 'after' ? COLOR.full : COLOR.found;
      else if (rec.dmg === 'snapped') { color = COLOR.bad; flat = true; }
      else if (rec.dmg) color = COLOR.bad;
      else if (rec.s === 'out') { if (rec.hand) color = COLOR.hand; else if (rec.prep) color = COLOR.prep; else { color = COLOR.hole; flat = true; } }
      else if (rec.s === 'found') color = rec.heat ? COLOR.heat : rec.oil ? COLOR.oiled : COLOR.found;
      else color = E.boltDone(g, rec) ? COLOR.full : rec.log.length ? COLOR.part : COLOR.fresh;
      var isNext = guides && active && c.next === b.index;
      m.visible = true;
      m.material.color.setHex(color);
      m.material.emissive.setHex(isNext ? 0x555555 : view.hoverBolt === b ? 0x333333 : 0x000000);
      m.userData.pulse = isNext;
      m.userData.flat = flat;
      m.scale.set(isNext ? 1.35 : 1, flat ? 0.16 : 1, isNext ? 1.35 : 1);
      if (!S.anims.some(function (a) { return a.mesh === m; })) m.position.copy(flat ? m.userData.seat : m.userData.home);
      if (c.order && !m.userData.label) {
        m.userData.label = labelSprite(c.order.indexOf(b.index) + 1);
        m.userData.label.position.copy(m.userData.labelAt);
        m.parent.add(m.userData.label);
      }
      if (m.userData.label) m.userData.label.visible = guides && active && rec.s !== 'found' && !E.boltDone(g, rec) && !rec.dmg;
      // the floating torque figure is the mentor's help: apprentice only
      if (live && !g.remove && snap.level === 'apprentice' && active && m.parent.visible && rec.s !== 'found' && !rec.dmg && !E.boltDone(g, rec) &&
          (c.next === b.index || (c.next === -1 && !specTarget))) {
        var pass = E.passCount(rec), passes = E.passesFor(g);
        specTarget = { mesh: m, text: !E.hasSpec(g) ? 'needs spec' :
          E.specFor(g, pass) + ' ' + g.torque.unit + (passes > 1 ? '  ·  pass ' + (Math.min(pass, passes - 1) + 1) + '/' + passes : '') };
      }
    });
    S.specAt = specTarget ? specTarget.mesh : null;
    S.spec.visible = !!specTarget;
    if (specTarget) drawSpec(specTarget.text);
  }

  function tick() {
    if (!running) return;
    D.modelParts.forEach(function (part) {
      var g = S.groups[part.id], t = new THREE.Vector3();
      if (sceneOf(part) === view.scene) {
        t.addScaledVector(g.userData.explode, view.explode);
        if (view.pulled[part.id] || S.off[part.id]) t.add(g.userData.pull);
      }
      g.position.lerp(t, 0.18);
    });
    var mk = view.mode === 'mock' && api ? api.state().mock : null, P = D.mockup.pivot;
    D.mockup.moves.forEach(function (id) {
      var g = S.groups[id];
      if (!mk) { g.rotation.z = 0; return; }
      var a = mk.tilt * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);   // turning about the pivot drops the rear
      g.rotation.z = a;
      g.position.set(P[0] - (P[0] * c - P[1] * s) + mk.dx, P[1] - (P[0] * s + P[1] * c) + mk.dy, 0);
    });
    var now = performance.now(), repaint = false, toolOn = false;
    if (view.run) runFrame(now);
    S.bolts.forEach(function (m) {
      if (m.userData.pulse) { var p = 1.35 + 0.18 * Math.sin(now / 160); m.scale.set(p, m.userData.flat ? 0.16 : 1, p); }
    });
    S.anims = S.anims.filter(function (a) {
      var k = Math.min(1, (now - a.t0) / a.dur), m = a.mesh;
      if (a.type === 'turn' || a.type === 'loosen' || a.type === 'hand') {
        var turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (a.type === 'loosen' ? 1 : -1) * k * 1.1);
        m.quaternion.copy(a.base).multiply(turn);
        if (a.type !== 'hand') {
          S.wrench.visible = toolOn = true;
          S.grip.color.setHex(view.tool.type === 'torque' ? 0xc0392b : 0x2a2d33);
          S.wrench.scale.set(view.tool.type === 'breaker' ? 1.5 : 1, 1, 1);
          m.getWorldPosition(S.wrench.position);
          S.wrench.position.addScaledVector(m.userData.n, 0.3);
          S.wrench.quaternion.copy(a.base).multiply(turn);
        }
      } else if (a.type === 'heat') {
        m.material.color.setHex(k < 0.4 ? 0xffd27a : COLOR.heat);
      } else if (a.type === 'oil') {
        m.material.color.setHex(k < 0.5 ? 0x9fd0ff : COLOR.oiled);
      } else {
        m.material.color.setHex(COLOR.bad);
        var home = m.userData.flat ? m.userData.seat : m.userData.home;
        m.position.copy(home);
        m.position.x += Math.sin(k * 40) * 0.22 * (1 - k);
        m.position.z += Math.cos(k * 40) * 0.22 * (1 - k);
      }
      if (k >= 1) { m.quaternion.copy(a.base); repaint = true; }
      return k < 1;
    });
    if (!toolOn) S.wrench.visible = false;
    if (repaint) paint();
    if (S.specAt) {
      // lift the label clear of the bolts, towards the top of the screen whichever way the camera faces
      S.specAt.getWorldPosition(S.spec.position);
      S.spec.position.addScaledVector(S.specAt.userData.n, 1.5).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(S.camera.quaternion), 4.6);
    }
    if (host && view.toast && now > view.toast.until) { view.toast = null; showToast(); }
    if (host && view.say && now > view.say.until) { view.say = null; showMentor(); }
    var dt = Math.min(0.1, (now - (S.last || now)) / 1000); S.last = now;
    if (view.walk) walkStep(dt); else S.controls.update();
    waltStep(dt);
    if (!view.driving) S.renderer.render(S.scene, S.camera);   // the driving scene has the screen
    window.requestAnimationFrame(tick);
  }

  function resize() {
    if (!host || !S) return;
    var wrap = host.querySelector('.v3d-canvas');
    if (!wrap) return;
    var top = wrap.getBoundingClientRect().top + window.scrollY;
    var w = Math.max(320, wrap.clientWidth), h = Math.max(420, window.innerHeight - top - 8);
    S.renderer.setSize(w, h);
    S.camera.aspect = w / h;
    S.camera.updateProjectionMatrix();
  }

  // ---------- overlays ----------
  function badge(cls, text) { return '<span class="badge ' + esc(cls) + '">' + esc(text || cls) + '</span>'; }

  function stepLine(snap, id) {
    var step = snap.byId[id];
    if (!step) return '';
    var status = snap.status[id].status;
    return '<div class="v3d-row">' + badge(status, status.replace(/-/g, ' ')) + '<span class="g">' + esc(step.title) +
      '</span><button type="button" data-v="goto" data-id="' + esc(id) + '">Open</button></div>';
  }

  function ruleLine(snap, id) {
    var r = E.evaluateRules(snap.ctx, D.rules).filter(function (x) { return x.id === id; })[0];
    if (!r) return '';
    return '<div class="v3d-row">' + badge(r.satisfied ? 'covered' : r.severity, r.satisfied ? 'covered' : r.severity === 'open' ? 'open question' : r.severity) +
      '<span class="g">' + esc(r.title) + '</span></div>';
  }

  function torqueText(g, bolts) {
    if (g.remove) return 'Take all ' + g.qty + ' out.';
    if (!E.hasSpec(g)) return badge('needs', 'needs spec') + ' Look this up before tightening.';
    if (!g.torque.stages) return '<strong>' + esc(g.torque.value + ' ' + g.torque.unit) + '</strong>';
    var done = E.groupComplete(g, bolts), pass = Math.min(E.currentPass(g, bolts), g.torque.stages.length - 1);
    return g.torque.stages.map(function (t, i) {
      var s = esc(t + ' ' + g.torque.unit);
      return (!done && i === pass) ? '<strong>' + s + '</strong>' : '<span class="sub">' + s + '</span>';
    }).join(' &rarr; ');
  }

  function groupBadge(g, bolts) {
    if (bolts.some(function (b) { return b.dmg; })) return badge('failed', 'damaged');
    if (g.remove) {
      var gone = bolts.filter(function (b) { return b.s === 'out'; }).length;
      return gone === g.qty ? badge('done', 'all out') : badge(gone ? 'in-progress' : 'locked', gone + ' / ' + g.qty + ' out');
    }
    if (E.groupComplete(g, bolts)) return badge('done', 'done');
    if (bolts.every(function (b) { return b.s === 'found'; })) return badge('locked', 'as found');
    var out = bolts.filter(function (b) { return b.s === 'out'; }).length, pr = E.groupProgress(g, bolts);
    if (!pr.n && !out) return badge('in-progress', 'snug');
    return pr.n ? badge('in-progress', pr.n + ' / ' + pr.total) : badge('ready', out + ' out');
  }

  // the manual page for the job in hand
  function groupCard(snap) {
    var step = snap.byId[view.group.step], g = groupOf(snap, view.group.step, view.group.group);
    if (!step || !g) return '';
    var bolts = boltsOf(snap, step.id, g), st = snap.status[step.id], where = hostOf(step.id, g.id);
    var sock = g.socket ? E.socketById(g.socket) : null, ordered = !!E.torqueOrder(g);
    var here = where && isOn(where.part, snap) && !view.hidden[where.part.id];
    var html = '<div class="card v3d-group"><div>' + groupBadge(g, bolts) + '</div>' +
      '<h2 class="v3d-name">' + esc(g.name) + ' <span class="sub">&times; ' + g.qty + '</span></h2>' +
      '<div class="sub">' + esc(g.size) + (sock ? ' &middot; ' + esc(sock.label) + ' socket' : '') + (g.handStart ? ' &middot; start by hand' : '') +
      (g.remove ? ' &middot; removal' : ordered ? ' &middot; tighten in order' : ' &middot; any order') + '</div>' +
      '<div class="tq">' + torqueText(g, bolts) + '</div>' +
      '<div>' + badge(g.confidence, g.confidence + ' confidence') + (g.verified ? badge('done', 'verified') : badge('unverified')) + '</div>' +
      (g.note ? '<p class="sub">' + esc(g.note) + '</p>' : '');
    if (!working()) html += '<p class="wait">Switch to Right now to work on these.</p>';
    else if (where && snap.off[where.part.id] && /-old$/.test(where.part.id)) html += '<p class="wait">The ' + esc(lower(where.part.name)) + ' is off. Fit the new one from the Damage to repair card.</p>';
    else if (where && snap.off[where.part.id]) html += '<p class="wait">The ' + esc(lower(where.part.name)) + ' is set aside.' + (snap.st.smart ? ' It refits itself when you start on a bolt.' : ' Refit it first.') + '</p>';
    else if (!here) html += '<p class="wait">' + esc(where ? where.part.name : 'This part') + ' is not here yet. It turns up when its step opens.</p>';
    if (step.id === 'x1' || api.cust().active) return html + '</div>';              // a road repair is not a step in the plan
    html += '<div class="v3d-row">' + badge(st.status, st.status.replace(/-/g, ' ')) + '<span class="g">' + esc(step.title) + '</span>' +
      '<button type="button" data-v="goto" data-id="' + esc(step.id) + '">Open</button></div>';
    if (!snap.done[step.id]) {
      var why = st.missing.length ? 'Earlier steps are not finished.' : st.failed ? 'A measurement is out of spec.' :
        !st.checksOk ? 'The step has checks still to pass.' : !st.fastenersOk && !st.canComplete ? 'More bolts to torque in this step.' : '';
      html += '<div class="actions"><button type="button" class="primary" data-v="done" data-id="' + esc(step.id) + '"' + (st.canComplete ? '' : ' disabled') + '>Mark step done</button>' +
        '<span class="why">' + esc(why) + '</span></div>';
    }
    return html + '</div>';
  }

  function whereText(part, snap) {
    if (working() && present(part, snap) && snap.off[part.id]) return 'Set aside, off the engine.';
    if (present(part, snap)) return view.hidden[part.id] ? 'Hidden. Press Show to bring it back.' : 'Fitted in this view.';
    if (view.mode === 'before') return 'Not fitted yet. This is a swap part.';
    if (view.mode === 'after') return 'Removed during the swap.';
    return 'Not here yet. It turns up when its step opens, or switch to Finished.';
  }

  function partCard(part, snap) {
    var steps = (part.steps || []).map(function (id) { return stepLine(snap, id); }).join('');
    var rules = (part.rules || []).map(function (id) { return ruleLine(snap, id); }).join('');
    var fast = '', repairs = '';
    (part.bolts || []).forEach(function (b) {
      var g = groupOf(snap, b.step, b.group);
      if (!g) return;
      var bolts = boltsOf(snap, b.step, g);
      fast += '<div class="v3d-row">' + groupBadge(g, bolts) + '<span class="g">' + esc(g.name) +
        '</span><button type="button" data-v="group" data-id="' + esc(b.step + '/' + b.group) + '">Go</button></div>';
      if (working()) bolts.forEach(function (rec, i) {
        if (!rec.dmg) return;
        var bill = E.REPAIR[rec.dmg] || { minutes: 30, cost: 10 };
        repairs += '<div class="v3d-row">' + badge('failed', rec.dmg) + '<span class="g">' + esc(g.name) + ', bolt ' + (i + 1) +
          '</span><button type="button" data-v="repair" data-id="' + esc(b.step + '/' + b.group + '/' + i) + '">Repair &middot; ' + clock(bill.minutes) + ' &middot; $' + bill.cost + '</button></div>';
      });
    });
    var wreck = '', sym = view.diag == null ? null : (snap.st.symptoms || [])[view.diag];
    if (working()) snap.damage.forEach(function (x) {
      if (x.part !== part.id) return;
      wreck += '<div class="v3d-row">' + badge(x.cosmetic ? 'warning' : 'failed', x.cosmetic ? ['', 'scuffed', 'bent', 'crushed'][x.level] : 'broken') + '<span class="g">' + esc(x.name) +
        (x.risk ? '<br><span class="sub">' + esc(x.risk) + '</span>' : '') + '</span><button type="button" data-v="fixdamage" data-id="' + esc(x.id) + '">Repair &middot; ' + clock(x.minutes) + ' &middot; $' + x.cost + '</button></div>';
    });
    var cu = api.cust().active;
    var blame = sym && !sym.solved ? '<div class="v3d-diag"><p><strong>' + (cu ? 'Is this what is wrong?' : 'Symptom:') + '</strong> ' + (cu ? 'If you think the ' + esc(lower(part.name)) + ' is behind the complaint, say so. A wrong guess costs you 10% of the bill.' : esc(sym.symptom)) + '</p><div class="actions"><button type="button" class="primary" data-v="blame">This is the cause</button>' +
      (cu ? '<button type="button" data-v="deselect">No, look elsewhere</button>' : '<button type="button" data-v="diagcancel">Stop looking</button>') + '</div></div>' : '';
    var hand = '';
    if (working() && present(part, snap)) {
      if (part.gasket) {
        var gs = snap.st.phys.gasket[part.id];
        hand += '<div class="v3d-row">' + badge(gs === 'used' ? 'failed' : gs === 'new' ? 'done' : 'info', gs === 'used' ? 'used' : gs === 'new' ? 'new' : 'undisturbed') +
          '<span class="g">' + esc(cap(part.gasket.name)) + '</span>' + (snap.off[part.id] && gs !== 'new' ?
          '<button type="button" data-v="gasket">Fit new &middot; ' + clock(part.gasket.minutes) + ' &middot; $' + part.gasket.cost + '</button>' : '') + '</div>';
      }
      var pc = E.physCtx(snap.st);
      (part.actions || []).forEach(function (a) {
        if (!E.matches(a.when, pc)) return;
        hand += '<div class="v3d-row"><span class="g">' + esc(a.label) + '</span><button type="button" data-v="action" data-id="' + esc(a.id) + '">Do it' +
          (a.cost ? ' &middot; $' + a.cost : '') + '</button></div>';
      });
    }
    var conn = '';
    if (working() && present(part, snap)) (part.links || []).forEach(function (l) {
      var on = E.linkOn(l, snap.st);
      conn += '<div class="v3d-row">' + badge(on ? 'ready' : 'locked', on ? 'connected' : 'apart') + '<span class="g">' + esc(l.name) +
        (snap.st.phys.tags[l.id] ? ' ' + badge('info', 'tagged') : l.tag && on ? ' <span class="sub">needs a tag</span>' : '') + '</span></div>';
    });
    var move;
    if (working() && bolted(part) && present(part, snap)) {
      move = snap.off[part.id] ? '<button type="button" class="primary" data-v="refit">Refit</button>' : '<button type="button" class="primary" data-v="lift">Lift off</button>';
    } else {
      move = '<button type="button" class="primary" data-v="pull">' + (view.pulled[part.id] ? 'Put back' : 'Pull out') + '</button>';
    }
    return '<div class="card"><div>' + badge('info', part.system) + '</div><h2 class="v3d-name">' + esc(part.name) + '</h2>' + blame +
      (wreck ? '<h3>Damage from driving</h3>' + wreck : '') +
      '<p>' + esc(part.about || '') + '</p><p class="sub">' + esc(whereText(part, snap)) + '</p>' +
      '<div class="actions">' + (part.fixed ? '' : move) +
      '<button type="button" data-v="hide">' + (view.hidden[part.id] ? 'Show' : 'Hide') + '</button>' +
      (part.id === 'v8' ? '<button type="button" data-v="scene" data-id="bench">Open on the bench</button>' : '') +
      '<button type="button" data-v="deselect">Close</button></div>' +
      (repairs ? '<h3>Damage</h3>' + repairs + '<p class="sub">A repair drills out or re-threads the hole and gives you a new bolt. It costs shop time and money.</p>' : '') +
      (hand ? '<h3>By hand</h3>' + hand : '') +
      (conn ? '<h3>Connections</h3>' + conn + '<p class="sub">Click the coloured balls on the model with Hand. Number tape tags a plug before it comes apart.</p>' : '') +
      (fast ? '<h3>Fasteners on this part</h3>' + fast : '') +
      (api.cust().active ? '' : (steps ? '<h3>Steps that touch it</h3>' + steps : '') + (rules ? '<h3>What the swap needs here</h3>' + rules : '')) + '</div>';
  }

  function jobsCard(snap) {
    var jobs = [], ids = D.steps.map(function (s) { return s.id; });
    D.modelParts.forEach(function (p) {
      if (sceneOf(p) !== view.scene || !E.matches(p.when, snap.ctx)) return;
      (p.bolts || []).forEach(function (b) {
        var g = groupOf(snap, b.step, b.group);
        if (g) jobs.push({ b: b, g: g, at: ids.indexOf(b.step) });
      });
    });
    jobs.sort(function (x, y) { return x.at - y.at; });
    var rows = jobs.map(function (j) {
      var active = view.group && view.group.step === j.b.step && view.group.group === j.b.group;
      return '<div class="v3d-row' + (active ? ' active' : '') + '">' + groupBadge(j.g, boltsOf(snap, j.b.step, j.g)) +
        '<span class="g">' + esc(j.g.name) + '</span><button type="button" data-v="group" data-id="' + esc(j.b.step + '/' + j.b.group) + '">Go</button></div>';
    }).join('');
    if (api.cust().active) return '';                                              // a customer's truck: the swap's fastener list is not the job
    return '<div class="card"><h2 class="v3d-name">Fasteners</h2><p class="sub">Go turns the camera to face them. Then it is you, the tool tray and the bolts.</p>' + rows + '</div>';
  }

  // The two ways to put damage right: pay to have it done, or open the job and do it with the bolts.
  function jobHtml(snap, x) {
    var job = (D.drive.damage[x.id] || {}).job, v = job && working() ? E.jobView(D, snap.st, job) : null;
    if (!working()) return '';
    var pay = '<button type="button" data-v="fixdamage" data-id="' + esc(x.id) + '">Pay to have it done &middot; ' + clock(x.minutes) + ' &middot; $' + x.cost + '</button>';
    if (!v) return '<div class="actions v3d-jobacts">' + pay + '</div>';
    if (!v.stage) return '<div class="actions v3d-jobacts"><button type="button" class="primary" data-v="jobopen" data-id="' + esc(job) + '">Fix it yourself &middot; $' + v.part + ' part</button>' + pay + '</div>';
    var first = jobFirst[job] !== x.id && jobFirst[job] ? false : (jobFirst[job] = x.id, true);
    if (!first) return '<p class="sub v3d-jobacts">Fixed by the same job.</p>';
    return '<div class="v3d-job2"><p class="sub">' + (v.stage === 'strip' ? 'Step 1 of 2. Take the damaged ' + esc(v.name) + ' off: every fastener out.' : 'Step 2 of 2. The new ' + esc(v.name) + ' is on. Start each fastener by hand, run it in, then torque it.') + '</p>' +
      v.groups.map(function (g) {
        var b = v.stage === 'strip' ? badge(g.out === g.qty ? 'done' : 'ready', g.out + ' / ' + g.qty + ' out') : badge(g.ok ? 'done' : 'ready', g.ok ? 'torqued' : g.faults.length ? 'to do' : 'to fit');
        return '<div class="v3d-row">' + b + '<span class="g">' + esc(g.name) + (g.faults.length ? '<br><span class="sub">' + esc(g.faults.join(', ')) + '</span>' : '') + '</span><button type="button" data-v="group" data-id="x1/' + esc(g.id) + '">Go</button></div>';
      }).join('') +
      (v.stage === 'strip' ? '<div class="actions"><button type="button" class="primary" data-v="jobfit" data-id="' + esc(job) + '"' + (v.canFit ? '' : ' disabled') + '>Fit the new ' + esc(v.name) + ' &middot; $' + v.part + '</button></div>' : '') + '</div>';
  }
  var jobFirst = {};
  // Customer work: Walt's offer, or the job in the bay and what it is worth to you so far.
  function custPaid(x) {
    var sh = x.share, line = x.who + ' paid $' + x.bill + '. Your cut is ' + sh.pct + '%: $' + x.pay + '.';
    say(sh.pct >= 100 ? 'Found it yourself, fixed it yourself, torqued it. That is the whole trade. $' + x.pay + ', and you earned every dollar.'
      : x.byWalt && sh.diag ? 'You found it. Next time put your own hands on it and the rest of the money is yours too. $' + x.pay + '.'
      : x.byWalt ? 'I did the thinking and the wrenching. $' + x.pay + ' for watching. Watch closer next time.'
      : sh.told ? 'Good hands. Now work on the head: I had to tell you where to look. $' + x.pay + '.'
      : sh.wrong ? 'Fixed right. But ' + sh.wrong + ' wrong ' + (sh.wrong === 1 ? 'guess' : 'guesses') + ' is the customer paying for you to learn. $' + x.pay + '.' : '$' + x.pay + '. Good work.');
    return line;
  }
  function custStrip(a) {
    return '<div class="card v3d-cust"><p class="sub">' + esc(a.who) + '&rsquo;s ' + (a.bench ? 'engine' : TRUCK) + '</p><p>&ldquo;' + esc(a.says) + '&rdquo;</p>' +
      '<p class="sub">' + (a.share.found ? 'Cause found. The repair is on the job card.' : 'You are looking for the cause. Click parts on the ' + (a.bench ? 'engine' : TRUCK) + ' to look them over; press This is the cause on the one you blame.') + '</p>' +
      '<div class="actions"><button type="button" data-v="deselect">Back to the job card</button></div></div>';
  }
  function custHtml() {
    var c = api.cust(), a = c.active;
    if (!working()) return '';
    if (a && view.scene !== (a.bench ? 'bench' : 'vehicle')) return '<div class="card v3d-cust"><p>' + esc(a.who) + '&rsquo;s ' + (a.bench ? 'engine is on the bench' : TRUCK + ' is in the bay') + '.</p><div class="actions"><button type="button" class="primary" data-v="scene" data-id="' + (a.bench ? 'bench' : 'vehicle') + '">Go to it</button></div></div>';
    if (!a && view.scene !== 'vehicle') return '';
    if (a) {
      var sh = a.share, fixRow = !a.bench || !sh.found ? '' : '<div class="v3d-row">' + badge(a.joint.left ? 'ready' : 'done', (a.joint.qty - a.joint.left) + ' / ' + a.joint.qty) + '<span class="g"><b>' + esc(a.cause) + '.</b><br>' + esc(a.how) + '</span><button type="button" class="primary" data-v="group" data-id="' + esc(a.bench) + '">Go</button></div>' +
        '<div class="actions"><button type="button" data-v="custwalt">Have Walt do it (no repair share)</button></div>';
      return '<div class="card v3d-cust"><h2 class="v3d-name">' + esc(a.who) + '&rsquo;s ' + (a.bench ? 'engine is on the bench' : TRUCK + ' is in the bay') + '</h2><p>&ldquo;' + esc(a.says) + '&rdquo;</p>' +
        '<p class="sub">' + (a.bench ? 'A 5.3 on the stand, like yours.' : 'Same chassis as yours.') + ' The bill is $' + a.bill + '. Your cut so far:</p>' +
        '<div class="v3d-row">' + badge('done', '10%') + '<span class="g">For taking it on</span></div>' +
        '<div class="v3d-row">' + badge(sh.found ? (sh.told ? 'locked' : 'done') : 'ready', (sh.found ? '' : 'up to ') + sh.diag + '%') + '<span class="g">Finding the cause' + (sh.told ? ': Walt told you' : sh.wrong ? ': ' + sh.wrong + ' wrong ' + (sh.wrong === 1 ? 'guess' : 'guesses') : sh.found ? ': found it yourself' : '') + '</span></div>' +
        '<div class="v3d-row">' + badge('ready', 'up to 50%') + '<span class="g">Doing the repair yourself, by the book. Nothing if Walt does it.</span></div>' +
        fixRow + '<div class="actions"><button type="button" data-v="custback">Give it back to Walt (no pay)</button></div></div>';
    }
    var head = '<div class="card v3d-cust"><h2 class="v3d-name">Customer work</h2><p class="sub">' + ['', 'Walt hands you the simple ones for now.', 'Walt gives you most of what comes in.', 'Walt gives you anything that comes through the door.'][c.tier] +
      (c.next > 0 ? ' ' + c.next + ' more ' + (c.next === 1 ? 'job' : 'jobs') + ' and he trusts you with harder ones.' : '') + (c.done ? ' Jobs done: ' + c.done + ', $' + c.earned + ' earned.' : '') + '</p>';
    if (!c.offers.length) return head + '<p>Nobody is waiting. Somebody will be in once you have been out for a drive, or put twenty minutes into your own ' + esc(CAR.noun) + '.</p></div>';
    return head + c.offers.map(function (o, i) {
      return '<div class="v3d-offer"><p><b>' + esc(o.who) + '</b> left ' + (o.bench ? 'an engine on the stand.' : 'a ' + TRUCK + '.') + ' The bill will be $' + o.bill + '.</p><p>&ldquo;' + esc(o.says) + '&rdquo;</p>' +
        '<div class="actions"><button type="button" class="primary" data-v="custtake" data-id="' + i + '">Take the job</button></div></div>';
    }).join('') + '<p class="sub">You get 10% for taking it on, up to 40% more for finding the cause yourself (10 less for every wrong guess, nothing if you ask), and 50% more for doing the repair yourself.</p></div>';
  }
  // Upgrades bought at the parts counter: waiting to be fitted, being fitted, or on.
  function upgradesHtml(snap) {
    var ups = snap.st.upgrades || {}, ids = Object.keys(D.drive.upgrades).filter(function (id) { return ups[id]; });
    if (!ids.length || !working()) return '';
    return '<div class="card"><h2 class="v3d-name">Upgrades</h2><p class="sub">Bought at the parts counter in town. They do nothing in the box.</p>' + ids.map(function (id) {
      var u = D.drive.upgrades[id], v = E.jobView(D, snap.st, 'up-' + id), on = ups[id] === 'fitted';
      var row = '<div class="v3d-row">' + badge(on ? 'done' : v.stage ? 'ready' : 'locked', on ? 'fitted' : v.stage ? 'fitting' : 'in the box') + '<span class="g">' + esc(u.name) + '<br><span class="sub">' + esc(u.about) + '</span></span>' +
        (on || v.stage ? '' : '<button type="button" class="primary" data-v="jobopen" data-id="up-' + esc(id) + '">Fit it</button>') + '</div>';
      if (!v.stage) return row;
      return row + '<div class="v3d-job2">' + v.groups.map(function (g) {
        return '<div class="v3d-row">' + badge(g.ok ? 'done' : 'ready', g.ok ? 'torqued' : g.faults.length ? 'to do' : 'to fit') + '<span class="g">' + esc(g.name) + ' &times; ' + g.qty + (g.faults.length ? '<br><span class="sub">' + esc(g.faults.join(', ')) + '</span>' : '') +
          '</span><button type="button" data-v="group" data-id="x1/' + esc(g.id) + '">Go</button></div>';
      }).join('') + '</div>';
    }).join('') + '</div>';
  }

  // What the last drive left behind: damage to repair, and (with a silent mentor) symptoms to trace back to a part.
  function aftermathHtml(snap) {
    var html = '', syms = snap.st.symptoms || [], names = {};
    jobFirst = {};
    D.modelParts.forEach(function (p) { names[p.id] = p.name; });
    if (syms.length) {
      html += '<div class="card"><h2 class="v3d-name">' + (api.cust().active ? 'Find the cause' : 'From the last drive') + '</h2><p class="sub">' + (api.cust().active ? 'That is all the customer could tell you. Click the part you think is behind it, then press This is the cause. Every wrong guess takes 10% of the bill off your cut.</p>' : 'This is what you noticed. Nobody told you why. Pick one, click the part on the Jeep you think is behind it, then press This is the cause. A wrong guess is fifteen minutes spent on a part that is fine.</p>') +
        syms.map(function (s, i) {
          if (s.solved) return '<div class="v3d-row">' + badge(s.told ? 'locked' : 'done', s.told ? 'told' : 'found') + '<span class="g">' + esc(s.symptom) + '<br><span class="sub">' + esc(names[s.part] || '') + ': ' + esc(s.cause) + '</span></span></div>';
          if (api.cust().active) return '<div class="actions"><button type="button" data-v="asksym" data-id="' + i + '">Ask ' + esc((D.mentor || {}).name || 'him') + ' what it is (lose the 40%)</button></div>';
          return '<div class="v3d-row v3d-sym' + (view.diag === i ? ' active' : '') + '">' + badge('warning', view.diag === i ? 'looking' : 'open') + '<span class="g">' + esc(s.symptom) + '</span>' +
            '<span class="v3d-symacts"><button type="button" data-v="diag" data-id="' + i + '">Find it</button><button type="button" data-v="asksym" data-id="' + i + '">Ask ' + esc((D.mentor || {}).name || 'him') + '</button></span></div>';
        }).join('') + '</div>';
    }
    if (snap.damage.length) {
      html += '<div class="card"><h2 class="v3d-name">Damage to repair</h2><p class="sub">It stays on the ' + esc(CAR.noun) + ', and does its harm on every drive, until it is fixed. Damaged parts glow red.</p>' + snap.damage.map(function (x) {
        return '<div class="v3d-row">' + badge(x.cosmetic ? 'warning' : 'failed', x.cosmetic ? ['', 'scuffed', 'bent', 'crushed'][x.level] : 'broken') + '<span class="g">' + esc(x.name) + '<br><span class="sub">' + esc(names[x.part] || '') + '</span></span>' +
          '<button type="button" data-v="select" data-id="' + esc(x.part) + '">Go</button></div>' + jobHtml(snap, x);
      }).join('') + '</div>';
    }
    return html;
  }
  function panelHtml(snap) {
    if (view.mode === 'mock') return mockCard(snap);
    var html = '', part = view.selected ? partById(view.selected) : null, inJob = Object.keys(snap.st.jobs || {}).length > 0, cu = api.cust().active;
    var cuScene = cu ? (cu.bench ? 'bench' : 'vehicle') : '';
    if (cu && !cu.share.found && view.scene === cuScene && working()) view.diag = 0;        // with a customer's job in the shop you are always looking for the cause, until it is found
    if (cu && view.scene !== cuScene && !part) html += custHtml();                          // wrong room: point the way
    if (cu && part && view.scene === cuScene && (cu.bench || !inJob)) html += custStrip(cu);   // a part is open: keep the job in sight, and a way back to it
    if (cu && cu.bench && view.scene === 'bench' && working() && !part) html += custHtml() + aftermathHtml(snap);
    if (view.scene === 'vehicle' && working() && part && inJob) html += (api.cust().active ? custHtml() : '') + aftermathHtml(snap) + upgradesHtml(snap);       // a repair in hand stays in view while you are on its bolts
    if (part) html += partCard(part, snap);
    if (benchEmpty(snap) && !part) html += '<div class="card"><p><strong>The stand is empty.</strong> ' + esc(D.benchEmpty || '') + '</p><div class="actions"><button type="button" class="primary" data-v="scene" data-id="vehicle">Back to the car</button></div></div>';
    if (view.scene === 'vehicle' && !part && !api.cust().active) {
      html += '<div class="card"><p><strong>Two places to turn wrenches.</strong> ' + esc(CAR.twoPlaces || 'The engine is built on the bench. The skid plate, mounts, transmission, transfer case and driveshaft are bolted up here on the Jeep.') + '</p><div class="actions"><button type="button" class="primary" data-v="scene" data-id="bench">Go to the engine on the bench</button></div></div>';
    }
    if (view.scene === 'vehicle' && working() && !part) html += (api.cust().active ? custHtml() : '') + aftermathHtml(snap) + upgradesHtml(snap) + (api.cust().active ? '' : custHtml());
    html += jobsCard(snap);
    var systems = [], list = D.modelParts.filter(function (p) { return sceneOf(p) === view.scene && E.matches(p.when, snap.ctx); });
    list.forEach(function (p) { if (systems.indexOf(p.system) === -1) systems.push(p.system); });
    html += '<div class="card v3d-list">';
    systems.forEach(function (sys) {
      html += '<h3>' + esc(sys) + '</h3>';
      list.filter(function (p) { return p.system === sys; }).forEach(function (p) {
        var away = !present(p, snap) || view.hidden[p.id];
        html += '<button type="button" class="' + (p.id === view.selected ? 'on ' : '') + (away ? 'absent' : '') + '" data-v="select" data-id="' + esc(p.id) + '">' + esc(p.name) +
          (working() && snap.off[p.id] ? ' (set aside)' : view.pulled[p.id] ? ' (pulled)' : '') + (view.hidden[p.id] ? ' (hidden)' : '') + '</button>';
      });
    });
    return html + '</div>';
  }

  function seg(attr, items, current) {
    return '<div class="seg">' + items.map(function (m) {
      return '<button type="button" data-v="' + attr + '" data-id="' + m[0] + '" class="' + (current === m[0] ? 'on' : '') + '" aria-pressed="' + (current === m[0]) + '">' + esc(m[1]) + '</button>';
    }).join('') + '</div>';
  }

  function toolbarHtml(snap) {
    var html = seg('walk', [['orbit', 'Overview'], ['foot', 'On foot']], view.walk ? 'foot' : 'orbit') + seg('scene', [['vehicle', SCENES.vehicle.label], ['bench', SCENES.bench.label]], view.scene) + seg('mode', MODES.filter(function (m) { return m[0] !== 'mock' || view.scene === 'vehicle'; }), view.mode);
    var more = '';
    if (working()) html += (view.scene === 'bench' ? '<button type="button" class="primary" data-v="fire"' + (view.run ? ' disabled' : '') + '>Fire it up</button>' : '<button type="button" class="primary" data-v="drive">Go driving</button>');
    html += '<button type="button" data-v="opts" aria-expanded="' + !!view.opts + '">' + (view.opts ? 'Fewer options' : 'Options') + '</button>' +
      '<button type="button" data-v="side" aria-expanded="' + !view.sideHide + '">' + (view.sideHide ? 'Show list' : 'Hide list') + '</button>';
    if (working()) html += '<span class="v3d-hud">Shop time <strong>' + clock(snap.st.clock || 0) + '</strong> &middot; Spent <strong>$' + (snap.st.spent || 0) + '</strong> &middot; Score <strong>' + E.score(snap.ctx, D, snap.st).total + '</strong></span>';
    if (!view.opts) return html;
    if (view.scene === 'vehicle') html += '<label><input type="checkbox" data-v="ghost"' + (view.seeThrough ? ' checked' : '') + '> See-through body</label>';
    html += '<label>Explode <input type="range" min="0" max="1" step="0.01" value="' + view.explode + '" data-v="explode"></label>' +
      '<button type="button" data-v="reset">Reset view</button>';
    if (RADIO) {
      var rs = RADIO.state();
      html += '<label>Radio <select data-v="radio"><option value="">Off</option>' + RADIO.stations.map(function (s) {
        return '<option value="' + s.id + '"' + (rs.shop === s.id ? ' selected' : '') + '>' + esc(s.dial + ' ' + s.name) + '</option>';
      }).join('') + '</select><button type="button" class="mini" data-v="radioprev" aria-label="Previous station">&#9664;</button><button type="button" class="mini" data-v="radionext" aria-label="Next station">&#9654;</button><input type="range" min="0" max="1" step="0.05" value="' + rs.volume + '" data-v="volume" aria-label="Radio volume" style="width:70px"></label>';
    }
    if (working()) {
      html += '<label>Mentor <select data-v="level">' + LEVELS.map(function (l) {
        return '<option value="' + l[0] + '"' + (snap.level === l[0] ? ' selected' : '') + '>' + esc(l[1]) + '</option>';
      }).join('') + '</select></label>' +
        '<label title="Parts lift off by themselves when their last fastener is out, and refit themselves when you start bolting them down."><input type="checkbox" data-v="smart"' + (snap.st.smart ? ' checked' : '') + '> Smart parts</label>' +
        '<label><input type="checkbox" data-v="sound"' + (view.sound ? ' checked' : '') + '> Sound</label>';
    }
    return html;
  }

  // the tool tray along the bottom of the scene
  function trayHtml() {
    if (!working()) return '';
    var t = view.tool, html = seg('tool', TOOLS, t.type);
    if (t.type === 'ratchet' || t.type === 'torque' || t.type === 'breaker') {
      html += seg('socket', E.SOCKETS.map(function (s) { return [s.id, s.label]; }), t.socket) +
        '<label><input type="checkbox" data-v="ext"' + (t.ext ? ' checked' : '') + '> Extension</label>';
    }
    if (t.type === 'torque') {
      html += '<label>Set to <input type="number" min="0" step="1" value="' + esc(t.setting) + '" data-v="setting" aria-label="Torque wrench setting"></label>' +
        seg('unit', [['in-lb', 'in-lb'], ['lb-ft', 'lb-ft']], t.unit);
    }
    if (t.type === 'oil') html += '<button type="button" data-v="wait">Wait 15 minutes</button>';
    var hint = { hand: 'Click a loose bolt to start its threads by hand.', ratchet: 'Click a tight bolt to take it out, or a loose one to run it in snug.',
      breaker: 'For cracking loose what the ratchet cannot move. Not for tightening.',
      torque: 'Click a bolt to pull it to the setting.', oil: 'Click a bolt to soak it. The oil needs fifteen minutes to work.',
      heat: 'Click a rusted bolt to heat it until it lets go. Only where nothing nearby can burn.', locker: 'Click a bolt that is out to coat its threads.', tag: 'Click a plug to tag both halves before it comes apart.' }[t.type];
    if (t.type === 'hand') hint += ' Click a coloured ball to connect or disconnect it.';
    return html + '<span class="hint">' + hint + '</span>';
  }

  // Before the keys change hands: what you never checked, and what the mentor can see is wrong.
  // The mentor rules are the garage's: one who stops mistakes keeps the keys, one who stays silent has to be asked.
  function predriveHtml() {
    var p = view.predrive, L = (D.drive || {}).lines || {}, name = esc((D.mentor || {}).name || 'Mentor'), quiet = p.silent && !view.askWalt;
    var SEV = { stop: ['blocker', 'will not go'], danger: ['error', 'will break'], risk: ['warning', 'will run badly'] };
    function go(step) { return step ? '<button type="button" data-v="goto" data-id="' + esc(step) + '">Go</button>' : ''; }
    var html = '<div class="card v3d-report v3d-predrive"><h2 class="v3d-name">Before you take it out</h2>';
    if (p.unsure.length) {
      html += '<h3>You never checked these (' + p.unsure.length + ')</h3><p class="sub">Nobody knows how they will go. Each one is a gamble.</p>' + p.unsure.map(function (u) {
        return '<div class="v3d-row"><span class="g">' + esc(u.label) + '<br><span class="sub">' + (quiet ? esc(u.stepTitle) : esc(u.risk)) + '</span></span>' + go(u.step) + '</div>';
      }).join('');
    }
    if (quiet) html += '<h3>' + name + '</h3><p>He looks at the ' + esc(CAR.noun) + ', looks at you, and says nothing.</p>';
    else if (p.items.length) {
      html += '<h3>' + name + ': what is missing, and what it will do (' + p.items.length + ')</h3>' + p.items.map(function (i) {
        return '<div class="v3d-row"><span class="g"><span class="badge ' + SEV[i.sev][0] + '">' + SEV[i.sev][1] + '</span>' + esc(i.missing) + '<br><span class="sub">' + esc(i.risk) + '</span></span>' + go(i.step) + '</div>';
      }).join('');
    }
    var last = quiet ? '' : p.blocked ? L.blocked : p.items.length ? L.warned : p.unsure.length ? L.unsure : L.clean;
    if (last) html += '<p><strong>' + name + '</strong> ' + esc(last) + '</p>';
    return html + '<div class="actions">' + (quiet ? '<button type="button" data-v="driveask">Ask ' + name + '</button>' : '') +
      (p.blocked ? '' : '<button type="button" class="primary" data-v="drivego">' + (!quiet && (p.items.length || p.unsure.length) ? 'Drive it anyway' : 'Drive it') + '</button>') +
      (p.blocked ? '' : '<button type="button" data-v="drivefree">Just go for a drive</button>') +
      '<button type="button" data-v="driveback">Back to the garage</button></div>' +
      '<p class="sub">The test is the loop and back. Just driving has no test: there is a parts counter in town and two junkyards out there.</p></div>';
  }
  function startDrive(snap, free) {
    var el = host.querySelector('.v3d-drive');
    if (!window.ShadetreeDrive || !el) return;
    var plan = E.driveCheck(snap.ctx, D, snap.st, Math.random);
    if (plan.blocked) return;
    view.predrive = null; view.driving = true; view.say = null;
    el.classList.add('on');
    var after = { settled: 0 };
    window.ShadetreeDrive.start(el, { plan: plan, ctx: snap.ctx, sound: view.sound, damage: snap.st.damage || {},
      radio: !plan.items.some(function (i) { return i.id === 'battery'; }),   // the set in the dash needs the battery
      upgrades: (function () { var u = {}, s = snap.st.upgrades || {}; Object.keys(s).forEach(function (k) { if (s[k] === 'fitted') u[k] = true; }); return u; })(),
      lights: !plan.items.some(function (i) { return ['battery', 'grounds', 'gnd-old', 'paint', 'feeds'].indexOf(i.id) !== -1; }),   // headlights need power and a ground
      free: !!free, world: api.world,
      partFor: function (name) { return E.damagePart(name, plan.cfg, snap.ctx); },
      onDone: function (res) { after = api.driveDone(res, plan.silent) || after; after.res = res; },
      onReveal: function () { api.revealSymptoms(); },
      onClose: function () {
        view.driving = false; view.diag = null; view.selected = null; el.classList.remove('on');
        if (!host) return;
        if (after.settled) say((D.drive.lines || {}).settled); else if (after.res) say(waltReturn(after.res));
        refresh(); api.refreshTabs();
      } });
  }

  function reportHtml(snap) {
    if (view.predrive) return predriveHtml();
    var r = view.report;
    if (!r) return '';
    var html = '<div class="card v3d-report">', hide = snap.level === 'master' && !view.showCauses;
    if (r.symptoms.length) {
      html += '<h2 class="v3d-name">' + (r.blockers.length ? 'If you ran it with the work done so far' : 'It runs, but&hellip;') + '</h2>' + r.symptoms.map(function (s) {
        return '<div class="v3d-row"><span class="g">' + esc(s.text) + (hide ? '' : '<br><span class="sub">' + esc(s.where) + ': ' + esc(s.causes.join(', ')) + '</span>') + '</span></div>';
      }).join('');
      if (hide) html += '<p class="sub">Work out the causes yourself, or ask.</p><div class="actions"><button type="button" data-v="causes">Tell me why</button></div>';
    } else if (r.blockers.length) {
      html += '<h2 class="v3d-name">Nothing wrong so far</h2><p>Everything you have bolted down would hold.</p>';
    } else {
      html += '<h2 class="v3d-name">Clean build</h2><p>It fires, settles to a smooth idle and stays dry underneath.</p>';
    }
    if (r.blockers.length) {
      html += '<h3>Still to do before it can really run</h3>' + r.blockers.map(function (x) { return '<div class="v3d-row"><span class="g">' + esc(x) + '</span></div>'; }).join('');
    }
    html += '<p class="sub">Shop time so far ' + clock(snap.st.clock || 0) + ' &middot; spent $' + (snap.st.spent || 0) + ' &middot; ' + (snap.st.repairs || 0) + ' repair' + (snap.st.repairs === 1 ? '' : 's') + '</p>';
    return html + '<div class="actions"><button type="button" class="primary" data-v="closereport">Back to the bench</button></div></div>';
  }

  function showMentor() {
    var el = host && host.querySelector('.v3d-mentor');
    if (!el) return;
    el.innerHTML = view.say ? '<div class="card"><strong>' + esc((D.mentor || {}).name || 'Mentor') + '</strong> ' + esc(view.say.text) + '</div>' : '';
  }

  // ---------- first start: the engine runs in the scene, with gauges, sound and whatever leaks ----------
  function symptomAt(s) {
    var v = new THREE.Vector3(), pts = s.group ? S.bolts.filter(function (m) { return m.userData.id === s.part && m.userData.bolt.step + '/' + m.userData.bolt.group === s.group; }) : [];
    if (pts.length) { pts.forEach(function (m) { v.add(m.userData.home); }); return v.multiplyScalar(1 / pts.length); }
    var box = new THREE.Box3().setFromObject(S.groups[s.part]);
    box.getCenter(v);
    v.y = box.min.y;
    if (s.part === 'e-block') v.x = box.min.x;
    return v;
  }
  function startSound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !view.sound) return null;
      var ac = new AC(), out = ac.createGain(), lp = ac.createBiquadFilter(), o1 = ac.createOscillator(), o2 = ac.createOscillator(), g2 = ac.createGain();
      out.gain.value = 0; out.connect(ac.destination);
      lp.type = 'lowpass'; lp.frequency.value = 240; lp.connect(out);
      o1.type = 'sawtooth'; o2.type = 'square'; g2.gain.value = 0.45;
      o1.connect(lp); o2.connect(g2); g2.connect(lp);
      o1.start(); o2.start();
      return { ac: ac, out: out, o1: o1, o2: o2 };
    } catch (err) { return null; }
  }
  function startRun(snap) {
    if (api.cust().active && !api.cust().active.share.found) { toast('It ran when it came in, and you have the complaint. Find the cause first.', 'bad'); return; }
    var r = E.testRun(snap.ctx, D, snap.st);
    api.set('tested', true);
    if (!r.complete) { view.report = r; view.showCauses = false; return; }   // not a whole engine yet: say what the work so far would do
    var kinds = {}, drips = [], LIQ = { oil: 0x5a3a12, coolant: 0x48d06a, exhaust: 0xa0a0a0 };
    r.symptoms.forEach(function (s) {
      kinds[s.kind] = true;
      if (!LIQ[s.kind]) return;
      var at = symptomAt(s);
      for (var i = 0; i < 3; i++) {
        var mesh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), new THREE.MeshBasicMaterial({ color: LIQ[s.kind], transparent: true, opacity: 0.9 }));
        mesh.visible = false;
        S.scene.add(mesh);
        drips.push({ mesh: mesh, kind: s.kind, at: at, phase: i / 3, fall: Math.max(2, at.y - 0.4), dir: new THREE.Vector3(0, 0.6, at.z < 0 ? -1 : 1) });
      }
    });
    view.selected = null; view.group = null; view.report = null; view.say = null;
    view.run = { t0: performance.now(), report: r, kinds: kinds, drips: drips, snd: startSound(), amp: 0 };
  }
  function endRun() {
    var R = view.run;
    if (!R) return;
    R.drips.forEach(function (d) { S.scene.remove(d.mesh); d.mesh.geometry.dispose(); d.mesh.material.dispose(); });
    if (R.snd) { try { R.snd.o1.stop(); R.snd.o2.stop(); R.snd.ac.close(); } catch (err) { /* already closed */ } }
    view.run = null;
    view.report = R.report; view.showCauses = false;
    var m = D.mentor || {};
    say(R.report.symptoms.length ? m.rough : m.clean);
    if (host) refresh();
  }
  function runFrame(now) {
    var R = view.run, t = (now - R.t0) / 1000, k = R.kinds, rough = !!(k.air || k.misfire), running = t > 1.4, rpm, status;
    if (!running) { rpm = 190 + 30 * Math.sin(now / 45); status = 'Cranking…'; }
    else if (t < 2.6) { rpm = 300 + (t - 1.4) / 1.2 * 1200; status = 'It fires.'; }
    else {
      var idle = 660 + (rough ? 170 * Math.sin(now / 240) + 60 * Math.sin(now / 67) : 8 * Math.sin(now / 300));
      rpm = t < 5 ? 1500 - (1500 - idle) * Math.min(1, (t - 2.6) / 1.6) : idle;
      status = t < 5 ? 'Settling to idle. Watch the oil pressure.' : 'Warming up, fast-forward.';
    }
    var oil = running ? Math.min(42, (t - 1.4) * 30) : Math.min(6, t * 4);
    var temp = 70 + Math.max(0, Math.min(1, (t - 3) / 6.5)) * ((k.coolant ? 246 : 195) - 70);
    R.amp = !running ? 0.03 : k.mech ? 0.24 : rough ? 0.14 : 0.045;
    // the engine shakes on its cradle
    D.modelParts.forEach(function (p) {
      if (sceneOf(p) !== 'bench' || p.id === 'e-cradle' || S.off[p.id] || view.scene !== 'bench') return;
      S.groups[p.id].position.y += Math.sin(now * 0.11) * R.amp;
      S.groups[p.id].position.z += Math.cos(now * 0.07) * R.amp * 0.6;
    });
    R.drips.forEach(function (d) {
      var ph = ((now / 1000) * (d.kind === 'exhaust' ? 2.2 : 0.9) + d.phase) % 1;
      d.mesh.visible = running && view.scene === 'bench';
      if (d.kind === 'exhaust') {
        var sc = 0.5 + ph * 2.4;
        d.mesh.scale.set(sc, sc, sc);
        d.mesh.material.opacity = 0.5 * (1 - ph);
        d.mesh.position.copy(d.at).addScaledVector(d.dir, ph * 3.5);
      } else d.mesh.position.set(d.at.x, d.at.y - ph * ph * d.fall, d.at.z);
    });
    if (R.snd) {
      var f = rpm / 60 * 4, at = R.snd.ac.currentTime;
      R.snd.o1.frequency.setTargetAtTime(f, at, 0.03);
      R.snd.o2.frequency.setTargetAtTime(f / 2, at, 0.03);
      R.snd.out.gain.setTargetAtTime(running ? 0.12 * (rough ? 0.7 + 0.3 * Math.sin(now / 90) : 1) : 0.05 * (0.6 + 0.4 * Math.sin(now / 45)), at, 0.03);
    }
    if (host) {
      var put = function (key, value, cls) { var el = host.querySelector('[data-g=' + key + ']'); if (el) { el.textContent = value; if (cls != null) el.className = cls; } };
      put('rpm', Math.round(rpm / 10) * 10);
      put('oil', Math.round(oil));
      put('temp', Math.round(temp), temp > 230 ? 'v hot' : 'v');
      put('lamp', 'CHECK ENGINE', 'lamp' + (running && t > 3 && (k.sensor || k.misfire || k.air) ? ' on' : ''));
      put('status', status);
    }
    if (t > 10) endRun();
  }
  function runHtml() {
    if (!view.run) return '';
    return '<div class="card v3d-gauges"><div class="g3"><div><span class="k">RPM</span><span class="v" data-g="rpm">0</span></div>' +
      '<div><span class="k">Oil psi</span><span class="v" data-g="oil">0</span></div><div><span class="k">Coolant &deg;F</span><span class="v" data-g="temp">70</span></div>' +
      '<div class="lamp" data-g="lamp">CHECK ENGINE</div></div><p data-g="status" role="status"></p>' +
      '<div class="actions"><button type="button" data-v="stoprun">Shut it off</button></div></div>';
  }

  function showToast() {
    var el = host && host.querySelector('.v3d-toast');
    if (!el) return;
    el.textContent = view.toast ? view.toast.text : '';
    el.className = 'v3d-toast' + (view.toast ? ' on ' + view.toast.kind : '');
  }

  function refresh() {
    showRadio(); showBench();
    if (!host) return;
    var snap = snapshot();
    host.querySelector('.v3d-tools').innerHTML = toolbarHtml(snap);
    host.querySelector('.v3d').classList.toggle('noside', !!view.sideHide);
    host.querySelector('.v3d-panel').innerHTML = panelHtml(snap);
    host.querySelector('.v3d-job').innerHTML = view.group ? groupCard(snap) : '';
    host.querySelector('.v3d-tray').innerHTML = trayHtml();
    host.querySelector('.v3d-reportwrap').innerHTML = reportHtml(snap);
    host.querySelector('.v3d-run').innerHTML = runHtml();
    showToast();
    showMentor();
    paint();
  }

  function onClick(e) {
    var el = e.target.closest('[data-v]');
    if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
    var act = el.getAttribute('data-v'), id = el.getAttribute('data-id'), snap = snapshot();
    var part = view.selected ? partById(view.selected) : null;
    if (act === 'mode') {
      view.mode = id; view.group = null;
      if (id === 'mock') {
        view.selected = null;
        S.camera.position.set(14, 74, -128); S.controls.target.set(38, 28, 0); S.controls.update();
        var d1 = snap.byId.d1;
        if (d1 && d1.tips) sayOnce('mock', d1.tips[1] || d1.tips[0]);
      }
    }
    else if (act === 'nudge') { var nd = id.split('/'); nudge(nd[0], Number(nd[1])); }
    else if (act === 'tack') tack(true);
    else if (act === 'untack') tack(false);
    else if (act === 'scene') setScene(id);
    else if (act === 'walk') { setWalk(id === 'foot'); var tipEl = host.querySelector('.v3d-note'); if (tipEl) tipEl.textContent = view.walk ? NOTE_FOOT : NOTE; }
    else if (act === 'select') { view.selected = id; view.group = null; }
    else if (act === 'deselect') { view.selected = null; view.group = null; }
    else if (act === 'group') { var a = id.split('/'); focusGroup(a[0], a[1]); }
    else if (act === 'pull' && part) view.pulled[part.id] = !view.pulled[part.id];
    else if (act === 'hide' && part) view.hidden[part.id] = !view.hidden[part.id];
    else if (act === 'lift' && part) { if (liftOff(part, snap, false)) toast('The ' + lower(part.name) + ' is off and set aside.', 'ok'); api.refreshTabs(); }
    else if (act === 'refit' && part) { if (refit(part, snap)) toast('The ' + lower(part.name) + ' is back in place. Bolt it down.', 'ok'); }
    else if (act === 'repair') {
      var r = id.split('/'), bill = api.repair(r[0], r[1], Number(r[2]));
      if (bill) { toast(bill.how + '. ' + clock(bill.minutes) + ' and $' + bill.cost + '. New bolt ready to go in.', 'ok'); sayOnce('repair', (D.mentor || {}).repair); }
      api.refreshTabs();
    }
    else if (act === 'gasket' && part && part.gasket) {
      api.newGasket(part.id); api.spend(part.gasket.minutes, part.gasket.cost);
      toast('New ' + part.gasket.name + ' in place.', 'ok'); api.refreshTabs();
    }
    else if (act === 'action' && part) {
      var todo = (part.actions || []).filter(function (x) { return x.id === id; })[0];
      if (todo && todo.wrong && snap.level === 'apprentice') toast(todo.wrong, 'bad');
      else if (todo) { api.setFlags(todo.set); api.spend(todo.minutes || 0, todo.cost || 0); toast(todo.text, 'ok'); api.refreshTabs(); }
    }
    else if (act === 'wait') { api.spend(E.SOAK_MINUTES, 0); toast('Fifteen minutes later.', 'ok'); }
    else if (act === 'stoprun') { endRun(); return; }
    else if (act === 'tool') view.tool.type = id;
    else if (act === 'socket') view.tool.socket = id;
    else if (act === 'unit') view.tool.unit = id;
    else if (act === 'fire') { startRun(snap); api.refreshTabs(); }
    else if (act === 'causes') view.showCauses = true;
    else if (act === 'drive' && api.cust().active) { toast('That one is not yours to take round the loop.', 'bad'); }
    else if (act === 'custwalt') { var cw = api.custDo('walt'); if (cw) { toast(custPaid(cw), 'ok'); view.selected = null; view.group = null; view.diag = null; if (view.scene !== 'vehicle') setScene('vehicle'); } api.refreshTabs(); }
    else if (act === 'custtake') { if (api.custDo('take', id)) { view.selected = null; view.group = null; view.diag = null; view.report = null; view.mode = 'now'; var wantScene = api.cust().active.bench ? 'bench' : 'vehicle'; if (view.scene !== wantScene) setScene(wantScene); say('Listen to what they told you before you touch anything. The complaint is the best tool you have. Then pick the part you would look at first.'); } api.refreshTabs(); }
    else if (act === 'custback') { api.custDo('back'); view.selected = null; view.group = null; view.diag = null; say('I will finish it. No shame in it, and no money either.'); api.refreshTabs(); }
    else if (act === 'drive') { view.predrive = E.driveCheck(snap.ctx, D, snap.st); view.askWalt = false; view.report = null; view.selected = null; view.group = null; }
    else if (act === 'driveask') view.askWalt = true;
    else if (act === 'jobopen') {
      var jo = api.job('open', id);
      if (jo) { sayOnce('job-' + id, JOBTIP[id]); var jg = E.jobView(D, api.state(), id).groups[0]; view.group = { step: 'x1', group: jg.id }; view.selected = null; focusGroup('x1', jg.id); toast(/^up-/.test(id) ? 'It is offered up. Start each fastener by hand, run it in, torque it.' : 'The job is open. Take the old one off first.', 'ok'); }
    }
    else if (act === 'jobfit') {
      var jf = api.job('fit', id);
      if (jf) toast('New ' + jf.name + ' on. $' + jf.cost + '. Now every fastener back to its figure.', 'ok'); else toast('Every fastener has to be out first.', 'bad');
      api.refreshTabs();
    }
    else if (act === 'fixdamage') {
      var fixed = api.repairDamage(id);
      if (fixed && fixed.cust) { toast(custPaid(fixed.cust), 'ok'); view.selected = null; view.diag = null; }
      else if (fixed) toast('Repaired: ' + lower(fixed.name) + '. ' + clock(fixed.minutes) + ' and $' + fixed.cost + '.' + (fixed.redo.length ? ' Now fit the ' + lower(fixed.redo.join(' and ')) + ' again.' : ''), 'ok');
      api.refreshTabs();
    }
    else if (act === 'diag') { view.diag = Number(id); view.selected = null; view.group = null; toast('Click the part you think is causing it.', 'ok'); }
    else if (act === 'diagcancel') view.diag = null;
    else if (act === 'asksym') { api.revealSymptoms(Number(id)); if (view.diag === Number(id)) view.diag = null; api.refreshTabs(); }
    else if (act === 'blame' && part && view.diag != null) {
      var dg = api.diagnose(view.diag, part.id);
      if (dg && dg.ok) { toast('That is it. ' + dg.text, 'ok'); view.diag = null; }
      else if (dg) toast('The ' + lower(part.name) + ' checks out. Fifteen minutes gone.', 'bad');
      api.refreshTabs();
    }
    else if ((act === 'radioprev' || act === 'radionext') && RADIO) RADIO.step(act === 'radioprev' ? -1 : 1);
    else if (act === 'driveback') view.predrive = null;
    else if (act === 'drivego') { startDrive(snap); return; }
    else if (act === 'drivefree') { startDrive(snap, true); return; }
    else if (act === 'closereport') view.report = null;
    else if (act === 'opts') view.opts = !view.opts;
    else if (act === 'side') view.sideHide = !view.sideHide;
    else if (act === 'reset') { view.pulled = {}; view.hidden = {}; view.explode = 0; delete view.cams[view.scene]; applyCamera(); if (view.walk) { feet.x = 118; feet.z = 46; feet.yaw = Math.PI / 2 + 0.4; feet.pitch = -0.1; feet.stance = 'stand'; feet.placed = false; } }
    else if (act === 'goto') { view.predrive = null; api.gotoStep(id); return; }
    else if (act === 'done') { var dn = api.setDone(id, true); if (!dn || !dn.why) return; toast(dn.why, 'bad'); }
    refresh();
  }

  function onInput(e) {
    var act = e.target.getAttribute('data-v');
    if (act === 'explode') view.explode = Number(e.target.value);
    else if (act === 'ghost') { view.seeThrough = e.target.checked; paint(); }
    else if (act === 'setting') view.tool.setting = e.target.value === '' ? 0 : Number(e.target.value);
    else if (act === 'smart') api.set('smart', e.target.checked);
    else if (act === 'ext') view.tool.ext = e.target.checked;
    else if (act === 'sound') view.sound = e.target.checked;
    else if (act === 'radio' && RADIO) { RADIO.tune(e.target.value || null); showRadio(); }
    else if (act === 'volume' && RADIO) RADIO.volume(e.target.value);
    else if (act === 'level') { api.set('level', e.target.value); api.refreshTabs(); refresh(); }
  }

  function mount(el, appApi) {
    api = appApi; host = el;
    if (!THREE || !THREE.OrbitControls) {
      el.innerHTML = '<div class="card">The 3D library did not load. Check that the <code>vendor</code> folder is next to index.html.</div>';
      return;
    }
    try { if (!S) init(); } catch (err) {
      S = null;
      el.innerHTML = '<div class="card">This browser could not start 3D graphics (WebGL). Try another browser or turn on hardware acceleration.</div>';
      return;
    }
    el.innerHTML = '<div class="v3d"><div class="v3d-canvas"></div><div class="v3d-left"><div class="v3d-tools"></div><div class="v3d-job"></div></div><div class="v3d-mentor" aria-live="polite"></div><div class="v3d-run"></div>' +
      '<div class="v3d-panel"></div><div class="v3d-tray"></div><div class="v3d-toast" role="status"></div><div class="v3d-reportwrap"></div>' +
      '<div class="v3d-note">Schematic only: shapes and positions are approximate. Drag to orbit, scroll to zoom, right-drag to pan.</div><div class="v3d-drive"></div></div>';
    el.querySelector('.v3d-canvas').appendChild(S.renderer.domElement);
    el.onclick = onClick;
    el.oninput = onInput;
    resize();
    if (view.pending) { var pg = view.pending; view.pending = null; focusGroup(pg[0], pg[1]); }
    refresh();
    if (!running) { running = true; tick(); }
  }

  function unmount() {
    if (view.run) endRun();
    if (view.driving && window.ShadetreeDrive) { window.ShadetreeDrive.stop(); view.driving = false; }
    view.predrive = null; running = false; host = null;
  }

  return { mount: mount, unmount: unmount, view: view, _scene: function () { return S; }, _bolt: function (step, group, i, host) { clickBolt({ step: step, group: group, index: i }, host); }, _link: function (host, id) { clickLink(partById(host).links.filter(function (l) { return l.id === id; })[0], host); }, _feet: feet, _walk: function (on) { setWalk(on); refresh(); }, _step: function (dt) { walkStep(dt); waltStep(dt); },
    setScene: function (n) { setScene(n); refresh(); }, openGroup: focusGroup,
    hasBolts: function (s, g) { return !!hostOf(s, g); } };
})();
