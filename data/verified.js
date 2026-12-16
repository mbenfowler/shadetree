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
    {"kind":"fastener","key":"e3/tcase","torque":"26 lb-ft","qty":6,"source":"1998 TJ service manual, p. 21-43 and 21-170 (35 N·m); six studs counted in Fig. 2, p. 21-170; spec chart p. 21-73 gives 22 to 30 lb-ft","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"e3m/tcasem","torque":"26 lb-ft","qty":6,"source":"1998 TJ service manual, p. 21-43 and 21-170 (35 N·m); six studs counted in Fig. 2, p. 21-170; spec chart p. 21-73 gives 22 to 30 lb-ft","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"e4/skid","torque":"55 lb-ft","qty":6,"source":"1998 TJ service manual, p. 13-5, 13-13 and 9-68 (74 to 75 N·m); six bolts in Fig. 6, p. 13-5, and six in the parts list, Fig. 013-110. The gearbox section, p. 21-43, says 31 lb-ft instead","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"e5/straps","torque":"14 lb-ft","qty":8,"source":"1998 TJ service manual, p. 3-8 (19 N·m); two straps and four bolts a joint in the parts list, Fig. 016-110","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"f11m/slave","torque":"17 lb-ft","source":"1998 TJ service manual, p. 6-13 (23 N·m)","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e4","text":"The manual disagrees with itself on the skid plate bolts: 55 lb-ft in the frame and engine sections, 31 lb-ft in the gearbox section. The game uses 55.","source":"1998 TJ service manual, p. 13-5, 9-68, 21-43","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e5","text":"The front driveshaft bolts to the transfer case yoke with its own bolts at 20 lb-ft; only the axle ends use straps. The stock rear shaft is a slip yoke with a dust boot clamp that is crimped on. Yokes are marked before removal so they go back the same way round.","source":"1998 TJ service manual, p. 3-7, 3-8","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c8","text":"Stock torques not in the game: clutch housing to engine 28 lb-ft, clutch housing to gearbox 27 lb-ft, rear crossmember to frame 31 lb-ft, gearbox to rear support 33 lb-ft.","source":"1998 TJ service manual, p. 21-42","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c9","text":"Engine removal also disconnects, none of which the game has as items: starter solenoid wires, generator plugs, coil and distributor plugs, oil pressure sender, harness ground at the dipstick tube stud, body ground at the engine, heater hoses, crankcase vent hoses, throttle and cruise cables, six injector plugs and the sensors on the intake.","source":"1998 TJ service manual, p. 9-68","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e4","text":"Stock transmission mount: four M8 lock nuts to the skid plate (21 lb-ft) and four M10 nuts to the transmission bracket (30 lb-ft). The game now has the four under the plate as something to undo; fitting a mount for the new transmission is still not a job.","source":"1997-1999 TJ parts list, Fig. 009-140; 1998 TJ service manual, p. 13-6, 9-68","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c9","text":"Stock front mounts, both sides together: two through-bolts with M12 x 1.75 lock nuts, six 3/8-16 screws holding the brackets to the block, and one M10 bolt and one M10 nut a side holding each rubber to the frame. The game only has the two through-bolts.","source":"1997-1999 TJ parts list, Fig. 009-130","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c4","text":"The parts list shows five 1/4-20 clip nuts for the radiator where the manual says six bolts, and the game calls them M6. Count and measure on the Jeep. The stock thermostat is 195 F.","source":"1997-1999 TJ parts list, Fig. 007-110; 1998 TJ service manual, p. 7-26","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c8","text":"The game has six gearbox-to-engine bolts. The parts list shows, for the 4.0L, two M12 x 1.75 x 50 bolts, two M12 lock nuts and three M8 bolts at the clutch housing, and nine M10 x 1.25 bolts holding the housing to the gearbox. Not settled: count on the Jeep.","source":"1997-1999 TJ parts list, Fig. 006-210","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"c6","text":"Confirmed: two nuts on two 3/8-16 studs at the manifold. Further back there are two rubber insulators and four 5/16-18 hanger screws that the game does not have.","source":"1997-1999 TJ parts list, Fig. 011-110","by":"","date":"2026-12-15"},
    {"kind":"gap","step":"e3","text":"Changing the input gear is still one tick. Real figures for when it becomes a job: front bearing retainer bolts 16 lb-ft, case half bolts 20 to 25 lb-ft, rear retainer and extension housing bolts 26 to 34 lb-ft, front yoke nut 90 to 130 lb-ft, range lever nut 20 to 25 lb-ft.","source":"1998 TJ service manual, p. 21-177, 21-183, 21-192","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/lugs","torque":"100 lb-ft","size":"1/2-20","source":"1998 TJ service manual, p. 22-10 (115 to 156 N·m, 85 to 115 lb-ft); 100 is the middle of the range","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/tienuts","torque":"35 lb-ft","source":"1998 TJ service manual, p. 19-33 (tie rod ball stud nut, 47 N·m)","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/tieclamp","torque":"20 lb-ft","source":"1998 TJ service manual, p. 19-33 (tie rod clamp, 27 N·m)","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/radfix","torque":"72 in-lb","source":"1998 TJ service manual, p. 7-26 (six mounting bolts, 8 N·m)","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/pipeclamp","torque":"35 lb-ft","source":"1998 TJ service manual, p. 11-9 (clamp nut, 48 N·m)","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/tankskid","torque":"138 in-lb","source":"1998 TJ service manual, p. 13-6 (skid plate to crossmember nuts, 16 N·m); the number of nuts is not stated","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/tankstrap","torque":"40 in-lb","source":"1998 TJ service manual, p. 13-6 (fuel tank strap nuts, 5 N·m)","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/bumper","torque":"77 lb-ft","source":"1998 TJ service manual, p. 13-13 (front bumper screw, 104 N·m); the number of screws is not stated","by":"","date":"2026-12-15"},
    {"kind":"fastener","key":"x1/shockF","torque":"250 in-lb","source":"1998 TJ service manual, p. 2-6 and p. 2-10 (front shock lower nuts, 28 N·m)","by":"","date":"2026-12-16"},
    {"kind":"fastener","key":"x1/shockR","torque":"74 lb-ft","source":"1998 TJ service manual, p. 2-13 (rear shock lower nut, 100 N·m)","by":"","date":"2026-12-16"},
    {"kind":"fastener","key":"x1/lugs20","torque":"100 lb-ft","size":"1/2-20","source":"1998 TJ service manual, p. 22-10 (115 to 156 N·m, 85 to 115 lb-ft); 100 is the middle of the range","by":"","date":"2026-12-16"},
    {"kind":"fastener","key":"x1/diffF","torque":"30 lb-ft","source":"1998 TJ service manual, p. 3-37 (cover bolts, 41 N·m); the number of bolts is not stated","by":"","date":"2026-12-16"},
    {"kind":"fastener","key":"x1/diffR","torque":"30 lb-ft","source":"1998 TJ service manual, rear axle section (cover bolts, 41 N·m); the number of bolts is not stated","by":"","date":"2026-12-16"},
    {"kind":"fastener","key":"x1/ujstraps","torque":"170 in-lb","source":"1998 TJ service manual, p. 21-43 (propeller shaft U-joint clamp bolts, 19 N·m)","by":"","date":"2026-12-16"},
    {"kind":"fastener","key":"x1/axlecover","torque":"30 lb-ft","source":"1998 TJ service manual, p. 3-37 (differential cover bolts, 41 N·m); the number of bolts is not stated","by":"","date":"2026-12-16"}
  ];
  // END FINDINGS
  root.SwapData = root.SwapData || {};
  root.SwapData.verified = verified;
  if (E && root.SwapData.steps) E.applyFindings(root.SwapData, verified);
  if (typeof module !== 'undefined' && module.exports) module.exports = { verified: verified };
})(typeof window !== 'undefined' ? window : globalThis);
