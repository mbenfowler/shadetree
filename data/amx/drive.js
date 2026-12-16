/* Taking the Spirit AMX out on the road. GAME RULES, drafted from general knowledge. Same layout as data/drive.js.
   Only what differs from the Jeep is here: anything missing (effects, kinds, what a crash breaks, most of Walt's lines) is taken from data/drive.js.
   The same engine goes back in, so nearly every rule applies whichever way the job is going: cfg 'any'. */
(function (root) {
  var AUTO = { 'build.transmission': 'tf904' }, MANUAL = { 'build.transmission': 'sr4' };
  var rules = [];
  function rule(cfg, id, cond, sev, effect, missing, risk, step, when) {
    rules.push({ cfg: cfg, id: id, 'if': cond, sev: sev, effect: effect, missing: missing, risk: risk, step: step || null, when: when || null });
  }
  function joint(cfg, key, name, out, loose, when) {
    var a = {}, b = {}, step = key.split('/')[0];
    a['fit.' + key] = 'out'; b['fit.' + key] = 'loose';
    rule(cfg, key + ':out', a, out[0], out[1], name + ' are not in.', out[2], step, when);
    rule(cfg, key + ':loose', b, loose[0], loose[1], name + ': some are loose, missing or damaged.', loose[2], step, when);
  }
  function off(id) { var c = {}; c['conn.' + id] = 'off'; return c; }

  rule('any', 'battery', { any: [off('bat-pos'), off('bat-neg')] }, 'stop', 'dead', 'The battery is disconnected.',
    'Turn the key and nothing happens. Not even a click.', 'f4');
  rule('any', 'ignition', { any: [off('dist-plug'), off('coil-wire')] }, 'stop', 'nostart', 'The distributor or the coil is not connected.',
    'It cranks all day and never fires. No spark.', 'f4');
  rule('any', 'senders', { any: [off('temp-wire'), off('oil-wire')] }, 'risk', 'gaugesdead', 'A gauge sender wire is not connected.',
    'No oil pressure or temperature reading. You find out by the noise.', 'f4');
  rule('any', 'charging', { any: [off('alt-plug'), off('alt-b')] }, 'risk', 'electrical', 'The alternator is not connected.',
    'Nothing charges the battery. It runs on what is in it, then the lamps dim and it cuts out.', 'f4');
  rule('any', 'starter', { any: [off('starter-b'), off('starter-s'), { 'off.s-starter': true }] }, 'stop', 'dead', 'The starter is not connected.',
    'Turn the key and nothing happens.', 'e3');
  rule('any', 'ground', off('gnd-eng'), 'risk', 'electrical', 'The ground strap to the firewall is off.',
    'The engine sits on rubber. With no strap, the starter current goes home through the throttle cable and cooks it.', 'f4');
  rule('any', 'fuel', off('fuel-in'), 'stop', 'nostart', 'The fuel line is off the pump.',
    'It fires on what is in the carburetor bowl, runs for half a minute and dies.', 'f2');
  rule('any', 'throttle', off('throttle'), 'stop', 'nothrottle', 'The throttle cable is not hooked to the carburetor.',
    'The pedal does nothing. It idles and that is all.', 'f2');
  rule('any', 'vacuum', { any: [off('vac-brake'), off('vac-dist')] }, 'risk', 'rough', 'A vacuum hose is off.',
    'An open vacuum port is a hole in the intake. It idles fast and rough, and with the booster hose off the brake pedal is a rock.', 'f2');
  rule('any', 'coolant', { any: [off('hose-up'), off('hose-low'), off('heater-in'), off('heater-out'), { 'flag.drained': true }, { 'off.s-rad': true }] }, 'danger', 'coolantdump',
    'The cooling system is open or empty.', 'No coolant. It cooks itself inside two minutes and warps the head.', 'f1');
  joint('any', 'f1/radbolts', 'Radiator mounting screws',
    ['danger', 'overheat', 'The radiator falls back into the fan and that is the end of both.'],
    ['risk', 'overheat', 'The radiator rocks into the fan on the first bump.']);
  joint('any', 'f1/fan', 'Fan bolts',
    ['danger', 'overheat', 'No fan. It is fine until the first time you slow down.'],
    ['danger', 'coolantdump', 'The fan works loose on its hub and goes through the radiator.']);
  joint('any', 'f3/exhflange', 'Exhaust pipe nuts',
    ['risk', 'loud', 'Open exhaust under your feet. Loud, and the fumes come up through the floor.'],
    ['risk', 'loud', 'It blows at the flange. Loud, and it gets worse.']);
  joint('any', 'e5/straps', 'Driveshaft strap bolts',
    ['stop', 'nomove', 'No driveshaft, no drive. The engine revs and the car sits there.'],
    ['danger', 'shaftdrop', 'The shaft lets go at speed and beats the floor in. Or digs in and stops you dead.']);
  joint('any', 'e2/bell', 'Engine to transmission bolts',
    ['stop', 'nomove', 'The transmission is not attached to the engine. Nothing drives.'],
    ['danger', 'transfail', 'The bellhousing works loose on the engine and tears up whatever is between them.']);
  joint('any', 'e2/mounts', 'Engine mount nuts',
    ['danger', 'engineshift', 'The engine rolls over under throttle, jams the throttle open and puts the fan through the radiator.'],
    ['risk', 'lurch', 'The engine rocks about. Every time you get on or off the pedal it lurches.']);
  joint('any', 'e2/conv', 'Torque converter bolts',
    ['stop', 'nomove', 'The converter is not bolted to the flexplate. The engine spins and the transmission never knows.'],
    ['danger', 'transfail', 'A loose converter bolt backs out into the bellhousing. Bang, then no drive.'], AUTO);
  joint('any', 'e3/starter', 'Starter bolts',
    ['stop', 'dead', 'The starter is lying in the bellhousing, not bolted to it.'],
    ['risk', 'electrical', 'The starter kicks sideways every time it is used and chews the ring gear.']);

  var drive = {
    rules: rules,
    none: { missing: 'There is no engine in the car.', risk: 'You could push it.' },
    mock: {},
    kinds: {
      misfire: { sev: 'risk', effect: 'rough', risk: 'It runs on five. Down on power and shaking.' },
      sensor: { sev: 'risk', effect: 'rough', risk: 'It runs, badly.' }
    },
    unsure: [
      { check: 'c10/mounts', effect: 'engineshift', chance: 0.3, risk: 'Mount rubber that has parted from its metal lets the engine roll over under throttle.' },
      { check: 'b5/flat', effect: 'overheat', chance: 0.35, risk: 'A head that is not flat does not seal, whatever gasket is under it.' },
      { check: 'b11/gap', effect: 'rough', chance: 0.4, risk: 'Plugs fitted as they came out of the box. It may miss under load.' },
      { check: 'b12m/pilot', effect: 'nomove', chance: 0.3, risk: 'A disc that was not centred, or a seized pilot bushing: it will not come out of gear.', when: MANUAL },
      { check: 'e2/flush', effect: 'transfail', chance: 0.4, risk: 'If it was pulled together with the bolts, something between the engine and the transmission is already broken.' },
      { check: 'e5/marks', effect: 'vibration', chance: 0.4, risk: 'A shaft put back out of phase shakes above thirty.' },
      { check: 'f2/wot', effect: 'stuck', chance: 0.5, risk: 'A throttle that does not snap shut stays open when you lift.' },
      { check: 'g1/oil', effect: 'seize', chance: 0.6, risk: 'Engines have been started dry. It lasts about a minute.' },
      { check: 'g1/rest', effect: 'overheat', chance: 0.5, risk: 'Low coolant. It runs hot.' },
      { check: 'g2/pressure', effect: 'seize', chance: 0.3, risk: 'Dry bearings on the first start. They may not forgive it.' },
      { check: 'g2/leaks', effect: 'fire', chance: 0.3, risk: 'A weeping fuel joint over a hot manifold.' },
      { check: 'g3/timing', effect: 'rough', chance: 0.6, risk: 'Timing left wherever the marks put it. It pings, or it has no pull.' },
      { check: 'g3/idle', effect: 'stumble', chance: 0.3, risk: 'An idle nobody set. It stalls at junctions.' },
      { check: 'g4/again', effect: 'loud', chance: 0.4, risk: 'Gaskets crush on their first heat cycle. The manifold is probably blowing by now.' }
    ],
    effects: {
      nomove: { symptom: 'The engine revs. The car does not move.' },
      limp: { symptom: 'It has no power.' },
      cel: { symptom: 'It is not running right.' }
    },
    settle: ['e2/mounts', 'e5/straps', 'f3/exhflange'],
    repairs: {
      tierod: { name: 'tie rod', part: 40, groups: ['tienuts', 'tieclamp'] }, wheel: { name: 'front wheel', part: 60, groups: ['lugs'] },
      ujoint: { name: 'rear U-joint', part: 25, groups: ['ujstraps'] }, rad: { name: 'radiator', part: 130, groups: ['radfix'] },
      pipe: { name: 'tailpipe', part: 25, groups: ['pipeclamp'] }, bumper: { name: 'front bumper', part: 60, groups: ['bumper'] }
    },
    // Customer work with the AMX in the bay: an inline six on the stand with one joint done wrong, or a car like yours with one thing wrong.
    customers: [
      { tier: 1, who: 'A retired teacher', dmg: 'tierodL', paint: '#d8d2c0', rim: '#8a8f98', says: 'It pulls to the left and the steering wheel sits crooked when I am going straight. Started after I clipped a kerb.' },
      { tier: 1, who: 'A paper boy', dmg: 'wheelF', paint: '#c9a227', rim: '#2a2d33', says: 'Above thirty the steering wheel shakes so hard my hands go numb. The seat is calm. Below thirty it is fine.' },
      { tier: 1, who: 'A waitress', dmg: 'tailpipe', paint: '#3f5a7a', rim: '#c9ccd1', says: 'No power at all since I backed into a post. Runs hot, sounds like it is holding its breath.' },
      { tier: 1, who: 'A farmer', bench: 'b1/drain', bill: 60, block: '#3d6b3a', faults: ['loose', 'over'], says: 'One drip, same spot on the floor every night, dead centre under the engine. I changed the oil last week.' },
      { tier: 1, who: 'A kid with his first car', bench: 'b11/plugs', bill: 80, block: '#2a2d33', faults: ['snug', 'loose', 'over'], says: 'I changed my own spark plugs. Now it chuffs and misses, and it never did before.' },
      { tier: 1, who: 'A librarian', bench: 'b9/vcover', bill: 90, block: '#7a1f1f', faults: ['over', 'snug', 'gasket'], says: 'Oil down the side of the engine and a burning smell at every stop light. It had a new valve cover gasket in the spring.' },
      { tier: 2, who: 'A salesman', dmg: 'ujoint', paint: '#5a3a2a', rim: '#c9ccd1', says: 'It clunks when I drop it into gear, and there is a buzz in the floor when I accelerate that eases off when I lift.' },
      { tier: 2, who: 'The vet', dmg: 'radiator', paint: '#2f5a3a', rim: '#8a8f98', says: 'The needle is in the red inside two miles, and there is a green puddle under the front every morning.' },
      { tier: 2, who: 'A plumber', bench: 'b10/manifold', bill: 140, block: '#2f4a6b', faults: ['snug', 'loose', 'order', 'gasket'], says: 'Ticks like a sewing machine when it is cold and goes quiet once it is hot, and the idle will not sit still. I had the manifolds off for a broken stud.' },
      { tier: 2, who: 'A roofer', bench: 'b11/pump', bill: 120, block: '#8a8f98', faults: ['snug', 'loose', 'gasket'], says: 'It loses coolant, and there is a crust running down the front of the block. New water pump went on last month.' },
      { tier: 2, who: 'A mechanic\'s nephew', bench: 'b10/carb', bill: 100, block: '#b0281e', faults: ['over', 'order', 'gasket'], says: 'It idles at twice the speed it should and will not come down, however far I back the screw out. I rebuilt the carburetor myself.' },
      { tier: 3, who: 'A stock-car racer', bench: 'b6/pan', bill: 190, block: '#1f1f22', faults: ['over', 'order', 'missing'], says: 'Oil along the bottom edge of the engine on both sides, wet all the way round. I had the pan off to look at the bearings.' },
      { tier: 3, who: 'A machinist', bench: 'b8/head', bill: 320, block: '#c9a227', faults: ['order', 'loose', 'gasket'], says: 'White smoke on start-up, the coolant keeps going down and there is nothing on the floor. I did the head gasket myself last winter.' }
    ],
    upgrades: {},
    damage: {
      bumperF: { job: 'bumper', part: 'front', zone: 'front', cosmetic: true, name: 'Front bumper and grille pushed in', minutes: 45, cost: 60 },
      fenderL: { part: 'front', zone: 'frontL', cosmetic: true, name: 'Driver-side fender crumpled', minutes: 40, cost: 70 },
      fenderR: { part: 'front', zone: 'frontR', cosmetic: true, name: 'Passenger-side fender crumpled', minutes: 40, cost: 70 },
      tubL: { part: 'body', zone: 'sideL', cosmetic: true, name: 'Driver-side door dented', minutes: 60, cost: 50 },
      tubR: { part: 'body', zone: 'sideR', cosmetic: true, name: 'Passenger-side door dented', minutes: 60, cost: 50 },
      bumperR: { part: 'body', zone: 'rear', cosmetic: true, name: 'Rear bumper and tail panel bent', minutes: 45, cost: 60 },
      cornerL: { part: 'body', zone: 'rearL', cosmetic: true, name: 'Driver-side rear quarter pushed in', minutes: 50, cost: 60 },
      cornerR: { part: 'body', zone: 'rearR', cosmetic: true, name: 'Passenger-side rear quarter pushed in', minutes: 50, cost: 60 },
      radiator: { job: 'rad', part: 'rad', name: 'Radiator pushed back into the fan and holed', effect: 'coolantdump', sev: 'danger', minutes: 120, cost: 220,
        risk: 'It holds no coolant. The engine cooks in the first few hundred yards.' },
      frameF: { part: 'unibody', name: 'Front rails bent', effect: 'pull', dir: -1, sev: 'risk', minutes: 480, cost: 700,
        risk: 'There is no frame to straighten, only the body. The front wheels no longer sit square: it pulls, and it eats tires.' },
      tierodL: { job: 'tierod', part: 'steering', name: 'Tie rod bent, driver side', effect: 'pull', dir: 1, sev: 'risk', minutes: 60, cost: 80,
        risk: 'The front wheels point different ways. It pulls left and the wheel sits crooked.' },
      tierodR: { job: 'tierod', part: 'steering', name: 'Tie rod bent, passenger side', effect: 'pull', dir: -1, sev: 'risk', minutes: 60, cost: 80,
        risk: 'The front wheels point different ways. It pulls right and the wheel sits crooked.' },
      wheelF: { job: 'wheel', part: 'wheels', name: 'Front wheel bent', effect: 'vibration', sev: 'risk', minutes: 30, cost: 100, risk: 'A bent rim shakes the whole car above thirty.' },
      ujoint: { job: 'ujoint', part: 'rshaft', name: 'Rear U-joint worn out', effect: 'vibration', sev: 'risk', minutes: 60, cost: 100, risk: 'It clunks taking up drive and buzzes under power. Left alone, the driveshaft comes off the yoke.' },
      axleR: { part: 'raxle', name: 'Rear axle shaft bent', effect: 'vibration', sev: 'risk', minutes: 180, cost: 250, risk: 'The wheel wobbles on a bent shaft. It shakes, and the bearing and seal do not last.' },
      tailpipe: { job: 'pipe', part: 'exh', name: 'Tailpipe crushed shut', effect: 'limp', sev: 'risk', minutes: 45, cost: 40, risk: 'The engine cannot breathe out. No power, and it runs hot.' },
      tank: { part: 'tank', name: 'Fuel tank split at the seam', effect: 'fire', sev: 'danger', minutes: 180, cost: 300, risk: 'It drips fuel under a hot exhaust.' },
      shaft: { part: 'rshaft', name: 'Driveshaft bent, U-joints destroyed', effect: 'nomove', sev: 'stop', minutes: 150, cost: 200,
        risk: 'There is no driveshaft to speak of. Nothing reaches the rear axle.', redo: { stock: ['e5/straps'], v8: ['e5/straps'] } },
      tmount: { part: 'trans', name: 'Transmission mount torn', effect: 'nomove', sev: 'stop', minutes: 180, cost: 250, risk: 'The back of the transmission is sitting on the crossmember.' },
      trans: { part: 'trans', name: 'Transmission damaged inside', effect: 'nomove', sev: 'stop', minutes: 600, cost: 700, risk: 'It will not take drive.' },
      cooked: { part: 'engine', name: 'Engine overheated: head gasket gone', effect: 'overheat', sev: 'danger', minutes: 480, cost: 400,
        risk: 'It pushes its coolant out and overheats again, faster each time.' },
      seized: { part: 'engine', name: 'Engine seized', effect: 'nostart', sev: 'stop', minutes: 900, cost: 1000, risk: 'The starter cannot turn it.' },
      burnt: { part: 'engine', name: 'Engine bay wiring burnt', effect: 'nostart', sev: 'stop', minutes: 480, cost: 600, risk: 'Half the wiring is melted. Nothing fires.' },
      mounts: { part: 'mounts', name: 'Engine mounts torn', effect: 'engineshift', sev: 'danger', minutes: 300, cost: 300,
        risk: 'Nothing holds the engine down. It rolls over the moment you touch the throttle.', redo: { stock: ['e2/mounts'], v8: ['e2/mounts'] } },
      pan: { part: 'engine', name: 'Oil pan holed', effect: 'oilloss', sev: 'danger', minutes: 240, cost: 220, risk: 'It will not hold oil. Run it and the bearings go.' },
      hoodbent: { part: 'hood', name: 'Hood hinges bent, windshield cracked', effect: 'hoodup', sev: 'risk', minutes: 120, cost: 180, risk: 'It no longer latches. It will come up again.' },
      axle: { part: 'raxle', name: 'Rear axle shaft snapped', effect: 'nomove', sev: 'stop', minutes: 180, cost: 300, risk: 'One shaft is in two pieces. The differential just spins the broken side.' }
    },
    lines: {
      settled: 'First heat cycle done. Everything has moved a little. Go back over the mounts, the driveshaft and the exhaust flange with the torque wrench before you take it out again.',
      axle: 'Easy! One driven axle and street tires. Hold Shift for a light foot.',
      lowrange: 'That is not a road and this is not a Jeep. Back it out before it sits on its belly.',
      trail: 'I would not. It has five inches under it and two driven wheels.',
      warned: 'Your car, your call. I will leave the tow strap by the door.'
    }
  };
  root.ShadetreeAmx = root.ShadetreeAmx || {};
  root.ShadetreeAmx.drive = drive;
  if (typeof module !== 'undefined' && module.exports) module.exports = { drive: drive };
})(typeof window !== 'undefined' ? window : globalThis);
