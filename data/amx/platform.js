/* 1980 Spirit AMX, 258 cu in (4.2L) inline six: platform facts, the default (assumed) project, compatibility notes, parts and wear items.
   Everything here was drafted from general knowledge and is UNVERIFIED until checked against the owner's service manual. */
(function (root) {
  var AUTO = { 'build.transmission': 'tf904' }, MANUAL = { 'build.transmission': 'sr4' };
  // The hood graphic: a bird rising out of flame, wings swept back to the hood corners. Our own drawing, built from flat strips.
  // Each strip: [forward, sideways, width, length, turn in degrees, colour, layer], in inches from the middle of the hood.
  function firebird() {
    var FIRE = '#d9601c', EMBER = '#a83710', GOLD = '#dc8614', out = [], rad = Math.PI / 180;
    [-1, 1].forEach(function (s) {
      // four long feathers a side, one behind the next and nearly parallel, so the wing reads as layers and not as a fan
      [[27, 40, GOLD, 3], [22, 45, FIRE, 3], [17, 50, FIRE, 3], [12, 55, EMBER, 2.8]].forEach(function (f, k) {
        var len = f[0], sweep = f[1], x0 = 7 - k * 4.8, z0 = s * 1.4;
        out.push([x0 - Math.sin(sweep * rad) * len / 2, z0 + s * Math.cos(sweep * rad) * len / 2, f[3], len, -s * sweep, f[2], k]);
      });
      out.push([-17, s * 3, 1.6, 9, s * 72, EMBER, 1]);                                                // tail flames, either side of the long one
    });
    out.push([-16, 0, 1.8, 14, 90, GOLD, 3], [-1, 0, 4.6, 18, 90, FIRE, 6], [10.5, 0, 3, 7, 90, GOLD, 7], [14.6, 0, 2.1, 2.1, 45, GOLD, 8]);   // tail, body, head, beak
    return out;
  }
  var data = {
    car: { id: 'amx', name: '1980 Spirit AMX', short: 'AMX', noun: 'car', lowRange: false, decal: firebird(),
      power: { hp: 110, grip: 3.4, mass: 1270, cyl: 6 },   // GAME FEEL, not a specification
      title: '1980 Spirit AMX, 258 six: out, resealed, back in',
      twoPlaces: 'Everything between the engine and the car is undone here. Once the six is out it goes on the stand, where it comes apart and goes back together on new gaskets.' },
    // a customer's car wears its own colours: which of this model's colours are paint (the hood bird goes with it), wheels and engine block
    tints: { paint: ['#17181b', '#24262b', '#d9601c', '#a83710', '#dc8614'], rim: ['#c9ccd1'], block: ['#3f6b8f'] },
    transmissions: {
      sr4: { name: 'Four-speed manual', type: 'manual', gears: [4.07, 2.39, 1.49, 1.00] },
      tf904: { name: 'Three-speed automatic', type: 'auto', gears: [2.45, 1.45, 1.00] }
    },
    transferCases: {},
    engines: {},
    labels: {
      emissions: { none: 'No emissions testing', testing: 'Emissions testing area', california: 'California' }
    },
    defaultProfile: {
      vehicle: {
        year: 1980, model: 'Spirit AMX', engine: '258 cu in (4.2L) inline six', transmission: 'sr4',
        axleRatio: 2.53, tireDiameter: 24, odometer: 96000, hasAC: false, emissions: 'none', mods: {}
      },
      donor: {},
      build: { transmission: 'sr4' }
    },
    // The Garage tab for this car: sections of [label, path, type, options].
    garage: {
      intro: 'Describe the car as it sits today. Everything else in the app is worked out from this page. These starting values are assumptions; change them to match the real car.',
      sections: [
        { title: 'The car', fields: [['Model year', 'vehicle.year'], ['Odometer (miles)', 'vehicle.odometer'], ['Transmission', 'build.transmission', 'select', 'transmissions'],
          ['Axle gear ratio', 'vehicle.axleRatio'], ['Tire diameter (inches)', 'vehicle.tireDiameter'],
          ['Emissions rules where it is registered', 'vehicle.emissions', 'select', 'emissions'], ['Has air conditioning', 'vehicle.hasAC', 'check']] }
      ]
    },
    // Inch sockets. mm is only there so the game can tell a loose fit from a wrong one.
    sockets: [
      { id: 's716', mm: 11.1, label: '7/16"' }, { id: 's12', mm: 12.7, label: '1/2"' }, { id: 's916', mm: 14.3, label: '9/16"' },
      { id: 's58', mm: 15.9, label: '5/8"' }, { id: 's1116', mm: 17.5, label: '11/16"' }, { id: 's34', mm: 19.05, label: '3/4"' },
      { id: 'plug', mm: 20.6, label: '13/16" plug' }
    ],
    // The engine on the stand is this car's own engine: it is only there between coming out and going back.
    benchWhen: { 'done.c9': true },
    benchEmpty: 'The stand is empty. The six is still in the car: it comes out at the end of "Engine out of the car".',
    // The same parts go back in, so damage to them does not leave with the old engine.
    sameParts: true,
    cfgParts: { engine: ['s-engine', 's-engine'], rad: ['s-rad', 's-rad'], exh: ['s-exh', 's-exh'], mounts: ['mounts', 'mounts'],
      rshaft: ['s-rshaft', 's-rshaft'], trans: ['s-trans', 's-trans'], tcase: ['s-trans', 's-trans'] },
    rules: [
      { id: 'why', system: 'Engine', severity: 'info', confidence: 'medium',
        title: 'This is a reseal, not a rebuild',
        detail: 'The engine comes out, every gasket and seal from the head gasket down is replaced, and it goes back. Pistons, rings, bearings and valves stay as they are. If the compression test or the drained oil says otherwise, stop: that is a different job.' },
      { id: 'inch', system: 'Tools', severity: 'info', confidence: 'high',
        title: 'Every fastener on this car is in inches',
        detail: 'Inch sockets only. A metric socket that nearly fits rounds the head. The one exception is the spark plug thread.' },
      { id: 'carb', system: 'Fuel', severity: 'info', confidence: 'medium',
        title: 'Carburetor and a mechanical fuel pump',
        detail: 'No fuel injection, no computer, and only a few pounds of fuel pressure. The pump is driven by the camshaft and bolts to the side of the block. Most running faults on a car like this are vacuum leaks.' },
      { id: 'emis', system: 'Legal', severity: 'required', confidence: 'medium',
        when: { 'vehicle.emissions': { ne: 'none' } },
        title: 'Every emissions part goes back on',
        detail: 'The air pump, the exhaust gas recirculation valve, the charcoal canister and every vacuum line that serves them. An inspector checks that they are present and connected.' },
      { id: 'ac', system: 'Air conditioning', severity: 'required', confidence: 'high',
        when: { 'vehicle.hasAC': true },
        title: 'Refrigerant is recovered before the engine moves',
        detail: 'The compressor is bolted to the engine. A shop recovers the refrigerant first, and recharges the system after.' },
      { id: 'auto-conv', system: 'Drivetrain', severity: 'required', confidence: 'medium', when: AUTO,
        title: 'The torque converter stays with the transmission',
        detail: 'Unbolt it from the flexplate and push it back before the engine comes away. Going back, it must be fully seated in the transmission and free to turn before a single bolt is tightened.' },
      { id: 'man-clutch', system: 'Drivetrain', severity: 'info', confidence: 'medium', when: MANUAL, adds: ['clutch-kit'],
        title: 'The clutch is in your hands anyway',
        detail: 'With the engine out, the clutch disc, cover, release bearing and pilot bushing are right there. Replacing them now is an hour. Later it is the transmission out.' },
      { id: 'gearing', system: 'Driveline', severity: 'info', confidence: 'medium',
        title: 'Tall gearing',
        detail: 'A highway axle ratio and no overdrive. It cruises at low revs and pulls away gently. Tire diameter and axle ratio on the Garage page set the figure shown on the Scorecard.' }
    ],
    parts: {
      tags: { name: 'Number tape and a marker', system: 'Shop', source: 'new' },
      'gasket-set': { name: 'Full engine gasket set', system: 'Engine', source: 'new' },
      'rear-main': { name: 'Rear main seal, two-piece', system: 'Engine', source: 'new' },
      'front-seal': { name: 'Timing cover seal', system: 'Engine', source: 'new' },
      plugs6: { name: 'Spark plugs', system: 'Engine', source: 'new', qty: 6 },
      thermostat: { name: 'Thermostat and gasket', system: 'Cooling', source: 'new' },
      'oil-filter': { name: 'Oil filter and engine oil', system: 'Engine', source: 'new' },
      threadlocker: { name: 'Thread locker', system: 'Shop', source: 'new' },
      'clutch-kit': { name: 'Clutch disc, cover, release bearing and pilot bushing', system: 'Drivetrain', source: 'new' }
    },
    consumables: [
      { id: 'head-gasket', name: 'Head gasket', on: 'vehicle', system: 'Engine', access: 'engine-out', note: 'Never reused. It crushes once.' },
      { id: 'rear-main', name: 'Rear main seal', on: 'vehicle', system: 'Engine', access: 'engine-out', note: 'Lip toward the front of the engine.' },
      { id: 'pan-gasket', name: 'Oil pan gasket, four pieces', on: 'vehicle', system: 'Engine', access: 'engine-out' },
      { id: 'front-seal', name: 'Timing cover seal', on: 'vehicle', system: 'Engine', access: 'hard', lifeMiles: 100000 },
      { id: 'timing-chain', name: 'Timing chain and sprockets', on: 'vehicle', system: 'Engine', access: 'hard', lifeMiles: 100000,
        note: 'The cover is off anyway. A slack chain makes the timing wander.' },
      { id: 'water-pump', name: 'Water pump', on: 'vehicle', system: 'Cooling', access: 'easy', lifeMiles: 90000 },
      { id: 'hoses', name: 'Radiator and heater hoses', on: 'vehicle', system: 'Cooling', access: 'easy', lifeMiles: 80000, qty: 4 },
      { id: 'belts', name: 'Drive belts', on: 'vehicle', system: 'Engine', access: 'easy', lifeMiles: 60000 },
      { id: 'mounts', name: 'Engine mounts', on: 'vehicle', system: 'Mounts', access: 'engine-out', note: 'Rubber of this age has usually let go of its metal.' },
      { id: 'vac-hoses', name: 'Vacuum hoses', on: 'vehicle', system: 'Engine', access: 'easy', knownWeak: true, note: 'Hard, cracked hose is the commonest running fault on a carbureted car.' },
      { id: 'cap-rotor', name: 'Distributor cap, rotor and plug wires', on: 'vehicle', system: 'Ignition', access: 'easy', lifeMiles: 50000 },
      { id: 'fuel-pump', name: 'Mechanical fuel pump', on: 'vehicle', system: 'Fuel', access: 'easy', lifeMiles: 100000 },
      { id: 'clutch-wear', name: 'Clutch disc, release bearing and pilot bushing', on: 'vehicle', system: 'Drivetrain', access: 'engine-out', when: MANUAL },
      { id: 'trans-front-seal', name: 'Transmission front pump seal', on: 'vehicle', system: 'Drivetrain', access: 'engine-out', when: AUTO },
      { id: 'ujoints', name: 'Driveshaft U-joints', on: 'vehicle', system: 'Driveline', access: 'easy', lifeMiles: 100000, qty: 2 }
    ]
  };
  root.ShadetreeAmx = root.ShadetreeAmx || {};
  Object.assign(root.ShadetreeAmx, data);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
