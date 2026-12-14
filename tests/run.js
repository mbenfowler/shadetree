/* Run with: node tests/run.js */
const assert = require('assert');
const E = require('../js/engine.js');
const data = Object.assign({}, require('../data/platform.js'), require('../data/swap.js'), require('../data/steps.js'), require('../data/model.js'));
require('../data/bench.js'); // adds the engine sub-parts to data.modelParts

const clone = (o) => JSON.parse(JSON.stringify(o));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }

test('condition matcher', () => {
  const ctx = { a: { b: 3, c: 'x' } };
  assert(E.matches({ 'a.b': 3 }, ctx));
  assert(E.matches({ 'a.b': { gte: 3, lt: 4 } }, ctx));
  assert(!E.matches({ 'a.b': { gt: 3 } }, ctx));
  assert(E.matches({ any: [{ 'a.c': 'y' }, { 'a.c': 'x' }] }, ctx));
  assert(E.matches({ not: { 'a.c': 'y' } }, ctx));
  assert(!E.matches({ 'a.missing': { lt: 5 } }, ctx));
});

test('gearing maths', () => {
  assert.strictEqual(E.rpmAt(65, 3.07, 0.70, 31), 1514);
  const ctx = E.buildContext(data.defaultProfile, data);
  assert.strictEqual(ctx.calc.rpm65, 1514);
  assert.strictEqual(ctx.calc.throttle, 'cable');
  assert.strictEqual(ctx.calc.pcm, 'P01');
  assert.strictEqual(ctx.calc.crawl, 25.6);
});

test('default project is feasible and needs a slip-yoke eliminator', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const res = E.evaluateRules(ctx, data.rules);
  assert(E.verdict(res).feasible);
  const sye = res.find((r) => r.id === 'sye');
  assert(sye && !sye.satisfied);
  assert(res.find((r) => r.id === 'throttle-cable'));
  assert(!res.find((r) => r.id === 'throttle-dbw'));
});

test('existing mods satisfy rules and drop parts from the list', () => {
  const p = clone(data.defaultProfile);
  p.vehicle.mods.sye = true; p.vehicle.mods.cvRearShaft = true;
  const ctx = E.buildContext(p, data);
  assert(E.evaluateRules(ctx, data.rules).find((r) => r.id === 'sye').satisfied);
  const ids = E.buildBom(ctx, data, {}).map((l) => l.id);
  assert(!ids.includes('sye-kit'));
  assert(ids.includes('mount-kit'));
});

test('older donor is a blocker', () => {
  const p = clone(data.defaultProfile);
  p.vehicle.year = 2004; p.donor.year = 2001;
  const v = E.verdict(E.evaluateRules(E.buildContext(p, data), data.rules));
  assert(!v.feasible);
});

test('transmission choice switches steps and parts', () => {
  const p = clone(data.defaultProfile);
  let ids = E.activeSteps(E.buildContext(p, data), data.steps).map((s) => s.id);
  assert(ids.includes('b11') && !ids.includes('b11m'));
  p.build.transmission = 'ax15';
  const ctx = E.buildContext(p, data);
  const steps = E.activeSteps(ctx, data.steps);
  ids = steps.map((s) => s.id);
  assert(ids.includes('b11m') && !ids.includes('b11') && !ids.includes('e3'));
  assert.deepStrictEqual(steps.find((s) => s.id === 'e2').requires, ['e1m', 'b5', 'b8']);
  assert(E.buildBom(ctx, data, {}).some((l) => l.id === 'bell-adapter'));
});

test('every step prerequisite points at a real step', () => {
  const ids = new Set(data.steps.map((s) => s.id));
  data.steps.forEach((s) => (s.requires || []).forEach((r) => assert(ids.has(r), s.id + ' requires unknown ' + r)));
  data.steps.forEach((s) => (s.parts || []).forEach((p) => assert(data.parts[p], s.id + ' uses unknown part ' + p)));
  data.rules.forEach((r) => (r.adds || []).forEach((p) => assert(data.parts[p], r.id + ' adds unknown part ' + p)));
});

test('the whole plan can be completed in some order', () => {
  const steps = E.activeSteps(E.buildContext(data.defaultProfile, data), data.steps);
  const done = {};
  let progress = true;
  while (progress) {
    progress = false;
    steps.forEach((s) => {
      if (!done[s.id] && s.requires.every((r) => done[r])) { done[s.id] = true; progress = true; }
    });
  }
  assert.strictEqual(Object.keys(done).length, steps.length);
});

test('star order for six bolts', () => {
  assert.deepStrictEqual(E.torqueOrder({ qty: 6, pattern: { order: 'star' } }), [0, 3, 1, 4, 2, 5]);
  assert.deepStrictEqual(E.torqueOrder({ qty: 8, pattern: { order: 'star' } }), [0, 4, 2, 6, 1, 5, 3, 7]);
  const o = E.torqueOrder({ qty: 10, pattern: { order: 'center-out', rows: 2 } });
  assert.deepStrictEqual(o.slice(0, 2), [2, 7]);
  assert.strictEqual(new Set(o).size, 10);
});

test('torque sequence and passes are enforced', () => {
  const g = { qty: 6, pattern: { order: 'star' }, torque: { stages: [15, 37, 74], unit: 'lb-ft' } };
  let r = E.applyTorque(g, null, 1);
  assert(!r.ok && /Out of sequence/.test(r.error));
  let counts = null;
  [0, 3, 1, 4, 2, 5].forEach((b) => { r = E.applyTorque(g, counts, b); assert(r.ok); counts = r.counts; });
  assert(!E.groupComplete(g, counts));
  for (let pass = 0; pass < 2; pass++) [0, 3, 1, 4, 2, 5].forEach((b) => { r = E.applyTorque(g, counts, b); assert(r.ok); counts = r.counts; });
  assert(E.groupComplete(g, counts));
  assert(!E.applyTorque(g, counts, 0).ok);
  // any-order group refuses a second pass on one bolt before the first pass is finished
  const any = { qty: 2, pattern: { order: 'any' }, torque: { stages: [11, 22], unit: 'lb-ft' } };
  r = E.applyTorque(any, null, 1); assert(r.ok);
  assert(!E.applyTorque(any, r.counts, 1).ok);
});

test('step locking, measurements and out-of-order detection', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const steps = E.activeSteps(ctx, data.steps);
  const g2 = steps.find((s) => s.id === 'g2');
  assert.strictEqual(E.stepStatus(g2, {}).status, 'locked');
  const done = {}; g2.requires.forEach((r) => { done[r] = true; });
  let st = E.stepStatus(g2, { done, checks: { g2: { fuel: 49 } } });
  assert.strictEqual(st.status, 'failed');
  st = E.stepStatus(g2, { done, checks: { g2: { fuel: 58, leaks: true, primed: true } } });
  assert(st.canComplete);
  const issues = E.projectIssues(ctx, data, { done: { g2: true } });
  assert(issues.some((i) => i.level === 'error' && /Marked done before/.test(i.text)));
});

test('reuse-or-replace recommendations', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const w = E.evaluateWear(ctx, data.consumables, {});
  const by = (id) => w.find((x) => x.item.id === id);
  assert.strictEqual(by('rear-main').recommendation, 'replace');
  assert.strictEqual(by('plugs').recommendation, 'replace');
  assert(!by('clutch-wear'));
  const w2 = E.evaluateWear(ctx, data.consumables, { wear: { plugs: { miles: 5000 }, 'rear-main': { decision: 'reuse' } } });
  assert.strictEqual(w2.find((x) => x.item.id === 'plugs').recommendation, 'reuse');
  assert(w2.find((x) => x.item.id === 'rear-main').acceptedRisk);
  const bom = E.buildBom(ctx, data, { wear: { plugs: { miles: 5000 } } }).map((l) => l.id);
  assert(!bom.includes('wear:plugs') && bom.includes('wear:rear-main'));
});

test('data audit counts missing specs', () => {
  const a = E.dataAudit(data);
  assert(a.total > 20);
  assert(a.missing.length >= 3);
  assert.strictEqual(a.unverified, a.total);
});

test('3D parts follow the plan', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const part = (id) => data.modelParts.find((p) => p.id === id);
  const stepIds = new Set(data.steps.map((s) => s.id)), ruleIds = new Set(data.rules.map((r) => r.id));
  const ids = new Set();
  data.modelParts.forEach((p) => {
    assert(!ids.has(p.id), 'duplicate part ' + p.id); ids.add(p.id);
    [].concat(p.removedBy || [], p.installedBy || [], p.steps || []).forEach((s) => assert(stepIds.has(s), p.id + ' names unknown step ' + s));
    (p.rules || []).forEach((r) => assert(ruleIds.has(r), p.id + ' names unknown rule ' + r));
    assert(p.shapes.length && p.about, p.id + ' needs shapes and a description');
  });
  assert(E.partVisible(part('s-engine'), 'before', ctx, {}) && !E.partVisible(part('v8'), 'before', ctx, {}));
  assert(E.partVisible(part('s-engine'), 'now', ctx, {}) && !E.partVisible(part('s-engine'), 'now', ctx, { c9: true }));
  assert(!E.partVisible(part('v8'), 'now', ctx, { c9: true }) && E.partVisible(part('v8'), 'now', ctx, { e2: true }));
  assert(E.partVisible(part('v8'), 'after', ctx, {}) && !E.partVisible(part('s-engine'), 'after', ctx, {}));
  assert(!E.partVisible(part('skid'), 'now', ctx, { c8: true }) && E.partVisible(part('skid'), 'now', ctx, { c8: true, e4: true }));
  assert(E.partVisible(part('a-trans'), 'after', ctx, {}) && !E.partVisible(part('m-trans'), 'after', ctx, {}));
  assert(E.partVisible(part('frame'), 'after', ctx, {}) && E.partVisible(part('skid'), 'after', ctx, {}));
});

test('bench bolts match the plan fastener groups', () => {
  const bench = data.modelParts.filter((p) => p.scene === 'bench');
  assert(bench.length >= 10);
  const seen = new Set();
  bench.forEach((p) => (p.bolts || []).forEach((b) => {
    const step = data.steps.find((s) => s.id === b.step);
    const g = step && step.fasteners.find((f) => f.id === b.group);
    assert(g, p.id + ' names unknown fastener ' + b.step + '/' + b.group);
    const n = b.place.reduce((t, seg) => t + seg.count, 0);
    assert.strictEqual(n, g.qty, b.step + '/' + b.group + ' has ' + n + ' bolt positions for ' + g.qty + ' bolts');
    seen.add(b.step + '/' + b.group);
  }));
  // every fastener group in the engine-on-the-stand phase is on the model
  data.steps.filter((s) => s.phase === 'B').forEach((s) => (s.fasteners || []).forEach((f) => assert(seen.has(s.id + '/' + f.id), 'no 3D bolts for ' + s.id + '/' + f.id)));
});

test('bench parts come and go with the plan', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const part = (id) => data.modelParts.find((p) => p.id === id);
  const intake = part('e-intake'), plates = part('e-plates');
  assert(E.partVisible(intake, 'now', ctx, {}, {}));
  assert(!E.partVisible(intake, 'now', ctx, { b3: true }, {}));
  assert(E.partVisible(intake, 'now', ctx, { b3: true }, { b5: true }), 'intake returns once refitting is unlocked');
  assert(E.partVisible(intake, 'now', ctx, {}, { b5: true }), 'still fitted before removal');
  assert(!E.partVisible(plates, 'now', ctx, {}, {}) && E.partVisible(plates, 'now', ctx, {}, { b12: true }));
  assert(!E.partVisible(part('e-fly'), 'after', ctx, {}, {}) && E.partVisible(part('e-flex'), 'after', ctx, {}, {}));
});

console.log('\n' + passed + ' tests passed');
