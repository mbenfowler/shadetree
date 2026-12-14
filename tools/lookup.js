/* Writes LOOKUP.md: every figure in the game that still needs checking against a real source, grouped by where to look it up.
   Run: node tools/lookup.js */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const platform = require(path.join(root, 'data/platform.js'));
const { steps } = require(path.join(root, 'data/steps.js'));
const E = require(path.join(root, 'js/engine.js'));

// Where each figure is most likely to be found. Anything not listed falls under the donor truck manual.
const KIT = ['b11m/pp', 'b12/plates', 'd2/frame', 'e2/mounts', 'e1m/bellm', 'f1/nrad', 'f1/fan', 'f2/regbracket'];
const JEEP = ['e3/tcase', 'e3m/tcasem', 'e4/skid', 'e5/straps', 'f11m/slave'];
const SHOP = ['f1/hclamps', 'f8/psclamp', 'f9/iclamps', 'f2/fuelclips', 'f4/pcmbracket', 'f4/fusebox', 'f6/tbracket', 'f3/hangers', 'f3/yclamp', 'f11/coolermount'];
const SECTIONS = [
  { id: 'truck', title: 'Donor truck manual', where: 'Look under the 2002 full-size GM pickup with the 5.3L V8 and the four-speed automatic. Engine figures are in the engine mechanical section; the rest are under their own systems.' },
  { id: 'jeep', title: 'Jeep manual', where: 'Look under the 1998 Wrangler with the 4.0L six, the five-speed manual and the part-time transfer case.' },
  { id: 'kit', title: 'Swap kit instructions', where: 'These depend on whose mounts, adapter, radiator and regulator you buy. The figure is on the instruction sheet that comes in the box, or on the maker\'s website.' },
  { id: 'shop', title: 'General practice', where: 'No manual lists these: they are brackets and clamps you add. Use a standard torque chart for the bolt size and grade, or the clamp maker\'s figure.' }
];
function sectionOf(key) { return KIT.includes(key) ? 'kit' : JEEP.includes(key) ? 'jeep' : SHOP.includes(key) ? 'shop' : 'truck'; }
function torque(f) {
  if (!f.torque || (f.torque.value == null && !f.torque.stages)) return 'not known';
  return f.torque.stages ? f.torque.stages.join(', then ') + ' ' + f.torque.unit : f.torque.value + ' ' + f.torque.unit;
}
function only(step) {
  const w = step.when || {};
  return w['build.transmission'] === '4l60e' ? ' (automatic only)' : w['build.transmission'] === 'ax15' ? ' (manual only)' : w['vehicle.hasAC'] ? ' (with air conditioning)' : '';
}

const rows = { truck: [], jeep: [], kit: [], shop: [] }, measures = [];
let total = 0, verified = 0;
steps.forEach((s) => {
  (s.fasteners || []).forEach((f) => {
    if (f.remove) return;
    total++;
    if (f.verified) { verified++; return; }
    const sock = E.socketById(f.socket);
    rows[sectionOf(s.id + '/' + f.id)].push(`| ${f.name}${only(s)} | ${s.title} | ${f.qty} | ${f.size} | ${sock ? sock.label : ''} | ${torque(f)} | | |`);
  });
  (s.checks || []).filter((c) => c.type === 'measure').forEach((c) => {
    total++;
    if (c.verified) { verified++; return; }
    measures.push(`| ${c.label}${only(s)} | ${s.title} | ${c.min} to ${c.max} ${c.unit} | | |`);
  });
});

const v = platform.defaultProfile.vehicle, t = platform.transmissions, tc = platform.transferCases;
let out = `# Lookup list

Every figure in the game was drafted from general knowledge and is unverified. This is the list of what to check, grouped by where to look.

**How to use it.** Find each item in the source named for its section, write what you find in the **Found** column and where you found it in **Source** (manual name and page, or the instruction sheet). Paste the filled-in rows back in any form and they will be entered and marked verified. A figure that matches the draft still counts: write it down.

Facts such as a torque figure or a thread size are free to record. Do not copy a manual's wording or drawings.

${total - verified} of ${total} figures still need checking. Regenerate this file with \`node tools/lookup.js\`.

`;
SECTIONS.forEach((sec) => {
  if (!rows[sec.id].length) return;
  out += `## ${sec.title}\n\n${sec.where}\n\n| Fastener | Step | Qty | Size (draft) | Socket (draft) | Torque (draft) | Found | Source |\n|---|---|---|---|---|---|---|---|\n${rows[sec.id].join('\n')}\n\n`;
});
out += `## Readings

From the donor truck manual, except where the swap changes them.

| Reading | Step | Range (draft) | Found | Source |
|---|---|---|---|---|
${measures.join('\n')}

## Gearing

| Item | Draft | Found | Source |
|---|---|---|---|
| ${t.ax15.name}: gear ratios, first to fifth (Jeep manual) | ${t.ax15.gears.join(', ')} | | |
| Four-speed automatic: gear ratios, first to fourth (truck manual) | ${t['4l60e'].gears.join(', ')} | | |
| ${tc.np231.name}: low range ratio (Jeep manual) | ${tc.np231.low} | | |

## On the Jeep itself

Nobody has to look these up: they are read off the vehicle. The game currently assumes the values shown.

| Item | Assumed | Actual |
|---|---|---|
| Model year | ${v.year} | |
| Rear axle (light-duty or heavy-duty; the cover shape and the tag on it tell you) | light-duty | |
| Axle gear ratio (tag on the differential cover, or the build sheet) | ${v.axleRatio} | |
| Tire diameter, inches | ${v.tireDiameter} | |
| Suspension lift, inches | ${v.liftInches} | |
| Air conditioning | ${v.hasAC ? 'yes' : 'no'} | |
| Odometer | ${v.odometer} | |
| Emissions inspection required where it is registered | ${v.emissions === 'none' ? 'no' : 'yes'} | |

Socket sizes are also drafts. When a wrench goes on a real fastener and the size differs from this list, note it.
`;
fs.writeFileSync(path.join(root, 'LOOKUP.md'), out);
console.log('LOOKUP.md: ' + (total - verified) + ' of ' + total + ' to check');
