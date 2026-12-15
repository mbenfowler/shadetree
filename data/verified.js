/* Figures that somebody has checked against a real source, and gaps they found while doing it.
   This file is the project's record. It is laid over the drafts in data/steps.js when the app loads:
   a finding with a readable figure and a source marks that item verified.

   Do not edit by hand. Enter findings in the app (Data check tab), copy them out, and run:
     node tools/ingest.js <file with the copied text>

   A finding:  { kind: 'fastener', key: '<step>/<fastener id>', text: '37 lb-ft', qty, size, socket, source, by, date }
               { kind: 'measure',  key: '<step>/<check id>', min, max, source, by, date }
               { kind: 'gap',      step: '<step>', text: 'what the manual has that the game does not', source, by, date } */
(function (root) {
  var E = root.Shadetree || (typeof require !== 'undefined' ? require('../js/engine.js') : null);
  // BEGIN FINDINGS
  var verified = [
    {"kind":"fastener","key":"e3/tcase","torque":"26 lb-ft","source":"1998 TJ service manual, p. 21-43 and 21-170 (35 N·m); spec chart p. 21-73 gives 22 to 30 lb-ft","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"e3m/tcasem","torque":"26 lb-ft","source":"1998 TJ service manual, p. 21-43 and 21-170 (35 N·m); spec chart p. 21-73 gives 22 to 30 lb-ft","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"e4/skid","torque":"55 lb-ft","source":"1998 TJ service manual, p. 13-5, 13-13 and 9-68 (74 to 75 N·m). The gearbox section, p. 21-43, says 31 lb-ft instead","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"e5/straps","torque":"14 lb-ft","source":"1998 TJ service manual, p. 3-8 (19 N·m), also p. 21-43 as 170 in-lb","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"f11m/slave","torque":"17 lb-ft","source":"1998 TJ service manual, p. 6-13 (23 N·m)","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"f11m","text":"The slave cylinder is held by nuts on studs, not bolts. The clutch master cylinder nuts (28 lb-ft) are not in the game.","source":"1998 TJ service manual, p. 6-12, 6-13","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e4","text":"Transmission mount cushion to skid plate: nuts at 21 lb-ft. Cushion to transmission bracket: nuts at 30 lb-ft. Bracket to automatic transmission: bolts at 40 lb-ft. None are in the game.","source":"1998 TJ service manual, p. 13-6, 9-67, 9-68","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e4","text":"The manual disagrees with itself on the skid plate bolts: 55 lb-ft in the frame and engine sections, 31 lb-ft in the gearbox section. The game uses 55.","source":"1998 TJ service manual, p. 13-5, 9-68, 21-43","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e5","text":"The front driveshaft bolts to the transfer case yoke with its own bolts at 20 lb-ft; only the axle ends use straps. The stock rear shaft is a slip yoke with a dust boot clamp that is crimped on. Yokes are marked before removal so they go back the same way round.","source":"1998 TJ service manual, p. 3-7, 3-8","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c7","text":"Mark both yokes of each shaft before undoing anything. The front shaft also has bolts at the transfer case end. The rear slides off the output shaft once its dust boot clamp is pried open.","source":"1998 TJ service manual, p. 3-7, 3-8","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c8","text":"Before the gearbox comes out: crankshaft position sensor removed (it breaks if left in), transfer case vent hose and shift linkage off, engine supported under the oil pan with a wood block, gearbox lowered about 3 in to release the shift lever retainer, clutch housing brace rod off, slave cylinder out of the housing.","source":"1998 TJ service manual, p. 21-41, 21-42","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c8","text":"Stock torques not in the game: clutch housing to engine 28 lb-ft, clutch housing to gearbox 27 lb-ft, rear crossmember to frame 31 lb-ft, gearbox to rear support 33 lb-ft.","source":"1998 TJ service manual, p. 21-42","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c4","text":"The radiator is held by six bolts, not four (72 in-lb going back). The fan shroud has four of its own. The viscous fan and the drive belt come off first.","source":"1998 TJ service manual, p. 7-26, 9-68","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c6","text":"The 4.0L has a seal ring between manifold and pipe, replaced whenever it is apart. Flange nuts go back at 23 lb-ft.","source":"1998 TJ service manual, p. 11-1, 11-4","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c9","text":"Each stock front mount: undo the through-bolt nut first, then the insulator bolts and nuts, then pull the through-bolt. Going back: bracket to block 46 lb-ft, insulator 38 lb-ft, through-bolt nut 51 lb-ft.","source":"1998 TJ service manual, p. 9-66","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c9","text":"Engine removal also disconnects, none of which the game has as items: starter solenoid wires, generator plugs, coil and distributor plugs, oil pressure sender, harness ground at the dipstick tube stud, body ground at the engine, heater hoses, crankcase vent hoses, throttle and cruise cables, six injector plugs and the sensors on the intake.","source":"1998 TJ service manual, p. 9-68","by":"","date":"2026-12-15"}
  ];
  // END FINDINGS
  root.SwapData = root.SwapData || {};
  root.SwapData.verified = verified;
  if (E && root.SwapData.steps) E.applyFindings(root.SwapData, verified);
  if (typeof module !== 'undefined' && module.exports) module.exports = { verified: verified };
})(typeof window !== 'undefined' ? window : globalThis);
