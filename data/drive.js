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
  rule('v8', 'pcm', { any: [off('pcm-main'), off('pcm-red')] }, 'stop', 'nostart', 'A harness plug is out of the computer.',
    'It cranks all day and never fires.', 'f4');
  rule('v8', 'grounds', { any: [off('gnd-frame'), off('gnd-body')] }, 'risk', 'electrical', 'A ground strap is missing.',
    'The current finds its own way home, through the throttle cable or the gauges. It cuts out when it feels like it.', 'f4');

  // ---------- the systems: every clamp, bracket and plug ----------
  function unplugged(id, ids, sev, effect, missing, risk, step, when) {
    rule('v8', id, ids.length === 1 ? off(ids[0]) : { any: ids.map(off) }, sev, effect, missing, risk, step, when);
  }
  function flagged(id, cond, sev, effect, missing, risk, step, part) { rule('v8', id, cond, sev, effect, missing, risk, step); rules[rules.length - 1].part = part; }
  // cooling
  joint('v8', 'f1/nrad', 'Radiator mounting bolts',
    ['danger', 'overheat', 'The radiator is standing loose. It falls back into the fan and that is the end of both.'],
    ['risk', 'overheat', 'The radiator rocks into the fan on the first bump.']);
  joint('v8', 'f1/fan', 'Fan and shroud bolts',
    ['danger', 'overheat', 'No fan on the core. Fine while you are moving, boiling the moment you slow down.'],
    ['risk', 'vibration', 'The fan rattles against the core until it cuts a tube.']);
  joint('v8', 'f1/hclamps', 'Radiator hose clamps',
    ['danger', 'coolantdump', 'Nothing holds the hoses on. The first time it builds pressure they blow off.'],
    ['danger', 'overheat', 'It weeps at the hose ends once it is hot and under pressure. Watch the gauge climb.']);
  unplugged('fan-plug', ['fan-plug', 'fan-trig'], 'danger', 'overheat', 'The electric fan is not wired up.',
    'The fan never runs. It overheats the first time you slow down.', 'f1');
  // fuel
  joint('v8', 'f2/regbracket', 'Filter and regulator bracket bolts',
    ['danger', 'fire', 'The regulator hangs on its own lines until a fitting cracks, with the exhaust a hand away.'],
    ['risk', 'stumble', 'It shakes, a joint weeps and the pressure sags when you ask for power.']);
  joint('v8', 'f2/fuelclips', 'Fuel line clips',
    ['danger', 'fire', 'The line sags onto the exhaust and the driveshaft. One of them wins.'],
    ['risk', 'stumble', 'The line chafes and kinks. It starves when you ask for power.']);
  unplugged('fuel-feed', ['fuel-feed'], 'stop', 'nostart', 'The feed line from the tank is not on the regulator.',
    'The pump empties the tank onto the road and the engine gets none of it.', 'f2');
  unplugged('fuel-return', ['fuel-return'], 'danger', 'fire', 'The return line is not on the regulator.',
    'The regulator sends its spare fuel out of an open fitting under the Jeep, behind a hot exhaust.', 'f2');
  // exhaust
  joint('v8', 'f3/manflange-l', 'Driver-side down pipe nuts',
    ['risk', 'loud', 'Open exhaust beside the steering shaft. Loud, and it cooks whatever is next to it.'],
    ['risk', 'loud', 'It blows at the flange. Loud, and it gets worse.']);
  joint('v8', 'f3/manflange-r', 'Passenger-side down pipe nuts',
    ['risk', 'loud', 'Open exhaust under the passenger floor. Loud, and the fumes come up through it.'],
    ['risk', 'loud', 'It blows at the flange. Loud, and it gets worse.']);
  joint('v8', 'f3/o2s', 'Oxygen sensors',
    ['risk', 'limp', 'Open holes in the pipe and nothing for the computer to read. It runs rich and holds the power back.'],
    ['risk', 'limp', 'A sensor that is not seated leaks air past itself and reads lean. The computer adds fuel it does not need.']);
  joint('v8', 'f3/yclamp', 'Band clamp at the exhaust joint',
    ['risk', 'loud', 'The two halves of the system are only resting in each other. It blows, then it comes apart.'],
    ['risk', 'loud', 'It blows at the joint under the floor.']);
  joint('v8', 'f3/hangers', 'Exhaust hanger bolts',
    ['risk', 'loud', 'The whole system hangs off the manifolds. A flange cracks and the pipe drags.'],
    ['risk', 'vibration', 'The pipe knocks on the crossmember and the floor.']);
  settled('f3/manflange-l', 'Driver-side down pipe nuts', 'loud', 'They have relaxed with the heat. It ticks at the flange, and next time it blows.');
  settled('f3/manflange-r', 'Passenger-side down pipe nuts', 'loud', 'They have relaxed with the heat. It ticks at the flange, and next time it blows.');
  // wiring
  joint('v8', 'f4/pcmbracket', 'Computer bracket bolts',
    ['risk', 'electrical', 'The computer hangs on its own plugs and shakes them loose.'],
    ['risk', 'electrical', 'The computer rattles on its bracket until a pin loses contact.']);
  joint('v8', 'f4/fusebox', 'Fuse block bolts',
    ['risk', 'electrical', 'The fuse block swings on its wires. A feed works loose and the engine cuts out.'],
    ['risk', 'electrical', 'The fuse block shakes. Relays chatter and the engine cuts out.']);
  unplugged('feeds', ['pwr-batt', 'pwr-ign'], 'stop', 'nostart', 'The computer has no power feed.',
    'It cranks and never fires. The computer is not awake.', 'f4');
  unplugged('pump-trig', ['pump-trig'], 'stop', 'nostart', 'The fuel pump relay wire is not connected.',
    'The pump never runs. It cranks and never fires.', 'f4');
  flagged('paint', { any: [{ 'conn.gnd-frame': 'on', not: { 'flag.bareFrame': true } }, { 'conn.gnd-body': 'on', not: { 'flag.bareBody': true } }] }, 'risk', 'electrical',
    'A ground strap is bolted down over paint.', 'Paint is an insulator. It works until it is hot or wet, then the engine cuts out.', 'f4', 'pcm');
  unplugged('injectors', ['inj-1', 'inj-2', 'inj-3', 'inj-4', 'inj-5', 'inj-6', 'inj-7', 'inj-8'], 'risk', 'rough', 'An injector is not plugged in.',
    'A cylinder with no fuel. It shakes and is down on power.', 'f4');
  unplugged('coils', ['coil-l', 'coil-r'], 'risk', 'rough', 'A bank of coils is not plugged in.',
    'Four cylinders with no spark. It barely runs, and it washes those bores with fuel.', 'f4');
  unplugged('crank', ['crank'], 'stop', 'nostart', 'The crankshaft sensor is not plugged in.',
    'The computer does not know the engine is turning. No spark, no fuel.', 'f4');
  unplugged('sensors', ['cam', 'ect', 'knock-plug', 'oilpsi-plug'], 'risk', 'cel', 'An engine sensor is not plugged in.',
    'It runs on a guess. Check-engine lamp, long cranking, and the fan may run all the time.', 'f4');
  unplugged('airsense', ['tbody', 'map'], 'risk', 'limp', 'The throttle body or the manifold pressure sensor is not plugged in.',
    'The computer cannot tell how much air is going in. It holds the power back.', 'f4');
  unplugged('charging', ['alt-plug', 'alt-b'], 'risk', 'electrical', 'The alternator is not connected.',
    'Nothing charges the battery. It runs on what is in it, then the gauges dim and it cuts out.', 'f4');
  unplugged('starter', ['starter-b', 'starter-s'], 'stop', 'dead', 'The starter is not connected.',
    'Turn the key and nothing happens.', 'f4');
  flagged('tune', { not: { 'flag.tuned': true } }, 'stop', 'nostart', 'The computer has not been reprogrammed.',
    'The anti-theft lock is still on. It starts, dies, and then will not start at all.', 'f5', 'pcm');
  // throttle, gauges, steering, intake
  joint('v8', 'f6/tbracket', 'Throttle cable bracket bolts',
    ['danger', 'stuck', 'The pedal pulls the bracket over instead of the throttle, and it hangs open.'],
    ['risk', 'stuck', 'The bracket shifts under a full pull and the throttle does not snap shut.']);
  unplugged('tcable', ['tcable'], 'stop', 'nothrottle', 'The throttle cable is not hooked onto the throttle body.',
    'The pedal does nothing. It idles and that is all.', 'f6');
  unplugged('senders', ['gauge-oil', 'gauge-temp'], 'risk', 'gaugesdead', 'A gauge sender wire is not connected.',
    'No oil pressure or temperature reading. You find out by the noise.', 'f7');
  joint('v8', 'f8/psfit', 'Power steering pressure fittings',
    ['danger', 'heavysteer', 'The pump empties itself over the exhaust. No assist, and steering fluid burns.'],
    ['risk', 'heavysteer', 'It sprays at the fitting under pressure. The assist fades as the fluid goes.']);
  joint('v8', 'f8/psclamp', 'Power steering return hose clamps',
    ['risk', 'heavysteer', 'The return hose slides off and the pump runs dry.'],
    ['risk', 'heavysteer', 'It weeps at the return hose. The pump whines and the assist fades.']);
  joint('v8', 'f9/iclamps', 'Intake tube clamps',
    ['risk', 'rough', 'The tube falls off. It breathes air nobody measured or filtered.'],
    ['risk', 'rough', 'It sucks air past a loose joint. Rough idle and no pull.']);
  unplugged('maf', ['maf'], 'risk', 'limp', 'The airflow sensor is not plugged in.',
    'The computer guesses the airflow. Lamp on, no power.', 'f9');
  joint('v8', 'f10/acbolts', 'Compressor mounting bolts',
    ['danger', 'overheat', 'The compressor hangs on the belt and throws it. That belt also turns the water pump.'],
    ['risk', 'loud', 'The compressor twists on its bracket. The belt squeals and walks.'], { 'vehicle.hasAC': true });
  // the automatic
  joint('v8', 'f11/coolerfit', 'Transmission cooler line fittings',
    ['danger', 'transfail', 'The transmission pumps its fluid onto the road in the first mile and burns up.'],
    ['danger', 'transfail', 'It weeps at the fitting. Low fluid, slipping, then no drive.'], AUTO);
  joint('v8', 'f11/coolermount', 'Transmission cooler bolts',
    ['risk', 'vibration', 'The cooler hangs on its lines and beats on the grille.'],
    ['risk', 'vibration', 'The cooler rattles against the radiator.'], AUTO);
  unplugged('shift-cable', ['shift-cable'], 'stop', 'nomove', 'The shifter cable is not on the transmission.',
    'The lever moves and the transmission stays wherever it was.', 'f11', AUTO);
  unplugged('trans-plug', ['trans-plug'], 'risk', 'limp', 'The transmission is not plugged in.',
    'The computer cannot shift it. One gear, a lamp, and no power.', 'f11', AUTO);
  unplugged('nss-plug', ['nss-plug'], 'stop', 'dead', 'The neutral safety switch is not plugged in.',
    'The starter is never told it is safe to crank. Turn the key and nothing happens.', 'f11', AUTO);
  // the manual
  joint('v8', 'f11m/slave', 'Slave cylinder bolts',
    ['stop', 'nomove', 'Nothing pushes the clutch fork. It will not go into gear with the engine running.'],
    ['danger', 'nomove', 'The cylinder pushes itself off the bellhousing instead of the fork. No clutch.'], MANUAL);
  unplugged('clutch-line', ['clutch-line'], 'stop', 'nomove', 'The clutch line is not connected.',
    'The pedal goes to the floor and the clutch stays engaged.', 'f11m', MANUAL);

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
      nothrottle: { symptom: 'The pedal does nothing. It sits at idle.' },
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
    settle: ['e2/mounts', 'e4/skid', 'e5/straps', 'f3/manflange-l', 'f3/manflange-r'],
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
    // Repairs you can do yourself, with the bolts. part: what the new part costs. groups: fasteners of step x1.
    repairs: {
      tierod: { name: 'tie rod', part: 45, groups: ['tienuts', 'tieclamp'] }, wheel: { name: 'front wheel', part: 70, groups: ['lugs'] },
      ujoint: { name: 'rear U-joint', part: 30, groups: ['ujstraps'] }, axle: { name: 'rear axle shaft', part: 110, groups: ['axlecover'] },
      rad: { name: 'radiator', part: 150, groups: ['radfix'] }, pipe: { name: 'tailpipe', part: 25, groups: ['pipeclamp'] },
      tank: { name: 'fuel tank', part: 190, groups: ['tankskid', 'tankstrap'] }, bumper: { name: 'front bumper', part: 40, groups: ['bumper'] }
    },
    // Customer work: somebody leaves a truck with a complaint. dmg: what is really wrong (a damage id above).
    // truck: dmg names what is really wrong (a damage id below). bench: an engine on the stand with one joint (step/group) done wrong; faults: the ways it can be wrong.
    // tier: 1 simple, 2 most things, 3 the hard ones (Walt hands those over as jobs get done). paint, rim, block: so it does not look like yours.
    customers: [
      { tier: 1, who: 'The mail carrier', dmg: 'tierodL', paint: '#e8e6df', rim: '#2a2d33', says: 'It pulls to the left and the steering wheel sits crooked when I am going straight. Started after I clipped a kerb.' },
      { tier: 1, who: "Dusty's cousin", dmg: 'tierodR', paint: '#8a4a2a', rim: '#c9c2a8', says: 'Wants to go right all the time. I hold the wheel a quarter turn left to keep it on the road.' },
      { tier: 1, who: 'A college kid', dmg: 'wheelF', paint: '#c9a227', rim: '#2a2d33', says: 'Above thirty the steering wheel shakes so hard my hands go numb. The seat is calm. Below thirty it is fine.' },
      { tier: 1, who: 'A rancher', dmg: 'tailpipe', paint: '#5a3a2a', rim: '#9aa0a8', says: 'No power at all since I backed into a stump. Runs hot, sounds like it is holding its breath.' },
      { tier: 1, who: 'A farmer', bench: 'b1/drain', bill: 60, block: '#3d6b3a', faults: ['loose', 'over'], says: 'One drip, same spot on the floor every night, dead centre under the engine. I changed the oil last week.' },
      { tier: 1, who: 'A kid with his first truck', bench: 'b9/plugs', bill: 90, block: '#2a2d33', faults: ['snug', 'loose', 'over'], says: 'I changed my own spark plugs. Now it chuffs and misses, and it never did before.' },
      { tier: 2, who: 'A surveyor', dmg: 'ujoint', paint: '#2f4a6b', rim: '#9aa0a8', says: 'It clunks when I drop it into Drive, and there is a buzz in the floor when I accelerate that eases off when I lift.' },
      { tier: 2, who: 'The vet', dmg: 'radiator', paint: '#7a1f1f', rim: '#c9c2a8', says: 'The needle is in the red inside two miles, and there is a green puddle under the front every morning.' },
      { tier: 2, who: 'A fishing guide', dmg: 'tank', paint: '#3f5a52', rim: '#2a2d33', says: 'The garage stinks of gas and the gauge drops overnight with the key in my pocket.' },
      { tier: 2, who: 'A plumber', bench: 'b10/exh-l', bill: 120, block: '#2f4a6b', faults: ['snug', 'loose', 'gasket'], says: 'Ticks like a sewing machine when it is cold, loudest on the driver side, and goes quiet once it is hot. I had the manifolds off for a broken stud.' },
      { tier: 2, who: 'A welder', bench: 'b10/exh-r', bill: 120, block: '#7a1f1f', faults: ['snug', 'loose', 'gasket'], says: 'A sharp tick from the passenger side for the first few minutes, then nothing. Smells of exhaust under the hood.' },
      { tier: 2, who: 'A roofer', bench: 'b8/pump', bill: 140, block: '#8a8f98', faults: ['snug', 'loose', 'gasket'], says: 'It loses coolant, and there is an orange crust running down the front of the block. New water pump went on last month.' },
      { tier: 3, who: 'A school bus driver', dmg: 'axleR', paint: '#d9a514', rim: '#2a2d33', says: 'A shake I feel in the seat, not the steering wheel. It comes and goes with road speed whether I am on the gas or coasting, and one rear tire is wearing in patches.' },
      { tier: 3, who: 'A hot-rodder', bench: 'b5/intake', bill: 200, block: '#b0281e', faults: ['order', 'snug', 'loose'], says: 'The idle hunts up and down and there is a hiss from the top of the engine. It ran fine before I swapped the intake.' },
      { tier: 3, who: 'A drag racer', bench: 'b7/pan', bill: 190, block: '#1f1f22', faults: ['over', 'order', 'missing'], says: 'Oil along the bottom edge of the engine on both sides, wet all the way round. I had the pan off to look at the bearings.' }
    ],
    // Bought at the parts counter, fitted in the shop with the bolts, and felt on the road. groups: fasteners of step x1.
    upgrades: {
      lift: { name: '2-inch lift', price: 320, groups: ['shockF', 'shockR'], about: 'Clears taller rocks. Sits higher, so it tips over sooner.' },
      tires: { name: '33-inch mud tires', price: 480, groups: ['lugs20'], about: 'More grip in dirt and mud, and a little more clearance.' },
      lockers: { name: 'Locking differentials', price: 640, groups: ['diffF', 'diffR'], about: 'Both wheels on an axle turn together. It climbs what it used to spin on.' },
      skid: { name: 'Engine skid plate', price: 140, groups: ['engskid'], about: 'Steel between the rocks and the oil pan.' },
      snorkel: { name: 'Snorkel', price: 180, groups: ['snorkel'], about: 'Air from roof height. Deep water and fast fords stop drowning it.' }
    },
    damage: {
      bumperF: { job: 'bumper', part: 'front', zone: 'front', cosmetic: true, name: 'Front bumper and grille pushed in', minutes: 45, cost: 60 },
      fenderL: { part: 'front', zone: 'frontL', cosmetic: true, name: 'Driver-side fender crumpled', minutes: 40, cost: 70 },
      fenderR: { part: 'front', zone: 'frontR', cosmetic: true, name: 'Passenger-side fender crumpled', minutes: 40, cost: 70 },
      tubL: { part: 'tub', zone: 'sideL', cosmetic: true, name: 'Driver-side body dented', minutes: 60, cost: 50 },
      tubR: { part: 'tub', zone: 'sideR', cosmetic: true, name: 'Passenger-side body dented', minutes: 60, cost: 50 },
      bumperR: { part: 'tub', zone: 'rear', cosmetic: true, name: 'Rear bumper and tailgate bent', minutes: 45, cost: 60 },
      cornerL: { part: 'tub', zone: 'rearL', cosmetic: true, name: 'Driver-side rear corner pushed in', minutes: 50, cost: 60 },
      cornerR: { part: 'tub', zone: 'rearR', cosmetic: true, name: 'Passenger-side rear corner pushed in', minutes: 50, cost: 60 },
      radiator: { job: 'rad', part: 'rad', name: 'Radiator pushed back into the fan and holed', effect: 'coolantdump', sev: 'danger', minutes: 120, cost: 260,
        risk: 'It holds no coolant. The engine cooks in the first few hundred yards.' },
      frameF: { part: 'frame', name: 'Front frame horns bent', effect: 'pull', dir: -1, sev: 'risk', minutes: 360, cost: 500,
        risk: 'The front axle no longer sits square. It pulls, and it eats tires.' },
      tierodL: { job: 'tierod', part: 'steering', name: 'Tie rod bent, driver side', effect: 'pull', dir: 1, sev: 'risk', minutes: 60, cost: 90,
        risk: 'The front wheels point different ways. It pulls left and the wheel sits crooked.' },
      tierodR: { job: 'tierod', part: 'steering', name: 'Tie rod bent, passenger side', effect: 'pull', dir: -1, sev: 'risk', minutes: 60, cost: 90,
        risk: 'The front wheels point different ways. It pulls right and the wheel sits crooked.' },
      wheelF: { job: 'wheel', part: 'wheels', name: 'Front wheel bent', effect: 'vibration', sev: 'risk', minutes: 30, cost: 120, risk: 'A bent rim shakes the whole Jeep above thirty.' },
      ujoint: { job: 'ujoint', part: 'rshaft', name: 'Rear U-joint worn out', effect: 'vibration', sev: 'risk', minutes: 60, cost: 110, risk: 'It clunks taking up drive and buzzes under power. Left alone, the driveshaft comes off the yoke.' },
      axleR: { job: 'axle', part: 'raxle', name: 'Rear axle shaft bent', effect: 'vibration', sev: 'risk', minutes: 180, cost: 250, risk: 'The wheel wobbles on a bent shaft. It shakes, and the bearing and seal do not last.' },
      tailpipe: { job: 'pipe', part: 'exh', name: 'Tailpipe crushed shut', effect: 'limp', sev: 'risk', minutes: 45, cost: 40, risk: 'The engine cannot breathe out. No power, and it runs hot.' },
      tank: { job: 'tank', part: 'tank', name: 'Fuel tank split at the seam', effect: 'fire', sev: 'danger', minutes: 180, cost: 320, risk: 'It drips fuel under a hot exhaust.' },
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
