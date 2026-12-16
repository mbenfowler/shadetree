/* Shadetree logic. No DOM in here, so it runs in the browser and in Node tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Shadetree = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // ---------- condition matching ----------
  // A condition is { 'path.to.value': expected, ... } where every entry must hold.
  // expected is a literal, or { eq, ne, gt, gte, lt, lte, in }.
  // Special keys: any: [cond, ...]   not: cond
  function get(obj, path) {
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }

  function testValue(actual, expected) {
    if (expected !== null && typeof expected === 'object') {
      if ('eq' in expected && actual !== expected.eq) return false;
      if ('ne' in expected && actual === expected.ne) return false;
      if ('in' in expected && expected.in.indexOf(actual) === -1) return false;
      var num = typeof actual === 'number' && !isNaN(actual);
      if ('gt' in expected && !(num && actual > expected.gt)) return false;
      if ('gte' in expected && !(num && actual >= expected.gte)) return false;
      if ('lt' in expected && !(num && actual < expected.lt)) return false;
      if ('lte' in expected && !(num && actual <= expected.lte)) return false;
      return true;
    }
    return actual === expected;
  }

  function matches(cond, ctx) {
    if (!cond) return true;
    return Object.keys(cond).every(function (k) {
      if (k === 'any') return cond.any.some(function (c) { return matches(c, ctx); });
      if (k === 'not') return !matches(cond.not, ctx);
      return testValue(get(ctx, k), cond[k]);
    });
  }

  // ---------- derived numbers ----------
  function rpmAt(mph, axleRatio, gearRatio, tireDiameter) {
    if (!tireDiameter) return null;
    return Math.round(mph * axleRatio * gearRatio * 336 / tireDiameter);
  }

  function buildContext(profile, data) {
    var v = profile.vehicle, d = profile.donor, b = profile.build;
    var engine = (data.engines || {})[d.engine];
    var variant = null;
    if (engine) {
      engine.variants.forEach(function (x) { if (d.year >= x.from && d.year <= x.to) variant = x; });
    }
    var newTrans = data.transmissions[b.transmission];
    var oldTrans = data.transmissions[v.transmission];
    var tcase = (data.transferCases || {})[v.transferCase] || { low: 1 };   // no transfer case: no low range
    var top = function (t) { return t.gears[t.gears.length - 1]; };
    var calc = {
      donorYearKnown: !!variant,
      throttle: variant ? variant.throttle : 'unknown',
      pcm: variant ? variant.pcm : 'unknown',
      fuelRail: variant ? variant.fuelRail : 'unknown',
      transType: newTrans.type,
      transChanged: b.transmission !== v.transmission,
      rpm65: rpmAt(65, v.axleRatio, top(newTrans), v.tireDiameter),
      rpm65Stock: rpmAt(65, v.axleRatio, top(oldTrans), v.tireDiameter),
      crawl: +(newTrans.gears[0] * tcase.low * v.axleRatio).toFixed(1),
      crawlStock: +(oldTrans.gears[0] * tcase.low * v.axleRatio).toFixed(1),
      donorNewerOrSame: d.year >= v.year
    };
    return { vehicle: v, donor: d, build: b, calc: calc };
  }

  // ---------- compatibility ----------
  function evaluateRules(ctx, rules) {
    return rules.filter(function (r) { return matches(r.when, ctx); }).map(function (r) {
      var out = Object.assign({}, r);
      out.satisfied = r.satisfiedWhen ? matches(r.satisfiedWhen, ctx) : false;
      return out;
    });
  }

  function verdict(results) {
    var open = results.filter(function (r) { return !r.satisfied; });
    var count = function (sev) { return open.filter(function (r) { return r.severity === sev; }).length; };
    var blockers = count('blocker');
    return {
      feasible: blockers === 0,
      blockers: blockers,
      required: count('required'),
      warnings: count('warning'),
      open: count('open')
    };
  }

  // ---------- steps ----------
  // all: include the road-repair step, which is not part of the plan.
  function activeSteps(ctx, steps, all) {
    var list = steps.filter(function (s) { return (all || s.phase !== 'X') && matches(s.when, ctx); });
    var ids = {};
    list.forEach(function (s) { ids[s.id] = true; });
    return list.map(function (s) {
      var out = Object.assign({}, s);
      out.requires = (s.requires || []).filter(function (id) { return ids[id]; });
      out.fasteners = (s.fasteners || []).filter(function (f) { return matches(f.when, ctx); });
      out.checks = (s.checks || []).filter(function (c) { return matches(c.when, ctx); });
      return out;
    });
  }

  function passesFor(group) {
    return group.torque && group.torque.stages ? group.torque.stages.length : 1;
  }

  // Order in which bolt positions must be tightened. null means any order.
  function torqueOrder(group) {
    var n = group.qty, p = group.pattern || {};
    var i, order = [];
    if (!p.order || p.order === 'any') return null;
    if (p.order === 'star') {
      if (n % 2 === 1) {
        var s = Math.max(1, (n - 1) / 2);
        for (i = 0; i < n; i++) order.push((i * s) % n);
        return order;
      }
      var m = n / 2, visited = [0], k, best, bestD;
      while (visited.length < m) {
        best = -1; bestD = -1;
        for (k = 0; k < m; k++) {
          if (visited.indexOf(k) !== -1) continue;
          var dmin = Infinity;
          visited.forEach(function (x) {
            var dd = Math.abs(x - k); dd = Math.min(dd, m - dd);
            if (dd < dmin) dmin = dd;
          });
          if (dmin > bestD) { bestD = dmin; best = k; }
        }
        visited.push(best);
      }
      visited.forEach(function (x) { order.push(x); order.push(x + m); });
      return order;
    }
    if (p.order === 'center-out') {
      var rows = p.rows || 1, cols = Math.ceil(n / rows), mid = (cols - 1) / 2;
      var idx = [];
      for (i = 0; i < n; i++) idx.push(i);
      idx.sort(function (a, b) {
        var da = Math.abs((a % cols) - mid), db = Math.abs((b % cols) - mid);
        if (da !== db) return da - db;
        var ra = Math.floor(a / cols), rb = Math.floor(b / cols);
        if (ra !== rb) return ra - rb;
        return (a % cols) - (b % cols);
      });
      return idx;
    }
    return null;
  }

  // ---------- bolts ----------
  // Each bolt is { s, log, k, oil, hand, dmg }
  //   s    'found' (tight, as it came on the donor), 'out' (removed), 'in' (fitted)
  //   log  torque applied on each pass, in the group's units
  //   k    click counter for each pass, so tightening order can be checked afterwards
  //   oil  soaked with penetrating oil      hand  started by hand
  //   dmg  null | 'rounded' | 'snapped' | 'stripped' | 'crossed'
  var SOCKETS = [
    { id: '8', mm: 8, label: '8 mm' }, { id: '10', mm: 10, label: '10 mm' }, { id: '13', mm: 13, label: '13 mm' },
    { id: '15', mm: 15, label: '15 mm' }, { id: 'plug', mm: 16, label: '5/8" plug' }, { id: '18', mm: 18, label: '18 mm' }, { id: '19', mm: 19, label: '19 mm' },
    { id: '22', mm: 22, label: '22 mm deep' }, { id: '27', mm: 27, label: '27 mm sensor' }
  ];
  function socketById(id) { return SOCKETS.filter(function (s) { return s.id === id; })[0] || null; }
  function convert(value, from, to) { return from === to ? value : from === 'lb-ft' ? value * 12 : value / 12; }

  function newBolts(group, asFound) {
    var a = [];
    for (var i = 0; i < group.qty; i++) a.push({ s: asFound ? 'found' : 'out', log: [], k: [], oil: false, oilAt: 0, heat: false, prep: false, hand: false, dmg: null });
    return a;
  }
  function validBolts(group, bolts) { return !!bolts && bolts.length === group.qty; }
  function copyBolts(bolts) { return bolts.map(function (b) { return { s: b.s, log: b.log.slice(), k: b.k.slice(), oil: !!b.oil, oilAt: b.oilAt || 0, heat: !!b.heat, prep: !!b.prep, hand: !!b.hand, dmg: b.dmg || null, settle: b.settle || 0 }; }); }

  function hasSpec(group) { return !!group.torque && (group.torque.value != null || !!group.torque.stages); }
  function specFor(group, pass) {
    if (!hasSpec(group)) return null;
    if (group.torque.stages) return group.torque.stages[Math.min(pass, group.torque.stages.length - 1)];
    return group.torque.value;
  }
  function finalSpec(group) { return specFor(group, passesFor(group) - 1); }
  function passCount(b) { return b.s === 'in' ? b.log.length : 0; }
  function boltDone(group, b) { return b.s === 'in' && !b.dmg && b.log.length >= passesFor(group); }
  // A removal group (group.remove) is finished when every fastener is out and none is broken off in its hole.
  function groupComplete(group, bolts) {
    if (!validBolts(group, bolts)) return false;
    if (group.remove) return bolts.every(function (b) { return b.s === 'out' && !b.dmg; });
    return bolts.every(function (b) { return boltDone(group, b); });
  }
  function currentPass(group, bolts) {
    var live = bolts.filter(function (b) { return b.dmg !== 'snapped'; });
    if (!live.length) return passesFor(group);
    return Math.min.apply(null, live.map(passCount));
  }
  function nextInOrder(group, bolts) {
    var order = torqueOrder(group), pass = currentPass(group, bolts);
    if (!order || pass >= passesFor(group)) return -1;
    for (var i = 0; i < order.length; i++) {
      var b = bolts[order[i]];
      if (b.dmg !== 'snapped' && passCount(b) === pass) return order[i];
    }
    return -1;
  }
  function groupProgress(group, bolts) {
    var passes = passesFor(group), n = 0;
    bolts.forEach(function (b) { n += Math.min(passCount(b), passes); });
    return { n: n, total: group.qty * passes };
  }

  // Game values, not shop rates: how long each action takes, and what a repair costs in minutes and dollars.
  var BREAKER_AT = 50;   // lb-ft: above this a ratchet will not undo it
  var MINUTES = { hand: 0.5, ratchet: 0.75, breaker: 0.75, torque: 1, oil: 0.25, heat: 2, locker: 0.25 };
  var SOAK_MINUTES = 15;
  var REPAIR = { snapped: { minutes: 90, cost: 25, how: 'Drilled out and extracted' }, rounded: { minutes: 30, cost: 10, how: 'Hammered an extractor socket on' },
    stripped: { minutes: 60, cost: 30, how: 'Drilled and fitted a thread insert' }, crossed: { minutes: 45, cost: 20, how: 'Chased the threads and fitted a new one' } };

  // One action on one bolt.
  //   tool  { type: 'hand' | 'ratchet' | 'torque' | 'oil', socket: id, setting: number, unit: 'lb-ft' | 'in-lb' }
  //   opts  { strict: the mentor stops mistakes before they happen, seized: [bolt indexes that will not move dry] }
  // Returns { ok, bolts, kind, text, anim }.  kind: ok | bad (nothing happened) | damage
  function actOnBolt(group, bolts, i, tool, opts) {
    opts = opts || {};
    bolts = copyBolts(bolts);
    var b = bolts[i], strict = !!opts.strict;
    function res(ok, kind, text, anim) {
      return { ok: ok, bolts: bolts, kind: kind, text: text, anim: anim || (ok ? null : 'deny'), minutes: (MINUTES[tool.type] || 0.5) * (kind === 'bad' ? 0.3 : 1) };
    }
    function refuse(text) { return res(false, 'bad', text); }

    if (b.dmg === 'snapped') return refuse('This bolt has snapped off in the hole. It needs a repair before anything else.');
    if (tool.type === 'oil') {
      b.oil = true; b.oilAt = opts.now || 0;
      return res(true, 'ok', 'Soaked. It needs about fifteen minutes to creep in.', 'oil');
    }
    if (tool.type === 'heat') {
      if (!opts.heatOk) return refuse('Not here. There is plastic and wiring right beside it.');
      b.heat = true;
      return res(true, 'ok', 'Dull red. It will move now.', 'heat');
    }
    if (tool.type === 'locker') {
      if (b.s !== 'out') return refuse('Take the bolt out first. Thread locker goes on the threads.');
      b.prep = true;
      return res(true, 'ok', 'A stripe of thread locker on the threads.', 'oil');
    }
    if (tool.type === 'hand') {
      if (b.s !== 'out') return refuse('Too tight to turn by hand.');
      if (b.dmg) return refuse('The threads are damaged. It needs a repair.');
      b.hand = true;
      return res(true, 'ok', 'Started by hand. It turns freely.', 'hand');
    }

    // ratchet and torque wrench need to reach the fastener, with a socket that fits
    if (opts.reach && !tool.ext) return refuse('The socket will not reach down to it. Fit an extension.');
    if (group.socket) {
      var want = socketById(group.socket), got = socketById(tool.socket);
      if (!got) return refuse('Pick a socket first.');
      if (got.mm !== want.mm) {
        if (got.mm < want.mm || got.mm - want.mm > 3) return refuse('That socket does not fit.');
        if (strict) return refuse('That socket is loose on the head and would round it. This one takes ' + want.label + '.');
        b.dmg = 'rounded';
        return res(false, 'damage', 'The socket slipped and rounded the head.', 'deny');
      }
    }
    if (b.dmg === 'rounded') return refuse('The head is rounded. Nothing grips it. It needs a repair.');

    if (tool.type === 'ratchet' || tool.type === 'breaker') {
      if (b.s !== 'out') {                       // loosen and remove
        var last = b.log.length && group.torque ? convert(Math.max.apply(null, b.log), group.torque.unit, 'lb-ft') : 0;
        if (tool.type === 'ratchet' && (last >= BREAKER_AT || (opts.tight && b.s === 'found'))) return refuse('It will not budge on the ratchet. Use the breaker bar.');
        var soaked = b.oil && ((opts.now || 0) - (b.oilAt || 0) >= SOAK_MINUTES || opts.now == null);
        if ((opts.seized || []).indexOf(i) !== -1 && !soaked && !b.heat) {
          if (strict) {
            return refuse(b.oil ? 'Give the oil time to work. About ' + Math.ceil(SOAK_MINUTES - ((opts.now || 0) - b.oilAt)) + ' more minutes.' :
              'It is not moving. Soak it with penetrating oil before you lean on it.');
          }
          b.dmg = 'snapped'; b.s = 'out'; b.log = []; b.k = [];
          return res(false, 'damage', 'It let go with a crack. The bolt snapped off in the head.', 'deny');
        }
        b.s = 'out'; b.log = []; b.k = []; b.hand = false; b.dmg = null; b.prep = false; b.settle = 0;
        return res(true, 'ok', 'Out.', 'loosen');
      }
    }
    if (b.dmg) return refuse('The threads are damaged. It needs a repair.');

    // from here on the bolt is being run in or tightened
    if (b.s === 'out' && group.prep && !b.prep && strict) return refuse('These need thread locker on the threads before they go in.');
    if (b.s === 'out' && group.handStart && !b.hand) {
      if (strict) return refuse('Start this one by hand first. Driving it in with a tool is how threads get crossed.');
      b.dmg = 'crossed'; b.s = 'in';
      return res(false, 'damage', 'It went tight after two turns. Cross-threaded.', 'deny');
    }
    if (tool.type === 'ratchet') {
      b.s = 'in'; b.log = []; b.k = [];
      return res(true, 'ok', 'Snug. Not torqued yet.', 'turn');
    }
    if (tool.type === 'breaker') {
      if (strict) return refuse('A breaker bar is for undoing. You cannot feel what it is doing to the threads.');
      b.s = 'in'; b.log = hasSpec(group) ? [finalSpec(group) * 1.4] : []; b.k = b.log.length ? [0] : [];
      return res(true, 'ok', 'Tight. Very tight.', 'turn');
    }

    // torque wrench
    var passes = passesFor(group), pass = passCount(b), spec = specFor(group, pass), fin = finalSpec(group);
    var applied = hasSpec(group) ? convert(Number(tool.setting), tool.unit, group.torque.unit) : Number(tool.setting) || 0;
    if (hasSpec(group) && !(applied > 0)) return refuse('Set the wrench first.');
    if (b.settle && pass >= passes) {            // going back over a joint that has relaxed after its first heat cycle
      if (hasSpec(group) && applied >= fin * 1.5) { b.dmg = 'stripped'; return res(false, 'damage', 'It never clicked. The threads pulled out.', 'deny'); }
      if (hasSpec(group) && applied < fin * 0.95) {
        return strict ? refuse('The wrench is set to ' + tool.setting + ' ' + tool.unit + '. Recheck it at ' + fin + ' ' + group.torque.unit + '.') :
          res(true, 'ok', 'Click, straight away. That setting is below the figure, so it proves nothing.', 'turn');
      }
      b.settle = 0;
      return res(true, 'ok', 'It moved a little before the click. Back up to the figure.', 'turn');
    }
    if (strict) {
      if (pass >= passes) return refuse('This bolt already has all its passes.');
      var groupPass = currentPass(group, bolts);
      if (pass > groupPass) return refuse('That bolt already has pass ' + (groupPass + 1) + '. Finish this pass on the others before going around again.');
      var order = torqueOrder(group), next = nextInOrder(group, bolts);
      if (order && next !== -1 && next !== i) return refuse('Out of sequence. Next is position ' + (order.indexOf(next) + 1) + ' in the tightening order.');
      if (hasSpec(group) && Math.abs(applied - spec) > spec * 0.05) {
        return refuse('The wrench is set to ' + tool.setting + ' ' + tool.unit + '. This pass is ' + spec + ' ' + group.torque.unit + '.');
      }
    }
    var counter = 0;
    bolts.forEach(function (x) { x.k.forEach(function (v) { if (v > counter) counter = v; }); });
    b.s = 'in';
    if (hasSpec(group) && applied >= fin * 1.5) {
      b.dmg = 'stripped';
      return res(false, 'damage', 'It never clicked. The threads pulled out.', 'deny');
    }
    b.log.push(applied); b.k.push(counter + 1);
    return res(true, 'ok', 'Click.', 'turn');
  }

  // Tightening with the right tool and setting, the way the flat Plan diagrams do it.
  function applyTorque(group, bolts, i) {
    if (!validBolts(group, bolts)) bolts = newBolts(group, false);
    var b = bolts[i], start = bolts;
    if (b.s === 'found') { start = copyBolts(bolts); start.forEach(function (x) { if (x.s === 'found') { x.s = 'out'; } }); }
    if (group.handStart || group.prep) { start = copyBolts(start); if (group.handStart) start[i].hand = true; if (group.prep) start[i].prep = true; }
    var pass = passCount(start[i]);
    var tool = { type: 'torque', socket: group.socket, setting: specFor(group, pass) || 1, unit: group.torque ? group.torque.unit : 'lb-ft' };
    var r = actOnBolt(group, start, i, tool, { strict: true });
    return { ok: r.ok, bolts: r.bolts, error: r.ok ? null : r.text };
  }

  // What is wrong with a group as it stands. Returns [{ type, n }].
  function evaluateGroup(group, bolts) {
    var faults = [], count = {};
    function add(type) { count[type] = (count[type] || 0) + 1; }
    if (!validBolts(group, bolts) || bolts.every(function (b) { return b.s === 'found' && !b.dmg; })) return faults;
    var passes = passesFor(group), fin = finalSpec(group);
    if (group.remove) {
      bolts.forEach(function (b) { if (b.dmg) add(b.dmg); });
      Object.keys(count).forEach(function (t) { faults.push({ type: t, n: count[t] }); });
      return faults;
    }
    bolts.forEach(function (b) {
      if (b.dmg) return add(b.dmg);
      if (b.s === 'found') return;
      if (b.s !== 'in') return add('missing');
      if (group.prep && !b.prep) add('noprep');
      if (!b.log.length) return add('snug');
      if (b.settle) add(b.settle >= 2 ? 'loose' : 'settled');
      if (b.log.length < passes) add('skipped');
      if (fin != null) {
        var got = Math.max.apply(null, b.log);
        if (got < fin * 0.9) add('loose'); else if (got > fin * 1.15) add('over');
      }
    });
    // tightening order, and finishing one pass before starting the next
    var order = torqueOrder(group), bad = false, prevMax = 0;
    for (var p = 0; p < passes && !bad; p++) {
      var done = [];
      bolts.forEach(function (b, i) { if (b.s === 'in' && !b.dmg && b.k.length > p) done.push({ i: i, k: b.k[p] }); });
      if (!done.length) break;
      done.sort(function (x, y) { return x.k - y.k; });
      if (done[0].k < prevMax) bad = true;
      prevMax = done[done.length - 1].k;
      if (order) {
        var expect = order.filter(function (i) { return done.some(function (d) { return d.i === i; }); });
        if (done.some(function (d, n) { return d.i !== expect[n]; })) bad = true;
      }
    }
    if (bad) count.sequence = 1;
    Object.keys(count).forEach(function (t) { faults.push({ type: t, n: count[t] }); });
    return faults;
  }

  var FAULT_TEXT = {
    rounded: 'rounded head', snapped: 'snapped off in the hole', stripped: 'stripped threads', crossed: 'cross-threaded',
    missing: 'not fitted', snug: 'run in but never torqued', skipped: 'missed a torque pass', loose: 'under-torqued', over: 'over-torqued',
    sequence: 'tightened in the wrong order', noprep: 'fitted without thread locker', settled: 'relaxed after the first heat cycle and not rechecked'
  };
  function faultText(f) {
    return f.type === 'sequence' ? FAULT_TEXT.sequence : f.n + ' ' + FAULT_TEXT[f.type];
  }

  // Repair a damaged bolt: extracted, thread repaired, new bolt ready to go in.
  function repairBolt(bolts, i) {
    bolts = copyBolts(bolts);
    bolts[i] = newBolts({ qty: 1 }, false)[0];
    return bolts;
  }

  // ---------- parts held on by bolts ----------
  // Looks up where a fastener group lives on the 3D model: { part, spec } or null.
  function boltHost(data, stepId, groupId, ctx) {
    var found = null;
    (data.modelParts || []).forEach(function (p) {
      if (ctx && !matches(p.when, ctx)) return;
      (p.bolts || []).forEach(function (b) { if (b.step === stepId && b.group === groupId) found = { part: p, spec: b }; });
    });
    return found;
  }
  function boltsFor(state, stepId, group, asFound) {
    var rec = ((state.bolts || {})[stepId] || {})[group.id];
    return validBolts(group, rec) ? rec : newBolts(group, asFound);
  }
  // Can this part be lifted off? steps = active steps by id. Returns { ok, reason, held }.
  function canLift(part, data, steps, state, isOn) {
    var off = (state.phys || {}).off || {}, held = 0;
    isOn = isOn || function (id) { return !off[id]; };   // caller can say which parts are actually on the engine
    var blocker = (part.under || []).filter(function (id) { return isOn(id) && data.modelParts.some(function (p) { return p.id === id; }); })[0];
    if (blocker) {
      var bp = data.modelParts.filter(function (p) { return p.id === blocker; })[0];
      return { ok: false, held: 0, reason: 'The ' + bp.name.toLowerCase() + ' is in the way. Take that off first.' };
    }
    (part.bolts || []).forEach(function (spec) {
      if (spec.holds === false) return;
      var step = steps[spec.step], g = step && step.fasteners.filter(function (f) { return f.id === spec.group; })[0];
      if (!g) return;
      boltsFor(state, spec.step, g, spec.asFound).forEach(function (b) { if (b.s !== 'out') held++; });
    });
    if (held) return { ok: false, held: held, reason: 'Still held by ' + held + ' fastener' + (held === 1 ? '' : 's') + '.' };
    var tied = (part.links || []).filter(function (l) { return linkOn(l, state); });
    if (tied.length) return { ok: false, held: 0, tied: tied, reason: 'Still connected: ' + tied.map(function (l) { return l.name.toLowerCase(); }).join(', ') + '.' };
    return { ok: true, held: 0, reason: '' };
  }

  // ---------- connectors, hoses, cables and straps ----------
  // A link is one connection on a part: { id, name, kind, start: 'on' | 'off', tag: needs a number tag before it comes apart,
  //   offNeeds / onNeeds: condition on physCtx for doing it safely, offWhy / onWhy: { stop: text, mishap: { id, text, minutes, cost } } }
  function linkOn(link, state) {
    var v = ((state.phys || {}).links || {})[link.id];
    return v ? v === 'on' : link.start === 'on';
  }
  // One action on a link with the tool in hand. Returns { ok, on, tag, text, mishap, minutes }; the caller stores on and tag.
  function actOnLink(link, state, tool, strict) {
    var pc = physCtx(state), on = linkOn(link, state), tagged = !!(((state.phys || {}).tags || {})[link.id]);
    function res(ok, text, extra) { return Object.assign({ ok: ok, on: on, tag: tagged, text: text, mishap: null, minutes: ok ? 1 : 0.3 }, extra || {}); }
    if (tool.type === 'tag') {
      if (!link.tag) return res(false, 'This one cannot be mixed up. No tag needed.');
      if (!on) return res(false, 'It is already apart.');
      return res(true, 'Tagged on both halves.', { tag: true });
    }
    if (tool.type !== 'hand') return res(false, 'Connectors, hoses and cables are hand work. Pick Hand.');
    var cond = on ? link.offNeeds : link.onNeeds, why = (on ? link.offWhy : link.onWhy) || {}, mishap = null;
    if (cond && !matches(cond, pc)) {
      if (strict) return res(false, why.stop || 'Not yet.');
      mishap = why.mishap || null;
    }
    if (on && link.tag && !tagged) {
      if (strict) return res(false, 'Tag both halves before you pull it apart.');
      mishap = mishap || { id: 'untagged', text: link.name + ' pulled apart without a tag.', minutes: 10 };
    }
    return res(true, mishap ? mishap.text : on ? 'Apart.' : 'Connected.', { on: !on, mishap: mishap });
  }

  // ---------- mock-up: where the engine sits ----------
  // model = data.mockup. Each clearance is a straight-line function of the position: base + dx * c.dx + dy * c.dy + tilt * c.tilt.
  // A GAME model with real trade-offs, not measurements. Returns [{ id, label, value, min, max, unit, ok, part, fail }].
  function mockEval(model, pos) {
    pos = pos || {};
    return model.checks.map(function (c) {
      var v = Math.round((c.base + (pos.dx || 0) * c.dx + (pos.dy || 0) * c.dy + (pos.tilt || 0) * c.tilt) * 100) / 100;
      return { id: c.id, label: c.label, value: v, min: c.min, max: c.max, unit: c.unit || 'in', part: c.part, fail: c.fail,
        ok: v >= c.min && (c.max == null || v <= c.max) };
    });
  }
  function mockIssues(data, state) {
    if (!data.mockup || !state.mock || !state.mock.tacked) return [];
    return mockEval(data.mockup, state.mock).filter(function (c) { return !c.ok; });
  }

  // ---------- the scorecard ----------
  // 100 minus penalties for wasted time and money, repairs, mishaps and faults left in the work. Game values.
  function score(ctx, data, state) {
    var steps = activeSteps(ctx, data.steps), done = state.done || {}, lines = [], par = 0, faults = 0, need = 0;
    steps.forEach(function (s) {
      s.fasteners.forEach(function (g) {
        var rec = ((state.bolts || {})[s.id] || {})[g.id];
        if (!validBolts(g, rec)) return;
        par += g.qty * (g.remove ? 1 : passesFor(g) + 1) * 1.2 + 10;      // minutes a tidy mechanic would take
        if (done[s.id]) evaluateGroup(g, rec).forEach(function (f) { faults += 1; });
      });
    });
    faults += jointFaults(ctx, data, state).filter(function (f) { return !f.step || done[f.step]; }).length;
    if (done.d1) faults += mockIssues(data, state).length;
    var p = state.phys || {};
    (data.modelParts || []).forEach(function (part) { if (part.gasket && (p.gasket || {})[part.id] === 'new') need += part.gasket.cost; });
    if ((p.flags || {}).seal) need += 25;
    par += Object.keys(p.links || {}).length * 1.5 + Object.keys(p.flags || {}).length * 5 + Object.keys(p.wasOff || {}).length * 4;   // hand work and lifting
    var bought = (state.yard || {}).engine;
    if (bought) need += bought.price;
    if (state.cb) need += 60;
    var clock = state.clock || 0, spent = state.spent || 0, mishaps = (state.mishaps || []).length, repairs = state.repairs || 0;
    function line(label, detail, points) { lines.push({ label: label, detail: detail, points: -points }); return points; }
    var lost = 0;
    lost += line('Time', Math.round(clock) + ' min against a par of ' + Math.round(par) + ' min', par && clock > par ? Math.min(20, Math.round((clock - par) / par * 20)) : 0);
    lost += line('Money', '$' + spent + ' spent, $' + need + ' of it on parts the job needs', Math.min(15, Math.max(0, Math.round((spent - need) / 10))));
    if (state.budget && spent > state.budget) lost += line('Budget', '$' + spent + ' spent against a budget of $' + state.budget, Math.min(10, Math.ceil((spent - state.budget) / 200)));
    lost += line('Repairs', repairs + ' damaged fastener' + (repairs === 1 ? '' : 's'), Math.min(24, repairs * 4));
    lost += line('Mishaps', mishaps + ' on the shop floor', Math.min(15, mishaps * 3));
    lost += line('Faults left in finished work', String(faults), Math.min(30, faults * 5));
    var total = Math.max(0, 100 - lost), level = state.level || 'journeyman';
    if (state.diagnosed) { var dg = Math.min(5, state.diagnosed); total = Math.min(100, total + dg); lines.push({ label: 'Faults found from symptoms', detail: state.diagnosed + ' diagnosed without being told', points: dg }); }
    if (level === 'master') { total = Math.min(100, total + 5); lines.push({ label: 'No mentor', detail: 'worked without help', points: 5 }); }
    if (level === 'apprentice' && total > 80) { lines.push({ label: 'Mentor stopping mistakes', detail: 'capped at 80', points: 80 - total }); total = 80; }
    var grade = total >= 90 ? 'Master mechanic' : total >= 75 ? 'Journeyman' : total >= 60 ? 'Apprentice' : 'Comeback';
    var count = steps.filter(function (s) { return done[s.id]; }).length;
    return { total: total, grade: grade, lines: lines, done: count, steps: steps.length, finished: count === steps.length, par: Math.round(par), target: 90 };
  }

  // The physical state of the bench as plain values, for conditions in the data files:
  //   flag.<name>  things done by hand (ports taped, oil inspected, seal fitted)
  //   off.<part> / wasOff.<part>   set aside now / has been off at some point
  //   out.<step>/<group>   every fastener in the group is out      dmg.<step>/<group>   how many are damaged
  //   gasket.<part>   'used' once disturbed, 'new' once replaced
  function physCtx(state) {
    var p = state.phys || {}, out = {}, dmg = {};
    Object.keys(state.bolts || {}).forEach(function (sid) {
      Object.keys(state.bolts[sid]).forEach(function (gid) {
        var rec = state.bolts[sid][gid];
        out[sid + '/' + gid] = rec.every(function (b) { return b.s === 'out'; });
        dmg[sid + '/' + gid] = rec.filter(function (b) { return b.dmg; }).length;
      });
    });
    var pending = 0;
    Object.keys(state.bolts || {}).forEach(function (sid) { Object.keys(state.bolts[sid]).forEach(function (gid) { state.bolts[sid][gid].forEach(function (b) { if (b.settle) pending++; }); }); });
    return { flag: p.flags || {}, off: p.off || {}, wasOff: p.wasOff || {}, gasket: p.gasket || {}, out: out, dmg: dmg, heat: { cycles: (state.heat || {}).cycles || 0, pending: pending },
      link: p.links || {}, mock: { tacked: !!(state.mock && state.mock.tacked) } };
  }

  // Faults that are not about bolts: reused gaskets, tape left in the ports, a seal fitted wrong.
  // Returns [{ part, where, text, leak, kind, step }].
  function jointFaults(ctx, data, state) {
    var pc = physCtx(state), list = [];
    (data.modelParts || []).forEach(function (part) {
      if (part.scene !== 'bench' || !matches(part.when, ctx)) return;
      if (part.gasket && !pc.off[part.id] && pc.gasket[part.id] === 'used' && !part.gasket.reusable) {
        list.push({ part: part.id, where: part.name, text: 'old ' + part.gasket.name + ' reused', leak: part.gasket.leak, kind: part.gasket.kind, step: [].concat(part.installedBy || [])[0] });
      }
      (part.faults || []).forEach(function (f) {
        if (matches(f.when, pc)) list.push({ part: part.id, where: part.name, text: f.text, leak: f.leak, kind: f.kind, step: f.step });
      });
    });
    return list;
  }

  function checkResult(check, value) {
    if (check.type === 'confirm') return value === true ? 'pass' : 'pending';
    if (value === undefined || value === null || value === '' || isNaN(Number(value))) return 'pending';
    var n = Number(value);
    if (check.min != null && n < check.min) return 'fail';
    if (check.max != null && n > check.max) return 'fail';
    return 'pass';
  }

  function stepStatus(step, state) {
    var done = state.done || {}, fs = (state.bolts || {})[step.id] || {}, cs = (state.checks || {})[step.id] || {};
    var pc = null;
    var missing = step.requires.filter(function (id) { return !done[id]; });
    var fastenersOk = step.fasteners.every(function (g) { return groupComplete(g, fs[g.id]); });
    var results = step.checks.map(function (c) {
      if (c.type !== 'phys') return checkResult(c, cs[c.id]);
      pc = pc || physCtx(state);
      return matches(c.needs, pc) ? 'pass' : 'pending';
    });
    var failed = results.indexOf('fail') !== -1;
    var checksOk = results.every(function (r) { return r === 'pass'; });
    var progress = Object.keys(fs).length > 0 || results.some(function (r) { return r !== 'pending'; });
    var lenient = !!state.level && state.level !== 'apprentice';   // above apprentice you may leave bolts undone, and pay for it later
    var status;
    if (done[step.id]) status = (missing.length || failed) ? 'out-of-order' : 'done';
    else if (failed) status = 'failed';
    else if (missing.length) status = 'locked';
    else status = progress ? 'in-progress' : 'ready';
    return {
      status: status, missing: missing, fastenersOk: fastenersOk, checksOk: checksOk, failed: failed,
      canComplete: !missing.length && checksOk && (fastenersOk || lenient)
    };
  }

  // ---------- wear: reuse or replace ----------
  function evaluateWear(ctx, consumables, state) {
    var saved = (state && state.wear) || {};
    return consumables.filter(function (c) { return matches(c.when, ctx); }).map(function (c) {
      var s = saved[c.id] || {};
      var base = c.on === 'donor' ? ctx.donor.mileage : ctx.vehicle.odometer;
      var miles = (s.miles !== undefined && s.miles !== null && s.miles !== '') ? Number(s.miles) : base;
      var ratio = c.lifeMiles ? miles / c.lifeMiles : null;
      var rec, reason;
      if (c.access === 'engine-out') {
        rec = 'replace'; reason = 'Only reachable with the engine or transmission out. Cheap now, a full teardown later.';
      } else if (ratio !== null && ratio >= 1) {
        rec = 'replace'; reason = 'Past its rule-of-thumb service life (' + miles.toLocaleString() + ' of ' + c.lifeMiles.toLocaleString() + ' miles).';
      } else if (ratio !== null && ratio >= 0.7 && c.access === 'hard') {
        rec = 'replace'; reason = 'Over 70% of service life and hard to reach once the swap is assembled.';
      } else if (c.knownWeak) {
        rec = 'replace'; reason = 'Known weak point on this engine family.';
      } else {
        rec = 'reuse'; reason = ratio === null ? 'No mileage limit; inspect and reuse if it looks good.' : 'Within service life; inspect before reusing.';
      }
      var decision = s.decision || rec;
      return {
        item: c, miles: miles, ratio: ratio, recommendation: rec, reason: reason,
        decision: decision, acceptedRisk: rec === 'replace' && decision === 'reuse'
      };
    });
  }

  // ---------- bill of materials ----------
  function buildBom(ctx, data, state) {
    var lines = {}, order = [];
    function add(id, part, why, qty) {
      if (!lines[id]) { lines[id] = { id: id, part: part, reasons: [], qty: 0 }; order.push(id); }
      lines[id].qty = Math.max(lines[id].qty, qty || 1);
      if (lines[id].reasons.indexOf(why) === -1) lines[id].reasons.push(why);
    }
    evaluateRules(ctx, data.rules).forEach(function (r) {
      if (r.satisfied) return;
      (r.adds || []).forEach(function (pid) {
        if (data.parts[pid]) add(pid, data.parts[pid], r.title, data.parts[pid].qty);
      });
    });
    activeSteps(ctx, data.steps).forEach(function (s) {
      (s.parts || []).forEach(function (pid) {
        if (data.parts[pid]) add(pid, data.parts[pid], 'Step: ' + s.title, data.parts[pid].qty);
      });
    });
    evaluateWear(ctx, data.consumables, state).forEach(function (w) {
      if (w.decision === 'replace') {
        add('wear:' + w.item.id, { name: w.item.name, system: w.item.system, source: 'new' }, 'Reuse-or-replace decision', w.item.qty);
      }
    });
    return order.map(function (id) { return lines[id]; });
  }

  // ---------- issues across the whole project ----------
  function projectIssues(ctx, data, state) {
    var issues = [];
    var steps = activeSteps(ctx, data.steps);
    var byId = {};
    steps.forEach(function (s) { byId[s.id] = s; });
    steps.forEach(function (s) {
      var st = stepStatus(s, state);
      if (st.status === 'out-of-order') {
        issues.push({ level: 'error', where: s.title, text: st.failed ? 'Marked done with a measurement out of spec.' :
          'Marked done before: ' + st.missing.map(function (id) { return byId[id].title; }).join('; ') });
      } else if (st.status === 'failed') {
        issues.push({ level: 'error', where: s.title, text: 'A measurement is out of spec.' });
      }
    });
    evaluateWear(ctx, data.consumables, state).forEach(function (w) {
      if (w.acceptedRisk) issues.push({ level: 'warning', where: w.item.name, text: 'Reusing against the recommendation. ' + w.reason });
    });
    // Torque faults. A silent mentor (master) says nothing until the engine has been test-run.
    var master = state.level === 'master';
    steps.forEach(function (s) {
      if (master ? !state.tested : !(state.done || {})[s.id]) return;
      s.fasteners.forEach(function (g) {
        var faults = evaluateGroup(g, ((state.bolts || {})[s.id] || {})[g.id]);
        if (faults.length) issues.push({ level: 'error', where: g.name, text: faults.map(faultText).join(', ') + '. Step: ' + s.title });
      });
    });
    jointFaults(ctx, data, state).forEach(function (f) {
      if (master ? !state.tested : (f.step && !(state.done || {})[f.step])) return;
      issues.push({ level: 'error', where: f.where, text: f.text.charAt(0).toUpperCase() + f.text.slice(1) + '.' });
    });
    (state.mishaps || []).forEach(function (m) { issues.push({ level: 'warning', where: 'Mishap', text: m.text }); });
    // A bad engine position: you hear about it when mock-up is ticked off, or after the brackets are welded if nobody is watching.
    if ((state.done || {})[master ? 'd2' : 'd1']) {
      mockIssues(data, state).forEach(function (c) { issues.push({ level: 'error', where: 'Engine position', text: c.fail + ' ' + c.label + ': ' + c.value + ' ' + c.unit + '.' }); });
    }
    if (data.drive) damageList(ctx, data, state).forEach(function (x) { issues.push({ level: x.sev === 'risk' || x.cosmetic ? 'warning' : 'error', where: 'Damage', text: x.name + '. Not repaired.' }); });
    if (state.repairs) issues.push({ level: 'warning', where: 'Repairs', text: state.repairs + ' damaged fastener' + (state.repairs === 1 ? '' : 's') + ' drilled out or re-threaded so far. Each one is time and money.' });
    return issues;
  }

  // What happens if you start the engine as it stands on the bench.
  // Returns { blockers: [text], symptoms: [{ where, text, causes }] }.
  function testRun(ctx, data, state) {
    var steps = {}, off = (state.phys || {}).off || {}, blockers = [], symptoms = [];
    activeSteps(ctx, data.steps).forEach(function (s) { steps[s.id] = s; });
    (data.modelParts || []).forEach(function (part) {
      if (part.scene !== 'bench' || !part.bolts || !matches(part.when, ctx)) return;
      if (off[part.id]) { blockers.push('The ' + part.name.toLowerCase() + ' is not on the engine.'); return; }
      part.bolts.forEach(function (spec) {
        var step = steps[spec.step], g = step && step.fasteners.filter(function (f) { return f.id === spec.group; })[0];
        if (!g) return;
        var bolts = boltsFor(state, spec.step, g, spec.asFound);
        if (!spec.asFound && bolts.every(function (b) { return b.s === 'out' && !b.dmg; })) { blockers.push(g.name + ': not fitted yet.'); return; }
        var faults = evaluateGroup(g, bolts);
        if (faults.length) symptoms.push({ where: g.name, text: spec.leak || 'This joint will not hold.', causes: faults.map(faultText), kind: spec.kind || 'mech', part: part.id, group: spec.step + '/' + spec.group });
      });
    });
    jointFaults(ctx, data, state).forEach(function (f) {
      symptoms.push({ where: f.where, text: f.leak, causes: [f.text], kind: f.kind || 'oil', part: f.part, group: null });
    });
    return { blockers: blockers, symptoms: symptoms, complete: !blockers.length };
  }

  // ---------- taking it out on the road ----------
  // How well a fastener group is holding: tight | loose (some out, damaged or not pulled up) | out (nothing holding).
  var LOOSE = ['missing', 'snug', 'loose', 'skipped', 'snapped', 'stripped', 'crossed', 'rounded'];
  function fitOf(data, state, steps, key, ctx) {
    var a = key.split('/'), step = steps[a[0]], g = step && step.fasteners.filter(function (f) { return f.id === a[1]; })[0];
    if (!g) return 'na';
    var host = boltHost(data, a[0], a[1], ctx), bolts = boltsFor(state, a[0], g, !!(host && host.spec.asFound));
    if (!bolts.some(function (b) { return b.s !== 'out' && b.dmg !== 'snapped'; })) return 'out';
    if (bolts.every(function (b) { return b.s === 'found' && !b.dmg; })) return 'tight';
    var faults = evaluateGroup(g, bolts);
    var bad = bolts.some(function (b) { return b.s === 'out' || b.dmg; }) || faults.some(function (f) { return LOOSE.indexOf(f.type) !== -1; });
    return bad ? 'loose' : faults.some(function (f) { return f.type === 'settled'; }) ? 'settled' : 'tight';
  }
  // Which engine is in it: stock (the original), v8 (the swap), none.
  function cfgOf(state) {
    var done = state.done || {};
    return done.e2 ? 'v8' : (!done.c9 && !((state.phys || {}).off || {})['s-engine']) ? 'stock' : 'none';
  }
  // Damage names its part loosely (engine, rad, rshaft...). This turns that into the part on the model for the Jeep as it is now.
  var CFG_PARTS = { engine: ['s-engine', 'v8'], rad: ['s-rad', 'n-rad'], exh: ['s-exh', 'n-exh'], mounts: ['s-mounts', 'n-mounts'] };
  function damagePart(name, cfg, ctx, data) {
    var map = data && data.cfgParts;                                          // a car whose own parts go back in names them itself
    if (map) return map[name] ? map[name][cfg === 'v8' ? 1 : 0] : name;
    if (CFG_PARTS[name]) return CFG_PARTS[name][cfg === 'v8' ? 1 : 0];
    if (name === 'rshaft' || name === 'trans' || name === 'tcase') return (cfg !== 'v8' ? 's-' : ctx.calc.transType === 'auto' ? 'a-' : 'm-') + name;
    return name;
  }
  // Damage still on the Jeep. state.damage = { id: { level, mph, cfg } }. Damage to a part that has since been swapped out is gone with it.
  // Returns [{ id, name, part, level, cosmetic, zone, effect, dir, sev, risk, minutes, cost }].
  function damageList(ctx, data, state) {
    var cfg = cfgOf(state), defs = (data.drive || {}).damage || {}, list = [];
    Object.keys(state.damage || {}).forEach(function (id) {
      var rec = state.damage[id], def = defs[id];
      if (!def) return;
      var tied = !data.sameParts && (!!CFG_PARTS[def.part] || def.part === 'rshaft' || def.part === 'trans');
      if (tied && rec.cfg && rec.cfg !== cfg) return;
      var level = def.cosmetic ? Math.max(1, rec.level || 1) : 1;
      list.push({ id: id, name: def.name, part: damagePart(def.part, cfg, ctx, data), level: level, cosmetic: !!def.cosmetic, zone: def.zone || null,
        effect: def.effect || null, dir: def.dir || 0, sev: def.sev || null, risk: def.risk || '', minutes: def.minutes * level, cost: def.cost * level });
    });
    return list;
  }
  // Repair one piece of damage. Returns { name, minutes, cost, bolts: the fastener records after it, redo: [group names to fit again] } or null.
  function repairDamage(ctx, data, state, id) {
    var item = damageList(ctx, data, state).filter(function (x) { return x.id === id; })[0];
    if (!item) return null;
    var cfg = cfgOf(state), def = data.drive.damage[id], bolts = JSON.parse(JSON.stringify(state.bolts || {})), redo = [];
    ((def.redo || {})[cfg === 'v8' ? 'v8' : 'stock'] || []).forEach(function (key) {
      var a = key.split('/'), step = data.steps.filter(function (s) { return s.id === a[0]; })[0];
      var g = step && (step.fasteners || []).filter(function (f) { return f.id === a[1]; })[0];
      if (!g) return;
      if (cfg !== 'v8' || g.remove) { if (bolts[a[0]]) delete bolts[a[0]][a[1]]; return; }   // the original goes back as it was found
      bolts[a[0]] = bolts[a[0]] || {};
      bolts[a[0]][a[1]] = newBolts(g, false);
      redo.push(g.name);
    });
    return { name: item.name, minutes: item.minutes, cost: item.cost, bolts: bolts, redo: redo };
  }
  // ---------- road repairs done by hand ----------
  // state.jobs = { job: 'strip' | 'fit' }. A job opens on damage whose definition names it. Strip: every fastener out. Fit: new part on, every fastener back to its figure.
  // A job is a repair (named by damage) or an upgrade being fitted ('up-' + its id).
  function jobDef(data, job) {
    var dr = data.drive || {}, up = /^up-/.test(job) ? (dr.upgrades || {})[job.slice(3)] : null;
    return up ? { name: up.name, part: 0, groups: up.groups, upgrade: job.slice(3) } : (dr.repairs || {})[job] || null;
  }
  function jobGroups(data, job) {
    var step = data.steps.filter(function (s) { return s.id === 'x1'; })[0], def = jobDef(data, job);
    return step && def ? def.groups.map(function (id) { return step.fasteners.filter(function (f) { return f.id === id; })[0]; }).filter(Boolean) : [];
  }
  function jobDamage(data, state, job) { return Object.keys(state.damage || {}).filter(function (id) { return ((data.drive.damage || {})[id] || {}).job === job; }); }
  // Returns { id, name, part, stage, groups: [{ id, name, qty, out, faults: [text], ok }], canFit, done } or null.
  function jobView(data, state, job) {
    var def = jobDef(data, job);
    if (!def) return null;
    var stage = (state.jobs || {})[job] || null;
    var groups = jobGroups(data, job).map(function (g) {
      var bolts = boltsFor(state, 'x1', g, stage !== 'fit'), faults = stage === 'fit' ? evaluateGroup(g, bolts).map(faultText) : [];
      var out = bolts.filter(function (b) { return b.s === 'out'; }).length;
      return { id: g.id, name: g.name, qty: g.qty, out: out, faults: faults, ok: stage === 'fit' && !faults.length && bolts.every(function (b) { return b.s === 'in'; }) };
    });
    return { id: job, name: def.name, part: def.part, stage: stage, groups: groups, canFit: stage === 'strip' && groups.every(function (g) { return g.out === g.qty; }),
      done: stage === 'fit' && groups.every(function (g) { return g.ok; }) };
  }
  function jobSet(data, state, job, stage, fresh) {
    var jobs = Object.assign({}, state.jobs), bolts = JSON.parse(JSON.stringify(state.bolts || {}));
    if (stage) jobs[job] = stage; else delete jobs[job];
    bolts.x1 = bolts.x1 || {};
    jobGroups(data, job).forEach(function (g) { if (fresh) bolts.x1[g.id] = newBolts(g, false); else delete bolts.x1[g.id]; });
    return { jobs: jobs, bolts: bolts };
  }
  // Start a job: the damaged part is on the Jeep with its fasteners as found.
  function jobOpen(data, state, job) {
    var def = jobDef(data, job);
    if (def && def.upgrade) return (state.upgrades || {})[def.upgrade] === 'bought' && !(state.jobs || {})[job] ? jobSet(data, state, job, 'fit', true) : null;   // nothing to take off: straight to fitting
    if (!def || !jobDamage(data, state, job).length) return null;
    return jobSet(data, state, job, 'strip', false);
  }
  // Every fastener is out: the new part goes on with new hardware. Returns { jobs, bolts, cost, minutes } or null.
  function jobFit(data, state, job) {
    var v = jobView(data, state, job);
    if (!v || !v.canFit) return null;
    return Object.assign(jobSet(data, state, job, 'fit', true), { cost: v.part, minutes: 10, name: v.name });
  }
  // Close every job whose work is finished. Returns { jobs, bolts, damage, names } or null.
  function jobsFinish(data, state) {
    var s = { jobs: state.jobs || {}, bolts: state.bolts || {}, damage: Object.assign({}, state.damage) }, names = [], fitted = [];
    Object.keys(state.jobs || {}).forEach(function (job) {
      var v = jobView(data, { jobs: s.jobs, bolts: s.bolts, damage: s.damage }, job);
      if (!v || !v.done) return;
      if (/^up-/.test(job)) { s.jobs = Object.assign({}, s.jobs); delete s.jobs[job]; names.push(v.name); fitted.push(job.slice(3)); return; }   // an upgrade keeps its bolts: it stays on
      jobDamage(data, s, job).forEach(function (id) { delete s.damage[id]; });
      var next = jobSet(data, s, job, null, false);
      s.jobs = next.jobs; s.bolts = next.bolts; names.push(v.name);
    });
    return names.length ? { jobs: s.jobs, bolts: s.bolts, damage: s.damage, names: names, fitted: fitted } : null;
  }

  // A drive that got the swap up to temperature is a heat cycle. The first one relaxes the joints in data.drive.settle; any
  // that were not gone over afterwards get worse with each cycle. Returns { bolts, heat, settled: how many fasteners relaxed just now }.
  function heatCycle(data, state) {
    var bolts = JSON.parse(JSON.stringify(state.bolts || {})), cycles = ((state.heat || {}).cycles || 0), n = 0;
    ((data.drive || {}).settle || []).forEach(function (key) {
      var a = key.split('/'), rec = (bolts[a[0]] || {})[a[1]];
      (rec || []).forEach(function (b) {
        if (b.s !== 'in' || !b.log || !b.log.length || b.dmg) return;
        if (cycles === 0) { b.settle = 1; n++; } else if (b.settle) b.settle++;
      });
    });
    return { bolts: bolts, heat: { cycles: cycles + 1 }, settled: n };
  }

  // The Jeep as plain values for the conditions in data/drive.js: everything in physCtx, plus
  //   cfg  stock | none | v8      fit.<step>/<group>  tight | loose | out      conn.<link>  on | off
  //   check.<step>/<id>  pass | pending | fail      mockbad.<id>  a clearance tacked out of range      done.<step>
  function driveCtx(ctx, data, state) {
    var pc = physCtx(state), steps = {}, done = state.done || {}, fit = {}, conn = {}, check = {}, bad = {};
    var active = activeSteps(ctx, data.steps);
    active.forEach(function (s) { steps[s.id] = s; });
    active.forEach(function (s) {
      var cs = (state.checks || {})[s.id] || {};
      s.fasteners.forEach(function (g) { fit[s.id + '/' + g.id] = fitOf(data, state, steps, s.id + '/' + g.id, ctx); });
      s.checks.forEach(function (c) {
        check[s.id + '/' + c.id] = c.type === 'phys' ? (matches(c.needs, pc) ? 'pass' : 'pending') : checkResult(c, cs[c.id]);
      });
    });
    (data.modelParts || []).forEach(function (p) {
      if (!matches(p.when, ctx)) return;
      (p.links || []).forEach(function (l) { conn[l.id] = linkOn(l, state) ? 'on' : 'off'; });
    });
    mockIssues(data, state).forEach(function (c) { bad[c.id] = true; });
    var cfg = cfgOf(state);
    return Object.assign({}, pc, { cfg: cfg, done: done, fit: fit, conn: conn, check: check, mockbad: bad, steps: steps });
  }
  // What happens if you drive it as it stands. rng (optional) settles the gambles on unchecked work.
  // Returns { cfg, level, items: [{ id, sev, effect, missing, risk, step }], unsure: [{ id, label, step, stepTitle, effect, risk, chance, hit }],
  //   effects: [{ id, cause, known }], blocked, silent, clean }.
  //   blocked: a mentor who stops mistakes keeps the keys while anything would break or strand you.
  //   silent: a mentor who stays silent says nothing unless asked. The list of what you never checked is yours either way.
  function driveCheck(ctx, data, state, rng) {
    var dc = driveCtx(ctx, data, state), M = data.drive, items = [], unsure = [], level = state.level || 'journeyman';
    var NEW = data.cfgParts ? data.cfgParts.engine[1] : 'v8', engine = dc.cfg === 'v8' ? NEW : 's-engine';
    // the part a condition is about: the host of its first fastener group or connection
    function partOf(cond) {
      var found = null;
      (function walk(c) {
        Object.keys(c || {}).forEach(function (k) {
          if (found) return;
          if (k === 'any') return c.any.forEach(walk);
          if (k.indexOf('fit.') === 0) { var a = k.slice(4).split('/'), h = boltHost(data, a[0], a[1], ctx); found = h ? h.part.id : null; }
          else if (k.indexOf('conn.') === 0) {
            (data.modelParts || []).forEach(function (p) { if (!found && matches(p.when, ctx) && (p.links || []).some(function (l) { return l.id === k.slice(5); })) found = p.id; });
          }
        });
      })(cond);
      return found || engine;
    }
    function partForStep(sid) {
      var p = (data.modelParts || []).filter(function (x) { return x.scene !== 'bench' && matches(x.when, ctx) && (x.steps || []).indexOf(sid) !== -1 && (dc.cfg === 'v8' ? !x.removedBy : true); })[0];
      return p ? p.id : engine;
    }
    if (dc.cfg === 'none') {
      items.push({ id: 'noengine', sev: 'stop', effect: 'noengine', missing: M.none.missing, risk: M.none.risk, step: 'e2' });
    } else {
      M.rules.forEach(function (r) {
        if ((r.cfg !== 'any' && r.cfg !== dc.cfg) || !matches(r.when, ctx) || !matches(r['if'], dc)) return;
        items.push({ id: r.id, sev: r.sev, effect: r.effect, missing: r.missing, risk: r.risk, step: r.step, part: r.part || partOf(r['if']) });
      });
    }
    if (dc.cfg === 'v8') {
      var tr = testRun(ctx, data, state);
      if (!tr.complete) {
        items.push({ id: 'bench', sev: 'stop', effect: 'nostart', risk: M.bench.risk, step: null, part: NEW,
          missing: 'The engine itself is not finished. ' + tr.blockers.slice(0, 3).join(' ') + (tr.blockers.length > 3 ? ' And ' + (tr.blockers.length - 3) + ' more.' : '') });
      }
      tr.symptoms.forEach(function (s) {
        var k = M.kinds[s.kind] || M.kinds.mech;
        items.push({ id: 'engine:' + s.where, sev: k.sev, effect: k.effect, missing: s.where + ': ' + s.causes.join(', ') + '.', risk: k.risk, step: null, part: NEW });
      });
      mockIssues(data, state).forEach(function (c) {
        var m = M.mock[c.id];
        if (m) items.push({ id: 'mock:' + c.id, sev: m.sev, effect: m.effect, missing: c.label + ': ' + c.value + ' ' + c.unit + '.', risk: m.risk, step: 'd1', part: c.part || NEW });
      });
      M.unsure.forEach(function (u) {
        var res = dc.check[u.check], a = u.check.split('/'), step = dc.steps[a[0]];
        if (!matches(u.when, ctx) || !step || res === undefined || res === 'pass') return;
        var c = step.checks.filter(function (x) { return x.id === a[1]; })[0];
        if (res === 'fail') items.push({ id: 'check:' + u.check, sev: 'danger', effect: u.effect, missing: c.label + ': measured out of range.', risk: u.risk, step: a[0], part: partForStep(a[0]) });
        else unsure.push({ id: u.check, label: c.label, step: a[0], stepTitle: step.title, effect: u.effect, risk: u.risk, chance: u.chance, hit: !!rng && rng() < u.chance, part: partForStep(a[0]) });
      });
    }
    // damage from earlier drives that nobody has repaired
    var damage = damageList(ctx, data, state);
    damage.forEach(function (x) {
      if (x.effect) items.push({ id: 'damage:' + x.id, sev: x.sev, effect: x.effect, dir: x.dir, missing: x.name + '. Damage from an earlier drive, not repaired.', risk: x.risk, step: null, part: x.part, damage: x.id });
    });
    var rank = { stop: 0, danger: 1, risk: 2 }, effects = [], seen = {};
    items.sort(function (x, y) { return rank[x.sev] - rank[y.sev]; });
    items.forEach(function (i) { if (!seen[i.effect]) { seen[i.effect] = true; effects.push({ id: i.effect, cause: i.missing, known: true, part: i.part, dir: i.dir || 0 }); } });
    unsure.forEach(function (u) { if (u.hit && !seen[u.effect]) { seen[u.effect] = true; effects.push({ id: u.effect, cause: 'Never confirmed: ' + u.label + '.', known: false, part: u.part, dir: 0 }); } });
    var junk = dc.cfg === 'v8' ? yardFault(state) : null;                      // nobody warns you about this one
    if (junk && !seen[junk.effect]) effects.push({ id: junk.effect, cause: junk.cause, known: false, part: NEW, dir: 0 });
    var serious = items.some(function (i) { return i.sev !== 'risk'; });
    return { cfg: dc.cfg, level: level, items: items, unsure: unsure, effects: effects, damage: damage,
      blocked: level === 'apprentice' && serious, silent: level === 'master', clean: !items.length && !unsure.length };
  }

  // ---------- the junkyards: six tired trucks, and nobody will tell you which engine is the good one ----------
  function seeded(seed) {
    var a = (seed >>> 0) + 0x9e3779b9;
    return function () { a |= 0; a = a + 0x6d2b79f5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  var YARDS = [['east', "Dusty's East Yard"], ['creek', "Dusty's Creek Yard"]];
  var YARD_TRUCKS = ['half-ton pickup', 'long-bed pickup', 'full-size utility', 'crew-cab pickup', 'work van', 'half-ton pickup'];
  var YARD_PAINT = [['red', 0xa3332a], ['white', 0xd8d4c6], ['blue', 0x2f5fa8], ['green', 0x3c6a4a], ['tan', 0xb39a6b], ['black', 0x25272b]];
  // What each look under the hood tells you, by the engine's real condition. Some conditions hide from some checks.
  var YARD_CHECKS = {
    dipstick: { label: 'Pull the dipstick', minutes: 5, clue: { good: 'Oil is dark but clean, right on the mark.', tired: 'Oil is black and a quart low.', seized: 'Oil looks fine. Smells of rust.',
      gasket: 'Oil is over-full and looks like chocolate milk.', knock: 'Wipe the stick and it glitters. Metal.' } },
    cap: { label: 'Look under the oil cap and in the radiator', minutes: 5, clue: { good: 'Clean under the cap. Coolant is green.', tired: 'Brown varnish under the cap. Coolant is green.',
      seized: 'Rust under the cap. No coolant at all.', gasket: 'Tan sludge under the cap, oil floating on the coolant.', knock: 'Clean under the cap. Coolant is green.' } },
    turn: { label: 'Turn it over by hand with a breaker bar', minutes: 15, clue: { good: 'Turns smooth, with the same push on every cylinder.', tired: 'Turns easily. Too easily: two cylinders have no push at all.',
      seized: 'It will not move. Not a degree.', gasket: 'Turns, and one cylinder spits water out of a plug hole.', knock: 'Turns, with a clunk through the bar twice a turn.' } },
    plugs: { label: 'Pull a couple of spark plugs', minutes: 20, clue: { good: 'Plugs are tan and dry.', tired: 'Plugs are black and oily.', seized: 'Plugs are rusted in. One snaps.',
      gasket: 'One plug is steam-cleaned white.', knock: 'Plugs are tan and dry.' } }
  };
  // What a bad one does once it is in the Jeep: [effect on the road, the cause]
  var YARD_FX = { tired: ['rough', 'The junkyard engine is worn out: two cylinders have low compression.'], seized: ['nostart', 'The junkyard engine is seized solid.'],
    gasket: ['overheat', 'The junkyard engine has a blown head gasket.'], knock: ['bang', 'The junkyard engine has a rod bearing on its way out.'] };
  // The six trucks for one project: always the same for the same seed. The creek yard is harder to reach and has the better odds.
  function yardStock(seed) {
    var r = seeded(seed), lots = [], sure = Math.floor(r() * 3);
    YARDS.forEach(function (y, yi) {
      for (var i = 0; i < 3; i++) {
        var creek = y[0] === 'creek', roll = r(), cond = roll < (creek ? 0.45 : 0.3) ? 'good' : roll < (creek ? 0.7 : 0.58) ? 'tired' : ['seized', 'gasket', 'knock'][Math.floor(r() * 3)];
        if (creek && i === sure) cond = 'good';                               // there is always one good engine out there
        var paint = YARD_PAINT[Math.floor(r() * YARD_PAINT.length)];
        var miles = Math.round((cond === 'good' ? 70 + r() * 70 : cond === 'tired' ? 150 + r() * 90 : 100 + r() * 120)) * 1000;
        var price = Math.round((cond === 'good' ? 880 : cond === 'tired' ? 640 : 720) * (0.8 + r() * 0.5) * (creek ? 0.8 : 1) / 10) * 10;
        lots.push({ yard: y[0], lot: i, truck: YARD_TRUCKS[Math.floor(r() * YARD_TRUCKS.length)], colour: paint[0], hex: paint[1], year: 1999 + Math.floor(r() * 7), miles: miles, price: price, condition: cond });
      }
    });
    return lots;
  }
  // What the player can see: [{ yard, lot, truck, colour, hex, year, miles, price, seen: [{ check, text }], haggled, sold }]. Never the condition.
  function yardView(state) {
    var y = state.yard || {}, mine = y.engine;
    return yardStock(y.seed || 1).map(function (l) {
      var key = l.yard + '/' + l.lot, k = (y.haggle || {})[key];
      return { yard: l.yard, lot: l.lot, truck: l.truck, colour: l.colour, hex: l.hex, year: l.year, miles: l.miles, price: Math.round(l.price * (k || 1) / 10) * 10, haggled: !!k,
        seen: ((y.seen || {})[key] || []).map(function (c) { return { check: c, text: YARD_CHECKS[c].clue[l.condition] }; }), sold: !!(mine && mine.yard === l.yard && mine.lot === l.lot) };
    });
  }
  // Do something at a yard: a check from YARD_CHECKS, 'haggle' or 'buy'. Changes state. Returns { ok, kind, text, minutes, cost }.
  function yardAct(state, yard, lot, act) {
    var y = state.yard = state.yard || { seed: 1, seen: {}, haggle: {}, engine: null }, key = yard + '/' + lot;
    var real = yardStock(y.seed).filter(function (l) { return l.yard === yard && l.lot === lot; })[0], shown = yardView(state).filter(function (l) { return l.yard === yard && l.lot === lot; })[0];
    if (!real || shown.sold) return { ok: false, kind: 'sold', text: '' };
    y.seen = y.seen || {}; y.haggle = y.haggle || {};
    if (YARD_CHECKS[act]) {
      if ((y.seen[key] || []).indexOf(act) !== -1) return { ok: false, kind: 'seen', text: YARD_CHECKS[act].clue[real.condition] };
      y.seen[key] = (y.seen[key] || []).concat(act);
      state.clock = (state.clock || 0) + YARD_CHECKS[act].minutes;
      return { ok: true, kind: 'look', text: YARD_CHECKS[act].clue[real.condition], minutes: YARD_CHECKS[act].minutes, cost: 0 };
    }
    if (act === 'haggle') {
      if (y.haggle[key]) return { ok: false, kind: 'haggled', text: '' };
      var win = seeded(y.seed * 31 + lot * 7 + (yard === 'creek' ? 3 : 0))() < 0.5;
      y.haggle[key] = win ? 0.85 : 1.1;
      return { ok: true, kind: win ? 'haggleWin' : 'haggleLose', text: '', minutes: 0, cost: 0 };
    }
    if (act === 'buy') {
      state.spent = (state.spent || 0) + shown.price; state.clock = (state.clock || 0) + 90;
      y.engine = { yard: yard, lot: lot, truck: real.year + ' ' + real.truck, miles: real.miles, price: shown.price, condition: real.condition };
      state.profile.donor.mileage = real.miles; state.profile.donor.year = real.year;
      if (state.phys && state.phys.flags) delete state.phys.flags.rebuilt;
      return { ok: true, kind: 'bought', text: '', minutes: 90, cost: shown.price };
    }
    return { ok: false, kind: 'what', text: '' };
  }
  // The fault a bad junkyard engine brings with it, until somebody rebuilds it: { effect, cause } or null.
  function yardFault(state) {
    var e = (state.yard || {}).engine;
    if (!e || !YARD_FX[e.condition] || ((state.phys || {}).flags || {}).rebuilt) return null;
    return { effect: YARD_FX[e.condition][0], cause: YARD_FX[e.condition][1] };
  }

  // ---------- figures checked against a real source ----------
  // Reads a torque figure the way a person writes it: "37 lb-ft", "15, 37, 74 ft-lbs", "89 in-lb", "50 Nm".
  // Returns { value, unit } or { stages, unit } in lb-ft or in-lb, or null if it cannot be read. Torque-plus-angle is not supported.
  function parseTorque(text) {
    if (text && typeof text === 'object') {
      var fine = (text.unit === 'lb-ft' || text.unit === 'in-lb') && (text.value > 0 || (text.stages && text.stages.length && text.stages.every(function (n) { return n > 0; })));
      return fine ? (text.stages ? { stages: text.stages.slice(), unit: text.unit } : { value: text.value, unit: text.unit }) : null;
    }
    var s = String(text == null ? '' : text).toLowerCase();
    if (/deg|\u00b0|angle|turn/.test(s)) return null;
    var unit = /in[\s.\-]*lb|lbs?[\s.\-]*in|inch/.test(s) ? 'in-lb' : /\bn[\s.\u00b7\-]*m\b|newton/.test(s) ? 'nm' : /ft|foot|lb/.test(s) ? 'lb-ft' : null;
    var nums = (s.replace(/(\d),(\d)/g, '$1 $2').match(/\d+(\.\d+)?/g) || []).map(Number).filter(function (n) { return n > 0 && n < 1000; });
    if (!unit || !nums.length || nums.length > 4) return null;
    if (unit === 'nm') {
      var small = nums[nums.length - 1] * 0.7376 < 12;
      nums = nums.map(function (n) { return Math.round(n * (small ? 8.851 : 0.7376)); });
      unit = small ? 'in-lb' : 'lb-ft';
    }
    return nums.length > 1 ? { stages: nums, unit: unit } : { value: nums[0], unit: unit };
  }
  // Everything in the plan that carries a figure someone should check: [{ kind, key, step, stepTitle, when, where, item }].
  function lookupItems(data) {
    var list = [];
    data.steps.forEach(function (s) {
      (s.fasteners || []).forEach(function (f) {
        if (!f.remove) list.push({ kind: 'fastener', key: s.id + '/' + f.id, step: s.id, stepTitle: s.title, when: s.when || null, where: f.where || 'truck', item: f });
      });
      (s.checks || []).forEach(function (c) {
        if (c.type === 'measure') list.push({ kind: 'measure', key: s.id + '/' + c.id, step: s.id, stepTitle: s.title, when: s.when || null, where: 'reading', item: c });
      });
    });
    return list;
  }
  // Lay findings over the drafts. Safe to call again with a different list: it starts from the drafts each time.
  // A finding marks its item verified only if it has a figure that can be read and a source.
  // A different fastener count is recorded (countFound) but not applied: the 3D model has to be changed to match.
  // Returns { applied, rejected: [{ key, why }] } and sets data.gapReports.
  function applyFindings(data, findings) {
    var items = {}, rejected = [], applied = 0, gaps = [];
    lookupItems(data).forEach(function (x) {
      var it = x.item;
      if (!it._draft) {
        Object.defineProperty(it, '_draft', { value: x.kind === 'fastener' ? { torque: it.torque, size: it.size, socket: it.socket, verified: !!it.verified } :
          { min: it.min, max: it.max, verified: !!it.verified }, enumerable: false });
      }
      Object.assign(it, it._draft);
      delete it.source; delete it.countFound;
      items[x.kind + '|' + x.key] = x;
    });
    function given(v) { return v !== undefined && v !== null && v !== ''; }
    (findings || []).forEach(function (f) {
      if (!f) return;
      if (f.kind === 'gap') {
        if (given(f.text) && data.steps.some(function (s) { return s.id === f.step; })) gaps.push({ step: f.step, text: String(f.text), source: f.source || '', by: f.by || '' });
        else rejected.push({ key: f.step, why: 'no such step, or nothing written' });
        return;
      }
      var x = items[f.kind + '|' + f.key];
      if (!x) { rejected.push({ key: f.key, why: 'the game has no such item' }); return; }
      var it = x.item, ok = false;
      if (x.kind === 'fastener') {
        var fig = given(f.torque) ? f.torque : f.text, t = parseTorque(fig);
        if (given(fig) && !t) { rejected.push({ key: f.key, why: 'cannot read the torque figure' }); return; }
        if (t) { it.torque = t; ok = true; }
        if (given(f.size)) it.size = String(f.size);
        if (given(f.socket) && socketById(String(f.socket))) it.socket = String(f.socket);
        if (given(f.qty) && Number(f.qty) > 0 && Number(f.qty) !== it.qty) it.countFound = Number(f.qty);
      } else {
        var lo = Number(f.min), hi = Number(f.max);
        if (given(f.min) || given(f.max)) {
          if (!given(f.min) || !given(f.max) || isNaN(lo) || isNaN(hi) || lo >= hi) { rejected.push({ key: f.key, why: 'needs a lowest and a highest reading' }); return; }
          it.min = lo; it.max = hi; ok = true;
        }
      }
      if (given(f.source)) it.source = String(f.source);
      if (ok && given(f.source)) { it.verified = true; applied++; }
    });
    data.gapReports = gaps;
    return { applied: applied, rejected: rejected };
  }

  // ---------- how much of the data still needs a human check ----------
  function dataAudit(data) {
    var total = 0, missing = [], unverified = 0;
    data.steps.forEach(function (s) {
      (s.fasteners || []).forEach(function (f) {
        if (f.remove) return;   // taking something off needs no torque figure
        total++;
        if (!f.torque || f.torque.value == null && !f.torque.stages) missing.push({ step: s.title, name: f.name });
        if (!f.verified) unverified++;
      });
      (s.checks || []).forEach(function (c) {
        if (c.type !== 'measure') return;
        total++;
        if (!c.verified) unverified++;
      });
    });
    return { total: total, missing: missing, unverified: unverified };
  }

  // ---------- 3D model: is a part on the vehicle? mode = before | now | after ----------
  function partVisible(part, mode, ctx, done, ready) {
    if (!matches(part.when, ctx)) return false;
    var inst = part.installedBy ? [].concat(part.installedBy) : [];
    if (mode === 'before') return !!part.stock;
    if (mode === 'after') return inst.length ? true : (!!part.stock && !part.removedBy);
    var here = !!part.stock;
    if (part.removedBy && done[part.removedBy]) here = false;
    if (inst.some(function (id) { return done[id] || (part.showWhenReady && ready && ready[id] && (!part.stock || done[part.removedBy])); })) here = true;
    return here;
  }

  return {
    partVisible: partVisible, matches: matches, rpmAt: rpmAt, buildContext: buildContext, evaluateRules: evaluateRules, verdict: verdict,
    activeSteps: activeSteps, passesFor: passesFor, torqueOrder: torqueOrder,
    SOCKETS: SOCKETS, socketById: socketById, convert: convert, newBolts: newBolts, boltsFor: boltsFor, hasSpec: hasSpec, specFor: specFor,
    passCount: passCount, boltDone: boltDone, currentPass: currentPass, nextInOrder: nextInOrder, groupProgress: groupProgress,
    linkOn: linkOn, actOnLink: actOnLink, mockEval: mockEval, mockIssues: mockIssues, score: score, groupComplete: groupComplete,
    BREAKER_AT: BREAKER_AT, MINUTES: MINUTES, SOAK_MINUTES: SOAK_MINUTES, REPAIR: REPAIR, physCtx: physCtx, jointFaults: jointFaults,
    actOnBolt: actOnBolt, evaluateGroup: evaluateGroup, faultText: faultText, repairBolt: repairBolt, boltHost: boltHost, canLift: canLift, testRun: testRun,
    applyTorque: applyTorque, groupComplete: groupComplete, checkResult: checkResult, stepStatus: stepStatus,
    yardStock: yardStock, yardView: yardView, yardAct: yardAct, yardFault: yardFault, YARDS: YARDS, YARD_CHECKS: YARD_CHECKS,
    parseTorque: parseTorque, lookupItems: lookupItems, applyFindings: applyFindings,
    driveCtx: driveCtx, driveCheck: driveCheck, cfgOf: cfgOf, damagePart: damagePart, damageList: damageList, repairDamage: repairDamage, jobView: jobView, jobOpen: jobOpen, jobFit: jobFit, jobsFinish: jobsFinish, heatCycle: heatCycle, evaluateWear: evaluateWear, buildBom: buildBom, projectIssues: projectIssues, dataAudit: dataAudit
  };
});
