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

## How the hands-on work happens

Everything hands-on is done in 3D on the Vehicle tab, in the "Right now" view. The engine is built in "Engine on the bench"; the skid plate, mounts, transmission, transfer case and driveshaft are bolted up in "Whole vehicle".

- **Tool tray:** hand, ratchet, breaker bar, torque wrench, penetrating oil, torch, thread locker. Sockets, an extension, and a setting and unit for the torque wrench.
- **Bolts have a state:** as found, out, started by hand, snug, or torqued through one or more passes. They can be rounded, snapped, cross-threaded or stripped.
- **Parts are held on by their bolts.** With "Smart parts" on, a part lifts off when its last fastener comes out and refits when you start bolting it down.
- **Gaskets** are used up when a part comes off. Fit a new one from the part's card while it is off, or it leaks.
- **Jobs done by hand** (taping the ports, looking at the drained oil, fitting the rear main seal) are buttons on the part's card. The matching checks in the Plan tick themselves.
- **Shop time and money:** every action takes time, oil needs fifteen minutes to soak, and repairs and parts cost both.
- **The mentor** speaks up when you turn to a job and when something breaks. The Mentor setting decides whether mistakes are stopped, reported when a step is ticked off, or left for you to find.
- **Fire it up:** on a finished engine it cranks, runs and warms up with gauges, sound and visible leaks, then reports. On a part-built engine it reports what the work so far would do.

The Garage tab saves the whole project to a file and loads it back.

Socket sizes, seized bolts, symptoms, minutes and dollar figures are game drafts in `data/steps.js`, `data/bench.js` and `js/engine.js`, with the same unverified status as the torque specs.

## Teardown, connections, mock-up and score

- **Teardown is real work.** The radiator, exhaust, driveshafts, transfer case, gearbox, engine mounts and old brackets on the Jeep have fasteners to undo. Parts stack: the gearbox will not come out before the transfer case, or the engine before the gearbox.
- **Connections** are the coloured balls on the model: battery cables, harness plugs, hoses, the fuel line, ground straps, oxygen sensors. Click them with Hand; Number tape tags a plug first. Doing one unsafely (positive cable first, a hose before draining, a fuel line under pressure) is a mishap that costs time and points. A part will not lift out while anything is still connected to it.
- **Mock-up** is a view of its own. Move and tilt the engine with the buttons or the arrow keys and Q/E until every clearance is good, then tack the brackets. A bad position can be tacked above the strict mentor level, and is reported later. The clearance numbers are an invented model with real trade-offs, in `data/model.js`.
- **Scorecard** tab: 100 minus points for time over par, wasted money, repairs, mishaps and faults left in finished steps. Par times and penalties are game values in `js/engine.js`.
