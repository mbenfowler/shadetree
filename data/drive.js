/* Taking the Jeep out on the road. GAME RULES, drafted from general knowledge: what each unfinished job does once the wheels turn.
   Nothing here is a measurement. The engine (Shadetree.driveCheck) reads this file; the driving scene (js/drive.js) plays the effects.

   rules    things that are definitely wrong, tested against Shadetree.driveCtx():
              cfg     'stock' the original engine is still in, 'v8' the swap is in, 'any' both
              if      condition on the drive context: fit.<step>/<group> is tight | loose | out, conn.<link> is on | off,
                      off.<part>, flag.<name>, check.<step>/<id>, mockbad.<id>
              sev     stop: it will not start or will not move   danger: it will break or hurt   risk: it will run badly
              effect  what the driving scene does about it (see effects below)
   unsure   checks nobody has ticked. The game does not know either way, so each one is a gamble: chance is the odds it bites.
   kinds    faults carried over from the engine build (the same ones the first start shows), by kind
   mock     clearances that were tacked wrong at mock-up
   effects  symptom: what the driver notices. caught: minutes lost when you shut it off in time.
   breaks   which lasting damage each failure leaves behind
   damage   damage that stays on the Jeep until it is repaired in the garage: part it lives on, what it does on the next drive,
            and the bill for the repair. cosmetic damage has a zone (where the dent shows) and its bill grows with the level.
            redo: fastener groups that have to be fitted again after the repair.
   crash    what a hit damages, by where on the Jeep it landed: [minimum mph, damage id]. Laid out like the real thing:
            radiator behind the grille, steering on the driver-side frame rail, tailpipe and fuel tank at the back.
   settle   joints that relax after their first heat cycle and need going back over */
(function (root) {
  var AUTO = { 'build.transmission': '4l60e' }, MANUAL = { 'build.transmission': 'ax15' };
  var rules = [];
  function rule(cfg, id, cond, sev, effect, missing, risk, step, when) {
    rules.push({ cfg: cfg, id: id, 'if': cond, sev: sev, effect: effect, missing: missing, risk: risk, step: step || null, when: when || null });
  }
  // A bolted joint: with nothing holding it (out), and with some fasteners loose or missing (loose). Each is [sev, effect, risk].
  function joint(cfg, key, name, out, loose, when) {
    var a = {}, b = {}, step = key.split('/')[0];
    a['fit.' + key] = 'out'; b['fit.' + key] = 'loose';
    rule(cfg, key + ':out', a, out[0], out[1], name + ' are not in.', out[2], step, when);
    rule(cfg, key + ':loose', b, loose[0], loose[1], name + ': some are loose, missing or damaged.', loose[2], step, when);
  }
  function off(id) { var c = {}; c['conn.' + id] = 'off'; return c; }

  // ---------- either engine ----------
  rule('any', 'battery', { any: [off('bat-pos'), off('bat-neg')] }, 'stop', 'dead', 'The battery is disconnected.',
    'Turn the key and nothing happens. Not even a click.', 'g2');

  // ---------- the Jeep as it came, part way through being taken apart ----------
  rule('stock', 'plugs', { any: [off('plug-a'), off('plug-b'), off('plug-c')] }, 'stop', 'nostart', 'An engine harness plug is apart.',
    'It cranks all day and never fires. No spark, no injectors.', 'c5');
  rule('stock', 'fuel-old', off('fuel-old'), 'stop', 'nostart', 'The fuel line is off the rail.',
    'The pump empties the tank onto the floor and the engine gets none of it.', 'c3');
  rule('stock', 'gnd-old', off('gnd-old'), 'risk', 'electrical', 'The ground strap to the firewall is off.',
    'Gauges flicker and it cuts out whenever the current has nowhere to go.', 'c5');
  rule('stock', 'coolant-old', { any: [off('hose-up-old'), off('hose-low-old'), { 'flag.drained': true }, { 'off.s-rad': true }] }, 'danger', 'coolantdump',
    'The cooling system is open or empty.', 'No coolant. It cooks itself inside two minutes and warps the head.', 'c4');
  joint('stock', 'c4/radbolts', 'Radiator mounting bolts',
    ['danger', 'overheat', 'The radiator falls back into the fan and that is the end of both.'],
    ['risk', 'overheat', 'The radiator rocks into the fan on the first bump.']);
  joint('stock', 'c6/exhflange', 'Exhaust flange nuts',
    ['risk', 'loud', 'Open exhaust under your feet. Loud, and the fumes come up through the floor.'],
    ['risk', 'loud', 'It blows at the flange. Loud, and it gets worse.']);
  joint('stock', 'c7/rstraps', 'Rear driveshaft strap bolts',
    ['stop', 'nomove', 'No rear driveshaft, no drive. The engine revs and the Jeep sits there.'],
    ['danger', 'shaftdrop', 'The shaft lets go at speed and beats the floor in. Or digs in and stops you dead.']);
  joint('stock', 'c8/sbell', 'Gearbox to engine bolts',
    ['stop', 'nomove', 'The gearbox is not attached to the engine. Nothing drives.'],
    ['danger', 'transfail', 'The gearbox works loose on the engine and tears up the clutch and input shaft.']);
  joint('stock', 'c8/stcase', 'Transfer case nuts',
    ['stop', 'nomove', 'The transfer case is not on the gearbox. Nothing reaches the axles.'],
    ['danger', 'transfail', 'The case walks off the gearbox and strips the splines.']);
  joint('stock', 'c9/smounts', 'Engine mount through-bolts',
    ['danger', 'engineshift', 'The engine rolls over under throttle, jams the throttle open and puts the fan through the radiator.'],
    ['risk', 'lurch', 'The engine rocks about. Every time you get on or off the pedal it lurches.']);
  joint('stock', 'e4/skid', 'Skid plate bolts',
    ['danger', 'transdrop', 'The skid plate holds the gearbox up. Without it the back of the drivetrain drops onto the road.'],
    ['danger', 'transdrop', 'The plate sags, the gearbox mount goes with it, and the drivetrain drops.']);

  // ---------- the swap ----------
  joint('v8', 'e1/bell', 'Transmission to engine bolts',
    ['stop', 'nomove', 'The transmission is not attached to the engine. Nothing drives.'],
    ['danger', 'transfail', 'The bellhousing works loose, cracks the flexplate and takes the transmission pump with it.'], AUTO);
  joint('v8', 'e1/conv', 'Torque converter bolts',
    ['stop', 'nomove', 'The converter is not bolted to the flexplate. The engine spins and the transmission never knows.'],
    ['danger', 'transfail', 'A loose converter bolt backs out into the bellhousing. Bang, then no drive.'], AUTO);
  joint('v8', 'e1m/bellm', 'Bellhousing to engine bolts',
    ['stop', 'nomove', 'The gearbox is not attached to the engine. Nothing drives.'],
    ['danger', 'transfail', 'The bellhousing works loose and tears up the clutch and input shaft.'], MANUAL);
  joint('v8', 'e2/mounts', 'Engine mount through-bolts',
    ['danger', 'engineshift', 'The engine rolls over under throttle, jams the throttle open and puts the fan through the radiator.'],
    ['risk', 'lurch', 'The engine rocks on its mounts. Every time you get on or off the pedal it lurches.']);
  joint('v8', 'e3/tcase', 'Transfer case nuts',
    ['stop', 'nomove', 'The transfer case is not on the transmission. Nothing reaches the axles.'],
    ['danger', 'transfail', 'The case walks off the adapter and strips the splines.'], AUTO);
  joint('v8', 'e3m/tcasem', 'Transfer case nuts',
    ['stop', 'nomove', 'The transfer case is not on the gearbox. Nothing reaches the axles.'],
    ['danger', 'transfail', 'The case walks off the gearbox and strips the splines.'], MANUAL);
  joint('v8', 'e4/skid', 'Skid plate bolts',
    ['danger', 'transdrop', 'The skid plate holds the transmission up. Without it the back of the drivetrain drops onto the road.'],
    ['danger', 'transdrop', 'The plate sags, the transmission mount goes with it, and the drivetrain drops.']);
  // after the first heat cycle: not yet dangerous, but it will be
  function settled(key, name, effect, risk) {
    var c = {}; c['fit.' + key] = 'settled';
    rule('v8', key + ':settled', c, 'risk', effect, name + ' have not been rechecked since the first heat cycle.', risk, key.split('/')[0]);
  }
  settled('e2/mounts', 'Engine mount through-bolts', 'lurch', 'They have relaxed. The engine shifts when you get on and off the pedal, and next time they will be loose.');
  settled('e4/skid', 'Skid plate bolts', 'vibration', 'They have relaxed. The drivetrain buzzes, and next time the plate will be loose.');
  settled('e5/straps', 'U-joint strap bolts', 'vibration', 'They have relaxed. A shake above thirty, and next time the shaft is on the road.');
  joint('v8', 'e5/straps', 'U-joint strap bolts',
    ['stop', 'nomove', 'No driveshaft, no drive. The engine revs and the Jeep sits there.'],
    ['danger', 'shaftdrop', 'The shaft lets go at speed and beats the floor in. Or digs in and stops you dead.']);
  rule('v8', 'hoses', { any: [off('hose-up'), off('hose-low')] }, 'danger', 'coolantdump', 'A radiator hose is not connected.',
    'The coolant is on the road in the first hundred yards and the engine cooks.', 'f1');
  rule('v8', 'steam', off('steam'), 'risk', 'overheat', 'The steam vent line is not connected.',
    'Air stays trapped in the heads. It runs hot, then hotter.', 'f1');
  rule('v8', 'fuel-new', off('fuel-new'), 'stop', 'nostart', 'The fuel line is not on the rail.',
    'The pump sprays fuel around a hot engine bay and the engine gets none of it.', 'f2');
  rule('v8', 'purge', off('purge'), 'risk', 'cel', 'The purge line is not on the canister.',
    'Fuel smell and a check-engine lamp.', 'f2');
  rule('v8', 'o2', { any: [off('o2-1'), off('o2-2'), off('o2-3'), off('o2-4')] }, 'risk', 'limp', 'An oxygen sensor is unplugged.',
    'The computer cannot see what it is burning. It runs rich, lights the lamp and holds the power back.', 'f3');
  rule('v8', 'pcm', off('pcm-main'), 'stop', 'nostart', 'The harness is not plugged into the computer.',
    'It cranks all day and never fires.', 'f4');
  rule('v8', 'grounds', { any: [off('gnd-frame'), off('gnd-body')] }, 'risk', 'electrical', 'A ground strap is missing.',
    'The current finds its own way home, through the throttle cable or the gauges. It cuts out when it feels like it.', 'f4');

  // the stock rear axle behind the V8: fine on the road, the first thing to break when it is worked hard
  rule('v8', 'd35', {}, 'risk', 'axlesnap', 'The rear axle is still the stock light-duty one.',
    'It survives the road. Full throttle in low range on a climb snaps a shaft.', null, { 'vehicle.rearAxle': 'dana35' });
  rules[rules.length - 1].part = 'raxle';

  root.SwapData.drive = {
    rules: rules,
    none: { missing: 'There is no engine in the Jeep.', risk: 'You could push it.' },
    bench: { risk: 'An engine with parts missing will not run, and if it does it will not run for long.' },
    kinds: {
      oil: { sev: 'danger', effect: 'oilloss', risk: 'It leaks oil faster once it is hot and revving. Run it dry and the bearings weld themselves to the crank.' },
      coolant: { sev: 'danger', effect: 'overheat', risk: 'It loses coolant as it goes. Watch the gauge climb.' },
      exhaust: { sev: 'risk', effect: 'loud', risk: 'It ticks and blows at the joint. Loud, and it burns whatever is next to it.' },
      air: { sev: 'risk', effect: 'rough', risk: 'It sucks air it has not measured. Rough idle and no pull.' },
      misfire: { sev: 'risk', effect: 'rough', risk: 'It runs on seven. Down on power and shaking.' },
      sensor: { sev: 'risk', effect: 'limp', risk: 'The computer does not trust what it reads and holds the power back.' },
      mech: { sev: 'danger', effect: 'bang', risk: 'It holds at idle. Rev it and it lets go.' }
    },
    mock: {
      firewall: { sev: 'risk', effect: 'vibration', risk: 'The bellhousing knocks on the firewall every time the engine rocks.' },
      pan: { sev: 'danger', effect: 'panstrike', risk: 'The first bump puts the axle through the oil pan.' },
      hood: { sev: 'risk', effect: 'hoodup', risk: 'The hood is sitting on the intake and will not latch. At speed it comes up.' },
      steer: { sev: 'danger', effect: 'steerbind', risk: 'The steering shaft rubs the manifold. Turn left and it binds.' },
      rad: { sev: 'danger', effect: 'overheat', risk: 'The fan is into the radiator as soon as the engine rocks forward.' },
      tunnel: { sev: 'risk', effect: 'vibration', risk: 'The transmission drums on the floor.' },
      angle: { sev: 'risk', effect: 'vibration', risk: 'Wrong driveline angle. It shakes above thirty and eats the U-joints.' }
    },
    unsure: [
      { check: 'd2/welds', effect: 'engineshift', chance: 0.4, risk: 'If a bracket is only tacked, it tears off under throttle.' },
      { check: 'e1/flush', effect: 'transfail', chance: 0.4, risk: 'If it was pulled in with the bolts, the transmission pump is already broken.', when: AUTO },
      { check: 'e1m/home', effect: 'transfail', chance: 0.4, risk: 'If it was pulled in with the bolts, the clutch disc or pilot bearing is damaged.', when: MANUAL },
      { check: 'e5/ride', effect: 'vibration', chance: 0.5, risk: 'A shaft measured with the axle hanging is the wrong length. It shakes or binds.' },
      { check: 'f1/clear', effect: 'overheat', chance: 0.35, risk: 'A hose on the belt or the fan gets cut open.' },
      { check: 'f4/fused', effect: 'fire', chance: 0.3, risk: 'An unfused feed that rubs through is a wiring fire.' },
      { check: 'f5/tuned', effect: 'nostart', chance: 0.9, risk: 'With the anti-theft still on, it starts and dies, or never starts.' },
      { check: 'f6/wot', effect: 'stuck', chance: 0.5, risk: 'A throttle that does not snap shut stays open when you lift.' },
      { check: 'f7/read', effect: 'gaugesdead', chance: 0.8, risk: 'No oil pressure or temperature reading. You find out by the noise.' },
      { check: 'f8/pshose', effect: 'heavysteer', chance: 0.6, risk: 'No power steering, or a hose on the exhaust. Heavy steering and maybe a fire.' },
      { check: 'f9/maf', effect: 'limp', chance: 0.7, risk: 'An airflow sensor fitted backwards reads nonsense. It barely runs.' },
      { check: 'f11/nss', effect: 'nomove', chance: 0.7, risk: 'If the shifter cable is not set, it will not find Drive.', when: AUTO },
      { check: 'f11m/bled', effect: 'nomove', chance: 0.7, risk: 'A clutch full of air does not release. It will not go into gear.', when: MANUAL },
      { check: 'g1/oil', effect: 'seize', chance: 0.6, risk: 'Engines have been started dry. It lasts about a minute.' },
      { check: 'g1/rest', effect: 'overheat', chance: 0.6, risk: 'Low coolant or transmission fluid. It runs hot and the transmission slips.' },
      { check: 'g2/fuel', effect: 'stumble', chance: 0.5, risk: 'Low fuel pressure. Fine at idle, falls on its face when you ask for power.' },
      { check: 'g2/leaks', effect: 'fire', chance: 0.3, risk: 'A weeping fuel joint over a hot manifold.' },
      { check: 'g3/fan', effect: 'overheat', chance: 0.6, risk: 'If the fan never switches on, it overheats the first time you slow down.' },
      { check: 'g4/codes', effect: 'cel', chance: 0.5, risk: 'There may be a fault stored that nobody has read.' }
    ],
    effects: {
      noengine: { symptom: 'There is nothing under the hood.' },
      dead: { symptom: 'Key on. Nothing. Not a click.' },
      nostart: { symptom: 'It cranks and cranks and never fires.' },
      nomove: { symptom: 'The engine revs. The Jeep does not move.' },
      coolantdump: { symptom: 'Steam from under the hood. The engine has cooked.', caught: 45 },
      overheat: { symptom: 'It boiled over. The engine has cooked.', caught: 30 },
      oilloss: { symptom: 'Oil light, a knock, then it locks solid.', caught: 60 },
      seize: { symptom: 'No oil pressure. It knocks, then locks solid.', caught: 30 },
      fire: { symptom: 'Smoke, then flames from under the hood. Get out.' },
      shaftdrop: { symptom: 'A bang underneath and a horrible flailing. The driveshaft is on the road.' },
      transdrop: { symptom: 'The floor kicks, the shifter goes slack and something is dragging.' },
      transfail: { symptom: 'A bang, a grinding noise, and no drive.' },
      engineshift: { symptom: 'The engine heaves over. The throttle is jammed open.', caught: 60 },
      stuck: { symptom: 'You lifted off. It did not.', caught: 20 },
      bang: { symptom: 'A bang from the engine and it stops dead.' },
      panstrike: { symptom: 'A crunch from underneath on the bump. Oil is pouring out.' },
      hoodup: { symptom: 'The hood flies up against the windshield.' },
      steerbind: { symptom: 'The steering binds when you turn left.' },
      heavysteer: { symptom: 'The steering is very heavy.' },
      vibration: { symptom: 'Everything shakes once you pass thirty.' },
      lurch: { symptom: 'It lurches every time you touch the pedal.' },
      pull: { symptom: 'It pulls to one side. The wheel sits crooked to go straight.' },
      axlesnap: { symptom: 'A crack like a rifle shot from the back axle. No drive.' },
      limp: { symptom: 'Check-engine lamp on. It has no power.' },
      cel: { symptom: 'Check-engine lamp on.' },
      loud: { symptom: 'It is very loud, and you can smell exhaust.' },
      rough: { symptom: 'It runs rough and is down on power.' },
      stumble: { symptom: 'It falls flat when you floor it.' },
      electrical: { symptom: 'The gauges flicker and the engine keeps cutting out.' },
      gaugesdead: { symptom: 'The gauges read nothing.' }
    },
    settle: ['e2/mounts', 'e4/skid', 'e5/straps'],
    breaks: { shaftdrop: 'shaft', transdrop: 'tmount', transfail: 'trans', coolantdump: 'cooked', overheat: 'cooked', oilloss: 'seized', seize: 'seized', bang: 'seized',
      fire: 'burnt', engineshift: 'mounts', panstrike: 'pan', hoodup: 'hoodbent', axlesnap: 'axle' },
    crash: {
      front: [[4, 'bumperF'], [12, 'radiator'], [22, 'frameF']],
      frontL: [[4, 'fenderL'], [9, 'tierodL'], [18, 'wheelF']],
      frontR: [[4, 'fenderR'], [9, 'tierodR'], [18, 'wheelF']],
      sideL: [[5, 'tubL']], sideR: [[5, 'tubR']],
      rear: [[4, 'bumperR'], [8, 'tailpipe'], [11, 'tank']],
      rearL: [[5, 'cornerL'], [11, 'axleR']],
      rearR: [[5, 'cornerR'], [7, 'tailpipe'], [11, 'axleR']],
      under: [[7, 'tierodL'], [13, 'pan']],
      bump: [[30, 'tierodR']]
    },
    damage: {
      bumperF: { part: 'front', zone: 'front', cosmetic: true, name: 'Front bumper and grille pushed in', minutes: 45, cost: 60 },
      fenderL: { part: 'front', zone: 'frontL', cosmetic: true, name: 'Driver-side fender crumpled', minutes: 40, cost: 70 },
      fenderR: { part: 'front', zone: 'frontR', cosmetic: true, name: 'Passenger-side fender crumpled', minutes: 40, cost: 70 },
      tubL: { part: 'tub', zone: 'sideL', cosmetic: true, name: 'Driver-side body dented', minutes: 60, cost: 50 },
      tubR: { part: 'tub', zone: 'sideR', cosmetic: true, name: 'Passenger-side body dented', minutes: 60, cost: 50 },
      bumperR: { part: 'tub', zone: 'rear', cosmetic: true, name: 'Rear bumper and tailgate bent', minutes: 45, cost: 60 },
      cornerL: { part: 'tub', zone: 'rearL', cosmetic: true, name: 'Driver-side rear corner pushed in', minutes: 50, cost: 60 },
      cornerR: { part: 'tub', zone: 'rearR', cosmetic: true, name: 'Passenger-side rear corner pushed in', minutes: 50, cost: 60 },
      radiator: { part: 'rad', name: 'Radiator pushed back into the fan and holed', effect: 'coolantdump', sev: 'danger', minutes: 120, cost: 260,
        risk: 'It holds no coolant. The engine cooks in the first few hundred yards.' },
      frameF: { part: 'frame', name: 'Front frame horns bent', effect: 'pull', dir: -1, sev: 'risk', minutes: 360, cost: 500,
        risk: 'The front axle no longer sits square. It pulls, and it eats tires.' },
      tierodL: { part: 'steering', name: 'Tie rod bent, driver side', effect: 'pull', dir: 1, sev: 'risk', minutes: 60, cost: 90,
        risk: 'The front wheels point different ways. It pulls left and the wheel sits crooked.' },
      tierodR: { part: 'steering', name: 'Tie rod bent, passenger side', effect: 'pull', dir: -1, sev: 'risk', minutes: 60, cost: 90,
        risk: 'The front wheels point different ways. It pulls right and the wheel sits crooked.' },
      wheelF: { part: 'wheels', name: 'Front wheel bent', effect: 'vibration', sev: 'risk', minutes: 30, cost: 120, risk: 'A bent rim shakes the whole Jeep above thirty.' },
      axleR: { part: 'raxle', name: 'Rear axle shaft bent', effect: 'vibration', sev: 'risk', minutes: 180, cost: 250, risk: 'The wheel wobbles on a bent shaft. It shakes, and the bearing and seal do not last.' },
      tailpipe: { part: 'exh', name: 'Tailpipe crushed shut', effect: 'limp', sev: 'risk', minutes: 45, cost: 40, risk: 'The engine cannot breathe out. No power, and it runs hot.' },
      tank: { part: 'tank', name: 'Fuel tank split at the seam', effect: 'fire', sev: 'danger', minutes: 180, cost: 320, risk: 'It drips fuel under a hot exhaust.' },
      shaft: { part: 'rshaft', name: 'Rear driveshaft bent, U-joints destroyed', effect: 'nomove', sev: 'stop', minutes: 150, cost: 220,
        risk: 'There is no driveshaft to speak of. Nothing reaches the rear axle.', redo: { stock: ['c7/rstraps'], v8: ['e5/straps'] } },
      tmount: { part: 'skid', name: 'Transmission mount torn, skid plate hanging', effect: 'nomove', sev: 'stop', minutes: 180, cost: 300,
        risk: 'The back of the drivetrain is sitting on the road.', redo: { stock: ['e4/skid'], v8: ['e4/skid'] } },
      trans: { part: 'trans', name: 'Transmission damaged inside', effect: 'nomove', sev: 'stop', minutes: 600, cost: 800, risk: 'It will not take drive.' },
      cooked: { part: 'engine', name: 'Engine overheated: head gasket gone', effect: 'overheat', sev: 'danger', minutes: 480, cost: 450,
        risk: 'It pushes its coolant out and overheats again, faster each time.' },
      seized: { part: 'engine', name: 'Engine seized', effect: 'nostart', sev: 'stop', minutes: 900, cost: 1200, risk: 'The starter cannot turn it.' },
      burnt: { part: 'engine', name: 'Engine bay wiring burnt', effect: 'nostart', sev: 'stop', minutes: 600, cost: 900, risk: 'Half the harness is melted. Nothing fires.' },
      mounts: { part: 'mounts', name: 'Engine mounts torn', effect: 'engineshift', sev: 'danger', minutes: 300, cost: 400,
        risk: 'Nothing holds the engine down. It rolls over the moment you touch the throttle.', redo: { stock: ['c9/smounts'], v8: ['e2/mounts'] } },
      pan: { part: 'engine', name: 'Oil pan holed', effect: 'oilloss', sev: 'danger', minutes: 240, cost: 260, risk: 'It will not hold oil. Run it and the bearings go.' },
      hoodbent: { part: 'hood', name: 'Hood hinges bent, windshield cracked', effect: 'hoodup', sev: 'risk', minutes: 120, cost: 180, risk: 'It no longer latches. It will come up again.' },
      axle: { part: 'raxle', name: 'Rear axle shaft snapped', effect: 'nomove', sev: 'stop', minutes: 180, cost: 350, risk: 'One shaft is in two pieces. The differential just spins the broken side.' }
    },
    lines: {
      settled: 'First heat cycle done. Everything has moved a little. Go back over the mounts, the skid plate and the driveshaft with the torque wrench before you take it out again.',
      crash: 'Stop. Get out and look at what you hit, and what it hit.',
      axle: 'Easy! That axle was built for half this engine. Hold Shift for a light foot.',
      lowrange: 'This is low-range ground. Stop, press L, and crawl it.',
      trail: 'Hill, then the ledge. Low range, light foot, and do not hit the ledge at speed.',
      brief: 'Out of the yard, right onto the road. Forty-five on the straight, stop in the box, easy round the bends, crawl over the bump, back in the garage.',
      blocked: 'Not with my name on the door. Fix what is on that list first.',
      warned: 'Your Jeep, your call. I will leave the tow strap by the door.',
      unsure: 'I cannot tell you about the things you never checked. Neither can you.',
      clean: 'Nothing I can fault from here. Easy on it until it is warm.',
      hot: 'Temperature! Shut it off!',
      oil: 'Oil pressure! Shut it off, now!',
      stuck: 'Ignition off! Press I and brake!',
      caught: 'You shut it off in time. That is the difference between a tow and an engine.',
      tow: 'Stay there. I will get the truck.',
      pass: 'Brought it home in one piece. That is the job.',
      fail: 'It came home. Now do it properly.',
      hit: 'That fence was straight this morning.',
      bump: 'That bump is there to find out what hangs too low.'
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = { drive: root.SwapData.drive };
})(typeof window !== 'undefined' ? window : globalThis);
