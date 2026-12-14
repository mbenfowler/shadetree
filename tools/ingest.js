/* Takes findings copied out of the app (Data check tab, "Copy my findings") and makes them part of the project.
   Run: node tools/ingest.js <file>        add the findings in the file to data/verified.js
        node tools/ingest.js <file> --dry  only say what would happen
   Every finding is checked against the game data first. Ones that name nothing real, or carry a figure that cannot be read,
   are listed and left out. Then LOOKUP.md is written again, so the list of what is still to check shrinks. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const FILE = path.join(root, 'data/verified.js');
const BEGIN = '  // BEGIN FINDINGS\n', END = '  // END FINDINGS\n';

function idOf(f) { return f.kind === 'gap' ? 'gap|' + f.step + '|' + String(f.text).trim().toLowerCase() : f.kind + '|' + f.key; }
// A later finding for the same item replaces the earlier one.
function merge(existing, incoming) {
  const out = existing.slice();
  incoming.forEach((f) => {
    const i = out.findIndex((x) => idOf(x) === idOf(f));
    if (i === -1) out.push(f); else out[i] = f;
  });
  return out;
}
// Which findings the game can use. Returns { good, bad: [{ finding, why }] }.
function check(findings) {
  const E = require(path.join(root, 'js/engine.js'));
  const steps = JSON.parse(JSON.stringify(require(path.join(root, 'data/steps.js')).steps));
  const good = [], bad = [];
  findings.forEach((f) => {
    if (!f || !f.kind) return bad.push({ finding: f, why: 'not a finding' });
    if (!f.source || !String(f.source).trim()) return bad.push({ finding: f, why: 'no source given' });
    const r = E.applyFindings({ steps: steps }, [f]);
    if (r.rejected.length) bad.push({ finding: f, why: r.rejected[0].why }); else good.push(f);
  });
  return { good, bad };
}
function read() {
  const text = fs.readFileSync(FILE, 'utf8'), a = text.indexOf(BEGIN), b = text.indexOf(END);
  if (a === -1 || b === -1) throw new Error('data/verified.js has lost its markers');
  const body = text.slice(a + BEGIN.length, b).replace(/^\s*var verified = /, '').replace(/;\s*$/, '');
  return { text, a, b, list: JSON.parse(body) };
}
function write(list) {
  const cur = read();
  const body = '  var verified = ' + (list.length ? '[\n' + list.map((f) => '    ' + JSON.stringify(f)).join(',\n') + '\n  ]' : '[]') + ';\n';
  fs.writeFileSync(FILE, cur.text.slice(0, cur.a + BEGIN.length) + body + cur.text.slice(cur.b));
}

if (require.main === module) {
  const file = process.argv[2], dry = process.argv.includes('--dry');
  if (!file) { console.error('Usage: node tools/ingest.js <file with findings copied from the app> [--dry]'); process.exit(1); }
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { console.error('That file is not findings copied from the app: ' + err.message); process.exit(1); }
  if (!raw || raw.app !== 'shadetree-findings' || !Array.isArray(raw.items)) { console.error('That file is not findings copied from the app.'); process.exit(1); }
  const today = new Date().toISOString().slice(0, 10);
  const stamped = raw.items.map((f) => Object.assign({}, f, { by: f.by || raw.by || '', date: f.date || today }));
  const res = check(stamped), before = read().list, after = merge(before, res.good);
  res.bad.forEach((b) => console.log('LEFT OUT  ' + ((b.finding && (b.finding.key || b.finding.step)) || '?') + ': ' + b.why));
  console.log(res.good.length + ' finding' + (res.good.length === 1 ? '' : 's') + ' accepted, ' + res.bad.length + ' left out. ' + before.length + ' on record before, ' + after.length + ' after.');
  if (dry) { console.log('Dry run: nothing written.'); process.exit(0); }
  write(after);
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'lookup.js')], { stdio: 'inherit' });
}
module.exports = { merge, check, idOf };
