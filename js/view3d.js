/* 3D view. Draws data/model.js and data/bench.js with three.js.
   Two scenes share one canvas: the whole vehicle, and the engine on the bench with every bolt clickable.
   Bolt clicks go through the same torque logic as the Plan tab, so progress is shared.
   The scene is built once and kept alive between tab switches so the camera does not reset. */
window.ShadetreeView = (function () {
  'use strict';
  var THREE = window.THREE, E = window.Shadetree, D = window.SwapData;
  var S = null;          // scene singleton
  var api = null;        // hooks into the app
  var host = null, running = false;
  var view = { scene: 'vehicle', mode: 'now', seeThrough: true, explode: 0, selected: null, hover: null, hoverBolt: null,
    group: null, pulled: {}, hidden: {}, cams: {} };
  var MODES = [['before', 'As it sits'], ['now', 'Right now'], ['after', 'Finished']];
  var SCENES = { vehicle: { label: 'Whole vehicle', cam: [118, 78, 132], target: [5, 26, 0], center: [5, 20, 0], spread: 42 },
    bench: { label: 'Engine on the bench', cam: [78, 50, -44], target: [37, 28, 0], center: [37, 27, 0], spread: 13 } };
  var BOLT = { bolt: { r: 0.72, h: 0.55, color: 0x9aa0a8 }, sensor: { r: 0.8, h: 1.5, color: 0x9aa0a8 }, plug: { r: 0.45, h: 1.9, color: 0xe8e8e8 } };
  var COLOR = { part: 0xf0a030, full: 0x4fb477 };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function sceneOf(part) { return part.scene || 'vehicle'; }
  function partById(id) { return D.modelParts.filter(function (p) { return p.id === id; })[0]; }

  // Everything about the project that the view needs, worked out once per repaint.
  function snapshot() {
    var st = api.state(), ctx = api.ctx(), steps = E.activeSteps(ctx, D.steps);
    var byId = {}, status = {}, ready = {};
    steps.forEach(function (s) {
      byId[s.id] = s;
      status[s.id] = E.stepStatus(s, st);
      if (status[s.id].status !== 'locked') ready[s.id] = true;
    });
    return { st: st, ctx: ctx, byId: byId, status: status, ready: ready, done: st.done || {} };
  }

  function groupOf(snap, stepId, groupId) {
    var step = snap.byId[stepId];
    return step ? step.fasteners.filter(function (f) { return f.id === groupId; })[0] : null;
  }
  function countsOf(snap, stepId, g) {
    var c = ((snap.st.fasteners || {})[stepId] || {})[g.id];
    return (c && c.length === g.qty) ? c : E.emptyCounts(g);
  }

  function present(part, snap) {
    if (sceneOf(part) !== view.scene) return false;
    if (!E.partVisible(part, view.mode, snap.ctx, snap.done, snap.ready)) return false;
    if (view.mode === 'now' && part.afterGroup) {
      var g = groupOf(snap, part.afterGroup.step, part.afterGroup.group);
      if (g && !E.groupComplete(g, countsOf(snap, part.afterGroup.step, g))) return false;
    }
    return true;
  }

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
          var m = new THREE.Mesh(new THREE.CylinderGeometry(style.r, style.r, style.h, 6), new THREE.MeshLambertMaterial({ color: style.color }));
          m.position.copy(pt.p).addScaledVector(pt.n, style.h / 2);
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pt.n);
          m.userData = { id: part.id, bolt: { step: spec.step, group: spec.group, index: index }, base: style.color };
          m.userData.labelAt = pt.p.clone().addScaledVector(pt.n, style.h + 0.9);
          m.userData.n = pt.n.clone();
          g.add(m);
          pickable.push(m);
          bolts.push(m);
        });
      });
      scene.add(g);
      groups[part.id] = g;
    });

    // torque wrench that swings on each good click (local y = bolt axis)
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

    // floating label that shows the torque for the bolt you should do next
    var specCanvas = document.createElement('canvas');
    specCanvas.width = 512; specCanvas.height = 128;
    var spec = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(specCanvas), depthTest: false, transparent: true }));
    spec.scale.set(6.4, 1.6, 1);
    spec.renderOrder = 10;
    spec.visible = false;
    scene.add(spec);

    S = { renderer: renderer, scene: scene, camera: camera, controls: controls, groups: groups, pickable: pickable, bolts: bolts,
      ray: new THREE.Raycaster(), down: null, wrench: wrench, spec: spec, specCanvas: specCanvas, specText: '', specAt: null, anims: [] };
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
  function rememberCamera() {
    if (!S) return;
    view.cams[view.scene] = { p: S.camera.position.toArray(), t: S.controls.target.toArray() };
  }
  function setScene(name) {
    if (name === view.scene) return;
    rememberCamera();
    view.scene = name; view.selected = null; view.group = null; view.hover = null;
    applyCamera();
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

  function clickBolt(b, hostId) {
    view.selected = hostId;
    view.group = { step: b.step, group: b.group };
    var r = api.torque(b.step, b.group, b.index);
    var mesh = S.bolts.filter(function (m) { var x = m.userData.bolt; return x.step === b.step && x.group === b.group && x.index === b.index; })[0];
    var snap = snapshot(), g = groupOf(snap, b.step, b.group);
    if (r.ok) {
      if (mesh) S.anims.push({ type: 'spin', mesh: mesh, t0: performance.now(), dur: 420, base: mesh.quaternion.clone() });
      var done = g && E.groupComplete(g, r.counts);
      var passDone = g && !done && Math.min.apply(null, r.counts) === Math.max.apply(null, r.counts);
      toast(done ? g.name + ': all torqued.' : passDone ? 'Pass complete. Go round again at the next torque.' : 'Click.', 'ok');
    } else {
      if (mesh) S.anims.push({ type: 'deny', mesh: mesh, t0: performance.now(), dur: 520, pos: mesh.position.clone() });
      toast(r.error, 'bad');
    }
    refresh();
  }

  function toast(text, kind) { view.toast = { text: text, kind: kind, until: performance.now() + (kind === 'bad' ? 4200 : 1800) }; }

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

  function hostOf(stepId, groupId) {
    return D.modelParts.filter(function (p) {
      return (p.bolts || []).some(function (b) { return b.step === stepId && b.group === groupId; });
    })[0];
  }

  // Select a fastener group and swing the camera round to face its bolts.
  function focusGroup(stepId, groupId) {
    var part = hostOf(stepId, groupId);
    if (!part) return;
    if (!S) { view.pending = [stepId, groupId]; return; }
    if (view.scene !== sceneOf(part)) setScene(sceneOf(part));
    view.selected = part.id;
    view.group = { step: stepId, group: groupId };
    view.last = null;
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

  // ---------- applying view state to the scene ----------
  function paint() {
    if (!S || !api) return;
    var snap = snapshot();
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
    // bolts: colour by progress, mark the next one in the tightening order, number the ordered ones
    var nextOf = {}, orderOf = {}, specTarget = null;
    S.bolts.forEach(function (m) {
      var b = m.userData.bolt, key = b.step + '/' + b.group, g = groupOf(snap, b.step, b.group);
      if (!g || b.index >= g.qty) { m.visible = false; if (m.userData.label) m.userData.label.visible = false; return; }
      var counts = countsOf(snap, b.step, g), passes = E.passesFor(g), pass = Math.min.apply(null, counts);
      if (!(key in orderOf)) {
        var order = E.torqueOrder(g);
        orderOf[key] = order;
        nextOf[key] = -1;
        if (order && pass < passes) { for (var i = 0; i < order.length; i++) { if (counts[order[i]] === pass) { nextOf[key] = order[i]; break; } } }
      }
      var isNext = nextOf[key] === b.index, active = view.group && view.group.step === b.step && view.group.group === b.group;
      m.visible = true;
      m.material.color.setHex(counts[b.index] >= passes ? COLOR.full : counts[b.index] > 0 ? COLOR.part : m.userData.base);
      m.material.emissive.setHex(isNext ? 0x555555 : view.hoverBolt === b ? 0x333333 : 0x000000);
      m.userData.pulse = isNext && !!active;
      var s = isNext ? 1.35 : 1;
      m.scale.set(s, 1, s);
      if (active && m.parent.visible && counts[b.index] < passes && (isNext || (!orderOf[key] && !specTarget))) {
        specTarget = { mesh: m, text: !g.torque || (g.torque.value == null && !g.torque.stages) ? 'needs spec' :
          g.torque.stages ? g.torque.stages[Math.min(pass, passes - 1)] + ' ' + g.torque.unit + '  \u00b7  pass ' + (Math.min(pass, passes - 1) + 1) + '/' + passes :
          g.torque.value + ' ' + g.torque.unit };
      }
      if (orderOf[key] && !m.userData.label) {
        m.userData.label = labelSprite(orderOf[key].indexOf(b.index) + 1);
        m.userData.label.position.copy(m.userData.labelAt);
        m.parent.add(m.userData.label);
      }
      if (m.userData.label) m.userData.label.visible = !!active && counts[b.index] < passes;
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
        if (view.pulled[part.id]) t.add(g.userData.pull);
      }
      g.position.lerp(t, 0.18);
    });
    var now = performance.now(), repaint = false, wrenchOn = false;
    S.bolts.forEach(function (m) {
      if (m.userData.pulse) { var p = 1.35 + 0.18 * Math.sin(now / 160); m.scale.set(p, 1, p); }
    });
    S.anims = S.anims.filter(function (a) {
      var k = Math.min(1, (now - a.t0) / a.dur), m = a.mesh;
      if (a.type === 'spin') {
        var turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -k * 1.1);
        m.quaternion.copy(a.base).multiply(turn);
        S.wrench.visible = wrenchOn = true;
        m.getWorldPosition(S.wrench.position);
        S.wrench.position.addScaledVector(m.userData.n, 0.3);
        S.wrench.quaternion.copy(a.base).multiply(turn);
        if (k >= 1) m.quaternion.copy(a.base);
      } else {
        m.material.color.setHex(0xe5534b);
        m.position.copy(a.pos);
        m.position.x += Math.sin(k * 40) * 0.22 * (1 - k);
        m.position.z += Math.cos(k * 40) * 0.22 * (1 - k);
        if (k >= 1) m.position.copy(a.pos);
      }
      if (k >= 1) repaint = true;
      return k < 1;
    });
    if (!wrenchOn) S.wrench.visible = false;
    if (repaint) paint();
    if (S.specAt) {
      S.specAt.getWorldPosition(S.spec.position);
      // lift the label clear of the bolts, towards the top of the screen whichever way the camera faces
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
    var w = Math.max(320, wrap.clientWidth), h = Math.max(460, window.innerHeight - top - 14);
    S.renderer.setSize(w, h);
    S.camera.aspect = w / h;
    S.camera.updateProjectionMatrix();
  }

  // ---------- side panel ----------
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

  function torqueText(g, counts) {
    if (!g.torque || (g.torque.value == null && !g.torque.stages)) return badge('needs', 'needs spec') + ' Look this up before tightening.';
    if (!g.torque.stages) return '<strong>' + esc(g.torque.value + ' ' + g.torque.unit) + '</strong>';
    var done = E.groupComplete(g, counts), pass = Math.min(Math.min.apply(null, counts), g.torque.stages.length - 1);
    return g.torque.stages.map(function (t, i) {
      var s = esc(t + ' ' + g.torque.unit);
      return (!done && i === pass) ? '<strong>' + s + '</strong>' : '<span class="sub">' + s + '</span>';
    }).join(' &rarr; ');
  }

  function progressOf(g, counts) {
    var total = g.qty * E.passesFor(g), n = 0;
    counts.forEach(function (c) { n += Math.min(c, E.passesFor(g)); });
    return { n: n, total: total };
  }

  function groupCard(snap) {
    var step = snap.byId[view.group.step], g = groupOf(snap, view.group.step, view.group.group);
    if (!step || !g) return '';
    var counts = countsOf(snap, step.id, g), pr = progressOf(g, counts), st = snap.status[step.id];
    var err = api.error(step.id, g.id), ordered = !!E.torqueOrder(g), complete = E.groupComplete(g, counts);
    var host = hostOf(step.id, g.id), hostHere = host && present(host, snap) && !view.hidden[host.id];
    var html = '<div class="card v3d-group"><div>' + badge(complete ? 'done' : 'in-progress', complete ? 'torqued' : pr.n + ' of ' + pr.total) + '</div>' +
      '<h2 class="v3d-name">' + esc(g.name) + ' <span class="sub">&times; ' + g.qty + '</span></h2>' +
      '<div class="sub">' + esc(g.size) + (ordered ? ' &middot; follow the numbers' : ' &middot; any order') + '</div>' +
      '<div class="tq">' + torqueText(g, counts) + '</div>' +
      '<div>' + badge(g.confidence, g.confidence + ' confidence') + (g.verified ? badge('done', 'verified') : badge('unverified')) + '</div>' +
      (g.note ? '<p class="sub">' + esc(g.note) + '</p>' : '') +
      (err ? '<div class="err">' + esc(err) + '</div>' : '') +
      (hostHere ? '<p class="sub">Click the pulsing bolt on the engine. If another part is in the way, click it and press Hide or Pull out.</p>' :
        '<p class="wait">' + esc(host ? host.name : 'This part') + ' is not on the engine in this view. Switch to Finished to see and practise it, or finish the earlier steps.</p>') +
      '<h3>Step</h3><div class="v3d-row">' + badge(st.status, st.status.replace(/-/g, ' ')) + '<span class="g">' + esc(step.title) + '</span>' +
      '<button type="button" data-v="goto" data-id="' + esc(step.id) + '">Open</button></div>';
    if (st.missing.length) {
      html += '<p class="wait">This step is still locked. Finish first: ' + st.missing.map(function (id) { return esc(snap.byId[id].title); }).join('; ') + '</p>';
    }
    if (!snap.done[step.id]) {
      var why = st.missing.length ? '' : !st.fastenersOk ? 'More bolts to torque in this step.' : st.failed ? 'A measurement is out of spec.' :
        !st.checksOk ? 'Tick the step\'s checks in the Plan first.' : '';
      html += '<div class="actions"><button type="button" class="primary" data-v="done" data-id="' + esc(step.id) + '"' + (st.canComplete ? '' : ' disabled') + '>Mark step done</button>' +
        '<span class="why">' + esc(why) + '</span></div>';
    }
    return html + '</div>';
  }

  function whereText(part, snap) {
    if (present(part, snap)) return view.hidden[part.id] ? 'Hidden. Press Show to bring it back.' : 'Fitted in this view.';
    if (view.mode === 'before') return 'Not fitted yet. This is a swap part.';
    if (view.mode === 'after') return 'Removed during the swap.';
    if (part.removedBy && snap.done[part.removedBy]) return 'Off for now. It comes back when the step that refits it is unlocked.';
    return 'Not fitted yet. It appears when its step is unlocked, or switch to Finished.';
  }

  function partCard(part, snap) {
    var steps = (part.steps || []).map(function (id) { return stepLine(snap, id); }).join('');
    var rules = (part.rules || []).map(function (id) { return ruleLine(snap, id); }).join('');
    var fast = (part.bolts || []).map(function (b) {
      var g = groupOf(snap, b.step, b.group);
      if (!g) return '';
      var pr = progressOf(g, countsOf(snap, b.step, g));
      return '<div class="v3d-row">' + badge(pr.n >= pr.total ? 'done' : pr.n ? 'in-progress' : 'ready', pr.n + ' / ' + pr.total) + '<span class="g">' + esc(g.name) +
        '</span><button type="button" data-v="group" data-id="' + esc(b.step + '/' + b.group) + '">Show</button></div>';
    }).join('');
    return '<div class="card"><div>' + badge('info', part.system) + '</div><h2 class="v3d-name">' + esc(part.name) + '</h2>' +
      '<p>' + esc(part.about || '') + '</p><p class="sub">' + esc(whereText(part, snap)) + '</p>' +
      '<div class="actions"><button type="button" class="primary" data-v="pull">' + (view.pulled[part.id] ? 'Put back' : 'Pull out') + '</button>' +
      '<button type="button" data-v="hide">' + (view.hidden[part.id] ? 'Show' : 'Hide') + '</button>' +
      (part.id === 'v8' ? '<button type="button" data-v="scene" data-id="bench">Open on the bench</button>' : '') +
      '<button type="button" data-v="deselect">Close</button></div>' +
      (fast ? '<h3>Bolts on this part</h3>' + fast : '') +
      (steps ? '<h3>Steps that touch it</h3>' + steps : '') + (rules ? '<h3>What the swap needs here</h3>' + rules : '') + '</div>';
  }

  function panelHtml(snap) {
    var html = '', part = view.selected ? partById(view.selected) : null;
    if (view.scene === 'bench') html += jobsCard(snap);
    if (part) html += partCard(part, snap);
    if (view.scene === 'vehicle' && !part) {
      html += '<div class="card"><p><strong>Want to torque bolts?</strong> That happens on the engine.</p><div class="actions"><button type="button" class="primary" data-v="scene" data-id="bench">Go to the engine on the bench</button></div></div>';
    }
    if (!part && !view.group) {
      html += '<div class="card"><p>' + (view.scene === 'bench' ? 'Click a bolt to torque it, or a part to see what it is.' : 'Click a part in the picture or in the list.') +
        '</p><p class="sub">Drag to orbit, scroll to zoom, right-drag to pan.' + (view.scene === 'bench' ? ' Grey bolts are untouched, amber are part-way, green are done. The enlarged bolt is next in the order.' : '') + '</p></div>';
    }
    var systems = [], list = D.modelParts.filter(function (p) { return sceneOf(p) === view.scene && E.matches(p.when, snap.ctx); });
    list.forEach(function (p) { if (systems.indexOf(p.system) === -1) systems.push(p.system); });
    html += '<div class="card v3d-list">';
    systems.forEach(function (sys) {
      html += '<h3>' + esc(sys) + '</h3>';
      list.filter(function (p) { return p.system === sys; }).forEach(function (p) {
        var off = !present(p, snap) || view.hidden[p.id];
        html += '<button type="button" class="' + (p.id === view.selected ? 'on ' : '') + (off ? 'absent' : '') + '" data-v="select" data-id="' + esc(p.id) + '">' + esc(p.name) +
          (view.pulled[p.id] ? ' (pulled)' : '') + (view.hidden[p.id] ? ' (hidden)' : '') + '</button>';
      });
    });
    return html + '</div>';
  }

  function jobsCard(snap) {
    var jobs = [];
    D.modelParts.forEach(function (p) {
      if (sceneOf(p) !== 'bench') return;
      (p.bolts || []).forEach(function (b) {
        var g = groupOf(snap, b.step, b.group);
        if (g) jobs.push({ b: b, g: g, at: D.steps.map(function (s) { return s.id; }).indexOf(b.step) });
      });
    });
    jobs.sort(function (x, y) { return x.at - y.at; });
    var rows = jobs.map(function (j) {
      var pr = progressOf(j.g, countsOf(snap, j.b.step, j.g)), done = pr.n >= pr.total;
      var active = view.group && view.group.step === j.b.step && view.group.group === j.b.group;
      return '<div class="v3d-row' + (active ? ' active' : '') + '">' + badge(done ? 'done' : pr.n ? 'in-progress' : 'ready', pr.n + ' / ' + pr.total) +
        '<span class="g">' + esc(j.g.name) + '</span><button type="button"' + (done || active ? '' : ' class="primary"') + ' data-v="group" data-id="' + esc(j.b.step + '/' + j.b.group) + '">' +
        (done ? 'Show' : pr.n ? 'Continue' : 'Start') + '</button></div>';
    }).join('');
    return '<div class="card"><h2 class="v3d-name">Torque jobs</h2><p class="sub">Press Start. The camera turns to face those bolts and numbers them. Then click each bolt on the engine, in order.</p>' + rows + '</div>';
  }

  function seg(attr, items, current) {
    return '<div class="seg">' + items.map(function (m) {
      return '<button type="button" data-v="' + attr + '" data-id="' + m[0] + '" class="' + (current === m[0] ? 'on' : '') + '" aria-pressed="' + (current === m[0]) + '">' + esc(m[1]) + '</button>';
    }).join('') + '</div>';
  }

  function toolbarHtml() {
    return seg('scene', [['vehicle', SCENES.vehicle.label], ['bench', SCENES.bench.label]], view.scene) + seg('mode', MODES, view.mode) +
      (view.scene === 'vehicle' ? '<label><input type="checkbox" data-v="ghost"' + (view.seeThrough ? ' checked' : '') + '> See-through body</label>' : '') +
      '<label>Explode <input type="range" min="0" max="1" step="0.01" value="' + view.explode + '" data-v="explode"></label>' +
      '<button type="button" data-v="reset">Reset view</button>';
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
    host.querySelector('.v3d-tools').innerHTML = toolbarHtml();
    host.querySelector('.v3d-panel').innerHTML = panelHtml(snap);
    host.querySelector('.v3d-job').innerHTML = view.group ? groupCard(snap) : '';
    showToast();
    paint();
  }

  function onClick(e) {
    var el = e.target.closest('[data-v]');
    if (!el || el.tagName === 'INPUT') return;
    var act = el.getAttribute('data-v'), id = el.getAttribute('data-id');
    if (act === 'mode') view.mode = id;
    else if (act === 'scene') setScene(id);
    else if (act === 'select') { view.selected = id; view.group = null; }
    else if (act === 'deselect') { view.selected = null; view.group = null; }
    else if (act === 'group') { var a = id.split('/'); focusGroup(a[0], a[1]); }
    else if (act === 'pull' && view.selected) view.pulled[view.selected] = !view.pulled[view.selected];
    else if (act === 'hide' && view.selected) view.hidden[view.selected] = !view.hidden[view.selected];
    else if (act === 'reset') { view.pulled = {}; view.hidden = {}; view.explode = 0; delete view.cams[view.scene]; applyCamera(); }
    else if (act === 'goto') { api.gotoStep(id); return; }
    else if (act === 'done') { api.setDone(id, true); return; }
    refresh();
  }

  function onInput(e) {
    var act = e.target.getAttribute('data-v');
    if (act === 'explode') view.explode = Number(e.target.value);
    else if (act === 'ghost') { view.seeThrough = e.target.checked; paint(); }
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
      '<div class="v3d-panel"></div><div class="v3d-toast" role="status"></div>' +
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

  return { mount: mount, unmount: unmount, view: view, openGroup: focusGroup, hasBolts: function (s, g) { return !!hostOf(s, g); }, _scene: function () { return S; }, setScene: function (n) { setScene(n); refresh(); },
    torqueBolt: function (step, group, index, hostId) { clickBolt({ step: step, group: group, index: index }, hostId); } };
})();
