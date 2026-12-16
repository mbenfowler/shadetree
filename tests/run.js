/* Run with: node tests/run.js */
const assert = require('assert');
const E = require('../js/engine.js');
const data = Object.assign({}, require('../data/platform.js'), require('../data/swap.js'), require('../data/steps.js'), require('../data/model.js'));
require('../data/bench.js'); // adds the engine sub-parts to data.modelParts
Object.assign(data, require('../data/drive.js'));
Object.assign(data, require('../data/verified.js'));

const clone = (o) => JSON.parse(JSON.stringify(o));
// The plan as drafted, without the project's record of checked figures laid over it.
function draftSteps() { E.applyFindings(data, []); const s = clone(data.steps); E.applyFindings(data, data.verified); return s; }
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

// ---------- bolts: tools, removal, mistakes ----------
const FLEX = { id: 'flex', qty: 6, socket: '15', pattern: { order: 'star' }, torque: { stages: [15, 37, 74], unit: 'lb-ft' } };
const wrench = (setting, unit, socket) => ({ type: 'torque', socket: socket || '15', setting, unit: unit || 'lb-ft' });
const ratchet = (socket) => ({ type: 'ratchet', socket });
const STAR = [0, 3, 1, 4, 2, 5];
function torqueAll(g, bolts, settings, order, opts) {
  settings.forEach((t) => order.forEach((i) => { bolts = E.actOnBolt(g, bolts, i, wrench(t), opts).bolts; }));
  return bolts;
}

test('the flat diagram path still enforces sequence and passes', () => {
  let r = E.applyTorque(FLEX, null, 1);
  assert(!r.ok && /Out of sequence/.test(r.error));
  let bolts = null;
  for (let pass = 0; pass < 3; pass++) STAR.forEach((i) => { r = E.applyTorque(FLEX, bolts, i); assert(r.ok, r.error); bolts = r.bolts; });
  assert(E.groupComplete(FLEX, bolts));
  assert.deepStrictEqual(E.evaluateGroup(FLEX, bolts), []);
  assert(!E.applyTorque(FLEX, bolts, 0).ok);
});

test('a strict mentor refuses the wrong setting, socket and order', () => {
  const strict = { strict: true };
  let bolts = E.newBolts(FLEX, false);
  assert(/set to 74/.test(E.actOnBolt(FLEX, bolts, 0, wrench(74), strict).text));
  assert(/would round/.test(E.actOnBolt(FLEX, bolts, 0, wrench(15, 'lb-ft', 'plug'), strict).text));
  assert(/does not fit/.test(E.actOnBolt(FLEX, bolts, 0, wrench(15, 'lb-ft', '10'), strict).text));
  assert(/Out of sequence/.test(E.actOnBolt(FLEX, bolts, 2, wrench(15), strict).text));
  assert(E.actOnBolt(FLEX, bolts, 0, wrench(180, 'in-lb'), strict).ok, '180 in-lb is 15 lb-ft');
});

test('without the mentor, mistakes go through and are found afterwards', () => {
  const types = (bolts) => E.evaluateGroup(FLEX, bolts).map((f) => f.type).sort();
  // straight to final torque, clockwise round the circle
  let bolts = torqueAll(FLEX, E.newBolts(FLEX, false), [74], [0, 1, 2, 3, 4, 5]);
  assert.deepStrictEqual(types(bolts), ['sequence', 'skipped']);
  // right order and passes, but the wrench was left on the middle setting
  bolts = torqueAll(FLEX, E.newBolts(FLEX, false), [15, 37, 37], STAR);
  assert.deepStrictEqual(types(bolts), ['loose']);
  // one bolt done all three passes before the others were started
  bolts = E.newBolts(FLEX, false);
  [15, 37, 74].forEach((t) => { bolts = E.actOnBolt(FLEX, bolts, 0, wrench(t)).bolts; });
  bolts = torqueAll(FLEX, bolts, [15, 37, 74], [3, 1, 4, 2, 5]);
  assert(types(bolts).includes('sequence'));
  // snugged with the ratchet and forgotten
  bolts = E.newBolts(FLEX, false);
  STAR.forEach((i) => { bolts = E.actOnBolt(FLEX, bolts, i, ratchet('15')).bolts; });
  assert.deepStrictEqual(E.evaluateGroup(FLEX, bolts), [{ type: 'snug', n: 6 }]);
  // done properly
  bolts = torqueAll(FLEX, E.newBolts(FLEX, false), [15, 37, 74], STAR);
  assert.deepStrictEqual(types(bolts), []);
  assert(E.groupComplete(FLEX, bolts));
});

test('units matter: foot-pounds on an inch-pound bolt strips it', () => {
  const INTAKE = { id: 'intake', qty: 2, socket: '8', pattern: { order: 'any' }, torque: { stages: [44, 89], unit: 'in-lb' } };
  const r = E.actOnBolt(INTAKE, E.newBolts(INTAKE, false), 0, { type: 'torque', socket: '8', setting: 44, unit: 'lb-ft' });
  assert.strictEqual(r.kind, 'damage');
  assert.strictEqual(r.bolts[0].dmg, 'stripped');
  assert.deepStrictEqual(E.evaluateGroup(INTAKE, r.bolts).map((f) => f.type).sort(), ['missing', 'stripped']);
});

test('removal: seized bolts snap dry, come out oiled; wrong socket rounds; repair resets', () => {
  const EXH = { id: 'exh-l', qty: 6, socket: '13', pattern: { order: 'center-out', rows: 1 }, torque: { stages: [11, 18], unit: 'lb-ft' } };
  const opts = { seized: [0, 5] };
  let bolts = E.newBolts(EXH, true);
  assert(bolts.every((b) => b.s === 'found'));
  assert.deepStrictEqual(E.evaluateGroup(EXH, bolts), [], 'untouched donor bolts are not a fault');
  let r = E.actOnBolt(EXH, bolts, 2, ratchet('13'), opts);
  assert(r.ok && r.bolts[2].s === 'out' && r.anim === 'loosen');
  r = E.actOnBolt(EXH, bolts, 0, ratchet('13'), opts);
  assert.strictEqual(r.bolts[0].dmg, 'snapped');
  assert(/Soak/.test(E.actOnBolt(EXH, bolts, 0, ratchet('13'), { seized: [0, 5], strict: true }).text));
  let oiled = E.actOnBolt(EXH, bolts, 0, { type: 'oil' }, opts).bolts;
  r = E.actOnBolt(EXH, oiled, 0, ratchet('13'), opts);
  assert(r.ok && r.bolts[0].s === 'out');
  r = E.actOnBolt(EXH, bolts, 1, ratchet('15'), opts);
  assert.strictEqual(r.bolts[1].dmg, 'rounded');
  assert(!E.actOnBolt(EXH, r.bolts, 1, ratchet('13'), opts).ok, 'a rounded head cannot be gripped');
  const fixed = E.repairBolt(r.bolts, 1);
  assert(fixed[1].s === 'out' && !fixed[1].dmg);
});

test('hand-start fasteners cross-thread if driven in with a tool', () => {
  const PLUGS = { id: 'plugs', qty: 2, socket: 'plug', handStart: true, pattern: { order: 'any' }, torque: { value: 11, unit: 'lb-ft' } };
  let bolts = E.newBolts(PLUGS, false);
  assert.strictEqual(E.actOnBolt(PLUGS, bolts, 0, wrench(11, 'lb-ft', 'plug')).bolts[0].dmg, 'crossed');
  bolts = E.actOnBolt(PLUGS, bolts, 0, { type: 'hand' }).bolts;
  const r = E.actOnBolt(PLUGS, bolts, 0, wrench(11, 'lb-ft', 'plug'));
  assert(r.ok && E.boltDone(PLUGS, r.bolts[0]));
});

test('parts stay on until their fasteners are out, and stacked parts block each other', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const steps = {}; E.activeSteps(ctx, data.steps).forEach((s) => { steps[s.id] = s; });
  const part = (id) => data.modelParts.find((p) => p.id === id);
  const state = { bolts: {}, phys: { off: {}, wasOff: {} } };
  let can = E.canLift(part('e-intake'), data, steps, state);
  assert(!can.ok && can.held === 10);
  const g = steps.b5.fasteners.find((f) => f.id === 'intake');
  let bolts = E.newBolts(g, true);
  for (let i = 0; i < 10; i++) bolts = E.actOnBolt(g, bolts, i, ratchet('8')).bolts;
  state.bolts.b5 = { intake: bolts };
  assert(E.canLift(part('e-intake'), data, steps, state).ok);
  assert(/in the way/.test(E.canLift(part('e-valley'), data, steps, state).reason));
  state.phys.off['e-intake'] = true;
  assert(/Still held/.test(E.canLift(part('e-valley'), data, steps, state).reason));
});

test('physical checks, lenient completion and fault reporting by mentor level', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const steps = E.activeSteps(ctx, data.steps);
  const b3 = steps.find((s) => s.id === 'b3'), b8 = steps.find((s) => s.id === 'b8');
  assert(b3.checks.some((c) => c.type === 'phys' && c.needs['wasOff.e-intake']));
  const done = { b1: true };
  let st = E.stepStatus(b3, { done, phys: { wasOff: {}, flags: { tapedOnce: true } } });
  assert(!st.canComplete, 'intake has not been lifted off');
  assert(!E.stepStatus(b3, { done, phys: { wasOff: { 'e-intake': true }, flags: {} } }).canComplete, 'ports not taped');
  st = E.stepStatus(b3, { done, phys: { wasOff: { 'e-intake': true }, flags: { tapedOnce: true } } });
  assert(st.canComplete);
  // water pump: bolts left snug
  const g = b8.fasteners[0];
  let bolts = E.newBolts(g, false);
  for (let i = 0; i < g.qty; i++) bolts = E.actOnBolt(g, bolts, i, ratchet('10')).bolts;
  const base = { done, bolts: { b8: { pump: bolts } }, phys: { off: {}, wasOff: {} } };
  assert(!E.stepStatus(b8, Object.assign({ level: 'apprentice' }, base)).canComplete);
  assert(E.stepStatus(b8, Object.assign({ level: 'journeyman' }, base)).canComplete);
  const finished = Object.assign({}, base, { done: { b1: true, b8: true } });
  const has = (state) => E.projectIssues(ctx, data, state).some((i) => /never torqued/.test(i.text));
  assert(has(Object.assign({ level: 'journeyman' }, finished)));
  assert(!has(Object.assign({ level: 'master' }, finished)), 'master hears nothing until a test run');
  assert(has(Object.assign({ level: 'master', tested: true }, finished)));
  const run = E.testRun(ctx, data, Object.assign({ level: 'master' }, finished));
  assert(run.symptoms.some((s) => /Coolant/.test(s.text)));
  assert(run.blockers.some((b) => /not fitted/.test(b)), 'flexplate and mount plates are not on yet');
});

test('time: oil needs to soak, heat works at once, and only where it is safe', () => {
  const EXH = { id: 'exh-l', qty: 6, socket: '13', pattern: { order: 'any' }, torque: { stages: [11, 18], unit: 'lb-ft' } };
  let bolts = E.actOnBolt(EXH, E.newBolts(EXH, true), 0, { type: 'oil' }, { now: 100 }).bolts;
  assert.strictEqual(E.actOnBolt(EXH, bolts, 0, ratchet('13'), { seized: [0], now: 105 }).bolts[0].dmg, 'snapped', 'five minutes is not enough');
  assert(/more minutes/.test(E.actOnBolt(EXH, bolts, 0, ratchet('13'), { seized: [0], now: 105, strict: true }).text));
  assert(E.actOnBolt(EXH, bolts, 0, ratchet('13'), { seized: [0], now: 100 + E.SOAK_MINUTES }).ok);
  assert(!E.actOnBolt(EXH, E.newBolts(EXH, true), 0, { type: 'heat' }, { seized: [0] }).ok, 'no torch beside plastic');
  bolts = E.actOnBolt(EXH, E.newBolts(EXH, true), 0, { type: 'heat' }, { seized: [0], heatOk: true }).bolts;
  assert(E.actOnBolt(EXH, bolts, 0, ratchet('13'), { seized: [0], now: 0 }).ok);
  assert(E.actOnBolt(EXH, bolts, 1, ratchet('13')).minutes > 0);
});

test('extension, breaker bar and thread locker', () => {
  const PLUGS = { id: 'plugs', qty: 2, socket: 'plug', pattern: { order: 'any' }, torque: { value: 11, unit: 'lb-ft' } };
  assert(/extension/.test(E.actOnBolt(PLUGS, E.newBolts(PLUGS, true), 0, ratchet('plug'), { reach: true }).text));
  assert(E.actOnBolt(PLUGS, E.newBolts(PLUGS, true), 0, { type: 'ratchet', socket: 'plug', ext: true }, { reach: true }).ok);
  const g = Object.assign({ prep: true }, FLEX);
  // dry threads: refused by a strict mentor, a fault otherwise
  assert(/thread locker/.test(E.actOnBolt(g, E.newBolts(g, false), 0, wrench(15), { strict: true }).text));
  assert(E.evaluateGroup(g, torqueAll(g, E.newBolts(g, false), [15, 37, 74], STAR)).some((f) => f.type === 'noprep'));
  let bolts = E.newBolts(g, false);
  STAR.forEach((i) => { bolts = E.actOnBolt(g, bolts, i, { type: 'locker' }).bolts; });
  bolts = torqueAll(g, bolts, [15, 37, 74], STAR);
  assert.deepStrictEqual(E.evaluateGroup(g, bolts), []);
  // 74 lb-ft will not come undone on a ratchet
  assert(/breaker/.test(E.actOnBolt(g, bolts, 0, ratchet('15')).text));
  const r = E.actOnBolt(g, bolts, 0, { type: 'breaker', socket: '15' });
  assert(r.ok && r.bolts[0].s === 'out');
  assert(!E.actOnBolt(g, r.bolts, 0, { type: 'breaker', socket: '15' }, { strict: true }).ok, 'not for tightening');
  const over = E.actOnBolt(FLEX, E.newBolts(FLEX, false), 0, { type: 'breaker', socket: '15' });
  assert(E.evaluateGroup(FLEX, over.bolts).some((f) => f.type === 'over'));
});

test('gaskets, tape and the rear main seal cause their own faults', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const state = { bolts: {}, done: {}, phys: { off: {}, wasOff: {}, flags: {}, gasket: {} }, level: 'journeyman' };
  const texts = () => E.jointFaults(ctx, data, state).map((f) => f.text);
  assert.deepStrictEqual(texts(), [], 'an untouched donor engine has no faults');
  state.phys.gasket['e-intake'] = 'used';
  assert(texts().some((t) => /intake gaskets reused/.test(t)));
  state.phys.off['e-intake'] = true;
  assert.deepStrictEqual(texts(), [], 'not a fault while the part is still off');
  state.phys.off = {}; state.phys.gasket['e-intake'] = 'new';
  state.phys.flags = { taped: true, seal: 'oiled' };
  assert.deepStrictEqual(texts().sort(), ['rear main seal fitted with oil on it', 'tape left over the intake ports']);
  const run = E.testRun(ctx, data, state);
  assert(run.symptoms.some((s) => s.kind === 'oil' && /rear main/.test(s.text)));
  assert(!E.projectIssues(ctx, data, state).some((i) => /rear main/.test(i.text)), 'not reported until its step is ticked off');
  state.done.b6 = true;
  assert(E.projectIssues(ctx, data, state).some((i) => /Rear main/.test(i.text)));
  data.modelParts.forEach((p) => (p.actions || []).forEach((a) => assert(a.id && a.label && a.set && a.text)));
});

test('Jeep-side fasteners sit on the right part for the chosen transmission', () => {
  const auto = E.buildContext(data.defaultProfile, data);
  const man = E.buildContext(Object.assign({}, data.defaultProfile, { build: Object.assign({}, data.defaultProfile.build, { transmission: 'ax15' }) }), data);
  assert.strictEqual(E.boltHost(data, 'e5', 'straps', auto).part.id, 'a-rshaft');
  assert.strictEqual(E.boltHost(data, 'e5', 'straps', man).part.id, 'm-rshaft');
  assert.strictEqual(E.boltHost(data, 'e1', 'bell', auto).part.id, 'a-trans');
  const skid = E.boltHost(data, 'e4', 'skid', auto);
  assert(skid.spec.asFound && skid.spec.seized.length === 2);
  const c8 = data.steps.find((s) => s.id === 'c8');
  assert(c8.checks.some((c) => c.type === 'phys' && c.needs['wasOff.skid']));
});

test('every 3D fastener group has a socket, and seized indexes are in range', () => {
  data.modelParts.forEach((p) => (p.bolts || []).forEach((b) => {
    const g = data.steps.find((s) => s.id === b.step).fasteners.find((f) => f.id === b.group);
    assert(g.socket && E.socketById(g.socket), b.step + '/' + b.group + ' has no socket');
    (b.seized || []).forEach((i) => assert(i < g.qty));
  }));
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
  assert(!st.canComplete, 'battery is not back on');
  st = E.stepStatus(g2, { done, checks: { g2: { fuel: 58, leaks: true, primed: true } }, phys: { links: { 'bat-pos': 'on', 'bat-neg': 'on' } } });
  assert(st.canComplete);
  const issues = E.projectIssues(ctx, data, { done: { g2: true } });
  assert(issues.some((i) => i.level === 'error' && /Marked done before/.test(i.text)));
});

test('teardown: removal groups are done when everything is out', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const c6 = E.activeSteps(ctx, data.steps).find((x) => x.id === 'c6'), g = c6.fasteners[0];
  assert(g.remove && g.socket);
  const host = E.boltHost(data, 'c6', 'exhflange', ctx);
  assert(host.part.id === 's-exh' && host.spec.asFound);
  let bolts = E.newBolts(g, true);
  assert(!E.groupComplete(g, bolts));
  bolts = E.actOnBolt(g, bolts, 0, ratchet('15'), { seized: [0, 1] }).bolts;            // dry: snaps
  bolts = E.actOnBolt(g, bolts, 1, { type: 'heat' }, { seized: [0, 1], heatOk: true }).bolts;
  bolts = E.actOnBolt(g, bolts, 1, ratchet('15'), { seized: [0, 1] }).bolts;
  assert(!E.groupComplete(g, bolts), 'a snapped stud is still in there');
  assert.deepStrictEqual(E.evaluateGroup(g, bolts), [{ type: 'snapped', n: 1 }]);
  bolts = E.repairBolt(bolts, 0);
  assert(E.groupComplete(g, bolts));
  assert.deepStrictEqual(E.evaluateGroup(g, bolts), []);
  const state = { done: { c1: true }, bolts: { c6: { exhflange: bolts } }, phys: { wasOff: { 's-exh': true } }, level: 'apprentice' };
  assert(E.stepStatus(c6, state).canComplete);
  assert(!E.dataAudit(data).missing.some((m) => /flange/.test(m.name)), 'removal needs no torque figure');
});

test('connections: order, tags, mishaps and what holds a part in', () => {
  const part = (id) => data.modelParts.find((p) => p.id === id);
  const link = (pid, id) => part(pid).links.find((l) => l.id === id);
  const hand = { type: 'hand' }, state = { bolts: {}, phys: { links: {}, tags: {}, off: {}, flags: {} } };
  const apply = (l, r) => { if (r.ok) { state.phys.links[l.id] = r.on ? 'on' : 'off'; if (r.tag) state.phys.tags[l.id] = true; } return r; };
  const pos = link('battery', 'bat-pos'), neg = link('battery', 'bat-neg'), plug = link('s-engine', 'plug-a'), fuel = link('s-engine', 'fuel-old');
  assert(E.linkOn(pos, state) && !E.linkOn(link('n-rad', 'hose-up'), state));
  assert(!E.actOnLink(pos, state, hand, true).ok, 'strict: negative first');
  assert.strictEqual(E.actOnLink(pos, state, hand, false).mishap.id, 'spark-off');
  assert(!E.actOnLink(plug, state, ratchet('10'), false).ok, 'hand work');
  assert.strictEqual(E.actOnLink(plug, state, hand, false).mishap.id, 'hot');
  apply(neg, E.actOnLink(neg, state, hand, true));
  assert(!E.linkOn(neg, state));
  assert(/Tag/.test(E.actOnLink(plug, state, hand, true).text));
  assert.strictEqual(E.actOnLink(plug, state, hand, false).mishap.id, 'untagged');
  apply(plug, E.actOnLink(plug, state, { type: 'tag' }, true));
  const r = apply(plug, E.actOnLink(plug, state, hand, true));
  assert(r.ok && !r.mishap && !E.linkOn(plug, state));
  assert.strictEqual(E.actOnLink(fuel, state, hand, false).mishap.id, 'spray');
  state.phys.flags.fuelRelieved = true;
  assert(!E.actOnLink(fuel, state, hand, false).mishap);
  // the old engine will not lift while anything is still connected
  const ctx = E.buildContext(data.defaultProfile, data), steps = {};
  E.activeSteps(ctx, data.steps).forEach((x) => { steps[x.id] = x; });
  const g = steps.c9.fasteners[0];
  state.bolts.c9 = { smounts: E.newBolts(g, true).map((b) => Object.assign(b, { s: 'out' })) };
  const can = E.canLift(part('s-engine'), data, steps, state, () => false);
  assert(!can.ok && /Still connected/.test(can.reason) && /ground strap/.test(can.reason));
  // every link id is unique and every link condition names a real link
  const ids = new Set();
  data.modelParts.forEach((p) => (p.links || []).forEach((l) => { assert(!ids.has(l.id), l.id); ids.add(l.id); assert(l.at.length === 3 && l.name && l.kind); }));
  data.steps.forEach((x) => (x.checks || []).forEach((c) => Object.keys(c.needs || {}).forEach((k) => { if (k.startsWith('link.')) assert(ids.has(k.slice(5)), k); })));
});

test('mock-up: the starting position fails, a good one exists, and a bad tack is reported', () => {
  const ctx = E.buildContext(data.defaultProfile, data), m = data.mockup;
  const bad = (pos) => E.mockEval(m, pos).filter((c) => !c.ok).map((c) => c.id);
  assert.deepStrictEqual(bad({ dx: 0, dy: 0, tilt: 0 }), ['pan', 'steer', 'angle']);
  assert.deepStrictEqual(bad({ dx: 1, dy: 1, tilt: 4 }), []);
  assert.deepStrictEqual(bad({ dx: 3, dy: 1, tilt: 4 }), ['pan', 'rad']);
  assert.deepStrictEqual(bad({ dx: 1, dy: 2, tilt: 4 }), ['hood', 'steer', 'tunnel']);
  let good = 0;
  for (let dx = m.range.dx[0]; dx <= m.range.dx[1]; dx += m.step.dx) for (let dy = m.range.dy[0]; dy <= m.range.dy[1]; dy += m.step.dy)
    for (let t = m.range.tilt[0]; t <= m.range.tilt[1]; t += m.step.tilt) if (!bad({ dx, dy, tilt: t }).length) good++;
  assert(good >= 3 && good <= 60, 'a small target, not a free pass: ' + good);
  const d1 = E.activeSteps(ctx, data.steps).find((x) => x.id === 'd1'), done = {};
  d1.requires.forEach((r) => { done[r] = true; });
  assert(!E.stepStatus(d1, { done, mock: { dx: 0, dy: 0, tilt: 0, tacked: false } }).canComplete);
  const state = { done, mock: { dx: 0, dy: 0, tilt: 0, tacked: true }, level: 'journeyman' };
  assert(E.stepStatus(d1, state).canComplete, 'you may tack it wrong');
  const has = (st) => E.projectIssues(ctx, data, st).some((i) => i.where === 'Engine position');
  assert(!has(state));
  assert(has(Object.assign({}, state, { done: Object.assign({ d1: true }, done) })));
  assert(!has(Object.assign({}, state, { level: 'master', done: Object.assign({ d1: true }, done) })), 'nobody tells a master until it is welded');
  assert(has(Object.assign({}, state, { level: 'master', done: Object.assign({ d1: true, d2: true }, done) })));
  data.mockup.checks.forEach((c) => { if (c.part) assert(data.modelParts.some((p) => p.id === c.part), c.part); });
});

test('scorecard: clean work scores high, damage and mishaps cost points', () => {
  const ctx = E.buildContext(data.defaultProfile, data);
  const clean = E.score(ctx, data, { done: {}, bolts: {}, level: 'journeyman' });
  assert.strictEqual(clean.total, 100);
  assert.strictEqual(clean.grade, 'Master mechanic');
  const rough = E.score(ctx, data, { done: {}, bolts: {}, level: 'journeyman', repairs: 3, spent: 75, clock: 300, mishaps: [{ id: 'spill', text: 'x' }, { id: 'hot', text: 'y' }] });
  assert.strictEqual(rough.total, 100 - 12 - 6 - 8);   // repairs, mishaps, $75 wasted
  assert.strictEqual(E.score(ctx, data, { done: {}, bolts: {}, level: 'apprentice' }).total, 80);
  assert.strictEqual(E.score(ctx, data, { done: {}, bolts: {}, level: 'master', repairs: 2 }).total, 97);
  // a finished step with a fault in it
  const b8 = E.activeSteps(ctx, data.steps).find((x) => x.id === 'b8'), g = b8.fasteners[0];
  let bolts = E.newBolts(g, false);
  for (let i = 0; i < g.qty; i++) bolts = E.actOnBolt(g, bolts, i, ratchet('10')).bolts;
  const st = { done: { b8: true }, bolts: { b8: { pump: bolts } }, level: 'journeyman', clock: 5 };
  assert.strictEqual(E.score(ctx, data, st).total, 95);
  assert(E.score(ctx, data, st).par > 0);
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
  // the drafts alone: nothing is verified until a finding with a source says so
  const drafts = { steps: draftSteps() };
  const a = E.dataAudit(drafts);
  assert(a.total > 20);
  assert(a.missing.length >= 3);
  assert.strictEqual(a.unverified, a.total);
  // with the project's record laid over them, exactly the recorded figures count
  const now = E.dataAudit(data), on = data.verified.filter((f) => f.kind !== 'gap').length;
  assert.strictEqual(now.unverified, now.total - on);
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
  const bench = data.modelParts.filter((p) => p.bolts);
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

const blank = () => ({ done: {}, bolts: {}, checks: {}, phys: { off: {}, wasOff: {}, flags: {}, gasket: {}, fresh: {}, links: {}, tags: {} }, mishaps: [], mock: { dx: 0, dy: 0, tilt: 0, tacked: false }, level: 'journeyman' });

test('driving rules only name things that exist', () => {
  const M = data.drive, fx = M.effects, links = new Set(), groups = new Set(), checks = new Set();
  data.modelParts.forEach((p) => (p.links || []).forEach((l) => links.add(l.id)));
  data.steps.forEach((st) => { (st.fasteners || []).forEach((g) => groups.add(st.id + '/' + g.id)); (st.checks || []).forEach((c) => checks.add(st.id + '/' + c.id)); });
  const walk = (cond) => Object.keys(cond).forEach((k) => {
    if (k === 'any') return cond.any.forEach(walk);
    if (k === 'not') return walk(cond.not);
    if (k.startsWith('fit.')) assert(groups.has(k.slice(4)), 'no fastener group ' + k);
    if (k.startsWith('conn.')) assert(links.has(k.slice(5)), 'no connection ' + k);
  });
  M.rules.forEach((r) => { assert(fx[r.effect], r.id + ' has unknown effect ' + r.effect); assert(r.missing && r.risk, r.id + ' needs both texts'); walk(r.if); });
  M.unsure.forEach((u) => { assert(fx[u.effect], u.check + ' has unknown effect'); assert(checks.has(u.check), 'no check ' + u.check); assert(u.chance > 0 && u.chance <= 1); });
  Object.keys(M.kinds).concat(Object.keys(M.mock)).forEach((k) => assert(fx[(M.kinds[k] || M.mock[k]).effect], k));
  data.mockup.checks.forEach((c) => assert(M.mock[c.id], 'mock-up clearance ' + c.id + ' has no driving consequence'));
});

test('the Jeep as it sits drives clean; take it apart and it does not', () => {
  const ctx = E.buildContext(data.defaultProfile, data), st = blank();
  let r = E.driveCheck(ctx, data, st);
  assert.strictEqual(r.cfg, 'stock');
  assert(r.clean && !r.blocked && !r.effects.length);
  st.phys.links['bat-neg'] = 'off'; st.phys.flags.drained = true;
  r = E.driveCheck(ctx, data, st);
  assert.deepStrictEqual(r.items.map((i) => i.effect), ['dead', 'coolantdump']);
  assert.deepStrictEqual(r.items.map((i) => i.sev), ['stop', 'danger']);
  // rear driveshaft strap bolts: one out is loose, all out is no drive
  const g = data.steps.find((x) => x.id === 'c7').fasteners.find((f) => f.id === 'rstraps');
  const st2 = blank(), bolts = E.newBolts(g, true);
  bolts[0].s = 'out'; st2.bolts.c7 = { rstraps: bolts };
  assert.strictEqual(E.driveCtx(ctx, data, st2).fit['c7/rstraps'], 'loose');
  assert(E.driveCheck(ctx, data, st2).effects.some((e) => e.id === 'shaftdrop'));
  bolts.forEach((b) => { b.s = 'out'; });
  assert(E.driveCheck(ctx, data, st2).effects.some((e) => e.id === 'nomove'));
  // engine out and nothing in yet
  const st3 = blank(); st3.done.c9 = true;
  assert.deepStrictEqual(E.driveCheck(ctx, data, st3).effects.map((e) => e.id), ['noengine']);
});

test('mentor rules at the garage door', () => {
  const ctx = E.buildContext(data.defaultProfile, data), st = blank();
  st.phys.links['bat-neg'] = 'off';
  st.level = 'apprentice'; assert(E.driveCheck(ctx, data, st).blocked, 'a mentor who stops mistakes keeps the keys');
  st.level = 'journeyman'; let r = E.driveCheck(ctx, data, st); assert(!r.blocked && !r.silent);
  st.level = 'master'; r = E.driveCheck(ctx, data, st); assert(!r.blocked && r.silent && r.items.length === 1);
  // a fault that only makes it run badly does not cost an apprentice the keys
  const st2 = blank(); st2.level = 'apprentice'; st2.phys.links['gnd-old'] = 'off';
  r = E.driveCheck(ctx, data, st2); assert(r.items.length === 1 && r.items[0].sev === 'risk' && !r.blocked);
});

test('an unfinished swap: what is missing is certain, what was never checked is a gamble', () => {
  const ctx = E.buildContext(data.defaultProfile, data), st = blank();
  st.done = { c9: true, e2: true };
  const none = E.driveCheck(ctx, data, st, () => 0.999), all = E.driveCheck(ctx, data, st, () => 0);
  assert.strictEqual(none.cfg, 'v8');
  ['nomove', 'nostart', 'coolantdump', 'engineshift'].forEach((id) => assert(none.effects.some((e) => e.id === id && e.known), id));
  assert(none.items[0].sev === 'stop', 'worst first');
  assert(none.unsure.some((u) => u.id === 'g1/oil') && none.unsure.every((u) => !u.hit));
  assert(!none.effects.some((e) => e.id === 'seize'));
  const seize = all.effects.find((e) => e.id === 'seize');
  assert(seize && seize.known === false && /Never confirmed/.test(seize.cause));
  // tick the check and it is no longer a gamble
  st.checks.g1 = { oil: true };
  assert(!E.driveCheck(ctx, data, st, () => 0).unsure.some((u) => u.id === 'g1/oil'));
  // a clearance tacked wrong at mock-up comes along for the ride
  st.mock = { dx: 0, dy: 0, tilt: 0, tacked: true };
  const bad = E.driveCheck(ctx, data, st);
  assert(bad.items.some((i) => i.id === 'mock:pan' && i.effect === 'panstrike'));
  st.mock = { dx: 1, dy: 1, tilt: 4, tacked: true };
  assert(!E.driveCheck(ctx, data, st).items.some((i) => i.id.indexOf('mock:') === 0));
});

test('a hit damages what lives where it landed, and harder hits reach further in', () => {
  const C = data.drive.crash, Dm = data.drive.damage;
  Object.keys(C).forEach((zone) => C[zone].forEach((row, i) => { assert(Dm[row[1]], zone + ' names unknown damage ' + row[1]); if (i) assert(row[0] >= C[zone][i - 1][0], zone + ' is not in order of speed'); }));
  Object.keys(data.drive.breaks).forEach((fx) => { assert(data.drive.effects[fx], fx); assert(Dm[data.drive.breaks[fx]], fx + ' leaves unknown damage'); });
  Object.keys(Dm).forEach((id) => { const d = Dm[id]; assert(d.name && d.minutes > 0 && d.cost > 0, id); assert(d.cosmetic ? d.zone : data.drive.effects[d.effect] && d.sev && d.risk, id + ' needs a zone or an effect with a risk'); });
  const at = (zone, mph) => C[zone].filter((r) => mph >= r[0]).map((r) => r[1]);
  assert.deepStrictEqual(at('front', 3), []);
  assert.deepStrictEqual(at('front', 8), ['bumperF']);
  assert.deepStrictEqual(at('front', 15), ['bumperF', 'radiator']);
  assert.deepStrictEqual(at('rear', 12), ['bumperR', 'tailpipe', 'tank']);
  assert.deepStrictEqual(at('frontL', 10), ['fenderL', 'tierodL']);
});

test('damage stays until it is repaired, and the repair is a job', () => {
  const ctx = E.buildContext(data.defaultProfile, data), st = blank();
  st.damage = { bumperF: { level: 2, mph: 14, cfg: 'stock' }, radiator: { level: 1, mph: 14, cfg: 'stock' }, shaft: { level: 1, cfg: 'stock' } };
  const list = E.damageList(ctx, data, st), by = (id) => list.find((x) => x.id === id);
  assert.strictEqual(by('radiator').part, 's-rad');
  assert.strictEqual(by('shaft').part, 's-rshaft');
  assert.strictEqual(by('bumperF').cost, data.drive.damage.bumperF.cost * 2, 'a worse dent costs more');
  // it turns up before the next drive, on the right part
  let r = E.driveCheck(ctx, data, st);
  assert(r.items.some((i) => i.damage === 'radiator' && i.effect === 'coolantdump' && i.part === 's-rad'));
  assert(r.items.some((i) => i.damage === 'shaft' && i.sev === 'stop'));
  assert(!r.items.some((i) => i.damage === 'bumperF'), 'a dent does not stop it driving');
  st.level = 'apprentice'; assert(E.driveCheck(ctx, data, st).blocked);
  // repair: the bill, and on the swap the fasteners have to go back in
  const fix = E.repairDamage(ctx, data, st, 'radiator');
  assert(fix.minutes === 120 && fix.cost === 260 && !fix.redo.length);
  const v8 = blank(); v8.done = { c9: true, e2: true }; v8.damage = { shaft: { level: 1, cfg: 'v8' }, cooked: { level: 1, cfg: 'stock' } };
  const g = data.steps.find((x) => x.id === 'e5').fasteners.find((f) => f.id === 'straps');
  v8.bolts.e5 = { straps: E.newBolts(g, false).map((b) => Object.assign(b, { s: 'in', log: [14], k: [1] })) };
  const l8 = E.damageList(ctx, data, v8);
  assert.deepStrictEqual(l8.map((x) => x.id), ['shaft'], 'the cooked original engine left with the original engine');
  assert.strictEqual(l8[0].part, 'a-rshaft');
  const fix8 = E.repairDamage(ctx, data, v8, 'shaft');
  assert.deepStrictEqual(fix8.redo, [g.name]);
  assert(fix8.bolts.e5.straps.every((b) => b.s === 'out'), 'new shaft: the strap bolts go in again');
  assert(E.projectIssues(ctx, data, v8).some((i) => i.where === 'Damage'));
});

test('first heat cycle relaxes the joints; going back over them is the shakedown', () => {
  const ctx = E.buildContext(data.defaultProfile, data), st = blank();
  st.done = { c9: true, e2: true };
  const g = data.steps.find((x) => x.id === 'e5').fasteners.find((f) => f.id === 'straps');
  st.bolts.e5 = { straps: E.newBolts(g, false).map((b, i) => Object.assign(b, { s: 'in', log: [14], k: [i + 1] })) };
  assert.strictEqual(E.driveCtx(ctx, data, st).fit['e5/straps'], 'tight');
  let hc = E.heatCycle(data, st);
  assert.strictEqual(hc.settled, 8);
  st.bolts = hc.bolts; st.heat = hc.heat;
  assert.strictEqual(E.driveCtx(ctx, data, st).fit['e5/straps'], 'settled');
  assert(E.driveCheck(ctx, data, st).items.some((i) => i.id === 'e5/straps:settled' && i.sev === 'risk' && i.part === 'a-rshaft'));
  assert.deepStrictEqual(E.physCtx(st).heat, { cycles: 1, pending: 8 });
  // ignore it for another cycle and it is properly loose
  const worse = E.heatCycle(data, st);
  assert.strictEqual(worse.settled, 0);
  const st2 = Object.assign({}, st, { bolts: worse.bolts, heat: worse.heat });
  assert.strictEqual(E.driveCtx(ctx, data, st2).fit['e5/straps'], 'loose');
  // back over them with the torque wrench at the figure
  const tool = { type: 'torque', socket: g.socket, setting: 14, unit: 'lb-ft' };
  let bolts = st.bolts.e5.straps;
  const low = E.actOnBolt(g, bolts, 0, Object.assign({}, tool, { setting: 8 }), { strict: true });
  assert(!low.ok, 'a mentor who stops mistakes wants it at the figure');
  for (let i = 0; i < 8; i++) { const r = E.actOnBolt(g, bolts, i, tool, { strict: true }); assert(r.ok, r.text); bolts = r.bolts; }
  st.bolts.e5.straps = bolts;
  assert.strictEqual(E.driveCtx(ctx, data, st).fit['e5/straps'], 'tight');
  assert.strictEqual(E.physCtx(st).heat.pending, 0);
  // a later cycle does not relax them again
  assert.strictEqual(E.heatCycle(data, st).settled, 0);
  const g5 = E.activeSteps(ctx, data.steps).find((x) => x.id === 'g5');
  assert(g5.checks.filter((c) => c.type === 'phys').every((c) => E.matches(c.needs, E.physCtx(st))));
});

test('every fault points at a part, so symptoms can be traced', () => {
  const ctx = E.buildContext(data.defaultProfile, data), st = blank(), ids = new Set(data.modelParts.map((p) => p.id));
  st.done = { c9: true, e2: true };
  const r = E.driveCheck(ctx, data, st, () => 0);
  r.items.concat(r.unsure).forEach((i) => assert(ids.has(i.part), (i.id || i.label) + ' points at unknown part ' + i.part));
  r.effects.forEach((e) => assert(ids.has(e.part), e.id + ' has no part'));
  const part = (id) => r.items.find((i) => i.id === id).part;
  assert.strictEqual(part('e5/straps:out'), 'a-rshaft');
  assert.strictEqual(part('hoses'), 'n-rad');
  assert.strictEqual(part('d35'), 'raxle');
  // finding faults without being told is worth points
  const base = E.score(ctx, data, st).total;
  st.diagnosed = 2;
  const sc = E.score(ctx, data, st);
  assert(sc.lines.some((l) => l.label === 'Faults found from symptoms' && l.points === 2));
  assert(sc.total >= base);
});

// Do every job in the systems phase properly: every fastener in at its figure, every connection made, bare metal under the grounds.
function systemsDone(ctx, st) {
  E.activeSteps(ctx, data.steps).filter((s) => s.phase === 'F').forEach((s) => {
    s.fasteners.forEach((g) => {
      st.bolts[s.id] = st.bolts[s.id] || {};
      st.bolts[s.id][g.id] = E.newBolts(g, false).map((b, i) => Object.assign(b, { s: 'in', hand: true, log: [g.torque.value], k: [i + 1] }));
    });
  });
  data.modelParts.forEach((p) => { if (E.matches(p.when, ctx)) (p.links || []).forEach((l) => { st.phys.links[l.id] = 'on'; }); });
  Object.assign(st.phys.flags, { bareFrame: true, bareBody: true, tuned: true });
  return st;
}

test('systems: every clamp, bracket and plug is on a part of the model', () => {
  const links = new Set(), flags = new Set(['bareFrame', 'bareBody', 'tuned']);
  data.modelParts.forEach((p) => (p.links || []).forEach((l) => links.add(l.id)));
  const sys = data.steps.filter((s) => s.phase === 'F');
  assert(sys.length >= 12);
  let groups = 0, plugs = 0;
  sys.forEach((s) => {
    (s.fasteners || []).forEach((g) => {
      groups++;
      const hosts = data.modelParts.filter((p) => (p.bolts || []).some((b) => b.step === s.id && b.group === g.id));
      assert.strictEqual(hosts.length, 1, s.id + '/' + g.id + ' must sit on exactly one part');
      const spec = hosts[0].bolts.find((b) => b.step === s.id && b.group === g.id);
      const count = spec.place.reduce((n, seg) => n + seg.count, 0);
      assert.strictEqual(count, g.qty, s.id + '/' + g.id + ': ' + count + ' places for ' + g.qty + ' fasteners');
      assert(g.torque && g.torque.value > 0 && g.confidence && (g.verified === false || !!g.source), g.id);   // unverified, or verified with a source on record
      assert([].concat(hosts[0].installedBy).indexOf(s.id) !== -1, g.id + ' is on a part fitted by another step');
    });
    (s.checks || []).filter((c) => c.type === 'phys').forEach((c) => Object.keys(c.needs).forEach((k) => {
      if (k.startsWith('link.')) { plugs++; assert(links.has(k.slice(5)), s.id + '/' + c.id + ' names unknown connection ' + k); }
      if (k.startsWith('flag.')) assert(flags.has(k.slice(5)), s.id + '/' + c.id + ' names unknown flag ' + k);
    }));
    // nothing in this phase is a bare tick box any more: there is something to do on the model
    assert((s.fasteners || []).length || (s.checks || []).some((c) => c.type === 'phys'), s.id + ' has no hands-on work');
  });
  assert(groups >= 20 && plugs >= 40, groups + ' groups, ' + plugs + ' connections');
  // every connection on a swap part is asked for by a check or a driving rule
  const used = new Set();
  const walk = (c) => Object.keys(c || {}).forEach((k) => { if (k === 'any') c.any.forEach(walk); else if (k === 'not') walk(c.not); else if (/^(link|conn)\./.test(k)) used.add(k.split('.')[1]); });
  data.steps.forEach((s) => (s.checks || []).forEach((c) => walk(c.needs)));
  data.drive.rules.forEach((r) => walk(r['if']));
  data.modelParts.filter((p) => !p.stock && p.scene !== 'bench').forEach((p) => (p.links || []).forEach((l) => assert(used.has(l.id), l.id + ' is a connection nothing checks')));
  // no two markers on one part sit on top of each other
  data.modelParts.forEach((p) => {
    const at = (p.links || []).map((l) => [l.id, l.at]);
    at.forEach((a, i) => at.slice(i + 1).forEach((b) => assert(Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1], a[1][2] - b[1][2]) >= 2.4, a[0] + ' and ' + b[0] + ' overlap')));
  });
});

test('systems: undone work shows up on the road, done work does not', () => {
  const auto = E.buildContext(data.defaultProfile, data);
  const man = E.buildContext(Object.assign({}, data.defaultProfile, { build: Object.assign({}, data.defaultProfile.build, { transmission: 'ax15' }) }), data);
  [auto, man].forEach((ctx) => {
    const st = blank(); st.done = { c9: true, e2: true };
    const before = E.driveCheck(ctx, data, st).items.filter((i) => /^f/.test(i.step || ''));
    const steps = new Set(before.map((i) => i.step));
    E.activeSteps(ctx, data.steps).filter((s) => s.phase === 'F' && s.id !== 'f10').forEach((s) => assert(steps.has(s.id), s.id + ' left undone has no consequence'));
    const parts = new Set(data.modelParts.map((p) => p.id));
    before.forEach((i) => assert(parts.has(i.part) && i.part !== 'v8', i.id + ' points at ' + i.part));
    systemsDone(ctx, st);
    const after = E.driveCheck(ctx, data, st).items.filter((i) => /^f/.test(i.step || ''));
    assert.deepStrictEqual(after.map((i) => i.id), [], 'done properly, nothing in the systems is at fault');
    E.activeSteps(ctx, data.steps).filter((s) => s.phase === 'F').forEach((s) => {
      const stat = E.stepStatus(Object.assign({}, s, { requires: [] }), st);
      assert(stat.fastenersOk, s.id + ' fasteners');
      s.checks.filter((c) => c.type === 'phys').forEach((c) => assert(E.matches(c.needs, E.physCtx(st)), s.id + '/' + c.id));
    });
  });
  // one thing at a time: the fault, the part it lives on, and what it does
  const ctx = auto, cases = [
    [(st) => { st.phys.links['inj-5'] = 'off'; }, 'injectors', 'rough', 'harness'],
    [(st) => { st.phys.links['crank'] = 'off'; }, 'crank', 'nostart', 'harness'],
    [(st) => { st.phys.links['fuel-return'] = 'off'; }, 'fuel-return', 'fire', 'fuelreg'],
    [(st) => { st.phys.links['tcable'] = 'off'; }, 'tcable', 'nothrottle', 'throttle'],
    [(st) => { st.phys.links['nss-plug'] = 'off'; }, 'nss-plug', 'dead', 'cooler'],
    [(st) => { st.phys.flags.bareFrame = false; }, 'paint', 'electrical', 'pcm'],
    [(st) => { st.phys.flags.tuned = false; }, 'tune', 'nostart', 'pcm'],
    [(st) => { st.bolts.f1.hclamps[2].s = 'out'; }, 'f1/hclamps:loose', 'overheat', 'n-rad'],
    [(st) => { st.bolts.f1.hclamps.forEach((b) => { b.s = 'out'; }); }, 'f1/hclamps:out', 'coolantdump', 'n-rad'],
    [(st) => { st.bolts.f3.o2s[1].log = []; }, 'f3/o2s:loose', 'limp', 'n-exh'],
    [(st) => { st.bolts.f6.tbracket.forEach((b) => { b.s = 'out'; }); }, 'f6/tbracket:out', 'stuck', 'throttle'],
    [(st) => { st.bolts.f11.coolerfit[0].s = 'out'; }, 'f11/coolerfit:loose', 'transfail', 'cooler']
  ];
  cases.forEach((c) => {
    const st = systemsDone(ctx, Object.assign(blank(), { done: { c9: true, e2: true } }));
    c[0](st);
    const items = E.driveCheck(ctx, data, st).items.filter((i) => /^f/.test(i.step || ''));
    assert.deepStrictEqual(items.map((i) => [i.id, i.effect, i.part]), [[c[1], c[2], c[3]]], c[1]);
  });
  // a ground strap goes on bare metal, and a mentor who stops mistakes will not let it go on paint
  const pcm = data.modelParts.find((p) => p.id === 'pcm'), gnd = pcm.links.find((l) => l.id === 'gnd-frame'), st = blank();
  assert(!E.actOnLink(gnd, st, { type: 'hand' }, true).ok);
  const sloppy = E.actOnLink(gnd, st, { type: 'hand' }, false);
  assert(sloppy.ok && sloppy.mishap.id === 'paint');
  st.phys.flags.bareFrame = true;
  const good = E.actOnLink(gnd, st, { type: 'hand' }, true);
  assert(good.ok && !good.mishap);
  // exhaust flange nuts relax with the first heat cycle like the mounts do
  const hot = systemsDone(ctx, Object.assign(blank(), { done: { c9: true, e2: true } })), hc = E.heatCycle(data, hot);
  assert.strictEqual(hc.settled, 6);
  hot.bolts = hc.bolts; hot.heat = hc.heat;
  assert(E.driveCheck(ctx, data, hot).items.some((i) => i.id === 'f3/manflange-l:settled' && i.effect === 'loud'));
});

test('a torque figure is read the way a person writes it', () => {
  assert.deepStrictEqual(E.parseTorque('37 lb-ft'), { value: 37, unit: 'lb-ft' });
  assert.deepStrictEqual(E.parseTorque('37 ft. lbs.'), { value: 37, unit: 'lb-ft' });
  assert.deepStrictEqual(E.parseTorque('15, 37, 74 lb-ft'), { stages: [15, 37, 74], unit: 'lb-ft' });
  assert.deepStrictEqual(E.parseTorque('44 then 89 in-lb'), { stages: [44, 89], unit: 'in-lb' });
  assert.deepStrictEqual(E.parseTorque('89 inch pounds'), { value: 89, unit: 'in-lb' });
  assert.deepStrictEqual(E.parseTorque('50 Nm'), { value: 37, unit: 'lb-ft' });
  assert.deepStrictEqual(E.parseTorque('10 N\u00b7m'), { value: 89, unit: 'in-lb' });
  assert.deepStrictEqual(E.parseTorque({ value: 18, unit: 'lb-ft' }), { value: 18, unit: 'lb-ft' });
  ['', '37', 'tight', '22 lb-ft plus 90 degrees', '0 lb-ft', null, { value: 5, unit: 'stone' }].forEach((bad) => assert.strictEqual(E.parseTorque(bad), null, String(bad)));
});

test('findings are laid over the drafts, and only a figure with a source counts as verified', () => {
  const d = { steps: draftSteps() }, before = E.dataAudit(d);
  const conv = () => d.steps.find((s) => s.id === 'e1').fasteners.find((f) => f.id === 'conv');
  const gap = () => d.steps.find((s) => s.id === 'e1').checks.find((c) => c.id === 'gap');
  let r = E.applyFindings(d, [
    { kind: 'fastener', key: 'e1/conv', text: '46 ft-lbs', qty: 3, source: 'Truck manual, transmission section' },
    { kind: 'fastener', key: 'e4/skid', text: '55 lb-ft', qty: 8, source: 'Jeep manual' },
    { kind: 'fastener', key: 'b9/plugs', text: '11 lb-ft' },
    { kind: 'measure', key: 'e1/gap', min: 0.125, max: 0.1875, source: 'Converter maker' },
    { kind: 'gap', step: 'e2', text: 'Starter: two bolts.', source: 'Truck manual' },
    { kind: 'fastener', key: 'e1/nothing', text: '10 lb-ft', source: 'x' },
    { kind: 'fastener', key: 'b1/drain', text: 'snug', source: 'x' },
    { kind: 'measure', key: 'g2/fuel', min: 60, source: 'x' }
  ]);
  assert.strictEqual(r.applied, 3);
  assert.deepStrictEqual(r.rejected.map((x) => x.key), ['e1/nothing', 'b1/drain', 'g2/fuel']);
  assert.deepStrictEqual(conv().torque, { value: 46, unit: 'lb-ft' });
  assert(conv().verified && conv().source && conv().countFound === undefined);
  const skid = d.steps.find((s) => s.id === 'e4').fasteners[0];
  assert(skid.verified && skid.qty === 6 && skid.countFound === 8, 'a different count is recorded, not applied');
  const plugs = d.steps.find((s) => s.id === 'b9').fasteners[0];
  assert(!plugs.verified, 'no source, not verified');
  assert(gap().verified && gap().min === 0.125);
  assert.deepStrictEqual(d.gapReports.map((g) => g.step), ['e2']);
  const after = E.dataAudit(d);
  assert.strictEqual(after.unverified, before.unverified - 3);
  assert.strictEqual(after.missing.length, before.missing.length - 1, 'the skid plate bolts had no figure at all');
  // a torque wrench set to the found figure now does the job
  const g = E.activeSteps(E.buildContext(data.defaultProfile, data), d.steps).find((s) => s.id === 'e1').fasteners.find((f) => f.id === 'conv');
  assert.deepStrictEqual(g.torque, { value: 46, unit: 'lb-ft' });
  // take the findings away and the drafts are back
  r = E.applyFindings(d, []);
  assert.deepStrictEqual(conv().torque, { value: 47, unit: 'lb-ft' });
  assert(!conv().verified && !conv().source && !skid.verified && skid.torque === null && gap().min === 0.06);
  assert.deepStrictEqual(E.dataAudit(d), before);
});

test('every figure has a place to look it up, and the project record only holds findings the game can use', () => {
  const items = E.lookupItems(data), keys = new Set();
  assert(items.length >= 50);
  items.forEach((x) => {
    assert(['truck', 'jeep', 'kit', 'shop', 'reading'].includes(x.where), x.key);
    assert(!keys.has(x.kind + '|' + x.key), 'two items share ' + x.key); keys.add(x.kind + '|' + x.key);
  });
  ['kit', 'jeep', 'shop'].forEach((w) => assert(items.some((x) => x.where === w), w));
  const stepIds = new Set(data.steps.map((s) => s.id));
  data.knownGaps.forEach((g) => assert(g.text && (g.step === null || stepIds.has(g.step)), 'known gap names unknown step ' + g.step));
  const ingest = require('../tools/ingest.js'), res = ingest.check(data.verified);
  assert.deepStrictEqual(res.bad, [], 'data/verified.js holds a finding the game cannot use');
  const merged = ingest.merge([{ kind: 'fastener', key: 'e1/conv', text: '40 lb-ft', source: 'a' }, { kind: 'gap', step: 'e2', text: 'Starter', source: 'a' }],
    [{ kind: 'fastener', key: 'e1/conv', text: '46 lb-ft', source: 'b' }, { kind: 'gap', step: 'e2', text: 'starter ', source: 'b' }, { kind: 'gap', step: 'e2', text: 'Heat shield', source: 'b' }]);
  assert.deepStrictEqual(merged.map((f) => f.text), ['46 lb-ft', 'starter ', 'Heat shield'], 'a later finding replaces the earlier one for the same item');
  assert.deepStrictEqual(ingest.check([{ kind: 'fastener', key: 'e1/conv', text: '46 lb-ft' }]).bad.map((b) => b.why), ['no source given']);
});

test('radio: every station, each bar always the same, every note in range', () => {
  const Radio = require('../js/radio.js');
  assert.deepStrictEqual(Radio.stations.map((s) => s.id), ['talk', 'rock', 'grass', 'country', 'surf', 'mariachi', 'ball', 'far']);
  Radio.stations.forEach((s) => {
    const kinds = new Set();
    for (let n = 5000; n < 5000 + s.cycle; n++) {
      const ev = Radio.compose(s.id, n);
      assert.deepStrictEqual(ev, Radio.compose(s.id, n), 'a bar is the same every time it is asked for');
      ev.forEach((e, i) => {
        kinds.add(e.k);
        assert(e.t >= 0 && e.t < s.bar, s.id + ' bar ' + n + ': note outside the bar');
        assert(i === 0 || e.t >= ev[i - 1].t, 'notes come in time order');
        if (e.d !== undefined) assert(e.d > 0, s.id + ': a note with no length');
        if (e.m !== undefined) assert(e.m >= 30 && e.m <= 96, s.id + ': pitch out of range');
        if (e.k === 'syl') assert(e.f > 60 && e.f < 700);
      });
    }
    assert(kinds.has('syl'), s.id + ' has somebody talking');
    if (s.id === 'rock') ['kick', 'snare', 'gtr', 'bass', 'lead', 'sing'].forEach((k) => assert(kinds.has(k), 'rock needs ' + k));
    const NEEDS = { country: ['twang', 'steel', 'ubass', 'brush', 'sing'], surf: ['surf', 'tom', 'snare', 'bass'], mariachi: ['trumpet', 'accord', 'ubass', 'sing'], ball: ['crowd', 'crack', 'organ'], far: ['pop', 'steel'] };
    (NEEDS[s.id] || []).forEach((k) => assert(kinds.has(k), s.id + ' needs ' + k));
    if (s.id === 'grass') ['banjo', 'ubass', 'chop', 'fiddle', 'sing'].forEach((k) => assert(kinds.has(k), 'bluegrass needs ' + k));
  });
  assert.notDeepStrictEqual(Radio.compose('rock', 40), Radio.compose('rock', 76), 'the next song is a different song');
  assert.strictEqual(Radio.describe('grass'), 'FM 90.1 Bluegrass');
  assert.strictEqual(Radio.describe(null), 'off');
});

test('junkyards: six trucks, the same every time, and what you see never names the condition', () => {
  const lots = E.yardStock(12345);
  assert.strictEqual(lots.length, 6);
  assert.deepStrictEqual(lots, E.yardStock(12345));
  assert.notDeepStrictEqual(lots, E.yardStock(54321));
  for (let seed = 1; seed < 60; seed++) assert(E.yardStock(seed).some((l) => l.yard === 'creek' && l.condition === 'good'), 'the creek yard always has a good engine, seed ' + seed);
  const st = { yard: { seed: 12345, seen: {}, haggle: {}, engine: null }, clock: 0, spent: 0, profile: clone(data.defaultProfile), phys: { flags: {} } };
  E.yardView(st).forEach((l) => { assert.strictEqual(l.condition, undefined); assert.deepStrictEqual(l.seen, []); });
  const real = lots[0], look = E.yardAct(st, real.yard, real.lot, 'turn');
  assert(look.ok && look.text === E.YARD_CHECKS.turn.clue[real.condition] && st.clock === 15);
  assert(!E.yardAct(st, real.yard, real.lot, 'turn').ok, 'the same look twice costs nothing and tells nothing new');
  assert.strictEqual(st.clock, 15);
  assert.deepStrictEqual(E.yardView(st)[0].seen.map((c) => c.check), ['turn']);
  const hg = E.yardAct(st, real.yard, real.lot, 'haggle'), after = E.yardView(st)[0].price;
  assert(hg.kind === 'haggleWin' ? after < real.price : after > real.price);
  assert(!E.yardAct(st, real.yard, real.lot, 'haggle').ok, 'he only haggles once');
});

test('junkyards: a bad engine shows up on the road with no warning, until it is rebuilt', () => {
  const v8 = clone(data.defaultProfile), ctx = E.buildContext(v8, data);
  let seed = 1, bad = null, good = null;
  for (; seed < 400 && !(bad && good); seed++) E.yardStock(seed).forEach((l) => { if (!bad && l.condition === 'knock') bad = [seed, l]; if (!good && l.condition === 'good') good = [seed, l]; });
  const st = Object.assign(blank(), { done: { e2: true }, yard: { seed: bad[0], seen: {}, haggle: {}, engine: null }, spent: 0, clock: 0, profile: v8 });
  const before = E.driveCheck(ctx, data, st, () => 1), n0 = before.items.length;
  assert(!before.effects.some((e) => e.id === 'bang'));
  const buy = E.yardAct(st, bad[1].yard, bad[1].lot, 'buy');
  assert(buy.ok && st.spent === bad[1].price && st.clock === 90 && st.profile.donor.mileage === bad[1].miles);
  assert(E.yardView(st).filter((l) => l.sold).length === 1 && !E.yardAct(st, bad[1].yard, bad[1].lot, 'buy').ok);
  const plan = E.driveCheck(ctx, data, st, () => 1), fx = plan.effects.find((e) => e.id === 'bang');
  assert(fx && fx.known === false && fx.part === 'v8', 'the knock is there, and nobody said so');
  assert.strictEqual(plan.items.length, n0, 'nothing about it in the list before the drive');
  st.phys.flags.rebuilt = true;
  assert(!E.driveCheck(ctx, data, st, () => 1).effects.some((e) => e.id === 'bang'), 'rebuilt: gone');
  // the engine and the radio are money well spent; going over budget is not
  const base = Object.assign(blank(), { mishaps: [], clock: 0, spent: 700, repairs: 0 });
  const plain = E.score(ctx, data, base), fair = E.score(ctx, data, Object.assign({}, base, { yard: { engine: { price: 700 } } }));
  assert(fair.total > plain.total, 'the price of the engine is not held against you');
  const over = E.score(ctx, data, Object.assign({}, base, { yard: { engine: { price: 700 } }, budget: 500 }));
  assert(over.total < fair.total && over.lines.some((l) => l.label === 'Budget'));
});

// A pretend network: endpoints that find each other by id, links that deliver in order when flush() is called.
function fakeNet() {
  const eps = {}, queue = []; let anon = 0;
  function link(peer) {
    const h = {}, l = { peer, isOpen: false, other: null, send(o) { queue.push(() => l.other.fire('data', clone(o))); }, onData(fn) { h.data = fn; }, onOpen(fn) { if (l.isOpen) fn(); else h.open = fn; },
      onClose(fn) { h.close = fn; }, close() { if (l.shut) return; l.shut = l.other.shut = true; queue.push(() => { l.fire('close'); l.other.fire('close'); }); }, fire(k, v) { if (k === 'open') l.isOpen = true; if (h[k]) h[k](v); } };
    return l;
  }
  function make(id) {
    id = id || 'anon-' + (++anon);
    const ep = { id, links: [], onOpen(fn) { queue.push(() => { if (eps[id]) ep.err('unavailable-id'); else { eps[id] = ep; fn(id); } }); }, onConn(fn) { ep.conn = fn; }, onError(fn) { ep.err = fn; },
      connect(to) { const mine = link(to), theirs = link(id); mine.other = theirs; theirs.other = mine; ep.links.push(mine);
        queue.push(() => { const far = eps[to]; if (!far) { ep.err('peer-unavailable'); return; } far.links.push(theirs); far.conn(theirs); mine.fire('open'); theirs.fire('open'); }); return mine; },
      close() { if (eps[id] === ep) delete eps[id]; ep.links.forEach((l) => l.close()); } };
    return ep;
  }
  return { make, flush() { for (let i = 0; queue.length && i < 5000; i++) queue.shift()(); }, eps };
}

test('playing together: a room code, everyone connected to everyone, messages with names on', () => {
  const { Room, makeCode, cleanCode, PREFIX } = require('../js/net.js');
  assert(/^[A-Z]{5}$/.test(makeCode()) && cleanCode(' ab-cdefg ') === 'ABCDE');
  const net = fakeNet(), host = Room(net.make), ann = Room(net.make), bo = Room(net.make), heard = [];
  const code = host.host('Walt');
  net.flush();
  assert(host.state().status === 'open' && host.state().code === code && net.eps[PREFIX + code]);
  ann.join(code.toLowerCase(), 'Ann'); net.flush();
  bo.join(code, 'Bo'); net.flush();
  [host, ann, bo].forEach((r) => assert.strictEqual(r.state().status, 'open'));
  assert.deepStrictEqual(host.state().peers.map((p) => p.name).sort(), ['Ann', 'Bo']);
  assert.deepStrictEqual(ann.state().peers.map((p) => p.name).sort(), ['Bo', 'Walt'], 'the guests are connected to each other, not only to the host');
  assert.deepStrictEqual(bo.state().peers.map((p) => p.name).sort(), ['Ann', 'Walt']);
  [host, ann].forEach((r, i) => r.on('cb', (d, id, name) => heard.push([i, name, d.text])));
  bo.send('cb', { text: 'breaker one nine' }); net.flush();
  assert.deepStrictEqual(heard.sort(), [[0, 'Bo', 'breaker one nine'], [1, 'Bo', 'breaker one nine']]);
  bo.setCb(true); net.flush();
  assert(host.state().peers.find((p) => p.name === 'Bo').cb && ann.state().peers.find((p) => p.name === 'Bo').cb);
  let gone = 0; ann.on('gone', () => gone++);
  bo.leave(); net.flush();
  assert(gone === 1 && bo.state().status === 'off' && host.state().peers.length === 1 && ann.state().peers.length === 1);
  host.leave(); net.flush();
  assert(ann.state().status === 'error' && /host has gone/.test(ann.state().error));
  const lost = Room(net.make); lost.join('QQQQQ', 'Lost'); net.flush();
  assert(lost.state().status === 'error' && /No room/.test(lost.state().error));
  lost.join('abc', 'Lost');
  assert(/five letters/.test(lost.state().error));
  // a code somebody else already has: the host is given another
  const first = Room(net.make, () => 0), second = Room(net.make, (() => { let n = 0; return () => (n++ < 5 ? 0 : 0.5); })());
  first.host('A'); net.flush(); second.host('B'); net.flush();
  assert(first.state().status === 'open' && second.state().status === 'open' && first.state().code !== second.state().code);
});

test('road repairs: a job strips the old part, fits the new one, and closes only when every fastener is right', () => {
  const d = data;
  const x1 = d.steps.find((s) => s.id === 'x1');
  assert(!E.activeSteps(E.buildContext(data.defaultProfile, d), d.steps).some((s) => s.id === 'x1'), 'the repair step is not part of the plan');
  Object.keys(d.drive.repairs).forEach((j) => d.drive.repairs[j].groups.forEach((g) => {
    const f = x1.fasteners.find((q) => q.id === g);
    assert(f && f.torque && f.socket, 'repair group ' + g + ' has a figure and a socket');
    assert(d.modelParts.filter((p) => (p.bolts || []).some((b) => b.step === 'x1' && b.group === g)).length === 2, g + ' is on the old part and the new one');
  }));
  Object.keys(d.drive.damage).forEach((id) => { const j = d.drive.damage[id].job; assert(!j || d.drive.repairs[j], id + ' names a real job'); });
  let state = { damage: { tierodL: { level: 1 }, tierodR: { level: 1 }, wheelF: { level: 1 } }, bolts: {}, jobs: {} };
  assert(E.jobOpen(d, state, 'rad') === null, 'no job without the damage');
  Object.assign(state, E.jobOpen(d, state, 'tierod'));
  assert.strictEqual(E.jobView(d, state, 'tierod').stage, 'strip');
  assert(E.jobFit(d, state, 'tierod') === null, 'the new part cannot go on over the old one');
  const turn = (gid, tool) => { const g = x1.fasteners.find((q) => q.id === gid); for (let i = 0; i < g.qty; i++) { const r = E.actOnBolt(g, E.boltsFor(state, 'x1', g, state.jobs.tierod === 'strip'), i, Object.assign({ socket: g.socket }, tool)); assert(r.ok, gid + ': ' + r.text); state.bolts.x1 = state.bolts.x1 || {}; state.bolts.x1[gid] = r.bolts; } };
  ['tienuts', 'tieclamp'].forEach((g) => turn(g, { type: 'ratchet' }));
  const fit = E.jobFit(d, state, 'tierod');
  assert(fit && fit.cost === d.drive.repairs.tierod.part);
  Object.assign(state, { jobs: fit.jobs, bolts: fit.bolts });
  ['tienuts', 'tieclamp'].forEach((g) => { turn(g, { type: 'hand' }); turn(g, { type: 'ratchet' }); });
  assert(E.jobsFinish(d, state) === null, 'run in but not torqued is not finished');
  turn('tienuts', { type: 'torque', setting: 35, unit: 'lb-ft' }); turn('tieclamp', { type: 'torque', setting: 20, unit: 'lb-ft' });
  const fin = E.jobsFinish(d, state);
  assert(fin && fin.names[0] === 'tie rod');
  assert.deepStrictEqual(Object.keys(fin.damage), ['wheelF'], 'both bent tie rods are gone, the wheel is not');
  assert(!fin.jobs.tierod && !fin.bolts.x1.tienuts);
});

// ---------- the second car ----------
globalThis.Shadetree = E;
globalThis.SwapData = data;
['platform', 'steps', 'model', 'bench', 'drive'].forEach((f) => require('../data/amx/' + f + '.js'));
const cars = require('../data/cars.js');
const A = cars.data.amx;
function amxState() { return { profile: clone(A.defaultProfile), done: {}, bolts: {}, checks: {}, phys: { off: {}, wasOff: {}, flags: {}, gasket: {}, links: {}, tags: {} }, damage: {}, mishaps: [], heat: {}, yard: {} }; }

test('two cars: each is a whole data set, and the Jeep is untouched by the other', () => {
  assert.deepStrictEqual(cars.order, ['jeep', 'amx']);
  assert.strictEqual(cars.data.jeep.steps, data.steps);
  assert(A.steps !== data.steps && A.modelParts !== data.modelParts);
  assert.strictEqual(A.mentor, data.mentor, 'Walt is shared');
  assert(A.drive.effects.nomove, 'what a fault does on the road is shared');
  assert.strictEqual(A.car.id, 'amx');
});

test('AMX: every fastener has a home on the model, a socket, and the right number of bolts', () => {
  cars.useSockets(E, 'amx');
  try {
    ['sr4', 'tf904'].forEach((tr) => {
      const p = clone(A.defaultProfile); p.build.transmission = tr;
      const ctx = E.buildContext(p, A), steps = E.activeSteps(ctx, A.steps, true);
      assert(steps.length >= 35, tr + ': ' + steps.length + ' steps');
      steps.forEach((s) => s.fasteners.forEach((g) => {
        assert(g.socket && E.socketById(g.socket), s.id + '/' + g.id + ' has no socket in this car\'s set');
        if (s.id !== 'x1') assert(E.boltHost(A, s.id, g.id, ctx), s.id + '/' + g.id + ' is on no part (' + tr + ')');
      }));
    });
    A.modelParts.forEach((p) => (p.bolts || []).forEach((b) => {
      const st = A.steps.find((s) => s.id === b.step), g = st && st.fasteners.find((f) => f.id === b.group);
      assert(g, p.id + ' points at ' + b.step + '/' + b.group + ', which is not in the plan');
      assert.strictEqual(b.place.reduce((n, pl) => n + pl.count, 0), g.qty, p.id + ' ' + b.group);
    }));
    A.steps.forEach((s) => (s.requires || []).forEach((r) => assert(A.steps.some((x) => x.id === r), s.id + ' requires ' + r)));
  } finally { cars.useSockets(E, 'jeep'); }
});

test('AMX: nothing is checked yet, and an untouched car drives clean', () => {
  const ctx = E.buildContext(A.defaultProfile, A), st = amxState();
  const items = E.lookupItems(A);
  assert(items.length > 30 && items.every((x) => !x.item.verified));
  const dc = E.driveCheck(ctx, A, st);
  assert(dc.clean, 'as it came, it drives: ' + dc.items.map((i) => i.id).join(','));
  assert.strictEqual(E.projectIssues(ctx, A, st).length, 0);
});

test('AMX: with the engine out there is nothing to drive', () => {
  const ctx = E.buildContext(A.defaultProfile, A), st = amxState();
  E.activeSteps(ctx, A.steps, true).filter((s) => s.phase === 'A' || s.phase === 'C').forEach((s) => { st.done[s.id] = true; });
  st.phys.off['s-engine'] = true; st.phys.wasOff['s-engine'] = true;
  const dc = E.driveCheck(ctx, A, st);
  assert(!dc.clean);
});

console.log('\n' + passed + ' tests passed');
