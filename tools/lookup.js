/* Writes LOOKUP.md: every figure in the game that still needs checking against a real source, grouped by where to look it up,
   and a second pass for finding what the game leaves out. Items already on record in data/verified.js drop off the list.
   Run: node tools/lookup.js        the Jeep, writes LOOKUP.md
        node tools/lookup.js amx    the second car, writes LOOKUP-AMX.md */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const E = require(path.join(root, 'js/engine.js'));
const platform = require(path.join(root, 'data/platform.js'));
const stepData = require(path.join(root, 'data/steps.js'));
const { verified } = require(path.join(root, 'data/verified.js'));
if (process.argv[2] === 'amx') {
  const amx = Object.assign({}, require(path.join(root, 'data/amx/platform.js')), require(path.join(root, 'data/amx/steps.js')));
  let found = [];
  try { found = require(path.join(root, 'data/amx/verified.js')).verified || []; } catch (e) { /* nothing checked yet */ }
  E.SOCKETS.splice(0, E.SOCKETS.length, ...amx.sockets);
  E.applyFindings(amx, found);
  const tq = (t) => !t || (t.value == null && !t.stages) ? 'not known' : t.stages ? t.stages.join(', then ') + ' ' + t.unit : t.value + ' ' + t.unit;
  const which = (w) => !w ? '' : w['build.transmission'] === 'tf904' ? ' (automatic only)' : w['build.transmission'] === 'sr4' ? ' (manual only)' : '';
  const all = E.lookupItems(amx), open = all.filter((x) => !x.item.verified);
  const CHAPTERS = [['B', 'Engine chapter', 'The torque table at the end of the six-cylinder engine chapter has nearly all of these on one or two pages.'],
    ['E', 'Clutch, transmission and starter', 'Bellhousing, mounts, converter and starter: the specification tables of the clutch, transmission and starting chapters.'],
    ['F', 'Cooling and exhaust', ''], ['G', 'First start', ''], ['X', 'Chassis: wheels, steering, driveshaft, bumper', 'Only used by road repairs.'], ['A', 'Before the work', ''], ['C', 'Engine removal', '']];
  let md = '# Lookup list: ' + amx.car.name + '\n\nEvery figure for this car was drafted from general knowledge. ' + open.length + ' of ' + all.length + ' still need checking against the factory service manual.\n\n' +
    'Facts such as a torque figure or a thread size are free to record, with the page they came from. Do not copy the manual\'s wording or drawings.\n\n' +
    'The same list is in the game: put the ' + amx.car.short + ' in the bay and open the Data check tab.\n\n';
  CHAPTERS.forEach((c) => {
    const ids = amx.steps.filter((s) => (s.phase || 'X') === c[0]).map((s) => s.id);
    const rows = open.filter((x) => ids.includes(x.step));
    if (!rows.length) return;
    const fs3 = rows.filter((x) => x.kind === 'fastener'), ms = rows.filter((x) => x.kind === 'measure');
    md += '## ' + c[1] + '\n\n' + (c[2] ? c[2] + '\n\n' : '');
    if (fs3.length) md += '| Fastener | Step | Qty (draft) | Size (draft) | Socket (draft) | Torque (draft) | Found | Page |\n|---|---|---|---|---|---|---|---|\n' + fs3.map((x) => {
      const f = x.item, sock = E.socketById(f.socket);
      return '| ' + f.name + which(x.when) + ' | ' + x.stepTitle + ' | ' + f.qty + ' | ' + (f.size || '') + ' | ' + (sock ? sock.label : '') + ' | ' + tq(f.torque) + ' | | |';
    }).join('\n') + '\n\n';
    if (ms.length) md += '| Reading | Step | Range (draft) | Found | Page |\n|---|---|---|---|---|\n' + ms.map((x) => '| ' + x.item.label + ' | ' + x.stepTitle + ' | ' + x.item.min + ' to ' + x.item.max + ' ' + x.item.unit + ' | | |').join('\n') + '\n\n';
  });
  const t = amx.transmissions, v = amx.defaultProfile.vehicle;
  md += '## Gearing\n\n| Item | Draft | Found | Page |\n|---|---|---|---|\n' + Object.keys(t).map((k) => '| ' + t[k].name + ': gear ratios | ' + t[k].gears.join(', ') + ' | | |').join('\n') +
    '\n| Rear axle ratio | ' + v.axleRatio + ' | | |\n\n';
  md += '## Sequences and procedures\n\nThese matter as much as the figures. For each, the order and the number of passes, with the page.\n\n| Item | Draft in the game | Found | Page |\n|---|---|---|---|\n' +
    '| Head bolt tightening order | from the centre outwards, two passes | | |\n| Manifold tightening order | from the centre outwards | | |\n| Firing order and distributor rotation | 1-5-3-6-2-4 | | |\n' +
    '| Ignition timing at idle, and idle speed | see First start | | |\n| Valve gear: adjustable or not | not adjustable (hydraulic lifters, bridged rocker pairs) | | |\n\n';
  md += '## What the game leaves out\n\nFor each step, the fastener count in the manual\'s own procedure, and anything it has that the game does not.\n\n| Step | Fasteners the game has | Count in the manual | Missing from the game |\n|---|---|---|---|\n' +
    amx.steps.filter((s) => s.id !== 'x1').map((s) => '| ' + s.title + which(s.when) + ' | ' + ((s.fasteners || []).map((f) => f.name + ' × ' + f.qty).join('; ') || 'none') + ' | | |').join('\n') + '\n\n';
  if (amx.knownGaps && amx.knownGaps.length) md += '## Already known to be missing\n\n' + amx.knownGaps.map((g) => '- ' + (g.text || g.title || g)).join('\n') + '\n';
  fs.writeFileSync(path.join(root, 'LOOKUP-AMX.md'), md);
  console.log('LOOKUP-AMX.md: ' + open.length + ' of ' + all.length + ' figures to check');
  process.exit(0);
}
const data = { steps: stepData.steps };
E.applyFindings(data, verified);

const SECTIONS = [
  ['truck', 'Donor truck manual', 'Look under the 2002 full-size GM pickup with the 5.3L V8 and the four-speed automatic. Engine figures are in the engine mechanical section; the rest are under their own systems.'],
  ['jeep', 'Jeep manual', 'Look under the 1998 Wrangler with the 4.0L six, the five-speed manual and the part-time transfer case.'],
  ['kit', 'Swap kit instructions', 'These depend on whose mounts, adapter, radiator and regulator you buy. The figure is on the instruction sheet that comes in the box, or on the maker\'s website.'],
  ['shop', 'General practice', 'No manual lists these: they are brackets and clamps you add. Use a standard torque chart for the bolt size and grade, or the clamp maker\'s figure.']
];
function torque(t) { return !t || (t.value == null && !t.stages) ? 'not known' : t.stages ? t.stages.join(', then ') + ' ' + t.unit : t.value + ' ' + t.unit; }
function only(when) {
  const w = when || {};
  return w['build.transmission'] === '4l60e' ? ' (automatic only)' : w['build.transmission'] === 'ax15' ? ' (manual only)' : w['vehicle.hasAC'] ? ' (with air conditioning)' : '';
}

const items = E.lookupItems(data), todo = items.filter((x) => !x.item.verified);
let out = `# Lookup list

Every figure in the game was drafted from general knowledge. This is the list of what is still to check, grouped by where to look.

**The quick way is in the game.** Open the Data check tab: it has this same list with a box beside each item. Type what you find and where you found it, and the game uses it from then on. Press **Copy my findings** and send the text to whoever looks after the project.

**To make sent findings part of the project:** save the text to a file and run \`node tools/ingest.js <file>\`. It checks each finding, adds the good ones to \`data/verified.js\` and writes this list again.

Facts such as a torque figure or a thread size are free to record. Do not copy a manual's wording or drawings.

${todo.length} of ${items.length} figures still need checking.

`;
SECTIONS.forEach((sec) => {
  const rows = todo.filter((x) => x.where === sec[0]);
  if (!rows.length) return;
  out += `## ${sec[1]}\n\n${sec[2]}\n\n| Fastener | Step | Qty | Size (draft) | Socket (draft) | Torque (draft) | Found | Source |\n|---|---|---|---|---|---|---|---|\n` +
    rows.map((x) => {
      const f = x.item, sock = E.socketById(f.socket);
      return `| ${f.name}${only(x.when)} | ${x.stepTitle} | ${f.qty} | ${f.size} | ${sock ? sock.label : ''} | ${torque(f.torque)} | | |`;
    }).join('\n') + '\n\n';
});
const readings = todo.filter((x) => x.where === 'reading');
if (readings.length) {
  out += `## Readings\n\nFrom the donor truck manual, except where the swap changes them.\n\n| Reading | Step | Range (draft) | Found | Source |\n|---|---|---|---|---|\n` +
    readings.map((x) => `| ${x.item.label}${only(x.when)} | ${x.stepTitle} | ${x.item.min} to ${x.item.max} ${x.item.unit} | | |`).join('\n') + '\n\n';
}
const v = platform.defaultProfile.vehicle, t = platform.transmissions, tc = platform.transferCases;
out += `## Gearing

| Item | Draft | Found | Source |
|---|---|---|---|
| ${t.ax15.name}: gear ratios, first to fifth (Jeep manual) | ${t.ax15.gears.join(', ')} | ${t.ax15.source ? 'matches' : ''} | ${t.ax15.source || ''} |
| Four-speed automatic: gear ratios, first to fourth (truck manual) | ${t['4l60e'].gears.join(', ')} | | |
| ${tc.np231.name}: low range ratio (Jeep manual) | ${tc.np231.low} | ${tc.np231.source ? 'matches' : ''} | ${tc.np231.source || ''} |

## On the Jeep itself

Nobody has to look these up: they are read off the vehicle. The game currently assumes the values shown. Change them in the Garage tab.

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

# What the game leaves out

The list above only covers what the game already contains. Nobody has checked the plan against a real procedure, so this second pass goes the other way: read the manual's procedure for each job and note what it has that the game does not.

For each step, open the matching removal or installation procedure and fill in the row. In the game this is the **What the game leaves out** box on the Data check tab.

| Step | Fasteners the game has | Count in the manual | Anything the manual has that the game does not |
|---|---|---|---|
${data.steps.filter((s) => 'BCDEFG'.includes(s.phase)).map((s) => {
    const fs2 = (s.fasteners || []).map((f) => `${f.name} × ${f.qty}`).join('; ') || 'none';
    return `| ${s.title}${only(s.when)} | ${fs2} | | |`;
  }).join('\n')}

## Already known to be missing or simplified

${stepData.knownGaps.map((g) => `- ${g.step ? '**' + data.steps.find((s) => s.id === g.step).title + ':** ' : ''}${g.text}`).join('\n')}
${(data.gapReports || []).length ? '\n## Reported\n\n' + data.gapReports.map((g) => `- **${data.steps.find((s) => s.id === g.step).title}:** ${g.text}${g.source ? ' (' + g.source + ')' : ''}`).join('\n') + '\n' : ''}`;
fs.writeFileSync(path.join(root, 'LOOKUP.md'), out);
console.log('LOOKUP.md: ' + todo.length + ' of ' + items.length + ' to check');
