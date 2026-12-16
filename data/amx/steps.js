/* The second car: a 1980 Spirit AMX with the 258 cu in (4.2L) inline six.
   The job: pull the tired six, reseal it on the stand from the head gasket down, and put it back.
   Drafted from general knowledge: every spec, size and count is UNVERIFIED until checked against the owner's service manual.
   Same layout as data/steps.js. A fastener that comes out and goes back in lives on the step that puts it back. */
(function (root) {
  function T(value, unit) { return { value: value, unit: unit }; }
  function S(stages, unit) { return { stages: stages, unit: unit }; }
  function F(id, name, qty, size, torque, pattern, confidence, note) {
    return { id: id, name: name, qty: qty, size: size, torque: torque, pattern: pattern || { layout: 'rows', rows: 1, order: 'any' },
      confidence: confidence, note: note || '', verified: false };
  }
  function confirm(id, label) { return { id: id, type: 'confirm', label: label }; }
  function phys(id, label, needs) { return { id: id, type: 'phys', label: label, needs: needs }; }
  function measure(id, label, unit, min, max, confidence) {
    return { id: id, type: 'measure', label: label, unit: unit, min: min, max: max, confidence: confidence, verified: false };
  }
  function when(f, w) { f.when = w; return f; }
  var AUTO = { 'build.transmission': 'tf904' }, MANUAL = { 'build.transmission': 'sr4' };
  var CIRCLE_STAR = { layout: 'circle', order: 'star' };
  var ANY_ROW = { layout: 'rows', rows: 1, order: 'any' };
  var CENTER_OUT = { layout: 'rows', rows: 1, order: 'center-out' };
  function all(ids, v) { var c = {}; ids.forEach(function (id) { c[id] = v; }); return c; }
  var WIRES = ['link.dist-plug', 'link.coil-wire', 'link.temp-wire', 'link.oil-wire', 'link.alt-plug', 'link.alt-b', 'link.starter-b', 'link.starter-s', 'link.gnd-eng'];
  var PIPES = ['link.fuel-in', 'link.throttle', 'link.vac-brake', 'link.vac-dist'];
  var HOSES = ['link.hose-up', 'link.hose-low', 'link.heater-in', 'link.heater-out'];

  var phases = [
    { id: 'A', title: 'Before you touch a wrench' },
    { id: 'C', title: 'Engine out of the car' },
    { id: 'B', title: 'The six on the stand' },
    { id: 'E', title: 'Engine back in' },
    { id: 'F', title: 'Systems' },
    { id: 'G', title: 'First start and validation' }
  ];

  var steps = [
    // ---------------- A ----------------
    { id: 'a1', phase: 'A', title: 'Document the car as it sits', parts: ['tags'],
      detail: 'Photograph the engine bay from every side, every vacuum line and wire, and the underside. Write down what works and what does not, so you can tell later which faults are new.',
      tips: ['A carbureted engine of this age is mostly vacuum hose. Photograph where every one of them goes before any comes off.'],
      checks: [confirm('photos', 'Engine bay, vacuum lines, wiring and underside photographed'), confirm('faults', 'Existing faults and leaks written down')] },
    { id: 'a2', phase: 'A', title: 'Find out what you have',
      detail: 'Warm it up, pull all six plugs, hold the throttle open and take a compression reading on every cylinder. Then find out where the oil on the outside is coming from.',
      tips: ['Low on two cylinders next to each other is a head gasket. Low on one that comes up with a squirt of oil is rings.', 'Clean the engine first. You cannot find a leak on an engine that is wet all over.'],
      checks: [measure('comp', 'Lowest cylinder on the compression test', 'psi', 120, 170, 'low'),
        confirm('even', 'No cylinder more than a quarter below the best one'), confirm('leaks', 'Every oil and coolant leak traced to where it starts')] },
    { id: 'a3', phase: 'A', title: 'Order the gasket set and seals', requires: ['a1', 'a2'], parts: ['gasket-set', 'rear-main', 'front-seal', 'plugs6', 'thermostat', 'oil-filter'],
      detail: 'A full engine gasket set, the rear main seal, the timing cover seal, plugs, a thermostat and a filter. Have them on the shelf before the engine comes out.',
      tips: ['A car on stands waiting for one gasket is a car that gets sold as a project.'],
      checks: [confirm('ordered', 'Gasket set, seals and tune-up parts ordered')] },

    // ---------------- C ----------------
    { id: 'c1', phase: 'C', title: 'Make the car safe to work on', requires: ['a3'],
      detail: 'Disconnect the battery, negative first. Mark the hinge positions and take the hood off. Raise the car and set it on stands, on level concrete.',
      tips: ['Scribe round the hood hinges before the bolts come out. It goes back where it was, first time.', 'Shove the car hard once it is on the stands. If it is going to move, find out now.', 'Never get under anything held up only by a jack.'],
      checks: [phys('battery', 'Battery disconnected, negative cable first', { 'link.bat-neg': 'off', 'link.bat-pos': 'off' }), confirm('stands', 'On rated stands, shake-tested'), confirm('hood', 'Hood off, hinge positions marked')] },
    { id: 'c2', phase: 'C', title: 'Have the air conditioning emptied', when: { 'vehicle.hasAC': true },
      detail: 'A shop with a recovery machine must remove the refrigerant before any line is opened. Venting it is illegal.',
      checks: [confirm('recovered', 'Refrigerant recovered by a shop')] },
    { id: 'c3', phase: 'C', title: 'Fuel line, throttle cable and vacuum lines', requires: ['c1'],
      detail: 'Tag every vacuum line. Take the fuel line off at the pump and cap it, unhook the throttle cable from the carburetor, and pull the brake booster and distributor vacuum hoses.',
      tips: ['A carbureted car has no pressure in the line worth worrying about, but there is still fuel in it. Rag under the fitting, and cap it.', 'Two wrenches on a fuel fitting: one holds, one turns. Otherwise the line twists with the nut.'],
      checks: [phys('apart', 'Fuel line, throttle cable and vacuum hoses off the engine', all(PIPES, 'off')), phys('capped', 'Open fuel line capped', { 'flag.fuelCapped': true })] },
    { id: 'c4', phase: 'C', title: 'Drain coolant, remove fan and radiator', requires: ['c1'],
      detail: 'Drain into a pan. Take off both radiator hoses and the two heater hoses, then the fan, then the radiator.',
      tips: ['The fan comes off first or the radiator core gets a fan blade through it on the way out.', 'Coolant tastes sweet to pets and kills them. Catch all of it and wipe up spills.'],
      checks: [phys('drained', 'Coolant caught and stored for disposal', { 'flag.drained': true }), phys('hoses', 'Radiator and heater hoses off', all(HOSES, 'off')),
        phys('radout', 'Fan and radiator lifted out', { 'wasOff.s-rad': true })] },
    { id: 'c5', phase: 'C', title: 'Label and unplug the engine wiring', requires: ['c1'],
      detail: 'Tag both halves of every connection before separating it: distributor, coil, the two gauge senders, alternator, starter and the ground strap.',
      tips: ['Number tape on both halves, then a photo. "I will remember" lasts about a week.'],
      checks: [phys('unplugged', 'Every wire between the engine and the car is off', all(WIRES, 'off'))] },
    { id: 'c6', phase: 'C', title: 'Exhaust pipe off the manifold', requires: ['c1'],
      detail: 'Soak the two nuts at the manifold outlet, undo them and let the pipe hang clear.',
      tips: ['Heat, not force. A stud that is glowing comes out; a stud that is cold snaps, and this one snaps in the manifold.', 'The seal ring between the manifold and the pipe is not reused.'],
      checks: [phys('exhoff', 'Exhaust pipe off the manifold', { 'wasOff.s-exh': true })] },
    { id: 'c7', phase: 'C', title: 'Driveshaft out', requires: ['c1'],
      detail: 'Mark the shaft against the axle yoke, undo the strap bolts, and slide the shaft out of the back of the transmission.',
      tips: ['Tape the bearing caps on as the shaft comes off. Drop one and the needles scatter.', 'Something has to plug the back of the transmission once the shaft is out, or the oil follows it.'],
      checks: [confirm('marked', 'Shaft and yoke match-marked'), phys('shaftout', 'Driveshaft out', { 'wasOff.s-rshaft': true })] },
    { id: 'c8', phase: 'C', title: 'Starter off, transmission supported', requires: ['c5'],
      detail: 'Unbolt the starter and lift it out. Put a jack with a block of wood under the transmission: once the engine leaves, nothing else holds its front end up.',
      tips: ['The starter is heavier than it looks and you are lying under it. One hand on it before the last bolt.'],
      checks: [phys('starter', 'Starter out', { 'wasOff.s-starter': true }), confirm('jack', 'Jack and a block of wood under the transmission')] },
    { id: 'c9', phase: 'C', title: 'Engine out', requires: ['c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'],
      detail: 'Undo the bolts joining the engine to the transmission and the two mount nuts. Check one last time for anything still attached, then lift with a hoist and load leveler: forward first to clear the transmission, then up.',
      tips: ['A six is long. Tilt it nose up as it comes, or the back of the head finds the firewall.', 'With an automatic, the converter stays on the transmission. Unbolt it from the flexplate and push it back before the engine moves.', 'Walk round it twice looking for a forgotten ground strap or hose. The hoist will find it otherwise.'],
      checks: [phys('engout', 'Engine lifted out', { 'wasOff.s-engine': true })] },
    { id: 'c10', phase: 'C', title: 'Clean and inspect the bay', requires: ['c9'],
      detail: 'Degrease the bay. Look at the two rubber engine mounts, the brake lines along the firewall and the wiring that has been hidden for forty years.',
      tips: ['It will never be this easy to reach again. Fix brake lines, rust and loose wiring now.', 'An engine mount whose rubber has parted from its metal is finished, even if it looks whole.'],
      checks: [confirm('mounts', 'Engine mount rubber sound, or new mounts fitted'), confirm('bay', 'Bay clean, nothing chafed or leaking')] },

    // ---------------- B ----------------
    { id: 'b1', phase: 'B', title: 'Engine onto the stand, oil drained', requires: ['c9'],
      detail: 'Bolt the stand head to the back of the block with bolts long enough to engage fully. Drain the oil and look at what comes out.',
      tips: ['Glitter in the oil means bearing material. That is no longer a reseal: stop and reassess before spending more.'],
      fasteners: [F('drain', 'Oil drain plug', 1, null, T(30, 'lb-ft'), ANY_ROW, 'low', 'New sealing washer every time.')],
      checks: [phys('oil', 'Drained oil checked for metal and coolant', { 'flag.oilseen': true })] },
    { id: 'b2', phase: 'B', title: 'Strip the outside of the engine', requires: ['b1'],
      detail: 'Carburetor, manifolds, water pump, thermostat housing, fuel pump and distributor come off. Mark where the distributor rotor points before the distributor moves.',
      tips: ['Intake and exhaust share a side and share fasteners on this engine. They come off as a pair.', 'Mark the rotor and the distributor body against the block. That mark is your ignition timing until a timing light says otherwise.', 'Stuff a rag in the carburetor hole and the fuel pump hole the moment they are open.'],
      checks: [phys('marked', 'Distributor position marked before it came out', { 'flag.distMarked': true }),
        phys('stripped', 'Manifolds, water pump, thermostat housing, fuel pump and distributor off', all(['wasOff.e-carb', 'wasOff.e-manifold', 'wasOff.e-pump', 'wasOff.e-tstat', 'wasOff.e-fpump', 'wasOff.e-dist'], true))] },
    { id: 'b3', phase: 'B', title: 'Top end apart', requires: ['b2'],
      detail: 'Valve cover off. Back the rocker bolts off a turn at a time, lift the rockers, and keep the pushrods in order. Then the head bolts, in reverse of the tightening order, and the head lifts off.',
      tips: ['Push the pushrods through a strip of cardboard numbered one to twelve. Each one has worn in to its own rocker and lifter.', 'The head is cast iron and about as heavy as a ten-year-old. Lift it straight up; do not pry between the faces.'],
      checks: [phys('rods', 'Pushrods and rockers kept in order', { 'flag.rodsKept': true }), phys('headoff', 'Valve cover, rockers and cylinder head off', all(['wasOff.e-vcover', 'wasOff.e-rockers', 'wasOff.e-head'], true))] },
    { id: 'b4', phase: 'B', title: 'Front and bottom apart', requires: ['b1'],
      detail: 'Pull the vibration damper with a proper puller, then the timing cover, then roll the engine over and take the oil pan off.',
      tips: ['A puller that grips the outer ring of the damper pulls the ring off its rubber. Use one that bolts to the hub.', 'The pan gasket is in four pieces on this engine. The two end seals are where they leak.'],
      checks: [phys('bottomoff', 'Damper, timing cover and oil pan off', all(['wasOff.e-damper', 'wasOff.e-tcover', 'wasOff.e-pan'], true))] },
    { id: 'b5', phase: 'B', title: 'Clean, look and measure', requires: ['b3', 'b4'],
      detail: 'Scrape every gasket face clean without gouging it. Lay a straightedge along and across the head and the block deck and try feeler gauges under it. Look at the timing chain and the bores while they are in the open.',
      tips: ['A razor blade on iron, a plastic scraper on aluminium. A gouge across a sealing face is a leak you built yourself.', 'Tape over the lifter bores and stuff rags in the cylinders before scraping. What falls in stays in.'],
      checks: [phys('clean', 'Gasket faces scraped clean', { 'flag.facesClean': true }), measure('flat', 'Worst gap under a straightedge on the head', 'in', 0, 0.006, 'low'),
        confirm('chain', 'Timing chain slack checked'), confirm('bores', 'Bores looked at: no scoring, cross-hatch still showing')] },
    { id: 'b6', phase: 'B', title: 'Rear main seal and oil pan', requires: ['b5'],
      detail: 'Fit the two halves of the rear main seal, torque the rear cap, then the four-piece pan gasket and the pan.',
      tips: ['The lip of the seal faces the oil, which means toward the front of the engine. Backwards, it pumps the oil out.', 'A dab of sealer where the end seals meet the side gaskets. Those four corners are the leak.', 'Pan screws are small and the pan is thin. Over-tightened, the rail dishes at every hole and never seals again.'],
      fasteners: [
        F('maincap', 'Rear main bearing cap bolts', 2, '1/2-13', T(80, 'lb-ft'), ANY_ROW, 'medium'),
        F('pan', 'Oil pan screws, 1/4 inch', 14, '1/4-20', T(7, 'lb-ft'), { layout: 'rows', rows: 2, order: 'center-out' }, 'low', 'How many there are is a guess. Count them.'),
        F('pan-ends', 'Oil pan screws, 5/16 inch, at the ends', 4, '5/16-18', T(11, 'lb-ft'), ANY_ROW, 'low')
      ],
      checks: [phys('seal', 'New rear main seal fitted', { 'flag.seal': { in: ['front', 'back'] } })] },
    { id: 'b7', phase: 'B', title: 'Timing cover, front seal and damper', requires: ['b5'],
      detail: 'Drive the new seal into the cover, fit the cover with its gasket, and let the damper centre the seal before the cover bolts go tight. Then the damper bolt.',
      tips: ['Leave the cover bolts loose, slide the damper on, then tighten the cover. The seal ends up centred on the hub instead of off to one side.', 'Oil the seal lip and the damper hub. A dry seal burns on the first start.'],
      fasteners: [
        F('tcover', 'Timing cover bolts', 8, '5/16-18', T(16, 'lb-ft'), ANY_ROW, 'low', 'There are two sizes on the real cover with different figures. Check both.'),
        F('damper', 'Vibration damper bolt', 1, '1/2-20', T(80, 'lb-ft'), ANY_ROW, 'medium', 'Oil the threads.')
      ] },
    { id: 'b8', phase: 'B', title: 'Cylinder head on', requires: ['b5'], parts: ['gasket-set'],
      detail: 'New head gasket, the right way up and the right way round. Lower the head onto it and run all fourteen bolts in by hand. Then two passes, working out from the middle.',
      tips: ['The gasket is marked for the top. If it covers a coolant hole in the block, it is on backwards.', 'Clean the bolt threads and the threads in the block. A bolt that drags on dirt clicks the wrench before it has clamped anything.', 'Middle first, then outward and across. You are flattening the head onto the block like smoothing a sticker.'],
      fasteners: [F('head', 'Cylinder head bolts', 14, '1/2-13', S([50, 85], 'lb-ft'), { layout: 'rows', rows: 2, order: 'center-out' }, 'medium',
        'One bolt on the real engine is treated differently from the other thirteen. Find out which, and why, before trusting this.')] },
    { id: 'b9', phase: 'B', title: 'Valve gear and valve cover', requires: ['b8'],
      detail: 'Each pushrod back in its own hole, each rocker pair back over its own valves. Bring the two bolts of each bridge down alternately, a turn at a time. Then the valve cover on a new gasket.',
      tips: ['The valve springs push back. Tighten one bolt of a bridge all the way and the bridge cracks.', 'Check every pushrod is seated in its lifter and its rocker before anything goes tight. One sitting on the edge bends.'],
      fasteners: [
        F('rockers', 'Rocker bridge bolts', 12, '5/16-18', T(19, 'lb-ft'), ANY_ROW, 'medium', 'Two per cylinder. Alternate between the pair, a turn at a time.'),
        F('vcover', 'Valve cover screws', 8, '1/4-20', T(50, 'in-lb'), ANY_ROW, 'low', 'Inch-pounds. How many there are is a guess.')
      ] },
    { id: 'b10', phase: 'B', title: 'Manifolds and carburetor', requires: ['b8'],
      detail: 'New manifold gasket, both manifolds hung on their studs together, then tightened from the middle outward. Then the carburetor on a new base gasket.',
      tips: ['The intake and exhaust manifolds must sit flat together on the head. Run every fastener in loose before any goes tight.', 'Carburetor nuts: a little at a time, cornerwise. The base is soft and it warps, and a warped base is a vacuum leak forever.'],
      fasteners: [
        F('manifold', 'Intake and exhaust manifold fasteners', 11, '3/8-16', T(23, 'lb-ft'), CENTER_OUT, 'medium', 'How many there are, and which are bolts and which are nuts on studs, is not counted yet.'),
        F('carb', 'Carburetor nuts', 4, '5/16-24', T(14, 'lb-ft'), CIRCLE_STAR, 'low')
      ] },
    { id: 'b11', phase: 'B', title: 'Pump, thermostat, fuel pump, distributor and plugs', requires: ['b8'], parts: ['thermostat', 'plugs6'],
      detail: 'Water pump and thermostat housing on new gaskets. Fuel pump with its arm on the right side of the cam lobe. Distributor back in on your marks. Gap the plugs and start each one by hand.',
      tips: ['The thermostat goes in with the spring toward the engine. Backwards, it never opens.', 'The distributor turns a little as its gear drops into mesh. Start the rotor a few degrees back from your mark so it finishes on it.', 'Never start a spark plug with a ratchet. If it is cross-threaded you want to feel it in your fingers, not find it later.'],
      fasteners: [
        F('pump', 'Water pump bolts', 4, '5/16-18', T(13, 'lb-ft'), ANY_ROW, 'low'),
        F('tstat', 'Thermostat housing bolts', 2, '5/16-18', T(13, 'lb-ft'), ANY_ROW, 'low'),
        F('fpump', 'Fuel pump bolts', 2, '5/16-18', T(16, 'lb-ft'), ANY_ROW, 'low'),
        F('dist', 'Distributor clamp bolt', 1, '5/16-18', T(13, 'lb-ft'), ANY_ROW, 'low'),
        F('plugs', 'Spark plugs', 6, '14 mm', T(28, 'lb-ft'), ANY_ROW, 'medium', 'Gap them first.')
      ],
      checks: [measure('gap', 'Spark plug gap', 'in', 0.033, 0.038, 'low')] },
    { id: 'b12', phase: 'B', title: 'Flexplate', when: AUTO, requires: ['b6'], parts: ['threadlocker'],
      detail: 'With the engine off the stand and hanging from the hoist, fit the flexplate.',
      tips: ['The bolt holes are not evenly spaced. It only fits one way round.'],
      fasteners: [F('flex', 'Flexplate bolts', 6, '7/16-20', T(105, 'lb-ft'), CIRCLE_STAR, 'medium')] },
    { id: 'b12m', phase: 'B', title: 'Flywheel and clutch', when: MANUAL, requires: ['b6'], parts: ['threadlocker'],
      detail: 'With the engine off the stand and hanging from the hoist: flywheel on in a star pattern, then the clutch disc and cover using an alignment tool.',
      tips: ['Keep greasy fingers off the friction faces. Wipe the flywheel with brake cleaner before the disc goes on.', 'The disc is marked for the flywheel side. Backwards, the hub hits the flywheel bolts.'],
      fasteners: [
        F('fly', 'Flywheel bolts', 6, '7/16-20', T(105, 'lb-ft'), CIRCLE_STAR, 'medium'),
        F('pp', 'Clutch cover bolts', 6, '5/16-18', T(23, 'lb-ft'), CIRCLE_STAR, 'low', 'A turn at a time, round and round, until the cover is down.')
      ],
      checks: [confirm('pilot', 'Pilot bushing checked, clutch disc centred with the alignment tool')] },

    // ---------------- E ----------------
    { id: 'e2', phase: 'E', title: 'Engine in', requires: ['c10', 'b6', 'b7', 'b9', 'b10', 'b11', 'b12', 'b12m'],
      detail: 'Lower the engine nose up, level it, and bring it back onto the transmission. It must close up by hand. Then the bellhousing bolts, then let it down onto the mounts.',
      tips: ['If there is a gap you cannot close by hand, something is not lined up. Pulling it shut with the bolts breaks whatever is in the gap.', 'With an automatic: the converter must be fully back in the transmission before the engine goes on, and must turn freely until its bolts go in.'],
      fasteners: [
        F('bell', 'Engine to transmission bolts', 6, '7/16-14', T(28, 'lb-ft'), CIRCLE_STAR, 'low', 'How many there are is a guess.'),
        F('mounts', 'Engine mount nuts', 2, '7/16-14', T(33, 'lb-ft'), ANY_ROW, 'low'),
        when(F('conv', 'Torque converter to flexplate bolts', 4, '5/16-24', T(22, 'lb-ft'), ANY_ROW, 'low', 'Turn the engine by hand to bring each one round.'), AUTO)
      ],
      checks: [phys('engin', 'Engine sitting on its mounts', { 'wasOff.s-engine': true, not: { 'off.s-engine': true } }), confirm('flush', 'Engine and transmission closed up by hand before any bolt was tightened')] },
    { id: 'e3', phase: 'E', title: 'Starter on', requires: ['e2'],
      detail: 'Starter back in, two bolts, then its two wires.',
      fasteners: [F('starter', 'Starter mounting bolts', 2, '3/8-16', T(18, 'lb-ft'), ANY_ROW, 'low')],
      checks: [phys('wired', 'Starter cables on', { 'link.starter-b': 'on', 'link.starter-s': 'on' })] },
    { id: 'e5', phase: 'E', title: 'Driveshaft in', requires: ['e2'],
      detail: 'Slide the yoke into the transmission, line up your marks at the axle and fit the straps.',
      tips: ['Seat the bearing caps fully between the tabs of the yoke before the straps go on. A cap sitting on a tab cracks the strap.'],
      fasteners: [F('straps', 'U-joint strap bolts at the axle yoke', 4, '1/4-28', T(14, 'lb-ft'), ANY_ROW, 'low', 'Small bolts into a yoke. They strip long before a big wrench clicks.')],
      checks: [confirm('marks', 'Shaft back on its match marks')] },

    // ---------------- F ----------------
    { id: 'f1', phase: 'F', title: 'Radiator, fan and hoses', requires: ['e2'],
      detail: 'Radiator in, then the fan, then all four hoses. Fill the system.',
      tips: ['Squeeze every hose. One that crunches or feels like a wet sock is finished.', 'Clamps go behind the bead on the pipe, not on top of it.'],
      fasteners: [
        F('radbolts', 'Radiator mounting screws', 4, '5/16-18', T(8, 'lb-ft'), ANY_ROW, 'low'),
        F('fan', 'Fan to water pump hub bolts', 4, '5/16-24', T(18, 'lb-ft'), CIRCLE_STAR, 'medium')
      ],
      checks: [phys('hoses', 'Radiator and heater hoses on', all(HOSES, 'on')), phys('filled', 'Cooling system filled', { 'flag.filled': true })] },
    { id: 'f2', phase: 'F', title: 'Fuel, throttle and vacuum', requires: ['e2'],
      detail: 'Fuel line back onto the pump, throttle cable onto the carburetor, every vacuum hose back on the port its tag says.',
      tips: ['One vacuum hose on the wrong port and it idles badly for ever. This is what the tags and photos were for.'],
      checks: [phys('on', 'Fuel line, throttle cable and vacuum hoses connected', all(PIPES, 'on')), confirm('wot', 'Throttle opens fully with the pedal on the floor and snaps shut when released')] },
    { id: 'f3', phase: 'F', title: 'Exhaust pipe on', requires: ['e2'],
      detail: 'New seal ring, pipe up to the manifold, and the two nuts brought up evenly.',
      fasteners: [F('exhflange', 'Exhaust pipe to manifold nuts', 2, '3/8-16', T(20, 'lb-ft'), ANY_ROW, 'low', 'Bring the two up evenly or the flange cocks and blows.')] },
    { id: 'f4', phase: 'F', title: 'Wiring and battery', requires: ['e3', 'f2'],
      detail: 'Every wire back on by its tag, ground strap onto clean metal, then the battery: positive first, negative last.',
      tips: ['The engine sits on rubber. That one ground strap is the only way home for every amp the starter draws.'],
      checks: [phys('wired', 'Every engine wire connected', all(WIRES, 'on')), phys('battery', 'Battery connected, positive first', { 'link.bat-pos': 'on', 'link.bat-neg': 'on' })] },

    // ---------------- G ----------------
    { id: 'g1', phase: 'G', title: 'Fluids', requires: ['f1', 'f3', 'f4', 'e5'], parts: ['oil-filter'],
      detail: 'New filter, engine oil to the mark, coolant topped up, and the transmission level checked.',
      tips: ['Fill the new oil filter before it goes on. The bearings get oil that much sooner.'],
      checks: [confirm('oil', 'Engine oil at the full mark, new filter on'), confirm('rest', 'Coolant and transmission oil checked')] },
    { id: 'g2', phase: 'G', title: 'First start', requires: ['g1'],
      detail: 'Crank it with the coil wire off until the oil light goes out. Then let it fire, hold a fast idle, and watch the oil pressure and for leaks.',
      tips: ['Oil pressure first, spark second. Ten seconds of cranking costs nothing; ten seconds of running dry costs the bearings.', 'Have someone else watch underneath while you watch the gauges.'],
      checks: [confirm('pressure', 'Oil pressure came up before it was allowed to fire'), confirm('leaks', 'No fuel, oil or coolant leaks at a fast idle')] },
    { id: 'g3', phase: 'G', title: 'Timing and idle', requires: ['g2'],
      detail: 'With the engine warm and the distributor vacuum hose off and plugged, set the timing with a light, then the idle speed.',
      tips: ['Your marks got it running. The timing light makes it right.', 'Plug the vacuum hose, not the distributor. An open hose is a vacuum leak and the idle will not hold still.'],
      checks: [measure('timing', 'Ignition timing at idle, vacuum hose off', 'deg', 6, 10, 'low'), measure('idle', 'Idle speed, warm', 'rpm', 600, 750, 'low')] },
    { id: 'g4', phase: 'G', title: 'Heat cycle and go back over it', requires: ['g3'],
      detail: 'Bring it fully up to temperature, let it go stone cold, then go back over the manifold fasteners, the valve cover and anything else that sits on a gasket.',
      tips: ['Gaskets crush on their first heat cycle. What was tight yesterday is not tight today.'],
      checks: [confirm('cold', 'Left to go completely cold'), confirm('again', 'Manifold, valve cover and pan fasteners gone over')] },
    { id: 'g5', phase: 'G', title: 'Road test', requires: ['g4'],
      detail: 'A short loop close to home, watching the gauges. Then look underneath again.',
      checks: [confirm('dry', 'Dry underneath after the drive')] },

    // Road repairs. Not part of the plan: a job opens when a drive bends something and you choose to fix it yourself.
    { id: 'x1', phase: 'X', title: 'Road repairs', detail: 'The damaged part comes off, the new one goes on, and every fastener goes back to its figure.',
      fasteners: [
        F('lugs', 'Wheel lug nuts', 5, '7/16-20', T(75, 'lb-ft'), CIRCLE_STAR, 'low', 'Star pattern, with the wheel on the ground.'),
        F('tienuts', 'Tie rod end nuts', 2, null, T(35, 'lb-ft'), ANY_ROW, 'low', 'Castle nuts. A new cotter pin in each, every time.'),
        F('tieclamp', 'Tie rod sleeve clamp bolts', 2, null, T(20, 'lb-ft'), ANY_ROW, 'low', 'Set the toe before these go tight.'),
        F('radfix', 'Radiator mounting screws (repair)', 4, '5/16-18', T(8, 'lb-ft'), ANY_ROW, 'low'),
        F('pipeclamp', 'Exhaust clamp nuts', 2, null, T(30, 'lb-ft'), ANY_ROW, 'low', 'Bring the two nuts up evenly.'),
        F('bumper', 'Front bumper bolts', 4, null, T(30, 'lb-ft'), ANY_ROW, 'low'),
        F('ujstraps', 'Rear U-joint strap bolts at the axle yoke', 4, '1/4-28', T(14, 'lb-ft'), ANY_ROW, 'low')
      ], checks: [] }
  ];

  // Socket for each fastener. Inch sizes: nothing on this car is metric except the spark plug thread. Drafted from memory: LOW confidence.
  var SOCKET = { drain: 's58', maincap: 's34', pan: 's716', 'pan-ends': 's12', tcover: 's12', damper: 's34', head: 's34', rockers: 's12', vcover: 's716',
    manifold: 's916', carb: 's12', pump: 's12', tstat: 's12', fpump: 's12', dist: 's12', plugs: 'plug', flex: 's58', fly: 's58', pp: 's12',
    bell: 's58', mounts: 's58', conv: 's12', starter: 's916', straps: 's716', radbolts: 's12', fan: 's12', exhflange: 's916',
    lugs: 's34', tienuts: 's34', tieclamp: 's916', radfix: 's12', pipeclamp: 's916', bumper: 's916', ujstraps: 's716' };
  var PREP = { flex: true, fly: true };
  var HAND_START = { plugs: true, drain: true };
  var WHERE = { shop: ['pipeclamp'] };
  steps.forEach(function (s) {
    (s.fasteners || []).forEach(function (f) {
      f.where = 'amx';
      Object.keys(WHERE).forEach(function (w) { if (WHERE[w].indexOf(f.id) !== -1) f.where = w; });
      if (SOCKET[f.id]) f.socket = SOCKET[f.id];
      if (HAND_START[f.id]) f.handStart = true;
      if (PREP[f.id]) f.prep = true;
    });
  });

  var knownGaps = [
    { step: null, text: 'Nothing about this car has been checked against its manual yet. Fastener counts, sizes and figures are all estimates.' },
    { step: 'c1', text: 'Hood hinge bolts are one tick, not work.' },
    { step: 'c9', text: 'The alternator, power steering pump, their brackets and belts are treated as staying on the engine. The power steering hoses are not disconnected.' },
    { step: 'b3', text: 'Valves, springs and guides are not touched. A valve job is not in the game.' },
    { step: 'b5', text: 'The timing chain, pistons, rings and bearings are looked at, not measured or replaced.' },
    { step: 'b6', text: 'The oil pump and its pickup are not modelled. Neither are the other six main caps.' },
    { step: 'b7', text: 'Timing cover bolts are one group. The real cover uses two sizes with different figures.' },
    { step: 'b10', text: 'Manifold fasteners are one group. Carburetor linkage, choke and idle mixture are not modelled.' },
    { step: 'e2', text: 'The clutch linkage, the shifter and the transmission crossmember are not touched.' },
    { step: 'g1', text: 'Fluid types and capacities are not in the game.' }
  ];

  var data = { phases: phases, steps: steps, knownGaps: knownGaps };
  root.ShadetreeAmx = root.ShadetreeAmx || {};
  Object.assign(root.ShadetreeAmx, data);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
