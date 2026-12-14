# Shadetree

Working title. A planner for real engine swaps, and the data foundation for a later mechanic game.

This first version is "My Project" mode: describe a vehicle and a donor engine, and it works out what the swap needs, the order to do it in, every fastener it knows about, the parts list and which worn parts to replace while they are reachable.

The only job so far is a Gen III 5.3L truck V8 into a 1997-2006 Wrangler. The starting vehicle is an assumed 1998 with the 4.0L, five-speed manual, 3.07 gears, 31-inch tires and a 2-inch lift.

## Run it

Double-click `index.html`. There is nothing to install. Progress is saved in the browser.

## Warning about the data

Every spec was drafted from general knowledge. **None has been checked against a service manual.** Each torque value and measurement limit carries a confidence level and an "unverified" flag, and the Data check tab lists what is missing. Do not work on a real vehicle from this until a person has verified the values.

To correct or confirm a spec, edit the file in `data/`, then set `verified: true` on that entry.

## Layout

| Path | What it holds |
|---|---|
| `data/platform.js` | Gear ratios, engine year breaks, the default project |
| `data/swap.js` | Compatibility rules, parts catalog, reuse-or-replace items |
| `data/steps.js` | The job step by step, with fasteners, checks and tips |
| `js/engine.js` | All logic: rule matching, torque sequences, step locking, parts list, wear |
| `data/model.js` | The schematic 3D model: each part as boxes, cylinders and tubes |
| `data/bench.js` | The V8 split into sub-parts, with a 3D position for every bolt in the engine-on-the-stand steps |
| `js/app.js` | The interface |
| `js/view3d.js` | The 3D vehicle view |
| `vendor/` | three.js r147 (MIT licence), kept locally so the app works offline |
| `tests/run.js` | Logic tests: `node tests/run.js` |

## Content rules

- Facts (specs, pinouts, dimensions) may come from any source, but are re-entered by hand. No copied manual text, tables or diagrams.
- Diagrams are drawn in code.
- No vendor part numbers until fitment is confirmed with the vendor.

## How the bench works

On the Vehicle tab, "Engine on the bench" is where the hands-on work happens, in 3D.

- **Tool tray:** hand, ratchet, torque wrench, penetrating oil. The ratchet and torque wrench need a socket; the torque wrench needs a setting and a unit.
- **Bolts have a state:** as found on the donor, out, started by hand, snug, or torqued through one or more passes. They can also be damaged: rounded, snapped, cross-threaded or stripped.
- **Parts are held on by their bolts.** A part lifts off only when its fasteners are out and nothing is stacked on it. With "Smart parts" on, it lifts off by itself when the last fastener comes out and refits itself when you start bolting it down.
- **Mentor level** decides when you hear about mistakes: immediately and before they happen, when a step is ticked off, or not until "Fire it up".
- **Fire it up** reports what the work done so far would do on a running engine.

Socket sizes, which bolts are seized, and the symptoms for each joint are drafts in `data/steps.js` and `data/bench.js`, with the same unverified status as the torque specs.
