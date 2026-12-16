/* Shadetree interface. All rules and maths live in engine.js; this file only draws and saves. */
(function () {
  'use strict';
  var E = window.Shadetree, D = window.SwapData;
  var KEY = 'shadetree.v3';
  var CARS = window.ShadetreeCars || { active: 'jeep', order: ['jeep'], data: { jeep: D } };
  var CAR = D.car || { id: 'jeep', name: 'Jeep', short: 'Jeep', noun: 'Jeep' };
  // What belongs to one car's project. Everything else in the save (money, the mentor level, customer work) belongs to the shop.
  var PROJECT = ['profile', 'done', 'bolts', 'checks', 'bom', 'wear', 'phys', 'repairs', 'tested', 'clock', 'spent', 'mishaps', 'mock', 'drive', 'damage', 'jobs', 'upgrades', 'symptoms', 'diagnosed', 'heat', 'yard'];
  var TABS = [['garage', 'Garage'], ['vehicle', 'Vehicle'], ['compat', 'Compatibility'], ['plan', 'Plan'], ['parts', 'Parts'],
    ['wear', 'Reuse or replace'], ['issues', 'Issues'], ['score', 'Scorecard'], ['data', 'Data check']];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  // level: how much the mentor helps. apprentice = stops mistakes, journeyman = reports them when a step is ticked off, master = silent until a test run.
  function fresh() {
    return { car: CARS.active, profile: clone(D.defaultProfile), done: {}, bolts: {}, checks: {}, bom: {}, wear: {},
      phys: { off: {}, wasOff: {}, flags: {}, gasket: {}, fresh: {}, links: {}, tags: {} }, level: 'journeyman', smart: true, repairs: 0, tested: false, clock: 0, spent: 0,
      mishaps: [], mock: { dx: 0, dy: 0, tilt: 0, tacked: false }, drive: { runs: 0, passed: false, last: null, trail: false },
      damage: {}, jobs: {}, upgrades: {}, symptoms: [], diagnosed: 0, heat: { cycles: 0 },
      budget: 6000, strictParts: false, cb: false, yard: { seed: Math.floor(Math.random() * 1e9) + 1, seen: {}, haggle: {}, engine: null } };
  }
  // Turn saved or imported data back into a full project, or null if it is not one.
  function adopt(s) {
    if (!(s && s.profile && s.profile.vehicle && s.profile.donor && s.profile.build)) return null;
    var f = fresh();
    s = Object.assign({}, f, s);
    s.car = CARS.active;
    if (s.profile.vehicle.model === 'Wrangler TJ') s.profile.vehicle.model = f.profile.vehicle.model;   // the owner's Jeep is a Sport
    s.phys = Object.assign({}, f.phys, s.phys);
    ['done', 'bolts', 'checks', 'bom', 'wear'].forEach(function (k) { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
    if (!Array.isArray(s.mishaps)) s.mishaps = [];
    s.mock = Object.assign({}, f.mock, s.mock);
    s.drive = Object.assign({}, f.drive, s.drive);
    if (!s.damage || typeof s.damage !== 'object') s.damage = {};
    if (!s.jobs || typeof s.jobs !== 'object') s.jobs = {};
    if (!s.upgrades || typeof s.upgrades !== 'object') s.upgrades = {};
    if (!Array.isArray(s.symptoms)) s.symptoms = [];
    s.heat = Object.assign({}, f.heat, s.heat); s.diagnosed = Number(s.diagnosed) || 0;
    s.clock = Number(s.clock) || 0; s.spent = Number(s.spent) || 0; s.repairs = Number(s.repairs) || 0;
    if (s.budget === undefined) s.budget = 6000;
    s.budget = Number(s.budget) || 0; s.strictParts = !!s.strictParts; s.cb = !!s.cb;
    if (!s.yard || !s.yard.seed) s.yard = { seed: Math.floor(Math.random() * 1e9) + 1, seen: {}, haggle: {}, engine: null };
    return s;
  }
  function load() {
    try { return adopt(JSON.parse(localStorage.getItem(KEY))) || fresh(); } catch (e) { return fresh(); }
  }
  // Ordered parts turn up after four hours of shop time. Sooner if you drive into town for them.
  var DELIVERY = 240;
  function deliveries() {
    Object.keys(state.bom || {}).forEach(function (id) {
      var b = state.bom[id];
      if (b.status !== 'ordered') { delete b.eta; return; }
      if (b.eta === undefined) b.eta = (state.clock || 0) + DELIVERY;
      if ((state.clock || 0) >= b.eta) { b.status = 'have'; delete b.eta; }
    });
  }
  // The parts a step needs that are not in hand yet: their names.
  function partsMissing(sid) {
    var step = D.steps.filter(function (s) { return s.id === sid; })[0];
    return ((step || {}).parts || []).filter(function (pid) { return D.parts[pid] && (state.bom[pid] || {}).status !== 'have'; }).map(function (pid) { return D.parts[pid].name; });
  }
  function save() { deliveries(); try { localStorage.setItem(KEY, JSON.stringify(home)); } catch (e) { /* storage unavailable */ } }

  // home: your own project, and what is saved. state: whatever is in the bay, which is a customer's truck while you have one of Walt's jobs.
  var home = load(), state = home;
  // Put the other car in the bay. This one's project is put away whole, the other one's is taken out (or started), and the page reloads on its data.
  function switchCar(to) {
    if (!CARS.data[to] || to === CARS.active) return 'same';
    if (home.cust) return 'cust';
    var keep = {}, g = home.garage || {};
    PROJECT.forEach(function (k) { keep[k] = home[k]; });
    g[CARS.active] = keep;
    var next = g[to];
    delete g[to];
    if (!next) { next = fresh(); next.profile = clone(CARS.data[to].defaultProfile); }
    PROJECT.forEach(function (k) { home[k] = next[k]; });
    home.garage = g; home.car = to; home.custQueue = null; home.custSeen = null; home.custRecent = [];
    try { localStorage.setItem(KEY, JSON.stringify(home)); } catch (e) { return 'nosave'; }
    location.reload();
    return 'ok';
  }
  // The car that is not in the bay: its data, and its project as it was left.
  function otherCar() {
    var id = CARS.order.filter(function (x) { return x !== CARS.active; })[0];
    if (!id) return null;
    var d = CARS.data[id], st = (home.garage || {})[id] || { profile: d.defaultProfile, done: {}, phys: { off: {} } };
    return { id: id, car: d.car, data: d, state: st };
  }
  function bay() { state = home.cust && home.cust.car ? (home.cust.car = adopt(home.cust.car) || fresh()) : home; }
  bay();
  // Who is waiting. Up to two at a time; the next one turns up after you have been out for a drive or put twenty minutes into your own Jeep.
  function custTier() { var n = home.custDone || 0; return n >= 7 ? 3 : n >= 3 ? 2 : 1; }
  function custArrive() {
    var list = D.drive.customers || [], q = (home.custQueue || []).filter(function (e) { return e && list[e.i]; }), seen = home.custSeen, changed = !home.custQueue || q.length !== home.custQueue.length;
    var due = !seen || (home.clock || 0) - seen.clock >= 20 || (home.outings || 0) > seen.outings;
    while (q.length < 2 && (due || !seen)) {
      var tier = custTier(), recent = home.custRecent || [], pool = [], i;
      for (i = 0; i < list.length; i++) if (list[i].tier <= tier && !q.some(function (e) { return e.i === i; }) && recent.indexOf(i) === -1) pool.push(i);
      if (!pool.length) for (i = 0; i < list.length; i++) if (list[i].tier <= tier && !q.some(function (e) { return e.i === i; })) pool.push(i);
      if (!pool.length) break;
      var pick = pool[Math.floor(Math.random() * pool.length)], o = list[pick];
      q.push({ i: pick, fault: o.faults ? o.faults[Math.floor(Math.random() * o.faults.length)] : null });
      changed = true;
      if (seen) due = false;                                                // one at a time after the first two
    }
    if (changed) { home.custQueue = q; home.custSeen = { clock: home.clock || 0, outings: home.outings || 0 }; save(); }
    return q;
  }
  function custBill(c) { if (c.bench) return c.bill + (c.fault === 'gasket' ? 50 : c.fault === 'order' || c.fault === 'over' ? 20 : 0); var def = D.drive.damage[c.dmg]; return def.cost + ((D.drive.repairs[def.job] || {}).part || 0); }
  // The joint a bench job turns on: { step, g (the fastener group), bolts }.
  function custJoint(c) {
    var a = c.bench.split('/'), step = E.activeSteps(E.buildContext(c.car.profile, D), D.steps).filter(function (s) { return s.id === a[0]; })[0];
    var g = step && step.fasteners.filter(function (f) { return f.id === a[1]; })[0];
    return g ? { step: a[0], g: g, bolts: ((c.car.bolts || {})[a[0]] || {})[a[1]] || [] } : null;
  }
  // The joint as the customer left it. snug: run in, never torqued. loose, over: two at the wrong figure. order: tightened backwards. missing: one never went back in. gasket: done right, on an old gasket.
  function custBolts(g, kind) {
    var n = g.qty, order = E.torqueOrder(g), vals = g.torque.stages || [g.torque.value], bolts = [], k = 0, i;
    if (!order) { order = []; for (i = 0; i < n; i++) order.push(i); }
    for (i = 0; i < n; i++) bolts.push({ s: 'in', log: [], k: [], oil: false, oilAt: 0, heat: true, prep: !!g.prep, hand: true, dmg: null });   // heat: not rusted in, they were out last month
    if (kind === 'snug') return bolts;
    (kind === 'order' ? [order.slice().reverse()] : [order]).forEach(function (seq) { vals.forEach(function (v) { seq.forEach(function (x) { bolts[x].log.push(v); bolts[x].k.push(++k); }); }); });
    var fin = vals[vals.length - 1], two = n > 2 ? [order[1], order[n - 2]] : [order[0]];
    if (kind === 'loose') two.forEach(function (x) { bolts[x].log[bolts[x].log.length - 1] = Math.round(fin * 0.6); });
    if (kind === 'over') two.forEach(function (x) { bolts[x].log[bolts[x].log.length - 1] = Math.round(fin * 1.3); });
    if (kind === 'missing') bolts[order[n - 1]] = { s: 'out', log: [], k: [], oil: false, oilAt: 0, heat: true, prep: false, hand: false, dmg: null };
    return bolts;
  }
  var CUST_HOW = { gasket: 'Bolts out, part off, new gasket on, part back on. Then every bolt to its figure, in order.',
    missing: 'One never went back in. Start it by hand, run it in, torque it. If the joint still is not right, back them all off and do it again in order.',
    snug: 'They were run in and left. Torque every one to its figure, in order.' };
  var CUST_REDO = 'You cannot tell which ones are right, so none of them are. Back every one off, start each by hand (thread locker first where the joint calls for it), run them in, then torque them in order. If the part comes free with the last bolt, it gets a new gasket before it goes back on.';
  // Is the customer's fault fixed? Truck: the damage is gone. Engine: the cause is known and every fastener of the joint is right.
  function custFixed() {
    var c = home.cust;
    if (!c.bench) return !c.car.damage[c.dmg];
    var j = custJoint(c), sym = c.car.symptoms[0] || {};
    return !!j && !!sym.solved && !c.car.phys.off[sym.part] && j.bolts.length === j.g.qty && j.bolts.every(function (b) { return b.s === 'in' && b.log.length; }) &&
      !E.testRun(E.buildContext(c.car.profile, D), D, c.car).symptoms.some(function (s) { return s.part === sym.part; });
  }
  // Your share of the bill: 10% for being there, up to 40% for finding it yourself (10 less a wrong guess, none if told), 50% for doing the repair yourself.
  function custShare(c, byWalt) {
    var s = (c.car.symptoms || [])[0] || {}, diag = s.told ? 0 : Math.max(0, 40 - 10 * (c.wrong || 0));
    return { base: 10, diag: diag, fix: byWalt ? 0 : 50, pct: 10 + diag + (byWalt ? 0 : 50), found: !!s.solved, told: !!s.told, wrong: c.wrong || 0 };
  }
  function custSettle(byWalt) {
    var c = home.cust, bill = custBill(c), sh = custShare(c, byWalt), pay = Math.round(bill * sh.pct / 100);
    home.budget = (home.budget || 0) + pay; home.custDone = (home.custDone || 0) + 1; home.custEarned = (home.custEarned || 0) + pay;
    home.cust = null; state = home;
    return { who: c.who, bill: bill, pay: pay, share: sh, byWalt: !!byWalt };
  }
  var ui = { tab: 'garage', open: {}, errors: {} };
  var fromHash = location.hash.replace('#', '');
  if (TABS.some(function (t) { return t[0] === fromHash; })) ui.tab = fromHash;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ctx() { var c = E.buildContext(state.profile, D); c.job = state.jobs || {}; c.up = state.upgrades || {}; return c; }       // job: road repairs in hand, which put their parts on the model
  function badge(cls, text) { return '<span class="badge ' + esc(cls) + '">' + esc(text || cls) + '</span>'; }
  function num(n) { return n == null ? '-' : Number(n).toLocaleString(); }

  // ---------- garage ----------
  function field(label, path, type, opts) {
    var v = path.split('.').reduce(function (o, k) { return o[k]; }, state.profile);
    if (type === 'check') {
      return '<div class="field check"><label><input type="checkbox" data-path="' + path + '"' + (v ? ' checked' : '') + '> ' + esc(label) + '</label></div>';
    }
    var input;
    if (type === 'select') {
      input = '<select data-path="' + path + '">' + Object.keys(opts).map(function (k) {
        return '<option value="' + esc(k) + '"' + (k === String(v) ? ' selected' : '') + '>' + esc(opts[k]) + '</option>';
      }).join('') + '</select>';
    } else {
      input = '<input type="number" step="any" data-path="' + path + '" data-num="1" value="' + esc(v) + '">';
    }
    return '<div class="field"><label>' + esc(label) + '</label>' + input + '</div>';
  }

  function transOptions() {
    var o = {};
    Object.keys(D.transmissions).forEach(function (k) { o[k] = D.transmissions[k].name; });
    return o;
  }

  // ---------- playing together ----------
  var NET = window.ShadetreeNet || null;
  function renderNet() {
    var html = '<h2>Play together</h2><div class="card">';
    if (!NET || !NET.available) return html + '<p class="sub">The part that connects players did not load. Check that the <code>vendor</code> folder is next to index.html.</p></div>';
    var s = NET.state(), sv = NET.saved();
    html += '<p>Drive the same roads as your friends. One of you hosts a room and reads out the code; the others join with it. Everybody keeps their own Jeep, their own project and their own save, exactly as when playing alone: nothing you do in a room is lost when you leave it. A CB radio from the parts counter in town lets you talk to anyone else who has one.</p>';
    if (s.status === 'open') {
      html += '<p>Room <strong style="font-size:1.4em;letter-spacing:.12em">' + esc(s.code) + '</strong> ' + (s.role === 'host' ? 'Give this code to the others. The room closes when you leave.' : 'You are in.') + '</p>' +
        '<div class="rule">' + badge('done', 'you') + '<strong>' + esc(s.name) + '</strong>' + (state.cb ? ' ' + badge('ready', 'CB') : '') + '</div>' +
        s.peers.map(function (p) { return '<div class="rule">' + badge('locked', 'driver') + '<strong>' + esc(p.name) + '</strong>' + (p.cb ? ' ' + badge('ready', 'CB') : '') + '</div>'; }).join('') +
        '<div class="actions"><button type="button" data-act="netleave">Leave the room</button></div><p class="sub">You see each other on a drive: Vehicle tab, Go driving. Round the shop you pass through each other. Once you are both out past the gate, Jeeps are solid: hit one and you both take the damage.</p>';
    } else if (s.status === 'opening') {
      html += '<p>Connecting&hellip;</p><div class="actions"><button type="button" data-act="netleave">Cancel</button></div>';
    } else {
      html += '<div class="actions"><label>Your name <input type="text" id="netname" maxlength="20" value="' + esc(sv.name) + '" style="width:11em"></label>' +
        '<button type="button" class="primary" data-act="nethost">Host a room</button>' +
        '<label>or a code <input type="text" id="netcode" maxlength="5" value="' + esc(sv.code) + '" style="width:6em;text-transform:uppercase"></label><button type="button" data-act="netjoin">Join</button>' +
        '<span class="why">' + esc(s.error) + '</span></div>';
    }
    return html + '<p class="sub">Players are introduced to each other by a public service (PeerJS). After that, positions, CB messages and voices go straight between your browsers. Nothing is stored anywhere.</p></div>';
  }
  if (NET) ['status', 'peers'].forEach(function (ev) { NET.on(ev, function () { if (ui.tab === 'garage' && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render(); else renderTabs(); }); });

  // The cars in the garage, and the button that swaps them over.
  function carsCard() {
    if (CARS.order.length < 2) return '';
    return '<h2>The cars</h2><div class="card">' + CARS.order.map(function (id) {
      var c = CARS.data[id].car, here = id === CARS.active;
      return '<div class="rule">' + badge(here ? 'done' : 'locked', here ? 'in the bay' : 'out front') + '<strong>' + esc(c.name) + '</strong>' +
        (here ? '' : ' <button type="button" data-act="car" data-id="' + esc(id) + '"' + (home.cust ? ' disabled' : '') + '>Bring it into the bay</button>') + '</div>';
    }).join('') + '<p class="sub">' + (home.cust ? 'Finish the customer job, or hand it back, before swapping cars.' : 'Each car keeps its own project and its own damage. The one you are not working on waits on the apron out front. Money is shared.') + '</p></div>';
  }
  // A car that describes its own Garage page: sections of [label, path, type, options].
  function garageTop(g) {
    return '<p class="lead">' + esc(g.intro) + '</p>' + g.sections.map(function (s) {
      return '<h2>' + esc(s.title) + '</h2><div class="card"><div class="grid">' + s.fields.map(function (f) {
        return field(f[0], f[1], f[2], f[3] === 'transmissions' ? transOptions() : f[3] ? D.labels[f[3]] : null);
      }).join('') + '</div></div>';
    }).join('');
  }
  function renderGarage() {
    var top = D.garage ? garageTop(D.garage) : '<p class="lead">Describe the Jeep as it sits today and the engine going in. Everything else in the app is worked out from this page. These starting values are assumptions; change them to match the real vehicle.</p>' +
      '<h2>The Jeep</h2><div class="card"><div class="grid">' +
      field('Model year', 'vehicle.year') + field('Odometer (miles)', 'vehicle.odometer') +
      field('Rear axle', 'vehicle.rearAxle', 'select', D.labels.rearAxle) + field('Axle gear ratio', 'vehicle.axleRatio') +
      field('Tire diameter (inches)', 'vehicle.tireDiameter') + field('Suspension lift (inches)', 'vehicle.liftInches') +
      field('Emissions rules where it is registered', 'vehicle.emissions', 'select', D.labels.emissions) +
      field('Has air conditioning', 'vehicle.hasAC', 'check') +
      '</div><h3>Already done to it</h3><div class="grid">' +
      field('Slip-yoke eliminator', 'vehicle.mods.sye', 'check') + field('Double-cardan rear driveshaft', 'vehicle.mods.cvRearShaft', 'check') +
      field('V8 swap radiator', 'vehicle.mods.swapRadiator', 'check') + field('Electric fan', 'vehicle.mods.electricFan', 'check') +
      '</div></div>' +
      '<h2>The donor engine</h2><div class="card"><p>' + esc(D.engines[state.profile.donor.engine].name) + '</p><div class="grid">' +
      field('Donor truck model year', 'donor.year') + field('Donor mileage', 'donor.mileage') +
      field('Comes with harness, computer and accessories', 'donor.complete', 'check') +
      '</div></div>';
    return carsCard() + top + '<h2>Money and parts</h2><div class="card"><div class="grid">' +
      '<label class="field"><span>Budget ($)</span><input type="number" min="0" step="100" data-game="budget" value="' + esc(state.budget) + '"></label>' +
      '<label class="field check"><input type="checkbox" data-game="strictParts"' + (state.strictParts ? ' checked' : '') + '><span>A step only counts as done when its parts are in hand</span></label>' +
      '</div><p class="sub">$' + num(state.spent || 0) + ' spent so far. Going over budget costs points on the Scorecard. Parts marked Ordered arrive after four hours of shop time, or straight away if you drive into town for them.</p>' +
      (D.garage ? '' : state.yard.engine ? '<p>Engine in use: pulled from a ' + esc(state.yard.engine.truck) + ' at a junkyard, ' + num(state.yard.engine.miles) + ' miles, $' + num(state.yard.engine.price) + '.</p>' : '<p class="sub">The engine came with the donor truck. There are two junkyards out past the test road if you would rather pick your own.</p>') +
      '</div>' +
      (D.garage ? '' : '<h2>Build choices</h2><div class="card"><div class="grid">' +
      field('Transmission', 'build.transmission', 'select', transOptions()) +
      field('Gauges', 'build.gauges', 'select', D.labels.gauges) +
      '</div></div>') +
      renderNet() +
      '<h2>Project file</h2><div class="card"><p>Your project and progress are kept in this browser. Save a copy to a file to back it up or send it to someone else.</p>' +
      '<div class="actions"><button type="button" class="primary" data-act="export">Save project to a file</button>' +
      '<label class="filebtn">Load a project file <input type="file" id="importfile" accept=".json,application/json"></label>' +
      '<span class="why" id="importmsg">' + esc(ui.importMsg || '') + '</span></div>' +
      '<h3>Or as text</h3><p class="sub">If saving a file does nothing where this is hosted, copy the project as text and keep it in a note or an email. Paste one here to load it.</p>' +
      '<textarea id="projecttext" rows="4" aria-label="Project as text" placeholder="Paste a project here"></textarea>' +
      '<div class="actions"><button type="button" data-act="copytext">Copy this project as text</button><button type="button" data-act="loadtext">Load the pasted text</button></div></div>';
  }

  // ---------- compatibility ----------
  function tile(k, v, s) { return '<div class="tile"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div><div class="s">' + esc(s || '') + '</div></div>'; }

  function renderCompat() {
    var c = ctx(), res = E.evaluateRules(c, D.rules), v = E.verdict(res);
    var throttle = { cable: 'Cable', dbw: 'Electronic', unknown: 'Unknown' }[c.calc.throttle];
    var html = '<div class="card verdict' + (v.feasible ? '' : ' no') + '"><strong>' +
      (v.feasible ? (D.garage ? 'This job can be done.' : 'This swap can be done.') : 'Not workable as configured.') + '</strong><br>' +
      v.blockers + ' blocking, ' + v.required + ' required changes, ' + v.warnings + ' warnings, ' + v.open + ' open questions still to research.</div>';
    html += D.garage ? '<div class="tiles">' + tile('Cruise at 65 mph', num(c.calc.rpm65) + ' rpm', 'In top gear. Calculated.') +
      tile('First gear overall', c.calc.crawl + ' : 1', 'First gear times the axle ratio. Calculated.') + tile('Sockets', 'Inch', 'Nothing on this car is metric.') + '</div>' : '<div class="tiles">' +
      tile('Cruise at 65 mph', num(c.calc.rpm65) + ' rpm', 'Was ' + num(c.calc.rpm65Stock) + ' rpm. Calculated.') +
      tile('Crawl ratio', c.calc.crawl + ' : 1', 'Was ' + c.calc.crawlStock + ' : 1. Calculated.') +
      tile('Donor throttle', throttle, 'Typical for the donor year. Confirm on the engine.') +
      tile('Donor computer', c.calc.pcm, 'Typical for the donor year.') + '</div>';
    var systems = [];
    res.forEach(function (r) { if (systems.indexOf(r.system) === -1) systems.push(r.system); });
    systems.forEach(function (sys) {
      html += '<h2>' + esc(sys) + '</h2><div class="card">';
      res.filter(function (r) { return r.system === sys; }).forEach(function (r) {
        html += '<div class="rule' + (r.satisfied ? ' sat' : '') + '">' +
          (r.satisfied ? badge('covered', 'already covered') : badge(r.severity, r.severity === 'open' ? 'open question' : r.severity)) +
          '<strong>' + esc(r.title) + '</strong> ' + badge(r.confidence, r.confidence + ' confidence') +
          '<p>' + esc(r.detail) + '</p></div>';
      });
      html += '</div>';
    });
    return html;
  }

  // ---------- plan ----------
  function torqueText(g, bolts) {
    if (g.remove) return 'Removal. All ' + g.qty + ' come out.';
    if (!E.hasSpec(g)) return badge('needs', 'needs spec') + ' Look this up before tightening.';
    if (g.torque.stages) {
      var pass = Math.min(E.currentPass(g, bolts), g.torque.stages.length - 1);
      var done = E.groupComplete(g, bolts);
      return g.torque.stages.map(function (t, i) {
        var s = t + ' ' + g.torque.unit;
        return (!done && i === pass) ? '<strong>' + esc(s) + '</strong>' : '<span class="sub">' + esc(s) + '</span>';
      }).join(' &rarr; ') + ' <span class="sub">(' + g.torque.stages.length + ' passes)</span>';
    }
    return '<strong>' + esc(g.torque.value + ' ' + g.torque.unit) + '</strong>';
  }

  function boltSvg(step, g, bolts, readOnly) {
    var counts = bolts.map(E.passCount);
    var n = g.qty, p = g.pattern || {}, R = 15, pts = [], w, h, i;
    if (p.layout === 'circle') {
      var rad = Math.max(42, n * 9);
      w = h = rad * 2 + 60;
      for (i = 0; i < n; i++) {
        var a = -Math.PI / 2 + i * 2 * Math.PI / n;
        pts.push([w / 2 + rad * Math.cos(a), h / 2 + rad * Math.sin(a)]);
      }
    } else {
      var rows = p.rows || 1, cols = Math.ceil(n / rows);
      w = cols * 44 + 24; h = rows * 44 + 24;
      for (i = 0; i < n; i++) pts.push([34 + (i % cols) * 44, 34 + Math.floor(i / cols) * 44]);
    }
    var order = E.torqueOrder(g), passes = E.passesFor(g), next = E.nextInOrder(g, bolts);
    var out = '<svg class="bolts" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="group" aria-label="' + esc(g.name) + '">';
    pts.forEach(function (pt, b) {
      var cls = counts[b] >= passes ? 'full' : (counts[b] > 0 ? 'part' : '');
      if (b === next) cls += ' next';
      var label = order ? order.indexOf(b) + 1 : '';
      out += '<g class="' + cls + (readOnly ? ' ro' : '') + '" ' + (readOnly ? '' : 'data-act="torque" ') + 'data-step="' + esc(step.id) + '" data-group="' + esc(g.id) + '" data-bolt="' + b + '">' +
        '<title>' + (order ? 'Position ' + label + ' in the tightening order' : 'Bolt ' + (b + 1)) + ', ' + counts[b] + ' of ' + passes + ' passes</title>' +
        '<circle cx="' + pt[0].toFixed(1) + '" cy="' + pt[1].toFixed(1) + '" r="' + R + '"/>' +
        '<text x="' + pt[0].toFixed(1) + '" y="' + pt[1].toFixed(1) + '">' + label + '</text></g>';
    });
    return out + '</svg>';
  }

  function renderFastener(step, g) {
    var where = E.boltHost(D, step.id, g.id, ctx());
    var counts = E.boltsFor(state, step.id, g, !!(where && where.spec.asFound));
    var sock = g.socket ? E.socketById(g.socket) : null;
    var err = ui.errors[step.id + '/' + g.id];
    var order = E.torqueOrder(g);
    var on3d = !!(window.ShadetreeView && window.ShadetreeView.hasBolts(step.id, g.id));
    return '<div class="fast">' + (g.remove ? '' : boltSvg(step, g, counts, on3d)) + '<div class="spec">' +
      '<div class="n">' + esc(g.name) + ' <span class="sub">&times; ' + g.qty + '</span></div>' +
      '<div class="d">' + esc(g.size) + (sock ? ' &middot; ' + esc(sock.label) + ' socket' : '') + (g.remove ? '' : order ? ' &middot; tighten in the numbered order' : ' &middot; any order') +
      (g.handStart ? ' &middot; start by hand' : '') + '</div>' +
      '<div class="tq">' + torqueText(g, counts) + '</div>' +
      '<div>' + badge(g.confidence, g.confidence + ' confidence') + (g.verified ? badge('done', 'verified') : badge('unverified')) + '</div>' +
      (g.note ? '<div class="d">' + esc(g.note) + '</div>' : '') +
      (err ? '<div class="err">' + esc(err) + '</div>' : '') +
      (on3d ? '<div class="d">' + (g.remove ? 'Undo these on the 3D model.' : 'This diagram is your reference. The work happens on the 3D model.') + '</div><div class="actions"><button type="button" class="primary" data-act="model" data-step="' + esc(step.id) + '" data-group="' + esc(g.id) + '">Go to these on the 3D model</button></div>' :
        '<div class="d">Not on the 3D model yet. Click each bolt here as you torque it.</div>') +
      '</div></div>';
  }

  function renderCheck(step, c) {
    var v = (state.checks[step.id] || {})[c.id];
    if (c.type === 'phys') {
      var was = E.matches(c.needs, E.physCtx(state));
      return '<div class="chk"><span class="res ' + (was ? 'pass' : '') + '">' + (was ? '\u2713' : '\u25cb') + '</span> ' + esc(c.label) +
        (was ? '' : ' <span class="range">Do this on the 3D model. It ticks itself.</span>') + '</div>';
    }
    if (c.type === 'confirm') {
      return '<div class="chk"><label><input type="checkbox" data-check="' + esc(step.id) + '/' + esc(c.id) + '"' + (v === true ? ' checked' : '') + '> ' + esc(c.label) + '</label></div>';
    }
    var r = E.checkResult(c, v);
    return '<div class="chk"><label>' + esc(c.label) + ' <input type="number" step="any" data-measure="' + esc(step.id) + '/' + esc(c.id) + '" value="' + esc(v == null ? '' : v) + '"> ' + esc(c.unit) + '</label>' +
      '<span class="range">Spec ' + c.min + ' to ' + c.max + ' ' + esc(c.unit) + '</span>' +
      badge(c.confidence, c.confidence + ' confidence') +
      (r === 'pass' ? '<span class="res pass">In spec</span>' : r === 'fail' ? '<span class="res fail">OUT OF SPEC. Do not continue until this is fixed.</span>' : '') + '</div>';
  }

  var STATUS_LABEL = { locked: 'locked', ready: 'ready', 'in-progress': 'in progress', done: 'done', failed: 'failed check', 'out-of-order': 'out of order' };

  function renderStep(step, byId) {
    var st = E.stepStatus(step, state), open = !!ui.open[step.id];
    var html = '<div id="step-' + esc(step.id) + '" class="step ' + st.status + '"><button type="button" class="step-head" data-act="toggle" data-step="' + esc(step.id) + '" aria-expanded="' + open + '">' +
      badge(st.status, STATUS_LABEL[st.status]) + '<span class="t">' + esc(step.title) + '</span><span class="sub">' + (open ? 'Hide' : 'Show') + '</span></button>';
    if (!open) return html + '</div>';
    html += '<div class="step-body"><p>' + esc(step.detail) + '</p>';
    if (st.missing.length) {
      html += '<div class="wait">Finish first: ' + st.missing.map(function (id) { return esc(byId[id].title); }).join('; ') + '</div>';
    }
    (step.tips || []).forEach(function (t) { html += '<div class="tip">' + esc(t) + '</div>'; });
    step.fasteners.forEach(function (g) { html += renderFastener(step, g); });
    if (step.checks.length) html += '<h3>Checks</h3>' + step.checks.map(function (c) { return renderCheck(step, c); }).join('');
    html += '<div class="actions">';
    if (state.done[step.id]) {
      html += '<button type="button" data-act="undo" data-step="' + esc(step.id) + '">Mark not done</button>';
    } else {
      var lacking = state.strictParts ? partsMissing(step.id) : [];
      if (lacking.length) st = Object.assign({}, st, { canComplete: false });
      var why = lacking.length ? 'Not in hand yet: ' + lacking.join('; ') + '. Mark them Have on the Parts tab.' : st.missing.length ? 'Earlier steps are not finished.' : (!st.fastenersOk && !st.canComplete) ? 'Some bolts are not torqued.' :
        st.failed ? 'A measurement is out of spec.' : !st.checksOk ? 'Some checks are not ticked or measured.' : '';
      html += '<button type="button" class="primary" data-act="complete" data-step="' + esc(step.id) + '"' + (st.canComplete ? '' : ' disabled') + '>Mark step done</button>' +
        '<span class="why">' + esc(why) + '</span>';
    }
    return html + '</div></div></div>';
  }

  function renderPlan() {
    var steps = E.activeSteps(ctx(), D.steps), byId = {};
    steps.forEach(function (s) { byId[s.id] = s; });
    var doneCount = steps.filter(function (s) { return state.done[s.id]; }).length;
    var html = '<p class="lead">Steps unlock as the ones before them are finished. A step cannot be marked done until every bolt is torqued in order and every check passes.</p>' +
      '<div class="progress"><div style="width:' + (100 * doneCount / steps.length).toFixed(1) + '%"></div></div>' +
      '<div class="sub">' + doneCount + ' of ' + steps.length + ' steps done</div>';
    D.phases.forEach(function (ph) {
      var list = steps.filter(function (s) { return s.phase === ph.id; });
      if (!list.length) return;
      html += '<h2>' + esc(ph.id) + '. ' + esc(ph.title) + '</h2>' + list.map(function (s) { return renderStep(s, byId); }).join('');
    });
    return html;
  }

  // ---------- parts ----------
  var SOURCE = { donor: 'Donor truck', kit: 'Swap vendor', new: 'Parts store', fab: 'Custom made', junkyard: 'Junkyard' };

  function renderParts() {
    var lines = E.buildBom(ctx(), D, state), total = 0, unpriced = 0, have = 0;
    lines.forEach(function (l) {
      var s = state.bom[l.id] || {};
      if (s.status === 'have') have++;
      if (s.price !== undefined && s.price !== '' && !isNaN(Number(s.price))) total += Number(s.price); else unpriced++;
    });
    var html = '<p class="lead">This list is built from your ' + esc(CAR.noun) + ', your build choices and your reuse-or-replace decisions. It changes when they change. Enter prices as you get quotes; none are guessed here.</p>' +
      '<div class="tiles">' + tile('Lines', lines.length, have + ' in hand') + tile('Priced so far', '$' + num(total), unpriced + ' lines with no price yet') + '</div>';
    var systems = [];
    lines.forEach(function (l) { var s = l.part.system || 'Other'; if (systems.indexOf(s) === -1) systems.push(s); });
    systems.forEach(function (sys) {
      html += '<h2>' + esc(sys) + '</h2><div class="card"><table><thead><tr><th>Part</th><th>Qty</th><th>Where from</th><th>Status</th><th class="num">Price ($)</th></tr></thead><tbody>';
      lines.filter(function (l) { return (l.part.system || 'Other') === sys; }).forEach(function (l) {
        var s = state.bom[l.id] || {}, status = s.status || 'need';
        html += '<tr class="' + esc(status) + '"><td>' + esc(l.part.name) + '<div class="sub">Needed for: ' + esc(l.reasons.join('; ')) + '</div></td>' +
          '<td>' + l.qty + '</td><td>' + esc(SOURCE[l.part.source] || '') + '</td>' +
          '<td><select data-bom="' + esc(l.id) + '" aria-label="Status">' + ['need', 'ordered', 'have'].map(function (o) {
            return '<option value="' + o + '"' + (o === status ? ' selected' : '') + '>' + { need: 'Need', ordered: 'Ordered', have: 'Have' }[o] + '</option>';
          }).join('') + '</select>' + (status === 'ordered' && s.eta !== undefined ? '<div class="sub">Arrives after ' + Math.max(0, Math.round(s.eta - (state.clock || 0))) + ' more min of shop time, or collect it in town</div>' : '') + '</td>' +
          '<td class="num"><input type="number" min="0" step="any" data-price="' + esc(l.id) + '" value="' + esc(s.price == null ? '' : s.price) + '" aria-label="Price"></td></tr>';
      });
      html += '</tbody></table></div>';
    });
    return html;
  }

  // ---------- wear ----------
  function renderWear() {
    var list = E.evaluateWear(ctx(), D.consumables, state);
    var html = '<p class="lead">For each wearing part, the app recommends replacing it if it is past its service life, hard to reach later, or a known weak point. Service lives here are rules of thumb, not manufacturer figures. Change the mileage if you know a part is newer than the vehicle.</p>' +
      '<div class="card"><table><thead><tr><th>Part</th><th>Miles on it</th><th>Recommendation</th><th>Your call</th></tr></thead><tbody>';
    list.forEach(function (w) {
      var c = w.item;
      html += '<tr><td>' + esc(c.name) + '<div class="sub">' + (c.on === 'donor' ? 'Donor engine' : esc(CAR.short)) +
        (c.lifeMiles ? ' &middot; life about ' + num(c.lifeMiles) + ' miles' : '') + '</div>' +
        (c.note ? '<div class="sub">' + esc(c.note) + '</div>' : '') + '</td>' +
        '<td><input type="number" min="0" step="1000" data-wearmiles="' + esc(c.id) + '" value="' + esc(w.miles) + '" aria-label="Miles on this part"></td>' +
        '<td>' + badge(w.recommendation === 'replace' ? 'required' : 'done', w.recommendation) + '<div class="sub">' + esc(w.reason) + '</div></td>' +
        '<td><div class="seg">' + ['replace', 'reuse'].map(function (d) {
          return '<button type="button" data-act="wear" data-id="' + esc(c.id) + '" data-decision="' + d + '" class="' + (w.decision === d ? 'on' : '') + '" aria-pressed="' + (w.decision === d) + '">' + (d === 'replace' ? 'Replace' : 'Reuse') + '</button>';
        }).join('') + '</div>' + (w.acceptedRisk ? '<div class="risk">Reusing against the recommendation. Logged under Issues.</div>' : '') + '</td></tr>';
    });
    return html + '</tbody></table></div>';
  }

  // ---------- issues ----------
  function renderIssues() {
    var issues = E.projectIssues(ctx(), D, state);
    if (!issues.length) return '<p class="lead">Nothing flagged. Steps done out of order, measurements out of spec and parts reused against the recommendation will appear here.</p>';
    return '<p class="lead">Things the app thinks you should look at again.</p><div class="card">' + issues.map(function (i) {
      return '<div class="rule">' + badge(i.level) + '<strong>' + esc(i.where) + '</strong><p>' + esc(i.text) + '</p></div>';
    }).join('') + '</div>';
  }

  // ---------- scorecard ----------
  function renderScore() {
    var sc = E.score(ctx(), D, state), h = Math.floor((state.clock || 0) / 60), m = Math.round((state.clock || 0) % 60);
    return '<p class="lead">The job judged the way a shop would judge it: time, money, damage, and work that comes back. ' +
      (sc.finished ? 'Every step is done. This is the final result.' : 'This is the running score for the work so far: ' + sc.done + ' of ' + sc.steps + ' steps done.') + '</p>' +
      '<div class="tiles">' + tile('Score', sc.total + ' / 100', 'Target: ' + sc.target + ' for Master mechanic') + tile('Grade', sc.grade, 'Mentor: ' + state.level) +
      tile('Shop time', (h ? h + ' h ' : '') + m + ' min', 'Par for the work touched: ' + sc.par + ' min') + tile('Spent', '$' + (state.spent || 0), 'Parts and repairs') +
      tile('Driving test', state.drive.passed ? 'Passed' : state.drive.runs ? 'Not yet' : 'Not driven', state.drive.runs + ' drive' + (state.drive.runs === 1 ? '' : 's') + ' so far' + (state.drive.trail ? ', trail done' : '') + '. Vehicle tab, Go driving.') + '</div>' +
      '<div class="card"><table><thead><tr><th>What</th><th>How it went</th><th>Points</th></tr></thead><tbody>' + sc.lines.map(function (l) {
        return '<tr><td>' + esc(l.label) + '</td><td>' + esc(l.detail) + '</td><td>' + (l.points > 0 ? '+' : '') + l.points + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="sub">Grades: 90 Master mechanic, 75 Journeyman, 60 Apprentice, below that a Comeback. Par times, costs and penalties are game values.</p>';
  }

  // ---------- data check ----------
  // ---------- findings: figures somebody has checked against a real source ----------
  // Kept apart from the project, so Reset project does not lose them. They are laid over the drafts every time they change.
  var FKEY = 'shadetree.findings' + (CARS.active === 'jeep' ? '' : '.' + CARS.active);
  var findings = (function () {
    try { var f = JSON.parse(localStorage.getItem(FKEY)); if (f && f.items && Array.isArray(f.gaps)) return f; } catch (err) { /* start empty */ }
    return { by: '', items: {}, gaps: [] };
  })();
  function findingList() {
    var mine = Object.keys(findings.items).map(function (id) { return findings.items[id]; });
    return mine.concat(findings.gaps.map(function (g) { return { kind: 'gap', step: g.step, text: g.text, source: g.source }; }));
  }
  function layFindings() { return E.applyFindings(D, (D.verified || []).concat(findingList())); }
  function saveFindings() { try { localStorage.setItem(FKEY, JSON.stringify(findings)); } catch (err) { /* storage may be off */ } return layFindings(); }
  function findingsText() {
    return JSON.stringify({ app: 'shadetree-findings', by: findings.by, saved: new Date().toISOString().slice(0, 10), items: findingList() }, null, 1);
  }
  function loadFindingsText(text) {
    var raw;
    try { raw = JSON.parse(text); } catch (err) { return 'That is not findings copied from Shadetree.'; }
    if (!raw || raw.app !== 'shadetree-findings' || !Array.isArray(raw.items)) return 'That is not findings copied from Shadetree.';
    var n = 0;
    raw.items.forEach(function (f) {
      if (!f || !f.kind) return;
      if (f.kind === 'gap') { if (f.step && f.text && !findings.gaps.some(function (g) { return g.step === f.step && g.text === f.text; })) { findings.gaps.push({ step: f.step, text: f.text, source: f.source || '' }); n++; } }
      else if (f.key) { findings.items[f.kind + '|' + f.key] = f; n++; }
    });
    var r = saveFindings();
    return n + ' finding' + (n === 1 ? '' : 's') + ' loaded.' + (r.rejected.length ? ' ' + r.rejected.length + ' could not be used.' : '');
  }
  layFindings();

  function torqueText(t) { return !t || (t.value == null && !t.stages) ? 'not known' : t.stages ? t.stages.join(', then ') + ' ' + t.unit : t.value + ' ' + t.unit; }
  // The state of one item: verified by the project, verified by you, entered but not usable yet, or still a draft.
  function findState(x) {
    var mine = findings.items[x.kind + '|' + x.key], it = x.item;
    if (!mine) return it.verified ? ['done', 'verified'] : ['locked', 'draft'];
    var has = x.kind === 'fastener' ? (mine.text || '') !== '' : (mine.min !== undefined && mine.min !== '') || (mine.max !== undefined && mine.max !== '');
    var reads = x.kind === 'fastener' ? !!E.parseTorque(mine.text) : mine.min !== '' && mine.max !== '' && Number(mine.min) < Number(mine.max);
    if (has && !reads) return ['error', x.kind === 'fastener' ? 'cannot read it' : 'needs low and high'];
    if (has && !mine.source) return ['warning', 'needs a source'];
    if (has) return ['done', 'verified by you'];
    return ['warning', 'note only'];
  }
  function findRow(x) {
    var it = x.item, id = x.kind + '|' + x.key, mine = findings.items[id] || {}, st = findState(x);
    var only = (x.when || {})['build.transmission'] === '4l60e' ? ' (automatic only)' : (x.when || {})['build.transmission'] === 'ax15' ? ' (manual only)' : '';
    function inp(field, ph, w, num) {
      return '<input ' + (num ? 'type="number" step="any" ' : 'type="text" ') + 'data-find="' + esc(id) + '" data-field="' + field + '" placeholder="' + esc(ph) + '" value="' + esc(mine[field] === undefined ? '' : mine[field]) +
        '" style="width:' + w + '" aria-label="' + esc((x.kind === 'fastener' ? it.name : it.label) + ': ' + ph) + '">';
    }
    var draft = x.kind === 'fastener' ? it._draft : it._draft, sock = x.kind === 'fastener' ? E.socketById(draft.socket) : null;
    var head = x.kind === 'fastener' ?
      '<strong>' + esc(it.name) + '</strong>' + esc(only) + '<br><span class="sub">' + esc(x.stepTitle) + ' &middot; ' + it.qty + ' &times; ' + esc(draft.size) + (sock ? ' &middot; ' + esc(sock.label) : '') +
        ' &middot; draft: ' + esc(torqueText(draft.torque)) + (it.source && !findings.items[id] ? ' &middot; now ' + esc(torqueText(it.torque)) + ', from ' + esc(it.source) : '') + '</span>' :
      '<strong>' + esc(it.label) + '</strong>' + esc(only) + '<br><span class="sub">' + esc(x.stepTitle) + ' &middot; draft: ' + draft.min + ' to ' + draft.max + ' ' + esc(it.unit) + '</span>';
    var fields = x.kind === 'fastener' ? inp('text', 'e.g. 37 lb-ft', '9em') + inp('qty', 'count', '5em', true) : inp('min', 'lowest', '6em', true) + inp('max', 'highest', '6em', true);
    return '<div class="find"><div class="what">' + head + '</div><div class="fields">' + fields + inp('source', 'manual and page', '13em') +
      '<span class="fstate">' + badge(st[0], st[1]) + '</span></div></div>';
  }
  function renderData() {
    var a = E.dataAudit(D), open = D.rules.filter(function (r) { return r.severity === 'open'; }), items = E.lookupItems(D);
    var SECT = [['truck', 'Donor truck manual', 'The 2002 full-size GM pickup with the 5.3L V8 and the four-speed automatic.'],
      ['jeep', 'Jeep manual', 'The 1998 Wrangler with the 4.0L six, the five-speed manual and the part-time transfer case.'],
      ['amx', 'The car\'s own service manual', 'The 1980 manual that covers the Spirit, under the 258 cu in six. Torque figures are usually in a table at the end of each chapter.'],
      ['kit', 'Swap kit instructions', 'The instruction sheet in the box, or the maker\'s website. These depend on whose kit you buy.'],
      ['shop', 'General practice', 'Brackets and clamps you add. A standard torque chart for the bolt size, or the clamp maker\'s figure.'],
      ['reading', 'Readings', D.garage ? 'From the same manual: the specification tables for the engine and the tune-up.' : 'From the donor truck manual, except where the swap changes them.']];
    var stepName = {};
    D.steps.forEach(function (s) { stepName[s.id] = s.title; });
    var html = '<p class="lead">Every figure in the game was drafted from general knowledge. This page is where they get checked. Look an item up in the source named for its section, type what you find and where you found it, and it is marked verified and used by the game from then on. Write figures the way the manual does: <code>37 lb-ft</code>, <code>15, 37, 74 lb-ft</code>, <code>89 in-lb</code> or <code>50 Nm</code>.</p>' +
      '<div class="tiles">' + tile('Figures in the plan', a.total, 'Torque values and measurement limits') +
      tile('Verified', a.total - a.unverified, 'Checked against a real source') + tile('Missing', a.missing.length, 'No value at all yet') + '</div>';
    SECT.forEach(function (sec) {
      var rows = items.filter(function (x) { return x.where === sec[0]; });
      if (!rows.length) return;
      var left = rows.filter(function (x) { return !x.item.verified; }).length;
      html += '<h2>' + esc(sec[1]) + ' <span class="sub">&middot; ' + left + ' of ' + rows.length + ' to check</span></h2><p class="sub">' + esc(sec[2]) + '</p><div class="card">' + rows.map(findRow).join('') + '</div>';
    });
    var gaps = (D.knownGaps || []).map(function (g) { return { step: g.step, text: g.text, known: true }; }).concat((D.gapReports || []).map(function (g) { return { step: g.step, text: g.text, source: g.source }; }));
    html += '<h2>What the game leaves out</h2><p class="sub">The plan has not been checked against a real procedure. When the manual has a fastener, a count or a whole job that the game does not, write it down here.</p><div class="card">' +
      gaps.map(function (g) {
        var mine = !g.known && findings.gaps.some(function (m) { return m.step === g.step && m.text === g.text; });
        return '<div class="rule">' + badge(g.known ? 'locked' : 'warning', g.known ? 'known' : 'reported') + '<strong>' + esc(g.step ? stepName[g.step] || g.step : 'Everywhere') + '</strong>' +
          (mine ? ' <button type="button" data-act="gapdrop" data-step="' + esc(g.step) + '" data-text="' + esc(g.text) + '">Remove</button>' : '') +
          '<p>' + esc(g.text) + (g.source ? ' <span class="sub">(' + esc(g.source) + ')</span>' : '') + '</p></div>';
      }).join('') +
      '<div class="find"><div class="fields"><select id="gapstep" aria-label="Step">' + D.steps.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.title) + '</option>'; }).join('') + '</select>' +
      '<input type="text" id="gaptext" placeholder="What is missing or different" style="width:24em" aria-label="What is missing or different">' +
      '<input type="text" id="gapsource" placeholder="manual and page" style="width:13em" aria-label="Source"><button type="button" data-act="gapadd">Add</button></div></div></div>';
    html += '<h2>Send what you found</h2><p class="sub">Findings are kept in this browser. To make them part of the game for everyone, copy them and send the text to whoever looks after the project. They run one command and the figures are in.</p>' +
      '<div class="card"><div class="actions"><label>Your name <input type="text" id="findby" value="' + esc(findings.by || '') + '" style="width:12em"></label>' +
      '<button type="button" class="primary" data-act="findcopy">Copy my findings</button><button type="button" data-act="findload">Load findings from the box</button>' +
      '<span class="why">' + esc(ui.findMsg || '') + '</span></div><textarea id="findtext" rows="5" style="width:100%" aria-label="Findings text" placeholder="Copied findings appear here. Paste findings here to load them.">' + esc(ui.findText || '') + '</textarea></div>';
    html += '<h2>Open questions to research</h2><div class="card">' + open.map(function (r) {
      return '<div class="rule">' + badge('open', 'open question') + '<strong>' + esc(r.title) + '</strong><p>' + esc(r.detail) + '</p></div>';
    }).join('') + '</div>';
    return html;
  }

  // ---------- frame ----------
  var RENDER = { vehicle: function () { return '<div id="v3d"></div>'; }, garage: renderGarage, compat: renderCompat, plan: renderPlan, parts: renderParts, wear: renderWear, issues: renderIssues, score: renderScore, data: renderData };

  function renderTabs() {
    document.body.classList.toggle('cust', !!home.cust);
    var issues = E.projectIssues(ctx(), D, state);
    var errors = issues.filter(function (i) { return i.level === 'error'; }).length;
    document.getElementById('tabs').innerHTML = TABS.map(function (t) {
      var extra = (t[0] === 'issues' && issues.length) ? '<span class="count' + (errors ? '' : ' warn') + '">' + issues.length + '</span>' : '';
      return '<button type="button" data-tab="' + t[0] + '" class="' + (ui.tab === t[0] ? 'on' : '') + '">' + t[1] + extra + '</button>';
    }).join('');
  }

  function render() {
    var c = ctx(), p = state.profile;
    document.getElementById('subtitle').textContent = (CAR.title ? CAR.title + ', ' : p.vehicle.year + ' ' + p.vehicle.model + ' ← ' + p.donor.year + ' 5.3L V8, ') +
      (c.calc.transType === 'auto' ? 'automatic' : 'manual') + (NET && NET.available && NET.state().status === 'open' ? ' \u00b7 Room ' + NET.state().code + ' (' + (NET.state().peers.length + 1) + ')' : '');
    renderTabs();
    var app = document.getElementById('app');
    app.innerHTML = RENDER[ui.tab]();
    app.className = ui.tab === 'vehicle' ? 'wide' : '';
    if (home.cust && ui.tab !== 'vehicle') ui.tab = 'vehicle';             // a customer's truck is in the bay: the planner pages are about your own
    document.body.classList.toggle('cust', !!home.cust);
    document.body.classList.toggle('shop', ui.tab === 'vehicle');           // the shop gets the whole window: slim header, slim notice
    if (window.ShadetreeView) {
      if (ui.tab === 'vehicle') window.ShadetreeView.mount(document.getElementById('v3d'), viewApi);
      else window.ShadetreeView.unmount();
    }
  }

  // One bolt, one click. Used by the Plan diagrams and by the 3D view, so both share the same progress.
  function doTorque(sid, gid, bolt) {
    var step = E.activeSteps(ctx(), D.steps).filter(function (s) { return s.id === sid; })[0];
    var g = step && step.fasteners.filter(function (f) { return f.id === gid; })[0];
    if (!g) return { ok: false, error: 'That fastener is not part of this build.' };
    state.bolts[sid] = state.bolts[sid] || {};
    var r = E.applyTorque(g, state.bolts[sid][gid], bolt);
    state.bolts[sid][gid] = r.bolts;
    ui.errors[sid + '/' + gid] = r.error;
    return r;
  }

  // One action with a chosen tool on one bolt of the 3D engine. Mistakes are allowed unless the mentor is set to stop them.
  function doAct(sid, gid, bolt, tool) {
    var step = E.activeSteps(ctx(), D.steps, true).filter(function (s) { return s.id === sid; })[0];
    var g = step && step.fasteners.filter(function (f) { return f.id === gid; })[0];
    if (!g) return { ok: false, kind: 'bad', text: 'That fastener is not part of this build.' };
    var where = E.boltHost(D, sid, gid, ctx()), spec = where ? where.spec : {};
    state.bolts[sid] = state.bolts[sid] || {};
    var r = E.actOnBolt(g, E.boltsFor(state, sid, g, !!spec.asFound), bolt, tool,
      { strict: state.level === 'apprentice', seized: spec.seized, now: state.clock, heatOk: !!spec.heatOk, reach: !!spec.reach, tight: !!spec.tight });
    state.bolts[sid][gid] = r.bolts;
    state.clock += r.minutes || 0;
    if (where && r.bolts[bolt].s === 'in') delete state.phys.fresh[where.part.id];   // the joint has been clamped: its gasket is committed
    ui.errors[sid + '/' + gid] = null;
    state.tested = false;
    if (sid === 'x1') {                                         // a road repair: the job closes itself when the last fastener is right
      var fin = E.jobsFinish(D, state);
      if (fin) { state.jobs = fin.jobs; state.bolts = fin.bolts; state.damage = fin.damage; clearJobParts(); fin.fitted.forEach(function (u) { state.upgrades[u] = 'fitted'; }); r.jobDone = (fin.fitted.length ? 'Fitted: ' : 'Repaired: ') + fin.names.join(' and ') + (fin.fitted.length ? '. It will drive differently now.' : '. Done by the book.'); }
    }
    if (home.cust && state !== home && (home.cust.bench || fin) && custFixed()) r.cust = custSettle(false);
    save();
    return r;
  }
  function clearJobParts() { ['off', 'wasOff', 'fresh'].forEach(function (k) { Object.keys(state.phys[k] || {}).forEach(function (id) { if (/^r-/.test(id)) delete state.phys[k][id]; }); }); }

  var viewApi = {
    act: doAct,
    car: function () { return CAR; }, otherCar: otherCar, switchCar: switchCar,
    // Every repair costs shop time and money. Returns { minutes, cost, how }.
    repair: function (sid, gid, bolt) {
      var rec = (state.bolts[sid] || {})[gid];
      if (!rec || !rec[bolt].dmg) return null;
      var bill = E.REPAIR[rec[bolt].dmg] || { minutes: 30, cost: 10, how: 'Repaired' };
      state.bolts[sid][gid] = E.repairBolt(rec, bolt);
      state.repairs = (state.repairs || 0) + 1;
      state.clock += bill.minutes; state.spent += bill.cost;
      state.tested = false;
      save();
      return bill;
    },
    // One action on a connector, hose, cable or strap with the tool in hand.
    link: function (partId, linkId, tool) {
      var part = D.modelParts.filter(function (p) { return p.id === partId; })[0];
      var link = part && (part.links || []).filter(function (l) { return l.id === linkId; })[0];
      if (!link) return { ok: false, text: 'Nothing to connect there.' };
      var r = E.actOnLink(link, state, tool, state.level === 'apprentice');
      state.clock += r.minutes;
      if (r.ok) {
        state.phys.links[link.id] = r.on ? 'on' : 'off';
        if (r.tag) state.phys.tags[link.id] = true;
        if (r.mishap) { state.mishaps.push({ id: r.mishap.id, text: r.mishap.text }); state.clock += r.mishap.minutes || 0; state.spent += r.mishap.cost || 0; }
      }
      save();
      return r;
    },
    spend: function (minutes, cost) { state.clock += minutes || 0; state.spent += cost || 0; save(); },
    setFlags: function (flags) { Object.assign(state.phys.flags, flags); state.tested = false; save(); },
    newGasket: function (partId) { state.phys.gasket[partId] = 'new'; state.phys.fresh[partId] = true; state.tested = false; save(); },
    setOff: function (partId, off) {
      if (off) {
        state.phys.off[partId] = true; state.phys.wasOff[partId] = true;
        if (!state.phys.fresh[partId]) state.phys.gasket[partId] = 'used';   // a gasket that has been clamped does not seal twice
      } else delete state.phys.off[partId];
      state.clock += 2;
      state.tested = false;
      save();
    },
    // The bill for a drive: shop time, money, and whatever broke goes on the record as a mishap.
    // After a drive: time on the clock, mishaps on the record, damage that stays until it is repaired, and joints relaxed by the heat.
    // silent: the mentor said nothing, so the symptoms are kept for the driver to trace back to a part.
    driveDone: function (res, silent) {
      if (state === home) home.outings = (home.outings || 0) + 1;
      state.clock += res.minutes || 0; state.spent += res.cost || 0;
      (res.incidents || []).forEach(function (i) { if (i.kind === 'broke') state.mishaps.push({ id: 'drive-' + i.effect, text: 'On the road: ' + i.symptom }); });
      if (res.hits) state.mishaps.push({ id: 'drive-hit', text: 'On the road: hit something ' + res.hits + ' time' + (res.hits === 1 ? '' : 's') + '.' });
      state.damage = Object.assign({}, state.damage, res.damage || {});
      var settled = 0;
      if (res.heat) { var hc = E.heatCycle(D, state); state.bolts = hc.bolts; state.heat = hc.heat; settled = hc.settled; }
      if (res.left || (res.symptoms || []).length) {
        state.symptoms = silent ? (res.symptoms || []).filter(function (s) { return s.part; }).map(function (s) { return Object.assign({ solved: false, told: false }, s); }) : [];
      }
      state.drive = { runs: (state.drive.runs || 0) + (res.left && !res.free ? 1 : 0), passed: state.drive.passed || !!res.passed, last: res.left && !res.free ? (res.passed ? 'passed' : 'failed') : state.drive.last,
        trail: state.drive.trail || !!res.trailDone };
      save();
      return { settled: settled };
    },
    // A road repair done by hand. what: open (start on the damage) | fit (old part off, new part on: pays for the part).
    job: function (what, job) {
      var r = what === 'open' ? E.jobOpen(D, state, job) : E.jobFit(D, state, job);
      if (!r) return null;
      state.jobs = r.jobs; state.bolts = r.bolts; state.spent += r.cost || 0; state.clock += r.minutes || 0;
      clearJobParts(); save();
      return r;
    },
    // Repair one piece of damage from a drive. Returns the bill, and which fasteners now have to go back in.
    repairDamage: function (id) {
      var r = E.repairDamage(ctx(), D, state, id);
      if (!r) return null;
      state.clock += r.minutes; state.spent += r.cost; state.bolts = r.bolts;
      delete state.damage[id];
      if (home.cust && state !== home && id === home.cust.dmg) { r.cust = custSettle(true); save(); return r; }
      var jb = (D.drive.damage[id] || {}).job;
      if (jb && state.jobs[jb] && !Object.keys(state.damage).some(function (x) { return (D.drive.damage[x] || {}).job === jb; })) { delete state.jobs[jb]; if (state.bolts.x1) (D.drive.repairs[jb].groups || []).forEach(function (g) { delete state.bolts.x1[g]; }); }
      save();
      return r;
    },
    // Customer work. cust(): what is on offer, or what is in the bay. custDo: take | back.
    cust: function () {
      var c = home.cust, list = D.drive.customers || [], q = c ? [] : custArrive(), tier = custTier();
      var j = c && c.bench ? custJoint(c) : null;
      var tint = null;
      var TI = D.tints || { paint: ['#7d8a5c'], rim: ['#9aa0a8'], block: ['#c8642a'] };   // which of this car's colours a customer's paint, wheels and block replace
      if (c) { tint = {}; ['paint', 'rim', 'block'].forEach(function (k) { if (c[k]) TI[k].forEach(function (h) { tint[parseInt(h.slice(1), 16)] = parseInt(c[k].slice(1), 16); }); }); }
      return { active: c ? { who: c.who, says: c.says, bill: custBill(c), share: custShare(c, false), bench: c.bench || null, part: (c.car.symptoms[0] || {}).part, tint: tint,
          how: c.bench ? CUST_HOW[c.fault] || CUST_REDO : '', cause: (c.car.symptoms[0] || {}).cause,
          joint: j ? { name: j.g.name, qty: j.g.qty, left: j.bolts.filter(function (b) { return !b.log.length; }).length } : null } : null,
        offers: q.map(function (e) { var o = list[e.i]; return { who: o.who, says: o.says, bill: custBill({ bench: o.bench, bill: o.bill, fault: e.fault, dmg: o.dmg }), bench: !!o.bench, tier: o.tier }; }),
        tier: tier, next: tier === 1 ? 3 - (home.custDone || 0) : tier === 2 ? 7 - (home.custDone || 0) : 0, done: home.custDone || 0, earned: home.custEarned || 0 };
    },
    custDo: function (what, n) {
      if (what === 'take' && !home.cust) {
        var q = custArrive(), e = q[Number(n) || 0], o = e && D.drive.customers[e.i]; if (!o) return null;
        var car = fresh(), c = { who: o.who, says: o.says, wrong: 0, car: car, paint: o.paint, rim: o.rim, block: o.block, fault: e.fault };
        car.level = home.level; car.smart = home.smart;
        if (o.bench) {
          c.bench = o.bench; c.bill = o.bill;
          var j = custJoint(c), a = o.bench.split('/'), cx = E.buildContext(car.profile, D), bolts = [], i;
          if (!j) return null;
          bolts = custBolts(j.g, e.fault);
          car.bolts[a[0]] = {}; car.bolts[a[0]][a[1]] = bolts;
          var host = D.modelParts.filter(function (p) { return p.scene === 'bench' && E.matches(p.when, cx) && (p.bolts || []).some(function (s) { return s.step === a[0] && s.group === a[1]; }); })[0];
          if (!host) return null;
          if (e.fault === 'gasket') car.phys.gasket[host.id] = 'used';
          var found = E.testRun(cx, D, car).symptoms.filter(function (s) { return s.part === host.id; })[0];
          if (!found) return null;
          car.symptoms = [{ symptom: o.says, part: host.id, cause: found.where + ': ' + found.causes.join(', '), solved: false, told: false }];
        } else {
          c.dmg = o.dmg; car.damage[o.dmg] = { level: 1 };
          var item = E.damageList(E.buildContext(car.profile, D), D, car)[0];
          car.symptoms = [{ symptom: o.says, part: item.part, cause: item.name, solved: false, told: false }];
        }
        home.custQueue = q.filter(function (x) { return x !== e; }); home.custRecent = (home.custRecent || []).concat([e.i]).slice(-5);
        home.cust = c; state = car;
      } else if (what === 'back' && home.cust) { home.cust = null; state = home; }
      else if (what === 'walt' && home.cust && (home.cust.car.symptoms[0] || {}).solved) { var paid = custSettle(true); ui.open = {}; ui.errors = {}; save(); return paid; }
      else return null;
      ui.open = {}; ui.errors = {}; save();
      return true;
    },
    // Name the part behind a symptom. Right: credit for the diagnosis. Wrong: fifteen minutes spent looking at a part that is fine.
    diagnose: function (i, partId) {
      var s = state.symptoms[i];
      if (!s || s.solved) return null;
      if (s.part === partId) { s.solved = true; state.diagnosed = (state.diagnosed || 0) + 1; save(); return { ok: true, text: s.cause }; }
      state.clock += 15; if (home.cust && state !== home) home.cust.wrong = (home.cust.wrong || 0) + 1; save();
      return { ok: false };
    },
    // Being told the answer: no credit. i omitted = all of them.
    revealSymptoms: function (i) {
      state.symptoms.forEach(function (s, n) { if ((i == null || i === n) && !s.solved) { s.solved = true; s.told = true; } });
      save();
    },
    set: function (key, value) { state[key] = value; save(); },
    refreshTabs: function () { renderTabs(); },
    error: function (sid, gid) { return ui.errors[sid + '/' + gid] || null; },
    setDone: function (sid, on) {
      var lacking = on && state.strictParts ? partsMissing(sid) : [];
      if (lacking.length) return { why: 'Not in hand yet: ' + lacking.join('; ') + '.' };
      if (on) state.done[sid] = true; else delete state.done[sid];
      save(); render();
      return {};
    },
    // ---------- out in the world: the parts counter in town and the two junkyards ----------
    world: {
      money: function () { return { spent: state.spent || 0, budget: state.budget || 0 }; },
      earn: function (n) { state.budget = (state.budget || 0) + (Number(n) || 0); save(); },         // paid for a parts run: it goes into the project's budget
      store: function () { return { ordered: Object.keys(state.bom).filter(function (id) { return state.bom[id].status === 'ordered'; }).length, cb: !!state.cb, cbPrice: 60,
        upgrades: Object.keys(D.drive.upgrades).map(function (id) { var u = D.drive.upgrades[id]; return { id: id, name: u.name, price: u.price, about: u.about, state: state.upgrades[id] || null }; }) }; },
      storeDo: function (what) {
        var n = 0;
        if (what === 'pickup') Object.keys(state.bom).forEach(function (id) { if (state.bom[id].status === 'ordered') { state.bom[id].status = 'have'; n++; } });
        else if (what === 'cb' && !state.cb) { state.cb = true; state.spent += 60; n = 1; }
        else if (/^up-/.test(what) && D.drive.upgrades[what.slice(3)] && !state.upgrades[what.slice(3)]) { state.upgrades[what.slice(3)] = 'bought'; state.spent += D.drive.upgrades[what.slice(3)].price; n = 1; }
        save();
        return { n: n };
      },
      yard: function (id) { return { lots: E.yardView(state).filter(function (l) { return l.yard === id; }), engine: state.yard.engine, checks: E.YARD_CHECKS }; },
      yardDo: function (id, lot, act) { if (D.garage && act === 'buy') return { ok: false, kind: 'nofit', text: 'A truck V8. It does not belong in your ' + CAR.noun + '.', minutes: 0, cost: 0 }; var r = E.yardAct(state, id, lot, act); save(); return r; }
    },
    state: function () { return state; },
    ctx: ctx,
    gotoStep: function (id) {
      ui.tab = 'plan';
      ui.open[id] = true;
      try { history.replaceState(null, '', '#plan'); } catch (err) { /* file pages may refuse */ }
      render();
      var el = document.getElementById('step-' + id);
      if (el) el.scrollIntoView({ block: 'center' });
    }
  };

  function setPath(path, value) {
    var keys = path.split('.'), o = state.profile;
    for (var i = 0; i < keys.length - 1; i++) o = o[keys[i]];
    o[keys[keys.length - 1]] = value;
  }

  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (!b) return;
    ui.tab = b.getAttribute('data-tab');
    try { history.replaceState(null, '', '#' + ui.tab); } catch (err) { /* file pages may refuse */ }
    render();
    window.scrollTo(0, 0);
  });

  document.getElementById('app').addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act'), sid = el.getAttribute('data-step');
    if (act === 'toggle') {
      ui.open[sid] = !ui.open[sid];
    } else if (act === 'torque') {
      doTorque(sid, el.getAttribute('data-group'), Number(el.getAttribute('data-bolt')));
    } else if (act === 'model') {
      window.ShadetreeView.openGroup(sid, el.getAttribute('data-group'));
      ui.tab = 'vehicle';
      try { history.replaceState(null, '', '#vehicle'); } catch (err) { /* file pages may refuse */ }
      render();
      window.scrollTo(0, 0);
      return;
    } else if (act === 'findcopy') {
      ui.findText = findingsText();
      var n1 = findingList().length;
      ui.findMsg = n1 ? n1 + ' finding' + (n1 === 1 ? '' : 's') + ' in the box. Select it all and copy.' : 'Nothing entered yet.';
      try { if (navigator.clipboard) navigator.clipboard.writeText(ui.findText).then(function () {}, function () {}); } catch (err) { /* the box still has it */ }
    } else if (act === 'findload') {
      ui.findMsg = loadFindingsText(document.getElementById('findtext').value); ui.findText = '';
    } else if (act === 'gapadd') {
      var gt = document.getElementById('gaptext').value.trim();
      if (gt) { findings.gaps.push({ step: document.getElementById('gapstep').value, text: gt, source: document.getElementById('gapsource').value.trim() }); saveFindings(); }
    } else if (act === 'gapdrop') {
      findings.gaps = findings.gaps.filter(function (g) { return !(g.step === el.getAttribute('data-step') && g.text === el.getAttribute('data-text')); });
      saveFindings();
    } else if (act === 'export') {
      exportProject();
      return;
    } else if (act === 'copytext') {
      var box = document.getElementById('projecttext'), msg = document.getElementById('importmsg');
      box.value = window.ShadetreeApp.exportText();
      box.select();
      var done = function (ok) { msg.textContent = ok ? 'Copied.' : 'Select the text in the box and copy it.'; };
      try { navigator.clipboard.writeText(box.value).then(function () { done(true); }, function () { done(false); }); } catch (err) { done(false); }
      return;
    } else if (act === 'loadtext') {
      importProject(document.getElementById('projecttext').value);
      return;
    } else if (act === 'nethost' || act === 'netjoin') {
      var nm = (document.getElementById('netname').value || '').trim() || 'Driver', cd = document.getElementById('netcode').value;
      NET.remember(nm, act === 'netjoin' ? cd.toUpperCase() : undefined);
      if (act === 'nethost') NET.host(nm); else NET.join(cd, nm);
      NET.setCb(!!state.cb);
      render();
      return;
    } else if (act === 'car') {
      switchCar(el.getAttribute('data-id'));
      return;
    } else if (act === 'netleave') {
      NET.leave(); render();
      return;
    } else if (act === 'complete') {
      state.done[sid] = true;
    } else if (act === 'undo') {
      delete state.done[sid];
    } else if (act === 'wear') {
      var id = el.getAttribute('data-id');
      state.wear[id] = Object.assign({}, state.wear[id], { decision: el.getAttribute('data-decision') });
    }
    save();
    render();
  });

  function exportProject() {
    var blob = new Blob([JSON.stringify({ app: 'shadetree', version: 3, saved: new Date().toISOString(), project: state }, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'shadetree-project.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function importProject(text) {
    var next = null;
    try {
      var raw = JSON.parse(text), proj = raw && raw.project ? raw.project : raw, car = (proj && proj.car) || 'jeep';
      if (proj && proj.profile && car !== CARS.active && CARS.data[car]) { localStorage.setItem(KEY, JSON.stringify(proj)); location.reload(); return true; }
      next = adopt(proj);
    } catch (err) { next = null; }
    if (!next) { ui.importMsg = 'That file is not a Shadetree project.'; render(); return false; }
    home = next; bay();
    ui.open = {}; ui.errors = {}; ui.importMsg = 'Project loaded.';
    save();
    render();
    return true;
  }
  window.ShadetreeApp = { importProject: importProject, exportText: function () { return JSON.stringify({ app: 'shadetree', project: home }); } };

  document.getElementById('app').addEventListener('change', function (e) {
    var el = e.target, a;
    if (el.id === 'findby') { findings.by = el.value; saveFindings(); return; }
    if (el.hasAttribute('data-find')) {
      // update in place: redrawing the page here would throw the cursor out of the row being filled in
      var fid = el.getAttribute('data-find'), parts = fid.split('|'), rec = findings.items[fid] || { kind: parts[0], key: parts[1] };
      rec[el.getAttribute('data-field')] = el.value.trim();
      var empty = ['text', 'qty', 'min', 'max', 'source'].every(function (k) { return rec[k] === undefined || rec[k] === ''; });
      if (empty) delete findings.items[fid]; else findings.items[fid] = rec;
      saveFindings();
      var item = E.lookupItems(D).filter(function (x) { return x.kind + '|' + x.key === fid; })[0], cell = el.closest('.find').querySelector('.fstate');
      if (item && cell) { var fs2 = findState(item); cell.innerHTML = badge(fs2[0], fs2[1]); }
      return;
    }
    if (el.id === 'importfile') {
      var file = el.files && el.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () { importProject(String(reader.result)); };
      reader.readAsText(file);
      return;
    }
    function pair(attr) { var v = el.getAttribute(attr); return v ? v.split('/') : null; }
    function numberOrBlank() { return el.value === '' ? '' : Number(el.value); }
    if (el.hasAttribute('data-path')) {
      var val = el.type === 'checkbox' ? el.checked : el.hasAttribute('data-num') ? Number(el.value) : el.value;
      if (el.hasAttribute('data-num') && (el.value === '' || isNaN(val))) { render(); return; }
      setPath(el.getAttribute('data-path'), val);
    } else if ((a = pair('data-check'))) {
      state.checks[a[0]] = state.checks[a[0]] || {};
      state.checks[a[0]][a[1]] = el.checked;
    } else if ((a = pair('data-measure'))) {
      state.checks[a[0]] = state.checks[a[0]] || {};
      state.checks[a[0]][a[1]] = numberOrBlank();
    } else if (el.hasAttribute('data-game')) {
      a = el.getAttribute('data-game');
      state[a] = a === 'budget' ? Math.max(0, Number(el.value) || 0) : el.checked;
    } else if (el.hasAttribute('data-bom')) {
      a = el.getAttribute('data-bom');
      state.bom[a] = Object.assign({}, state.bom[a], { status: el.value });
    } else if (el.hasAttribute('data-price')) {
      a = el.getAttribute('data-price');
      state.bom[a] = Object.assign({}, state.bom[a], { price: numberOrBlank() });
    } else if (el.hasAttribute('data-wearmiles')) {
      a = el.getAttribute('data-wearmiles');
      state.wear[a] = Object.assign({}, state.wear[a], { miles: numberOrBlank() });
    } else {
      return;
    }
    save();
    render();
  });

  document.getElementById('reset').addEventListener('click', function () {
    // Two clicks instead of a browser dialog, which some hosts block.
    var btn = this;
    if (!btn.armed) {
      btn.armed = true; btn.textContent = 'Click again to clear everything';
      setTimeout(function () { btn.armed = false; btn.textContent = 'Reset project'; }, 4000);
      return;
    }
    btn.armed = false; btn.textContent = 'Reset project';
    home = state = fresh();
    ui.open = {}; ui.errors = {};
    save();
    render();
  });

  render();
})();
