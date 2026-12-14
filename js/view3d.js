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
    tool: { type: 'ratchet', socket: '10', setting: 18, unit: 'lb-ft' } };
  var MODES = [['before', 'As it sits'], ['now', 'Right now'], ['after', 'Finished']];
  var SCENES = { vehicle: { label: 'Whole vehicle', cam: [118, 78, 132], target: [5, 26, 0], center: [5, 20, 0], spread: 42 },
    bench: { label: 'Engine on the bench', cam: [78, 50, -44], target: [37, 28, 0], center: [37, 27, 0], spread: 13 } };
  var BOLT = { bolt: { r: 0.72, h: 0.55 }, sensor: { r: 0.8, h: 1.5 }, plug: { r: 0.45, h: 1.9 } };
  var COLOR = { fresh: 0xb9bec6, found: 0x7d7468, oiled: 0x3f86c9, hand: 0xe6e9ee, hole: 0x0d0e10, part: 0xf0a030, full: 0x4fb477, bad: 0xe5534b };
  var TOOLS = [['hand', 'Hand'], ['ratchet', 'Ratchet'], ['torque', 'Torque wrench'], ['oil', 'Penetrating oil']];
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
    var st = api.state(), ctx = api.ctx(), steps = E.activeSteps(ctx, D.steps);
    var byId = {}, status = {}, ready = {};
    steps.forEach(function (s) {
      byId[s.id] = s;
      status[s.id] = E.stepStatus(s, st);
      if (status[s.id].status !== 'locked') ready[s.id] = true;
    });
    return { st: st, ctx: ctx, byId: byId, status: status, ready: ready, done: st.done || {}, off: (st.phys || {}).off || {},
      level: st.level || 'journeyman' };
  }

  function groupOf(snap, stepId, groupId) {
    var step = snap.byId[stepId];
    return step ? step.fasteners.filter(function (f) { return f.id === groupId; })[0] : null;
  }
  function hostOf(stepId, groupId) { return E.boltHost(D, stepId, groupId); }
  function boltsOf(snap, stepId, g) {
    var where = hostOf(stepId, g.id);
    return E.boltsFor(snap.st, stepId, g, !!(where && where.spec.asFound));
  }
  function working() { return view.scene === 'bench' && view.mode === 'now'; }

  function present(part, snap) {
    if (sceneOf(part) !== view.scene) return false;
    if (working()) {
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
    scene.add(new THREE.GridHelper(480, 40, 0x3a424e, 0x242a33));

    var groups = {}, pickable = [], bolts = [];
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

    S = { renderer: renderer, scene: scene, camera: camera, controls: controls, groups: groups, pickable: pickable, bolts: bolts,
      ray: new THREE.Raycaster(), down: null, wrench: wrench, grip: grip, spec: spec, specCanvas: specCanvas, specText: '', specAt: null,
      anims: [], off: {} };
    applyCamera();

    var el = renderer.domElement;
    el.addEventListener('pointerdown', function (e) { S.down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', function (e) {
      if (!S.down) return;
      var moved = Math.abs(e.clientX - S.down[0]) + Math.abs(e.clientY - S.down[1]);
      S.down = null;
      if (moved > 6) return;
      var hit = pick(e);
      if (hit && hit.bolt) clickBolt(hit.bolt, hit.id);
      else { view.selected = hit ? hit.id : null; view.group = null; refresh(); }
    });
    el.addEventListener('pointermove', function (e) {
      if (e.buttons) return;
      var hit = pick(e), id = hit ? hit.id : null, bolt = hit ? hit.bolt || null : null;
      if (id !== view.hover || bolt !== view.hoverBolt) {
        view.hover = id; view.hoverBolt = bolt;
        el.style.cursor = id ? 'pointer' : 'grab';
        paint();
      }
    });
    window.addEventListener('resize', resize);
  }

  function applyCamera() {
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
    if (S) applyCamera();
  }

  function pick(e) {
    var r = S.renderer.domElement.getBoundingClientRect();
    var v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    S.ray.setFromCamera(v, S.camera);
    var list = S.pickable.filter(function (m) {
      return m.visible && m.parent.visible && !(view.seeThrough && partById(m.userData.id).body);
    });
    var hit = S.ray.intersectObjects(list, false)[0];
    return hit ? hit.object.userData : null;
  }

  function boltMesh(b) {
    return S.bolts.filter(function (m) { var x = m.userData.bolt; return x.step === b.step && x.group === b.group && x.index === b.index; })[0];
  }
  function animate(mesh, type) {
    if (!mesh) return;
    S.anims = S.anims.filter(function (a) { return a.mesh !== mesh; });
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), mesh.userData.n);
    S.anims.push({ type: type, mesh: mesh, t0: performance.now(), dur: type === 'deny' ? 520 : 420, base: mesh.quaternion.clone() });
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
    return true;
  }
  function refit(part, snap) {
    var need = (part.needsOn || []).map(partById).filter(function (p) { return p && !isOn(p, snap); })[0];
    if (need) { toast('Fit the ' + lower(need.name) + ' first.', 'bad'); return false; }
    api.setOff(part.id, false);
    return true;
  }

  function clickBolt(b, hostId) {
    var snap = snapshot(), part = partById(hostId), g = groupOf(snap, b.step, b.group), tool = view.tool;
    view.selected = hostId;
    view.group = { step: b.step, group: b.group };
    if (!g) return refresh();
    if (!working()) { toast('Switch to Right now to work on the engine.', 'bad'); return refresh(); }
    var above = (part.under || []).map(partById).filter(function (p) { return p && isOn(p, snap); })[0];
    if (above) { toast('The ' + lower(above.name) + ' is in the way.', 'bad'); return refresh(); }
    if (snap.off[hostId] && tool.type !== 'oil') {
      if (!snap.st.smart) { toast('The ' + lower(part.name) + ' is set aside. Refit it first.', 'bad'); return refresh(); }
      if (!refit(part, snap)) return refresh();
    }
    var r = api.act(b.step, b.group, b.index, tool), mesh = boltMesh(b);
    animate(mesh, r.anim || (r.ok ? 'turn' : 'deny'));
    var text = r.text, kind = r.kind === 'ok' ? 'ok' : 'bad';
    if (r.ok && E.groupComplete(g, r.bolts)) text = g.name + ': every one has had its passes.';
    toast(text, kind);
    // smart parts: the moment the last fastener is out, the part comes off by itself
    if (r.ok && r.anim === 'loosen' && snap.st.smart && bolted(part) && !snap.off[hostId]) {
      if (liftOff(part, snapshot(), true)) toast('The ' + lower(part.name) + ' is free. Lifted off and set aside.', 'ok');
    }
    api.refreshTabs();
    refresh();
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
      if (b.step !== stepId || b.group !== groupId) return;
      c.add(m.userData.labelAt); n.add(m.userData.n); count++;
      if (!first) first = m.userData.n;
    });
    if (!count) return;
    c.multiplyScalar(1 / count);
    if (n.length() < 0.5) n.copy(first);   // bolts on both sides of the engine: look at the first side
    n.normalize();
    var eye = c.clone().addScaledVector(n, 34);
    if (Math.abs(n.y) > 0.9) eye.x += 10; else eye.y += 7;
    S.camera.position.copy(eye);
    S.controls.target.copy(c);
    S.controls.update();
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
    var snap = snapshot(), live = working();
    S.off = live ? snap.off : {};
    D.modelParts.forEach(function (part) {
      var g = S.groups[part.id];
      g.visible = present(part, snap) && !view.hidden[part.id];
      var ghost = !!part.body && view.seeThrough;
      g.children.forEach(function (m) {
        if (m.userData.bolt || m.isSprite) return;
        m.material.transparent = ghost;
        m.material.opacity = ghost ? 0.13 : 1;
        m.material.depthWrite = !ghost;
        m.material.emissive.setHex(part.id === view.selected ? 0x3a2100 : (part.id === view.hover && !view.hoverBolt) ? 0x2a2a2a : 0x000000);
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
      else if (rec.s === 'out') { if (rec.hand) color = COLOR.hand; else { color = COLOR.hole; flat = true; } }
      else if (rec.s === 'found') color = rec.oil ? COLOR.oiled : COLOR.found;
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
      if (live && snap.level === 'apprentice' && active && m.parent.visible && rec.s !== 'found' && !rec.dmg && !E.boltDone(g, rec) &&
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
    var now = performance.now(), repaint = false, toolOn = false;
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
          m.getWorldPosition(S.wrench.position);
          S.wrench.position.addScaledVector(m.userData.n, 0.3);
          S.wrench.quaternion.copy(a.base).multiply(turn);
        }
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
    S.controls.update();
    S.renderer.render(S.scene, S.camera);
    window.requestAnimationFrame(tick);
  }

  function resize() {
    if (!host || !S) return;
    var wrap = host.querySelector('.v3d-canvas');
    if (!wrap) return;
    var top = wrap.getBoundingClientRect().top + window.scrollY;
    var w = Math.max(320, wrap.clientWidth), h = Math.max(520, window.innerHeight - top - 14);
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
    if (E.groupComplete(g, bolts)) return badge('done', 'done');
    if (bolts.every(function (b) { return b.s === 'found'; })) return badge('locked', 'as found');
    var out = bolts.filter(function (b) { return b.s === 'out'; }).length, pr = E.groupProgress(g, bolts);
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
      (ordered ? ' &middot; tighten in order' : ' &middot; any order') + '</div>' +
      '<div class="tq">' + torqueText(g, bolts) + '</div>' +
      '<div>' + badge(g.confidence, g.confidence + ' confidence') + (g.verified ? badge('done', 'verified') : badge('unverified')) + '</div>' +
      (g.note ? '<p class="sub">' + esc(g.note) + '</p>' : '');
    if (!working()) html += '<p class="wait">Switch to Right now to work on these.</p>';
    else if (where && snap.off[where.part.id]) html += '<p class="wait">The ' + esc(lower(where.part.name)) + ' is set aside.' + (snap.st.smart ? ' It refits itself when you start on a bolt.' : ' Refit it first.') + '</p>';
    else if (!here) html += '<p class="wait">' + esc(where ? where.part.name : 'This part') + ' is not on the engine yet. It turns up when its step opens.</p>';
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
        repairs += '<div class="v3d-row">' + badge('failed', rec.dmg) + '<span class="g">' + esc(g.name) + ', bolt ' + (i + 1) +
          '</span><button type="button" data-v="repair" data-id="' + esc(b.step + '/' + b.group + '/' + i) + '">Repair</button></div>';
      });
    });
    var move;
    if (working() && bolted(part) && present(part, snap)) {
      move = snap.off[part.id] ? '<button type="button" class="primary" data-v="refit">Refit</button>' : '<button type="button" class="primary" data-v="lift">Lift off</button>';
    } else {
      move = '<button type="button" class="primary" data-v="pull">' + (view.pulled[part.id] ? 'Put back' : 'Pull out') + '</button>';
    }
    return '<div class="card"><div>' + badge('info', part.system) + '</div><h2 class="v3d-name">' + esc(part.name) + '</h2>' +
      '<p>' + esc(part.about || '') + '</p><p class="sub">' + esc(whereText(part, snap)) + '</p>' +
      '<div class="actions">' + (part.fixed ? '' : move) +
      '<button type="button" data-v="hide">' + (view.hidden[part.id] ? 'Show' : 'Hide') + '</button>' +
      (part.id === 'v8' ? '<button type="button" data-v="scene" data-id="bench">Open on the bench</button>' : '') +
      '<button type="button" data-v="deselect">Close</button></div>' +
      (repairs ? '<h3>Damage</h3>' + repairs + '<p class="sub">A repair drills out or re-threads the hole and gives you a new bolt. It is counted against you.</p>' : '') +
      (fast ? '<h3>Fasteners on this part</h3>' + fast : '') +
      (steps ? '<h3>Steps that touch it</h3>' + steps : '') + (rules ? '<h3>What the swap needs here</h3>' + rules : '') + '</div>';
  }

  function jobsCard(snap) {
    var jobs = [], ids = D.steps.map(function (s) { return s.id; });
    D.modelParts.forEach(function (p) {
      if (sceneOf(p) !== 'bench') return;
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
    return '<div class="card"><h2 class="v3d-name">Fasteners</h2><p class="sub">Go turns the camera to face them. Then it is you, the tool tray and the bolts.</p>' + rows + '</div>';
  }

  function panelHtml(snap) {
    var html = '', part = view.selected ? partById(view.selected) : null;
    if (part) html += partCard(part, snap);
    if (view.scene === 'bench') html += jobsCard(snap);
    if (view.scene === 'vehicle' && !part) {
      html += '<div class="card"><p><strong>Want to turn wrenches?</strong> That happens on the engine.</p><div class="actions"><button type="button" class="primary" data-v="scene" data-id="bench">Go to the engine on the bench</button></div></div>';
    }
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
    var html = seg('scene', [['vehicle', SCENES.vehicle.label], ['bench', SCENES.bench.label]], view.scene) + seg('mode', MODES, view.mode);
    if (view.scene === 'vehicle') html += '<label><input type="checkbox" data-v="ghost"' + (view.seeThrough ? ' checked' : '') + '> See-through body</label>';
    html += '<label>Explode <input type="range" min="0" max="1" step="0.01" value="' + view.explode + '" data-v="explode"></label>' +
      '<button type="button" data-v="reset">Reset view</button>';
    if (view.scene === 'bench') {
      html += '<label>Mentor <select data-v="level">' + LEVELS.map(function (l) {
        return '<option value="' + l[0] + '"' + (snap.level === l[0] ? ' selected' : '') + '>' + esc(l[1]) + '</option>';
      }).join('') + '</select></label>' +
        '<label title="Parts lift off by themselves when their last fastener is out, and refit themselves when you start bolting them down."><input type="checkbox" data-v="smart"' + (snap.st.smart ? ' checked' : '') + '> Smart parts</label>' +
        '<button type="button" class="primary" data-v="fire">Fire it up</button>';
    }
    return html;
  }

  // the tool tray along the bottom of the scene
  function trayHtml() {
    if (!working()) return '';
    var t = view.tool, html = seg('tool', TOOLS, t.type);
    if (t.type === 'ratchet' || t.type === 'torque') {
      html += seg('socket', E.SOCKETS.map(function (s) { return [s.id, s.label]; }), t.socket);
    }
    if (t.type === 'torque') {
      html += '<label>Set to <input type="number" min="0" step="1" value="' + esc(t.setting) + '" data-v="setting" aria-label="Torque wrench setting"></label>' +
        seg('unit', [['in-lb', 'in-lb'], ['lb-ft', 'lb-ft']], t.unit);
    }
    var hint = { hand: 'Click a loose bolt to start its threads by hand.', ratchet: 'Click a tight bolt to take it out, or a loose one to run it in snug.',
      torque: 'Click a bolt to pull it to the setting.', oil: 'Click a bolt to soak it before you try to move it.' }[t.type];
    return html + '<span class="hint">' + hint + '</span>';
  }

  function reportHtml(snap) {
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
    return html + '<div class="actions"><button type="button" class="primary" data-v="closereport">Back to the bench</button></div></div>';
  }

  function showToast() {
    var el = host && host.querySelector('.v3d-toast');
    if (!el) return;
    el.textContent = view.toast ? view.toast.text : '';
    el.className = 'v3d-toast' + (view.toast ? ' on ' + view.toast.kind : '');
  }

  function refresh() {
    if (!host) return;
    var snap = snapshot();
    host.querySelector('.v3d-tools').innerHTML = toolbarHtml(snap);
    host.querySelector('.v3d-panel').innerHTML = panelHtml(snap);
    host.querySelector('.v3d-job').innerHTML = view.group ? groupCard(snap) : '';
    host.querySelector('.v3d-tray').innerHTML = trayHtml();
    host.querySelector('.v3d-reportwrap').innerHTML = reportHtml(snap);
    showToast();
    paint();
  }

  function onClick(e) {
    var el = e.target.closest('[data-v]');
    if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
    var act = el.getAttribute('data-v'), id = el.getAttribute('data-id'), snap = snapshot();
    var part = view.selected ? partById(view.selected) : null;
    if (act === 'mode') view.mode = id;
    else if (act === 'scene') setScene(id);
    else if (act === 'select') { view.selected = id; view.group = null; }
    else if (act === 'deselect') { view.selected = null; view.group = null; }
    else if (act === 'group') { var a = id.split('/'); focusGroup(a[0], a[1]); }
    else if (act === 'pull' && part) view.pulled[part.id] = !view.pulled[part.id];
    else if (act === 'hide' && part) view.hidden[part.id] = !view.hidden[part.id];
    else if (act === 'lift' && part) { if (liftOff(part, snap, false)) toast('The ' + lower(part.name) + ' is off and set aside.', 'ok'); api.refreshTabs(); }
    else if (act === 'refit' && part) { if (refit(part, snap)) toast('The ' + lower(part.name) + ' is back in place. Bolt it down.', 'ok'); }
    else if (act === 'repair') { var r = id.split('/'); api.repair(r[0], r[1], Number(r[2])); toast('Repaired. New bolt ready to go in.', 'ok'); api.refreshTabs(); }
    else if (act === 'tool') view.tool.type = id;
    else if (act === 'socket') view.tool.socket = id;
    else if (act === 'unit') view.tool.unit = id;
    else if (act === 'fire') { view.report = E.testRun(snap.ctx, D, snap.st); view.showCauses = false; api.set('tested', true); api.refreshTabs(); }
    else if (act === 'causes') view.showCauses = true;
    else if (act === 'closereport') view.report = null;
    else if (act === 'reset') { view.pulled = {}; view.hidden = {}; view.explode = 0; delete view.cams[view.scene]; applyCamera(); }
    else if (act === 'goto') { api.gotoStep(id); return; }
    else if (act === 'done') { api.setDone(id, true); return; }
    refresh();
  }

  function onInput(e) {
    var act = e.target.getAttribute('data-v');
    if (act === 'explode') view.explode = Number(e.target.value);
    else if (act === 'ghost') { view.seeThrough = e.target.checked; paint(); }
    else if (act === 'setting') view.tool.setting = e.target.value === '' ? 0 : Number(e.target.value);
    else if (act === 'smart') api.set('smart', e.target.checked);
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
    el.innerHTML = '<div class="v3d"><div class="v3d-canvas"></div><div class="v3d-left"><div class="v3d-tools"></div><div class="v3d-job"></div></div>' +
      '<div class="v3d-panel"></div><div class="v3d-tray"></div><div class="v3d-toast" role="status"></div><div class="v3d-reportwrap"></div>' +
      '<div class="v3d-note">Schematic only: shapes and positions are approximate. Drag to orbit, scroll to zoom, right-drag to pan.</div></div>';
    el.querySelector('.v3d-canvas').appendChild(S.renderer.domElement);
    el.onclick = onClick;
    el.oninput = onInput;
    resize();
    if (view.pending) { var pg = view.pending; view.pending = null; focusGroup(pg[0], pg[1]); }
    refresh();
    if (!running) { running = true; tick(); }
  }

  function unmount() { running = false; host = null; }

  return { mount: mount, unmount: unmount, view: view, _scene: function () { return S; },
    setScene: function (n) { setScene(n); refresh(); }, openGroup: focusGroup,
    hasBolts: function (s, g) { return !!hostOf(s, g); } };
})();
