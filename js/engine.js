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
    var engine = data.engines[d.engine];
    var variant = null;
    if (engine) {
      engine.variants.forEach(function (x) { if (d.year >= x.from && d.year <= x.to) variant = x; });
    }
    var newTrans = data.transmissions[b.transmission];
    var oldTrans = data.transmissions[v.transmission];
    var tcase = data.transferCases[v.transferCase];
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
  function activeSteps(ctx, steps) {
    var list = steps.filter(function (s) { return matches(s.when, ctx); });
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

  function emptyCounts(group) {
    var a = [];
    for (var i = 0; i < group.qty; i++) a.push(0);
    return a;
  }

  // Try to torque one bolt. Returns { ok, counts, error }.
  function applyTorque(group, counts, bolt) {
    counts = (counts && counts.length === group.qty) ? counts.slice() : emptyCounts(group);
    var passes = passesFor(group);
    var pass = Math.min.apply(null, counts);
    if (pass >= passes) return { ok: false, counts: counts, error: 'All passes are already complete on this group.' };
    if (counts[bolt] > pass) {
      return { ok: false, counts: counts, error: 'That bolt already has pass ' + (pass + 1) + '. Finish this pass on the others before going around again.' };
    }
    var order = torqueOrder(group);
    if (order) {
      var next = -1;
      for (var i = 0; i < order.length; i++) { if (counts[order[i]] === pass) { next = order[i]; break; } }
      if (bolt !== next) {
        return { ok: false, counts: counts, error: 'Out of sequence. Next is position ' + (order.indexOf(next) + 1) + ' in the tightening order.' };
      }
    }
    counts[bolt] += 1;
    return { ok: true, counts: counts, error: null };
  }

  function groupComplete(group, counts) {
    if (!counts || counts.length !== group.qty) return false;
    return Math.min.apply(null, counts) >= passesFor(group);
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
    var done = state.done || {}, fs = (state.fasteners || {})[step.id] || {}, cs = (state.checks || {})[step.id] || {};
    var missing = step.requires.filter(function (id) { return !done[id]; });
    var fastenersOk = step.fasteners.every(function (g) { return groupComplete(g, fs[g.id]); });
    var results = step.checks.map(function (c) { return checkResult(c, cs[c.id]); });
    var failed = results.indexOf('fail') !== -1;
    var checksOk = results.every(function (r) { return r === 'pass'; });
    var progress = Object.keys(fs).some(function (k) { return fs[k].some(function (x) { return x > 0; }); }) ||
      results.some(function (r) { return r !== 'pending'; });
    var status;
    if (done[step.id]) status = (missing.length || failed) ? 'out-of-order' : 'done';
    else if (failed) status = 'failed';
    else if (missing.length) status = 'locked';
    else status = progress ? 'in-progress' : 'ready';
    return {
      status: status,
      missing: missing,
      fastenersOk: fastenersOk,
      checksOk: checksOk,
      failed: failed,
      canComplete: !missing.length && fastenersOk && checksOk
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
    return issues;
  }

  // ---------- how much of the data still needs a human check ----------
  function dataAudit(data) {
    var total = 0, missing = [], unverified = 0;
    data.steps.forEach(function (s) {
      (s.fasteners || []).forEach(function (f) {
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
    activeSteps: activeSteps, passesFor: passesFor, torqueOrder: torqueOrder, emptyCounts: emptyCounts,
    applyTorque: applyTorque, groupComplete: groupComplete, checkResult: checkResult, stepStatus: stepStatus,
    evaluateWear: evaluateWear, buildBom: buildBom, projectIssues: projectIssues, dataAudit: dataAudit
  };
});
