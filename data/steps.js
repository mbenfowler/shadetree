/* The job, step by step. Drafted from general knowledge: every spec is UNVERIFIED until checked against a manual.
   When a value is confirmed, set verified: true on that fastener or check and note the source.
   torque: null means "not known yet, look it up". Those show as NEEDS SPEC in the app.

   Fastener helper: F(id, name, qty, size, torque, pattern, confidence, note)
     torque   T(value, unit) for one pass, S([pass1, pass2, ...], unit) for staged passes, or null
     pattern  { layout: 'circle' | 'rows', rows: n, order: 'star' | 'center-out' | 'any' }
     confidence  how sure the draft is: high | medium | low */
(function (root) {
  function T(value, unit) { return { value: value, unit: unit }; }
  function S(stages, unit) { return { stages: stages, unit: unit }; }
  function F(id, name, qty, size, torque, pattern, confidence, note) {
    return { id: id, name: name, qty: qty, size: size, torque: torque, pattern: pattern || { layout: 'rows', rows: 1, order: 'any' },
      confidence: confidence, note: note || '', verified: false };
  }
  // Fasteners that only come out: as found on the Jeep, no torque figure needed.
  function R(id, name, qty, size, note) { var f = F(id, name, qty, size, null, null, 'low', note); f.remove = true; return f; }
  function confirm(id, label) { return { id: id, type: 'confirm', label: label }; }
  // A check that ticks itself when something has physically been done on the 3D model. needs = condition on Shadetree.physCtx().
  function phys(id, label, needs) { return { id: id, type: 'phys', label: label, needs: needs }; }
  function measure(id, label, unit, min, max, confidence) {
    return { id: id, type: 'measure', label: label, unit: unit, min: min, max: max, confidence: confidence, verified: false };
  }
  var AUTO = { 'build.transmission': '4l60e' }, MANUAL = { 'build.transmission': 'ax15' };
  var CIRCLE_STAR = { layout: 'circle', order: 'star' };
  var ANY_ROW = { layout: 'rows', rows: 1, order: 'any' };
  // Every plug on the engine side of the harness. The same ids are the connections on the harness part in data/model.js.
  var ENGINE_PLUGS = {};
  ['inj-1', 'inj-2', 'inj-3', 'inj-4', 'inj-5', 'inj-6', 'inj-7', 'inj-8', 'coil-l', 'coil-r', 'crank', 'cam', 'ect', 'tbody', 'map', 'knock-plug', 'oilpsi-plug',
    'alt-plug', 'alt-b', 'starter-b', 'starter-s'].forEach(function (id) { ENGINE_PLUGS['link.' + id] = 'on'; });

  var phases = [
    { id: 'A', title: 'Before you touch a wrench' },
    { id: 'B', title: 'Donor engine on the stand' },
    { id: 'C', title: 'Jeep teardown' },
    { id: 'D', title: 'Mock-up and mounts' },
    { id: 'E', title: 'Drivetrain in' },
    { id: 'F', title: 'Systems' },
    { id: 'G', title: 'First start and validation' }
  ];

  var steps = [
    // ---------------- A ----------------
    { id: 'a1', phase: 'A', title: 'Document the Jeep as it sits', parts: ['tags'],
      detail: 'Photograph the engine bay from every side, every connector, every hose route and the underside. Note what works and what does not, so you can tell later which faults are new.',
      tips: ['Photos are free. The one you skip is the one you will need.'],
      checks: [confirm('photos', 'Engine bay, wiring and underside photographed'), confirm('faults', 'Existing faults and leaks written down')] },
    { id: 'a2', phase: 'A', title: 'Inspect the donor before paying',
      detail: 'Pull the dipstick and the oil cap, look in the coolant, and turn the engine over by hand with a wrench on the crank bolt. Check that the harness, computer and sensors are still with it.',
      tips: ['Milky oil or oily coolant means walk away.', 'Buy the engine, transmission, harness, computer and pedal from one truck. Matching them up later costs more than the engine.', 'Write down the donor\'s vehicle identification number. Tuners and parts counters will ask for it.'],
      checks: [confirm('turns', 'Engine turns two full revolutions by hand'), confirm('fluids', 'No coolant in the oil, no oil in the coolant'), confirm('vin', 'Donor identification number recorded')] },
    { id: 'a3', phase: 'A', title: 'Order the long-lead parts', requires: ['a1', 'a2'],
      detail: 'Mount kit, radiator, harness work and transfer case parts can take weeks. Order them before the Jeep comes apart, not after.',
      tips: ['A Jeep on jack stands waiting for parts is a Jeep that gets sold as a project.'],
      checks: [confirm('ordered', 'Mount kit, radiator and harness work ordered')] },

    // ---------------- B ----------------
    { id: 'b1', phase: 'B', title: 'Engine onto the stand, oil drained', requires: ['a2'],
      detail: 'Bolt the stand head to the bellhousing bolt holes with bolts long enough to engage fully. Drain the oil and look at what comes out.',
      tips: ['Glitter in the oil means bearing material. Stop and reassess before spending more.'],
      fasteners: [F('drain', 'Oil drain plug', 1, 'M12 x 1.75', T(18, 'lb-ft'), ANY_ROW, 'high')],
      checks: [phys('oil', 'Drained oil checked for metal and coolant', { 'flag.oilseen': true })] },
    { id: 'b2', phase: 'B', title: 'Exhaust manifolds off', requires: ['b1'],
      detail: 'Soak the bolts with penetrating oil, ideally the day before. Remove both manifolds and check for bolts that have already snapped.',
      tips: ['The rear bolts on these heads break. A snapped bolt takes twenty minutes to drill out on the stand and a whole weekend in the Jeep.', 'Six-point sockets only on rusty fasteners.'],
      checks: [phys('broken', 'No broken or damaged manifold bolts left in the heads', { 'wasOff.e-exh-l': true, 'wasOff.e-exh-r': true, 'dmg.b10/exh-l': 0, 'dmg.b10/exh-r': 0 })] },
    { id: 'b3', phase: 'B', title: 'Intake manifold off', requires: ['b1'],
      detail: 'Release fuel line and connectors, undo the ten bolts and lift the manifold. Cover the open ports straight away.',
      tips: ['Blow the dirt out of the valley before lifting the manifold. Whatever is sitting on top goes down the ports.'],
      checks: [phys('covered', 'Intake ports taped over', { 'flag.tapedOnce': true })] },
    { id: 'b4', phase: 'B', title: 'Knock sensors, valley cover and oil pressure sensor', requires: ['b3'],
      detail: 'With the intake off, the sensors under it are in plain sight. Replace the weak ones now and reseal the valley cover.',
      tips: ['Seal the knock sensor plugs well. Water pooling in those wells is what kills them.'],
      fasteners: [
        F('valley', 'Valley cover bolts', 10, 'M8 x 1.25', T(18, 'lb-ft'), { layout: 'rows', rows: 2, order: 'center-out' }, 'medium'),
        F('knock', 'Knock sensors', 2, 'M8 stud', T(15, 'lb-ft'), ANY_ROW, 'medium', 'Too tight changes what the sensor hears.'),
        F('oilpsi', 'Oil pressure sensor', 1, 'M16 x 1.5', T(15, 'lb-ft'), ANY_ROW, 'low')
      ] },
    { id: 'b5', phase: 'B', title: 'Intake manifold back on', requires: ['b4'], parts: ['intake-gaskets'],
      detail: 'New gaskets, then two passes over the ten bolts working from the middle outward.',
      tips: ['It is a plastic manifold on small bolts. The torque is in inch-pounds; a foot-pound wrench will crack it.'],
      fasteners: [F('intake', 'Intake manifold bolts', 10, 'M6 x 1.0', S([44, 89], 'in-lb'), { layout: 'rows', rows: 2, order: 'center-out' }, 'medium',
        'Values are from memory and the factory sequence is specific. Confirm the exact order in the manual.')] },
    { id: 'b6', phase: 'B', title: 'Rear main seal', requires: ['b1'],
      detail: 'Replace it while the back of the engine is bare. It installs dry, square to the crank.',
      tips: ['Never oil this seal. Use the plastic installer that comes with it and leave it on until the seal is home.'],
      checks: [phys('square', 'New rear main seal fitted', { 'flag.seal': { in: ['dry', 'oiled'] } })] },
    { id: 'b7', phase: 'B', title: 'Oil pan checked or swapped', requires: ['b6'],
      detail: 'If mock-up shows the truck pan will not clear the axle, change the pan, pickup tube and windage tray now. If the truck pan stays, reseal it.',
      tips: ['A pickup tube sitting too close to or too far from the pan floor starves the engine. Check the gap with a ball of clay.'],
      fasteners: [
        F('pan', 'Oil pan bolts', 10, 'M8 x 1.25', T(18, 'lb-ft'), { layout: 'rows', rows: 2, order: 'center-out' }, 'low', 'Bolt count varies by pan. Count yours.'),
        F('pan-rear', 'Oil pan to rear cover bolts', 2, 'M6 x 1.0', T(106, 'in-lb'), ANY_ROW, 'low')
      ] },
    { id: 'b8', phase: 'B', title: 'Water pump and thermostat', requires: ['b1'],
      detail: 'Fit the pump with new gaskets in two passes. Fit the thermostat now too.',
      fasteners: [F('pump', 'Water pump bolts', 6, 'M8 x 1.25', S([11, 22], 'lb-ft'), { layout: 'rows', rows: 2, order: 'any' }, 'medium')] },
    { id: 'b9', phase: 'B', title: 'Spark plugs', requires: ['b1'],
      detail: 'Gap and fit eight new plugs into a cold engine.',
      tips: ['Start every plug by hand with a length of hose on the tip. Aluminum threads do not forgive a cross-threaded plug.'],
      fasteners: [F('plugs', 'Spark plugs', 8, 'M14 x 1.25, taper seat', T(11, 'lb-ft'), { layout: 'rows', rows: 2, order: 'any' }, 'medium')] },
    { id: 'b10', phase: 'B', title: 'Exhaust manifolds back on', requires: ['b2', 'b9'], parts: ['exh-gaskets', 'threadlocker'],
      detail: 'New gaskets and new bolts, two passes per side working from the middle outward.',
      fasteners: [
        F('exh-l', 'Driver-side manifold bolts', 6, 'M8 x 1.25', S([11, 18], 'lb-ft'), { layout: 'rows', rows: 1, order: 'center-out' }, 'medium'),
        F('exh-r', 'Passenger-side manifold bolts', 6, 'M8 x 1.25', S([11, 18], 'lb-ft'), { layout: 'rows', rows: 1, order: 'center-out' }, 'medium')
      ] },
    { id: 'b11', phase: 'B', title: 'Flexplate', when: AUTO, requires: ['b6'], parts: ['threadlocker'],
      detail: 'Fit the flexplate the right way round and tighten in three passes in a star pattern.',
      tips: ['Check the flexplate for cracks around the bolt circle. Replace it if there are any.'],
      fasteners: [F('flex', 'Flexplate bolts', 6, 'M11 x 1.5', S([15, 37, 74], 'lb-ft'), CIRCLE_STAR, 'medium')] },
    { id: 'b11m', phase: 'B', title: 'Flywheel and clutch', when: MANUAL, requires: ['b6'], parts: ['threadlocker'],
      detail: 'Fit the pilot bearing, then the flywheel in three passes in a star pattern, then the clutch using an alignment tool. Follow the adapter kit\'s sheet for the clutch bolts.',
      tips: ['Keep greasy fingers off the friction faces. Wipe the flywheel with brake cleaner before the disc goes on.'],
      fasteners: [
        F('fly', 'Flywheel bolts', 6, 'M11 x 1.5', S([15, 37, 74], 'lb-ft'), CIRCLE_STAR, 'medium'),
        F('pp', 'Pressure plate bolts', 6, 'per kit', null, CIRCLE_STAR, 'low', 'Use the clutch maker\'s figure.')
      ] },
    { id: 'b12', phase: 'B', title: 'Mount plates onto the block', requires: ['b1'],
      detail: 'Bolt the kit\'s plates to the mount bosses on each side of the block.',
      fasteners: [F('plates', 'Mount plate to block bolts', 8, 'M10 x 1.5', T(37, 'lb-ft'), { layout: 'rows', rows: 2, order: 'any' }, 'medium', 'Some kits use three per side.')] },

    // ---------------- C ----------------
    { id: 'c1', phase: 'C', title: 'Make the Jeep safe to work on', requires: ['a3'],
      detail: 'Disconnect the battery, negative first. Raise the Jeep and set it on stands under the frame, on level concrete.',
      tips: ['Shove the Jeep hard once it is on the stands. If it is going to move, find out now.', 'Never get under anything held up only by a jack.'],
      checks: [phys('battery', 'Battery disconnected, negative cable first', { 'link.bat-neg': 'off', 'link.bat-pos': 'off' }), confirm('stands', 'On rated stands under the frame, shake-tested')] },
    { id: 'c2', phase: 'C', title: 'Have the air conditioning emptied', when: { 'vehicle.hasAC': true },
      detail: 'A shop with a recovery machine must remove the refrigerant before any line is opened. Venting it is illegal.',
      checks: [confirm('recovered', 'Refrigerant recovered by a shop')] },
    { id: 'c3', phase: 'C', title: 'Relieve fuel pressure and disconnect the line', requires: ['c1'],
      detail: 'Release the pressure at the test port on the rail with a rag around it, then separate the quick-connect fitting.',
      tips: ['Safety glasses on. Fuel under pressure finds eyes.', 'Keep an extinguisher within reach from this step on.'],
      checks: [phys('relieved', 'Pressure released before opening the line', { 'flag.fuelRelieved': true }), phys('apart', 'Fuel line disconnected at the rail', { 'link.fuel-old': 'off' }),
        phys('capped', 'Open fuel line capped', { 'flag.fuelCapped': true })] },
    { id: 'c4', phase: 'C', title: 'Drain coolant, remove radiator and fan', requires: ['c1'],
      detail: 'Drain into a pan, then remove hoses, shroud, fan and radiator.',
      tips: ['The fan and its clutch, the belt and the four shroud bolts come off before the radiator will lift out.', 'Coolant tastes sweet to pets and kills them. Catch all of it and wipe up spills.'],
      fasteners: [R('radbolts', 'Radiator mounting bolts', 6, 'M6')],
      checks: [phys('drained', 'Coolant caught and stored for disposal', { 'flag.drained': true }), phys('hoses', 'Both radiator hoses off', { 'link.hose-up-old': 'off', 'link.hose-low-old': 'off' }),
        phys('radout', 'Radiator and fan lifted out', { 'wasOff.s-rad': true })] },
    { id: 'c5', phase: 'C', title: 'Label and unplug the engine wiring', requires: ['c1'],
      detail: 'Tag both halves of every connector before separating it. Unplug the harness at the engine and leave the body side in place.',
      tips: ['Number tape on both halves, then a photo. "I will remember" lasts about a week.'],
      checks: [phys('unplugged', 'Engine harness unplugged at all three connectors', { 'link.plug-a': 'off', 'link.plug-b': 'off', 'link.plug-c': 'off' })] },
    { id: 'c6', phase: 'C', title: 'Exhaust off', requires: ['c1'],
      detail: 'Soak the fasteners, then unbolt the exhaust from the manifold back.',
      tips: ['There is a seal ring between the manifold and the pipe. It is not reused.', 'Heat, not force. A stud that is glowing comes out; a stud that is cold snaps.'],
      fasteners: [R('exhflange', 'Exhaust flange nuts at the manifold', 2, '3/8-16', 'Rusted solid on most Jeeps.')],
      checks: [phys('exhoff', 'Exhaust dropped', { 'wasOff.s-exh': true })] },
    { id: 'c7', phase: 'C', title: 'Driveshafts out', requires: ['c1'],
      detail: 'Mark each shaft against its yoke so it can go back the same way, then remove both.',
      tips: ['Tape the bearing caps on as the shaft comes off. Drop one and the needles scatter.', 'The front shaft is strapped at the axle and bolted to a yoke at the transfer case. The rear is strapped at the axle and slides off the transfer case once the clamp on its dust boot is pried open.', 'Put both boxes in neutral first so the shafts can be turned to reach every bolt.'],
      fasteners: [R('rstraps', 'Rear driveshaft strap bolts', 4, '1/4-28'), R('fstraps', 'Front driveshaft strap bolts', 4, '1/4-28'), R('fflange', 'Front driveshaft bolts at the transfer case', 4, '5/16-24')],
      checks: [confirm('marked', 'Shafts and yokes match-marked'), phys('shaftsout', 'Both driveshafts out', { 'wasOff.s-rshaft': true, 'wasOff.s-fshaft': true })] },
    { id: 'c8', phase: 'C', title: 'Transfer case and transmission out', requires: ['c6', 'c7'],
      detail: 'Support the transmission, drop the skid plate, then remove the transfer case and the transmission.',
      tips: ['The skid plate bolts go into threaded inserts in the frame. Soak them, or they spin the insert and you are cutting the frame open.', 'Use a transmission jack or a helper. This is how fingers get broken.', 'Bag and label the bolts for each part as it comes off.', 'The crankshaft position sensor sits in the bellhousing. Take it out before the gearbox moves, or it gets broken.', 'The shift lever stays in the Jeep. Lower the gearbox about three inches, push its retainer down and turn it anticlockwise, and the lever lifts out of the tower.', 'Vent hose, shift linkage, wiring clips and the clutch housing brace rod all come off first. The slave cylinder comes out of the housing with its line still on.'],
      fasteners: [R('smount', 'Transmission mount nuts under the skid plate', 4, 'M8'), R('stcase', 'Transfer case mounting nuts', 6, 'M10'), R('sbell', 'Gearbox to engine bolts', 6, 'M10')],
      checks: [phys('skidoff', 'Skid plate unbolted and off', { 'wasOff.skid': true }), phys('boxout', 'Transfer case and gearbox out', { 'wasOff.s-tcase': true, 'wasOff.s-trans': true }), confirm('supported', 'Engine supported under the oil pan, on a block of wood, before the transmission mount came out'), confirm('cps', 'Crankshaft position sensor out of the bellhousing before the gearbox moved')] },
    { id: 'c9', phase: 'C', title: 'Engine out', requires: ['c2', 'c3', 'c4', 'c5', 'c8'],
      detail: 'Check one last time for anything still attached, then lift the engine with a hoist and load leveler.',
      tips: ['Each engine mount: undo the nut on the long through-bolt first but leave the bolt in, then the bolts and nuts holding the rubber, then pull the through-bolt.', 'Easy to miss: the starter wires, the ground on the dipstick tube stud, the body ground, the heater hoses and the throttle cables.', 'Walk round it twice looking for a forgotten ground strap or hose. The hoist will find it otherwise.'],
      fasteners: [R('smounts', 'Engine mount through-bolts', 2, '1/2-13')],
      checks: [phys('free', 'Nothing still connects the engine to the Jeep', { 'link.gnd-old': 'off' }), phys('engout', 'Engine lifted out', { 'wasOff.s-engine': true })] },
    { id: 'c10', phase: 'C', title: 'Clean and inspect the bay', requires: ['c9'],
      detail: 'Degrease, then check the frame for rust and cracks where the new mounts will go. Remove the old frame brackets if the kit calls for it.',
      tips: ['It will never be this easy to reach again. Fix brake lines, rust and loose wiring now.'],
      fasteners: [R('sbrackets', 'Old frame bracket bolts', 4, 'M10')],
      checks: [phys('bracketsoff', 'Old mount brackets off the frame', { 'wasOff.s-mounts': true }), confirm('frame', 'Frame sound where the mounts will sit')] },

    // ---------------- D ----------------
    { id: 'd1', phase: 'D', title: 'Mock-up: set engine position', requires: ['c10', 'b12', 'b7', 'b10'],
      detail: 'Hang the engine and transmission in place on the hoist with the mounts loose. Move it until every clearance works, then tack the frame brackets.',
      tips: ['Tack, do not weld. Then check everything again with the suspension fully compressed and the steering turned lock to lock.', 'A finger\'s width at rest is not clearance. Engines rock on their mounts.'],
      checks: [phys('tacked', 'Engine position set in the Mock-up view and the brackets tacked', { 'mock.tacked': true })] },
    { id: 'd2', phase: 'D', title: 'Finish the frame mounts', requires: ['d1'],
      detail: 'Pull the engine back out, then fully weld or bolt the frame brackets and paint the bare metal.',
      tips: ['If you are not a confident welder, pay one. These welds hold the engine in.'],
      fasteners: [F('frame', 'Frame bracket bolts (bolt-on kits only)', 4, 'per kit', null, ANY_ROW, 'low', 'Use the kit maker\'s figure. Skip if welded.')],
      checks: [confirm('welds', 'Brackets fully welded or bolted, and painted')] },

    // ---------------- E ----------------
    { id: 'e1', phase: 'E', title: 'Seat the torque converter and join the transmission', when: AUTO, requires: ['b11', 'd2'],
      detail: 'Push the converter onto the transmission, turning it until it drops into place three times. Bring the transmission up to the engine; it must close up by hand. Then pull the converter forward to the flexplate and bolt it.',
      tips: ['If the bellhousing will not sit flush by hand, stop. Pulling it in with the bolts breaks the transmission pump.', 'Before bolting the converter, check it spins freely and has a small gap to close.'],
      fasteners: [
        F('bell', 'Transmission to engine bolts', 6, 'M10 x 1.5', T(37, 'lb-ft'), { layout: 'circle', order: 'star' }, 'medium', 'Count the holes on yours.'),
        F('conv', 'Torque converter bolts', 3, 'M10 x 1.5', T(47, 'lb-ft'), ANY_ROW, 'low', 'Turn the engine by hand to reach each one.')
      ],
      checks: [
        confirm('flush', 'Bellhousing closed up flush by hand, no force'),
        measure('gap', 'Gap between converter and flexplate before pulling it forward', 'in', 0.06, 0.25, 'low')
      ] },
    { id: 'e1m', phase: 'E', title: 'Adapter bellhousing and gearbox on', when: MANUAL, requires: ['b11m', 'd2'],
      detail: 'Fit the adapter bellhousing, then slide the gearbox in. It must go home by hand.',
      tips: ['Never draw a gearbox in with its bolts. If it stops short, the disc is off center or the pilot bearing is wrong.'],
      fasteners: [F('bellm', 'Bellhousing to engine bolts', 6, 'M10 x 1.5', T(37, 'lb-ft'), { layout: 'circle', order: 'star' }, 'medium')],
      checks: [confirm('home', 'Gearbox seated by hand')] },
    { id: 'e2', phase: 'E', title: 'Engine and transmission into the Jeep', requires: ['e1', 'e1m', 'b5', 'b8'],
      detail: 'Lower the assembly onto the mounts. Start every mount bolt before tightening any of them.',
      tips: ['Leave everything finger-tight until the transmission mount is in too, then tighten the lot. It lets the drivetrain settle where it wants to sit.'],
      fasteners: [F('mounts', 'Engine mount through-bolts', 2, 'per kit', null, ANY_ROW, 'low', 'Use the kit maker\'s figure.')] },
    { id: 'e3', phase: 'E', title: 'Transfer case: new input gear, then install', when: AUTO, requires: ['e2'],
      detail: 'Split the transfer case, swap the input gear for the one matching the transmission, reseal it, then fit it with the adapter at the right rotation.',
      tips: ['Replace both output seals while the case is on the bench.', 'The input gear comes out of the front: bearing retainer off, then the big retaining ring, and the gear lifts out together with the low range gear. A snap ring inside joins the two.', 'The retainer is sealed, not gasketed. Pry only in the slots at its ends, and fit a new seal in it before it goes back.', 'Check the pilot bearing inside the input gear while it is out.'],
      fasteners: [F('tcase', 'Transfer case mounting nuts', 6, 'M10', T(26, 'lb-ft'), CIRCLE_STAR, 'low')] },
    { id: 'e3m', phase: 'E', title: 'Transfer case back on', when: MANUAL, requires: ['e2'],
      detail: 'Refit the transfer case to the gearbox.',
      fasteners: [F('tcasem', 'Transfer case mounting nuts', 6, 'M10', T(26, 'lb-ft'), CIRCLE_STAR, 'low')] },
    { id: 'e4', phase: 'E', title: 'Transmission mount and skid plate', requires: ['e3', 'e3m'],
      detail: 'Fit the transmission mount to the modified crossmember or skid plate, then tighten all drivetrain mounts.',
      fasteners: [F('skid', 'Skid plate to frame bolts', 6, 'factory', null, { layout: 'rows', rows: 2, order: 'any' }, 'low', 'Look this one up.')] },
    { id: 'e5', phase: 'E', title: 'Measure for and fit the driveshafts', requires: ['e4'],
      detail: 'With the Jeep on its wheels at ride height, measure flange to flange for each shaft and have them built. Fit them with new straps or bolts.',
      tips: ['Measure on the ground, not on stands. The axle hangs lower in the air and the number will be wrong.', 'Check that the rear pinion points at the transfer case output when using a double-cardan shaft.'],
      fasteners: [F('straps', 'U-joint strap bolts', 8, '1/4-28', T(14, 'lb-ft'), { layout: 'rows', rows: 2, order: 'any' }, 'low')],
      checks: [confirm('ride', 'Measured at ride height with weight on the wheels')] },

    // ---------------- F ----------------
    // The systems. Every clamp, bracket and plug is drafted from general knowledge of this kind of swap: LOW confidence throughout.
    { id: 'f1', phase: 'F', title: 'Cooling system', requires: ['e2'],
      detail: 'Bolt the radiator in, then the fan and shroud onto it. Fit both hoses and clamp each end. Run the steam vent line to the radiator port and plug the fan in.',
      tips: ['A fan without a shroud only cools the circle it covers.', 'The steam line must run uphill all the way. A dip in it traps air.', 'Put each clamp behind the raised bead on the neck, not on top of it.'],
      fasteners: [
        F('nrad', 'Radiator mounting bolts', 4, 'M6 x 1.0', T(89, 'in-lb'), ANY_ROW, 'low'),
        F('fan', 'Electric fan and shroud bolts', 4, 'M6 x 1.0', T(53, 'in-lb'), { layout: 'circle', order: 'any' }, 'low', 'Into the plastic tanks or the core brackets: easy to strip.'),
        F('hclamps', 'Radiator hose clamps', 4, 'worm-drive clamp', T(35, 'in-lb'), ANY_ROW, 'low', 'Two per hose. Snug, then check again hot.')
      ],
      checks: [phys('hoses', 'Both radiator hoses on', { 'link.hose-up': 'on', 'link.hose-low': 'on' }), phys('steam', 'Steam vent line connected, not capped', { 'link.steam': 'on' }),
        phys('fanplug', 'Fan plugged into its relay harness', { 'link.fan-plug': 'on' }), confirm('clear', 'Hoses clear of belt, fan and exhaust')] },
    { id: 'f2', phase: 'F', title: 'Fuel system', requires: ['e2'],
      detail: 'Bolt the filter and regulator to the frame rail. Feed line from the tank in, return line back to the tank, pressure line forward to the rail, clipped to the frame all the way. Connect the purge valve to the canister.',
      tips: ['Keep fuel line away from the exhaust and anything that moves. Clip it every foot or so.', 'Push each quick-connect on until it clicks, then pull on it. If it comes off in your hand, it was not on.'],
      fasteners: [
        F('regbracket', 'Filter and regulator bracket bolts', 2, 'M6 x 1.0', T(89, 'in-lb'), ANY_ROW, 'low'),
        F('fuelclips', 'Fuel line clips along the frame rail', 4, 'M6 x 1.0', T(71, 'in-lb'), ANY_ROW, 'low')
      ],
      checks: [phys('feed', 'Feed and return lines on at the regulator', { 'link.fuel-feed': 'on', 'link.fuel-return': 'on' }),
        phys('fuel', 'Fuel line connected at the rail', { 'link.fuel-new': 'on' }), phys('purge', 'Purge line connected to the canister', { 'link.purge': 'on' })] },
    { id: 'f3', phase: 'F', title: 'Exhaust', requires: ['e4'],
      detail: 'Hang the system from the back forward, loosely. Bolt both down pipes to the manifolds, clamp the joint where the two sides meet, then tighten the hangers last. Thread in all four oxygen sensors and plug them in.',
      tips: ['Fit sensor bungs on the top half of the pipe. Sensors at the bottom collect water and die.', 'Start each oxygen sensor by hand. The threads are fine and the bung is soft.', 'Leave everything loose until the whole system hangs where it wants to. Then tighten from the engine back.'],
      fasteners: [
        F('manflange-l', 'Down pipe to manifold nuts, driver side', 3, 'M10 x 1.5', T(37, 'lb-ft'), ANY_ROW, 'low'),
        F('manflange-r', 'Down pipe to manifold nuts, passenger side', 3, 'M10 x 1.5', T(37, 'lb-ft'), ANY_ROW, 'low'),
        F('o2s', 'Oxygen sensors', 4, 'M18 x 1.5', T(31, 'lb-ft'), ANY_ROW, 'medium', 'Driver side before and after the converter, then passenger side.'),
        F('yclamp', 'Band clamp where the two sides join', 2, 'M10', T(40, 'lb-ft'), ANY_ROW, 'low'),
        F('hangers', 'Exhaust hanger bolts', 3, 'M8 x 1.25', T(18, 'lb-ft'), ANY_ROW, 'low')
      ],
      checks: [phys('sensors', 'Oxygen sensors plugged in before and after each converter', { 'link.o2-1': 'on', 'link.o2-2': 'on', 'link.o2-3': 'on', 'link.o2-4': 'on' })] },
    { id: 'f4', phase: 'F', title: 'Engine wiring', requires: ['e2'], parts: ['threadlocker'],
      detail: 'Bolt the computer and the fuse block to the firewall. Lay the harness over the engine and plug in every injector, both coil banks and each sensor. Connect the starter and alternator. Then the feeds: battery power, ignition, fuel pump and fan. Grounds go on bare metal.',
      tips: ['Most wiring faults on swaps are grounds. Engine to frame, engine to body, battery to both, on bare metal.', 'Solder or crimp properly and heat-shrink. Twisted wires and tape fail on the trail.', 'Work front to back along one bank, then the other. A plug you skip is a plug you go looking for later.'],
      fasteners: [
        F('pcmbracket', 'Computer bracket bolts', 3, 'M6 x 1.0', T(71, 'in-lb'), ANY_ROW, 'low'),
        F('fusebox', 'Fuse and relay block bolts', 2, 'M6 x 1.0', T(71, 'in-lb'), ANY_ROW, 'low')
      ],
      checks: [phys('plugged', 'Both harness plugs in at the computer', { 'link.pcm-main': 'on', 'link.pcm-red': 'on' }),
        phys('engine', 'Every injector, coil bank and sensor plugged in; starter and alternator connected', ENGINE_PLUGS),
        phys('feeds', 'Battery, ignition, fuel pump and fan feeds connected at the fuse block', { 'link.pwr-batt': 'on', 'link.pwr-ign': 'on', 'link.pump-trig': 'on', 'link.fan-trig': 'on' }),
        phys('grounds', 'Ground straps on bare metal: engine to frame and engine to body', { 'link.gnd-frame': 'on', 'link.gnd-body': 'on', 'flag.bareFrame': true, 'flag.bareBody': true }),
        confirm('fused', 'Every power feed fused')] },
    { id: 'f5', phase: 'F', title: 'Computer programmed', requires: ['f4'],
      detail: 'Anti-theft lock removed, tire size and axle ratio set, fan temperatures set. Emissions functions left on.',
      checks: [phys('tuned', 'Computer reprogrammed and back in the Jeep (Vehicle tab, click the computer)', { 'flag.tuned': true })] },
    { id: 'f6', phase: 'F', title: 'Throttle', requires: ['f4'],
      detail: 'Bolt the cable bracket to the intake, hook the cable onto the throttle body and set the slack. With an electronic pedal the bracket carries the pedal plug instead.',
      tips: ['Have a helper floor the pedal while you watch the throttle. It must open fully and snap shut every time.'],
      fasteners: [F('tbracket', 'Throttle cable bracket bolts', 2, 'M6 x 1.0', T(89, 'in-lb'), ANY_ROW, 'low')],
      checks: [phys('cable', 'Throttle cable hooked onto the throttle body', { 'link.tcable': 'on' }), confirm('wot', 'Throttle reaches full open and returns freely')] },
    { id: 'f7', phase: 'F', title: 'Gauges', requires: ['f4'],
      detail: 'Fit the senders the gauges need and run a wire from each.',
      checks: [phys('senders', 'Oil pressure and temperature sender wires on', { 'link.gauge-oil': 'on', 'link.gauge-temp': 'on' }),
        confirm('read', 'Oil pressure and temperature gauges confirmed reading')] },
    { id: 'f8', phase: 'F', title: 'Power steering', requires: ['e2'],
      detail: 'Fit the custom pressure hose from the pump to the steering box, and the return hose with a clamp at each end.',
      tips: ['Start both flare nuts by hand before tightening either. A crossed flare nut never seals.'],
      fasteners: [
        F('psfit', 'Pressure hose fittings', 2, 'flare nut', T(21, 'lb-ft'), ANY_ROW, 'low', 'One at the pump, one at the steering box.'),
        F('psclamp', 'Return hose clamps', 2, 'worm-drive clamp', T(35, 'in-lb'), ANY_ROW, 'low')
      ],
      checks: [confirm('pshose', 'Hoses clear of the exhaust and steering shaft')] },
    { id: 'f9', phase: 'F', title: 'Air intake', requires: ['f1'],
      detail: 'Fit the intake tube with the airflow sensor in a straight section, arrow pointing at the engine. Clamp every joint and plug the sensor in.',
      fasteners: [F('iclamps', 'Intake tube clamps', 3, 'worm-drive clamp', T(35, 'in-lb'), ANY_ROW, 'low')],
      checks: [phys('mafplug', 'Airflow sensor plugged in', { 'link.maf': 'on' }), confirm('maf', 'Airflow sensor facing the right way')] },
    { id: 'f10', phase: 'F', title: 'Air conditioning', when: { 'vehicle.hasAC': true }, requires: ['f1'],
      detail: 'Bolt the compressor to its bracket, fit the custom hoses to the back of it with new seals, plug in the clutch, then have a shop vacuum and charge the system.',
      fasteners: [
        F('acbolts', 'Compressor mounting bolts', 3, 'M10 x 1.5', T(37, 'lb-ft'), ANY_ROW, 'low'),
        F('aclines', 'Hose block bolts at the compressor', 2, 'M8 x 1.25', T(12, 'lb-ft'), ANY_ROW, 'low', 'New seals, a drop of the right oil on each.')
      ],
      checks: [phys('clutch', 'Compressor clutch plugged in', { 'link.ac-clutch': 'on' }), confirm('charged', 'System vacuumed and charged by a shop')] },
    { id: 'f11', phase: 'F', title: 'Shifter and cooler lines', when: AUTO, requires: ['e4'],
      detail: 'Mount the transmission cooler in front of the radiator and run both lines to the transmission. Fit the shifter and its cable, plug in the transmission and wire the neutral safety switch.',
      fasteners: [
        F('coolermount', 'Transmission cooler mounting bolts', 2, 'M6 x 1.0', T(89, 'in-lb'), ANY_ROW, 'low'),
        F('coolerfit', 'Cooler line fittings at the transmission', 2, 'flare nut', T(28, 'lb-ft'), ANY_ROW, 'low', 'Wrench size varies with the fittings. Check yours.')
      ],
      checks: [phys('cable', 'Shifter cable, transmission plug and neutral safety switch connected', { 'link.shift-cable': 'on', 'link.trans-plug': 'on', 'link.nss-plug': 'on' }),
        confirm('nss', 'Starter only cranks in Park and Neutral')] },
    { id: 'f11m', phase: 'F', title: 'Clutch hydraulics', when: MANUAL, requires: ['e4'],
      detail: 'Fit the slave cylinder over its studs on the bellhousing with the push rod seated in the release lever, run the nuts down, connect the line and bleed it.',
      fasteners: [F('slave', 'Slave cylinder nuts', 2, 'M8 x 1.25', T(17, 'lb-ft'), ANY_ROW, 'low')],
      checks: [phys('line', 'Clutch line connected at the slave cylinder', { 'link.clutch-line': 'on' }), confirm('bled', 'Clutch bled; pedal firm and releasing cleanly')] },

    // ---------------- G ----------------
    { id: 'g1', phase: 'G', title: 'Fill every fluid', requires: ['f1', 'f8', 'f11', 'f11m'], parts: ['oil'],
      detail: 'Engine oil, coolant, transmission fluid, power steering fluid and transfer case fluid.',
      tips: ['Put a note on the steering wheel for anything not yet filled. Engines have been started dry.'],
      checks: [confirm('oil', 'Engine oil on the dipstick'), confirm('rest', 'Coolant, transmission, steering and transfer case filled')] },
    { id: 'g2', phase: 'G', title: 'Checks before first start', requires: ['g1', 'f2', 'f3', 'f5', 'f6'],
      detail: 'Key on, engine off: listen for the pump, look for fuel leaks and measure pressure at the rail. Then crank with the fuel pump fuse out until oil pressure shows.',
      tips: ['Extinguisher beside you, not in the cupboard.'],
      checks: [
        phys('power', 'Battery reconnected, negative cable last', { 'link.bat-pos': 'on', 'link.bat-neg': 'on' }),
        measure('fuel', 'Fuel pressure, key on, engine off', 'psi', 55, 62, 'medium'),
        confirm('leaks', 'No fuel at any joint'),
        confirm('primed', 'Oil pressure built while cranking with fuel disabled')
      ] },
    { id: 'g3', phase: 'G', title: 'First start', requires: ['g2'],
      detail: 'Start it and watch oil pressure first. Run it to temperature, topping up coolant as air works out. Shut it off at the first sign of trouble.',
      tips: ['No oil pressure within a few seconds means shut it off. Do not wait and hope.', 'Park nose-up on a slope to help the air out of the cooling system.'],
      checks: [
        measure('oilpsi', 'Oil pressure, hot idle', 'psi', 6, 80, 'low'),
        measure('volts', 'Charging voltage at the battery, engine running', 'V', 13.5, 14.8, 'medium'),
        measure('temp', 'Coolant temperature once settled', 'F', 180, 220, 'low'),
        confirm('fan', 'Electric fan switches on by itself')
      ] },
    { id: 'g4', phase: 'G', title: 'Scan for fault codes', requires: ['g3'],
      detail: 'Plug in a scanner. Clear old codes, run it again and see what returns.',
      checks: [confirm('codes', 'No fault codes after a full warm-up')] },
    { id: 'g5', phase: 'G', title: 'Shakedown', requires: ['g4', 'e5', 'f7'],
      detail: 'Short drives close to home, building up. After the first heat cycles, recheck every fluid level and go back over the mount, driveshaft and exhaust fasteners.',
      tips: ['Slide cardboard under it overnight. Morning spots tell you what leaks and where.', 'Carry tools, fluids and a phone for the first hundred miles.'],
      checks: [phys('driven', 'Driven up to temperature at least once (Vehicle tab, Go driving)', { 'heat.cycles': { gte: 1 } }),
        phys('retorque', 'Mounts, skid plate, driveshaft and exhaust flange bolts gone back over with the torque wrench after the heat cycle', { 'heat.cycles': { gte: 1 }, 'heat.pending': 0 }),
        confirm('dry', 'No leaks after sitting overnight')] },
    { id: 'g6', phase: 'G', title: 'Inspection', when: { 'vehicle.emissions': { ne: 'none' } }, requires: ['g5'],
      detail: 'Drive until the readiness monitors complete, then take it for its emissions inspection or referee appointment.',
      checks: [confirm('passed', 'Passed')] },
    // Road repairs. Not part of the swap and not in the plan: a job opens when a drive bends something and you choose to fix it yourself.
    { id: 'x1', phase: 'X', title: 'Road repairs', detail: 'The damaged part comes off, the new one goes on, and every fastener goes back to its figure.',
      fasteners: [
        F('lugs', 'Wheel lug nuts', 5, '1/2-20', T(100, 'lb-ft'), CIRCLE_STAR, 'medium', 'The book allows 85 to 115 lb-ft. Star pattern, with the wheel on the ground.'),
        F('tienuts', 'Tie rod end nuts', 2, null, T(35, 'lb-ft'), ANY_ROW, 'medium', 'Castle nuts. A new cotter pin in each, every time.'),
        F('tieclamp', 'Tie rod clamp bolts', 2, null, T(20, 'lb-ft'), ANY_ROW, 'medium', 'Set the toe before these go tight.'),
        F('radfix', 'Radiator mounting bolts (repair)', 6, 'M6', T(72, 'in-lb'), ANY_ROW, 'medium', 'Inch-pounds. They go into clips and strip easily.'),
        F('pipeclamp', 'Exhaust clamp nuts', 2, null, T(35, 'lb-ft'), ANY_ROW, 'medium', 'Bring the two nuts up evenly.'),
        F('tankskid', 'Fuel tank skid plate nuts', 4, null, T(138, 'in-lb'), ANY_ROW, 'medium', 'Inch-pounds. Support the tank before the last one comes off. How many there are is not counted yet.'),
        F('tankstrap', 'Fuel tank strap nuts', 2, null, T(40, 'in-lb'), ANY_ROW, 'medium', 'Barely more than snug: 40 inch-pounds.'),
        F('bumper', 'Front bumper screws', 4, null, T(77, 'lb-ft'), ANY_ROW, 'low', 'Torx heads on the real thing. How many there are is not counted yet.'),
        F('ujstraps', 'Rear U-joint strap bolts at the axle yoke', 4, '1/4-28', T(170, 'in-lb'), ANY_ROW, 'medium', 'Inch-pounds. Small bolts into a yoke: they strip long before a foot-pound wrench clicks.'),
        F('axlecover', 'Rear differential cover bolts', 10, null, T(30, 'lb-ft'), CIRCLE_STAR, 'medium', 'The shaft is held in by a C-clip inside, so the cover comes off. New sealant, then refill the gear oil. How many bolts there are is not stated in the book.'),
        // upgrades bought at the parts counter and fitted here
        F('shockF', 'Front shock lower nuts', 4, null, T(250, 'in-lb'), ANY_ROW, 'medium', 'Two a side, in inch-pounds. Torque them with the weight on the springs.'),
        F('shockR', 'Rear shock lower nuts', 2, null, T(74, 'lb-ft'), ANY_ROW, 'medium', 'One a side. Finger tight until the Jeep is back on its wheels.'),
        F('lugs20', 'Lug nuts, all four wheels', 20, '1/2-20', T(100, 'lb-ft'), ANY_ROW, 'medium', 'Five a wheel. Star pattern on each, with the wheel on the ground.'),
        F('diffF', 'Front differential cover bolts', 10, null, T(30, 'lb-ft'), CIRCLE_STAR, 'medium', 'New sealant, then refill the gear oil. How many bolts there are is not stated in the book.'),
        F('diffR', 'Rear differential cover bolts', 10, null, T(30, 'lb-ft'), CIRCLE_STAR, 'medium', 'New sealant, then refill the gear oil. How many bolts there are is not stated in the book.'),
        F('engskid', 'Engine skid plate bolts', 4, null, T(40, 'lb-ft'), ANY_ROW, 'low', 'Not a factory part: the figure comes with the kit.'),
        F('snorkel', 'Snorkel bracket screws', 6, null, T(60, 'in-lb'), ANY_ROW, 'low', 'Not a factory part: the figure comes with the kit.')
      ], checks: [] }
  ];

  // Socket for each fastener, and which ones must be started by hand. Drafted from memory: LOW confidence, verify on the engine.
  var SOCKET = { drain: '13', valley: '10', knock: '22', oilpsi: '27', intake: '8', pan: '10', 'pan-rear': '10', pump: '10', plugs: 'plug',
    'exh-l': '13', 'exh-r': '13', flex: '15', fly: '15', pp: '13', plates: '15',
    bell: '15', bellm: '15', conv: '15', mounts: '18', frame: '18', tcase: '15', tcasem: '15', skid: '19', straps: '8',
    radbolts: '10', exhflange: '15', rstraps: '8', fstraps: '8', fflange: '13', smount: '13', stcase: '15', sbell: '15', smounts: '19', sbrackets: '15',
    nrad: '10', fan: '10', hclamps: '8', regbracket: '10', fuelclips: '10', 'manflange-l': '15', 'manflange-r': '15', o2s: '22', yclamp: '15', hangers: '13',
    ujstraps: '8', axlecover: '13', shockF: '13', shockR: '18', lugs20: '19', diffF: '13', diffR: '13', engskid: '15', snorkel: '10', lugs: '19', tienuts: '19', tieclamp: '15', radfix: '10', pipeclamp: '15', tankskid: '13', tankstrap: '13', bumper: '18',
    pcmbracket: '10', fusebox: '10', tbracket: '10', psfit: '18', psclamp: '8', iclamps: '8', acbolts: '15', aclines: '13', coolermount: '10', coolerfit: '18', slave: '13' };
  // Fasteners that need thread locker on the threads before they go in.
  var PREP = { flex: true, fly: true };
  var HAND_START = { plugs: true, knock: true, oilpsi: true, drain: true, o2s: true, psfit: true, coolerfit: true };
  // Things that must physically happen on the 3D engine before a step can be ticked off.
  var MUST_COME_OFF = { b2: [['e-exh-l', 'Driver-side manifold lifted off the engine'], ['e-exh-r', 'Passenger-side manifold lifted off the engine']],
    b3: [['e-intake', 'Intake manifold lifted off the engine']] };
  // Where each figure is most likely to be found. Anything not listed is in the donor truck's manual.
  var WHERE = { kit: ['engskid', 'snorkel', 'pp', 'plates', 'frame', 'mounts', 'bellm', 'nrad', 'fan', 'regbracket'], jeep: ['tcase', 'tcasem', 'skid', 'straps', 'slave', 'lugs', 'tienuts', 'tieclamp', 'radfix', 'pipeclamp', 'tankskid', 'tankstrap', 'bumper', 'shockF', 'shockR', 'lugs20', 'diffF', 'diffR', 'ujstraps', 'axlecover'],
    shop: ['hclamps', 'psclamp', 'iclamps', 'fuelclips', 'pcmbracket', 'fusebox', 'tbracket', 'hangers', 'yclamp', 'coolermount'] };
  steps.forEach(function (s) {
    (s.fasteners || []).forEach(function (f) {
      Object.keys(WHERE).forEach(function (w) { if (WHERE[w].indexOf(f.id) !== -1) f.where = w; });
      if (SOCKET[f.id]) f.socket = SOCKET[f.id];
      if (HAND_START[f.id]) f.handStart = true;
      if (PREP[f.id]) f.prep = true;
    });
    (MUST_COME_OFF[s.id] || []).forEach(function (m) {
      s.checks = s.checks || [];
      s.checks.unshift(phys('off-' + m[0], m[1], (function (c) { c['wasOff.' + m[0]] = true; return c; })({})));
    });
  });

  // What the game is already known to leave out or simplify. Nobody has checked the plan against a real procedure yet, so expect more.
  var knownGaps = [
    { step: null, text: 'Fastener counts are estimates. Count the real ones for every group.' },
    { step: 'b4', text: 'Valve covers, coil brackets and the front and rear engine covers are never opened or checked.' },
    { step: 'b8', text: 'Thermostat housing bolts, and the thermostat rating, are not in the game.' },
    { step: 'b9', text: 'Spark plug gap is not checked.' },
    { step: 'b12', text: 'The alternator, power steering pump and belt tensioner are treated as already on the engine. Their bolts and the belt routing are not in the game.' },
    { step: 'b11m', text: 'Pilot bearing and clutch alignment are one tick, not work.' },
    { step: 'e2', text: 'The starter and its bolts are not fitted as a job.' },
    { step: 'e3', text: 'Splitting the transfer case to change the input gear is one step. The case bolts, the gear and the seals are not modelled.' },
    { step: 'e4', text: 'The transmission mount and crossmember bolts are folded into the skid plate. Modifying the plate is not modelled.' },
    { step: 'e5', text: 'Fitting the slip-yoke eliminator is not a job in the game.' },
    { step: 'f4', text: 'Thinning the donor harness (which wires stay and which go) is not modelled. That needs the pinouts for both computer plugs.' },
    { step: 'g1', text: 'Fluid types and capacities are not in the game.' }
  ];
  var data = { phases: phases, steps: steps, knownGaps: knownGaps };
  root.SwapData = root.SwapData || {};
  Object.assign(root.SwapData, data);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
