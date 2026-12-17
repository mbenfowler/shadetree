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
| `data/verified.js` | Figures checked against a real source, laid over the drafts. Written by `tools/ingest.js` |
| `tools/` | `lookup.js` writes `LOOKUP.md`; `ingest.js` takes findings copied from the app into the project |
| `data/drive.js` | What each unfinished job does once the Jeep is driven: game rules, not measurements |
| `js/view3d.js` | The 3D vehicle view |
| `js/drive.js` | The driving test: yard, garage, road and the Jeep |
| `vendor/` | three.js r147 (MIT licence), kept locally so the app works offline |
| `tests/run.js` | Logic tests: `node tests/run.js` |
| `data/amx/` | The second car, a 1980 Spirit AMX with the 258 six: the same five files in the same shape |
| `data/cars.js` | The cars in the garage. Whichever is in the bay becomes the data the rest of the game reads |

## Two cars

Every garage has both cars. The Garage tab has a card, **The cars**, with a button that brings the other one into the bay; each car keeps its own progress, damage and findings. The one you are not working on is parked out front: on the apron seen through the shop door, and beside the shop when you drive.

The Jeep's job is the V8 swap. The AMX's job is its own engine: the six comes out, is resealed on the stand from the head gasket down, and goes back in. It has inch sockets, a carburetor, a distributor to time and no transfer case. Nothing about the AMX has been checked against its manual yet: `node tools/lookup.js amx` writes `LOOKUP-AMX.md`, the list of figures to check, and the same list is on the Data check tab when the AMX is in the bay.

A third car is a new folder of the same five files and one line in `data/cars.js`, plus a body for the driving world in `js/drive.js`.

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

## Out in the world

**Go driving** now offers two things: the driving test, or **Just go for a drive**. A drive has no test. Back into the garage and stop to finish.

- **The parts counter in town** (left off the first straight, at the PARTS sign). Stop in the lot. Collect anything marked Ordered on the Parts tab, and buy a CB radio.
- **Dusty's East Yard** (straight on where the first bend turns) and **Dusty's Creek Yard** (left off the back straight). Three trucks in each. Every engine has a condition nobody will tell you: good, worn out, seized, blown head gasket, or a bearing on its way out. Four checks give clues and cost shop time. Some faults hide from some checks. Haggle once per truck; it can go either way. The creek yard is cheaper and always has one good engine, and you have to get there.
- **The creek**: walking pace, or it drowns the ignition. **The rocks**: crawl, or they find the tie rods and the oil pan.
- **Jumps.** Five of them. One has a sign. The other four look like things that happen to be lying about. The panel on a free drive counts the ones you have found and your longest flight. Land too hard and the underside pays for it.
- **Mud.** Three bogs: one across the track to the creek yard, one past the grassy bank, one in the far field. High range will not pull out of one from a standstill, and spinning the wheels digs you in. Go in with speed, or use low range and a steady foot. It sticks to the Jeep.
- **Handling.** The Jeep takes a moment to answer the wheel, pushes wide if you brake and turn at once, and on dirt the back steps out if you lift or brake mid-corner. X is the handbrake: it only holds the rear wheels. In the air, gas lifts the nose and the brake drops it; land on the nose and the front end pays.
- **Damage you can see.** Bumpers hang, the windshield cracks, a bent tie rod leaves one wheel pointing its own way, a bent rim wobbles, a crushed tailpipe drags and smokes, a holed radiator steams and a split tank leaves a trail.
- **Winch (E).** Hooks the line to the nearest tree or post within about thirty metres and winds you in, nose first, out of whatever you are stuck in. Every bog has a red-topped post either side. Playing together, it hooks to another Jeep first: wind yourself to them, or hold Space and it is them that comes to you.
- **Records.** Kept on this computer: best lap of the loop (the clock starts over the line past the shop), best hill climb (from where the track leaves the road to the flag), and the longest jump off each ramp. A new best is called out to everyone in the room.
- **Parts runs.** Stop at the counter or either yard and take a run: something fragile to another place, against the clock. It pays into the project budget, less $10 for every knock on the way. Too slow and it goes to somebody else.
- **Fixing what you broke.** Back in the shop, the Damage to repair card gives two choices: pay to have it done (shop time and money), or fix it yourself for the price of the part. Fixing it yourself is a real job: every fastener out, the damaged part off, the new one on, every fastener back to its figure. Tie rod, front wheel, radiator, tailpipe, fuel tank and front bumper work this way, with torques from the 1998 service manual.
- **Customer work.** Walt takes in trucks on the same chassis as yours, and engines on the stand like the one you are building. Fifteen customers so far: bent tie rods, a bent wheel, a bent rear axle shaft, a worn U-joint, a holed radiator, a crushed tailpipe, a split fuel tank, and on the bench exhaust, intake, oil pan, drain plug, water pump and spark plug joints that somebody ran in and never torqued. On the bench the joint can be wrong in different ways: never torqued, two fasteners under or over their figure, tightened in the wrong order, one bolt never put back, or done right on a reused gasket. Up to two customers wait at a time, drawn at random; the next one comes in after you have been out for a drive or put twenty minutes into your own Jeep. Walt hands over the simple jobs first, most of them after three, and anything after seven. Each customer's truck or engine has its own paint. Several complaints sound alike (a shake in the steering wheel, a shake in the seat, a buzz under power) and the difference is in the wording. Each comes with a complaint in the owner's words and nothing else. Take the job and it goes in the bay: work out which part is behind the complaint, then do the repair. The customer pays the bill and your cut depends on how much of it was you: 10% for taking it on, up to 40% for finding the cause yourself (10 less for every wrong guess, none if you ask Walt), and 50% for doing the repair yourself with every fastener right. Your own Jeep and project are untouched while a customer's truck is in the bay.
- **Upgrades.** The parts counter sells a 2-inch lift, 33-inch mud tires, locking differentials, an engine skid plate and a snorkel. They do nothing in the box: back in the shop each one is a job, fitted and torqued a fastener at a time. Then you feel it. The lift and tires clear taller rocks but tip over sooner; lockers climb what used to spin; the skid plate saves the oil pan; the snorkel lets it breathe in deep water.
- **The Notch.** A track round the west side of the creek yard, for built rigs only: a rock garden taller than a stock belly, a ford deeper than a stock air intake, an off-camber shelf, and a pitch that needs both axles locked. There is a flag and a bench at the top.
- **Going over.** Corner too hard on a side slope, or drive off the side of a ridge, and it lies down on its side. E winches it back onto its wheels if there is something to hook to; B calls for a push.
- **Weather and time of day.** N steps through day, dusk, night and a foggy dawn. M brings rain on or sends it off, and on a long drive it comes and goes by itself. Rain makes the road slick, the bogs deeper and, after a while, the creek too deep for a stock Jeep. F is the headlight switch. After dark the shop, the parts counter and both yards are lit.
- **Games.** G calls a lap race: line up past the shop, and the clock runs from GO to the end of your lap. J calls a jump-off: ninety seconds, longest jump wins. Both work alone, and with a room they start for everybody and the standings come up as people finish.
- **Sound.** Tires hiss on dirt, slop in mud and rush through water; landings thump, crashes crunch, the winch whines, rain rattles. In the shop the ratchet clicks, a tight bolt cracks loose and the torque wrench clicks when it gets there. The Sound box is under Options.
- **Walt and Dusty** notice things: what you bring home, what you did to the delivery, the weather, the hour.
- **N** steps through the time of day. The headlights only work if the battery, grounds and feeds are connected.

A bad junkyard engine says nothing before the drive. It shows up on the road, and it stays until you strip and rebuild it (an action on the engine, $1,400 and eight hours).

## Playing together

Garage tab, **Play together**. One player hosts a room and gets a five-letter code; up to five others join with it. Then go driving: you see each other's Jeeps on the road, with names over them. Round the shop you pass through each other, since everybody pulls out of the same door. Once both Jeeps are off the premises they are solid: a collision shoves both and damages both, by how fast you came together and where you were hit.

- **Your progress stays yours.** Every player keeps their own Jeep, project and save in their own browser, in or out of a room. Nothing is lost when a room closes. Use Project file on the Garage tab to back it up or move it to another computer.
- **CB radio.** Buy one at the parts counter in town ($60). Press Enter, type, Enter to send. Hold V to speak with your own voice (the browser asks for the microphone the first time; it is only live while V is held). Only drivers who have a CB hear it.
- **What it relies on.** A free public service, PeerJS, introduces the browsers to each other using the room code. After that, positions, messages and voices go directly between the players' browsers. If that service is down, hosting and joining fail; playing alone is unaffected. `vendor/peerjs.min.js` is the PeerJS library (MIT licence).

## Money and parts

The Garage tab has a budget. Going over it costs points. Buying an engine or the radio is not held against the score; a rebuild is. Parts marked Ordered arrive after four hours of shop time, or at once if you collect them in town. Tick "A step only counts as done when its parts are in hand" to make that matter; it is off unless you turn it on.

## The shop and the radio

**On foot.** The Vehicle tab has Overview and On foot. On foot: W A S D to walk, drag to look, C to crouch, X for the creeper. You can only work on what you can reach, the Jeep is in the way unless you are on the creeper, and you cannot stand up underneath it. The tools lie on the bench: click one to pick it up. Walt walks round to whatever he is talking about and points at it. Left alone he works along the bench and looks back at you now and then. He has a favourite station, and dances when it is on.

The Vehicle tab is the inside of the same patched lean-to the driving test starts from: tin walls, the workbench across the back, one bulb. Walls are drawn on the inside only, so the camera can stand outside and look in.

There is a radio on the bench. Click it to go round the dial, or use the Radio control in the toolbar. Eight stations: talk, classic rock, bluegrass, outlaw country, surf rock, mariachi, a ball game, and a far-off station that is mostly static in the shop and comes in clear from the top of the hill on the trail. Nothing is recorded. `js/radio.js` makes every note up from oscillators and noise, the songs are its own, and the talking and singing are wordless. Stations run on the clock, so they carry on when nobody is listening.

The Jeep has its own set: press **R** on a drive to switch it on and off, and use the arrow buttons on the dash to change station. It needs the battery connected, and it drops out when the electrics do.

## Checking the data

Every figure started as a draft. Getting real ones in takes no code editing:

1. **Look it up.** The Data check tab lists every torque figure and reading, grouped by where to find it: the donor truck's manual, the Jeep's manual, the swap kit's instruction sheet, or general practice. `LOOKUP.md` is the same list on paper. A public library card usually gives free online access to a repair manual database.
2. **Type it in.** Beside each item: the figure as the manual writes it (`37 lb-ft`, `15, 37, 74 lb-ft`, `89 in-lb`, `50 Nm`), the count if it differs, and the source. With a readable figure and a source the item is verified and the game uses it at once. Findings are kept in the browser, apart from the project, so Reset project does not lose them.
3. **Report what is missing.** The plan has not been checked against a real procedure. The same tab has a box for anything the manual has that the game does not.
4. **Send it.** Copy my findings produces one block of text.
5. **Take it in.** Whoever looks after the project saves that text to a file and runs `node tools/ingest.js <file>`. Each finding is checked against the game data; the good ones go into `data/verified.js`, which is laid over the drafts for everybody, and `LOOKUP.md` is written again without them.

A different fastener count is recorded but not applied, because the 3D model has to change to match. Torque-plus-angle figures are not supported yet. Record facts only: do not copy a manual's wording or drawings.

## The systems

After the drivetrain is in, the plan's Systems phase is hands-on work on the model like everything before it. Each job brings its own parts into the engine bay once its step opens.

- **Cooling:** radiator bolts, fan and shroud bolts, a clamp at each end of both hoses, the steam line and the fan plug.
- **Fuel:** filter and regulator bracket, feed and return lines, the pressure line clipped along the frame rail, the line at the rail and the purge line.
- **Exhaust:** down pipe nuts at each manifold, four oxygen sensors threaded in and plugged in, the band clamp where the two sides join, and the hangers.
- **Wiring:** computer and fuse block bolted to the firewall, two plugs at the computer, a plug for each of the eight injectors, one for each coil bank, each sensor, the starter and alternator, the four feeds at the fuse block, and two ground straps. Grounds go on bare metal: grind the paint first.
- **The rest:** the computer sent out for programming, throttle cable and bracket, gauge sender wires, power steering fittings and clamps, intake tube clamps and airflow sensor, the air conditioning compressor, and either the transmission cooler, shifter cable and plugs (automatic) or the clutch slave cylinder and line (manual).

Anything left undone has a consequence on the driving test, and each one points at the part it lives on for diagnosis: an unplugged injector runs rough, no crankshaft sensor never fires, a ground over paint cuts out, a loose hose clamp weeps until it overheats, an open return line is a fire.

Every size, torque figure and position here is a low-confidence draft from general knowledge of this kind of swap. There is no open database of this information to draw on; a service manual for the donor truck and the Jeep is the way to check it.

## The driving test

**Vehicle tab, Whole vehicle, Go driving.** The Jeep can be driven at any point in the job, and how it goes depends on the state of the work.

Before the keys change hands a card shows two lists:

- **What you never checked.** Checks in the Plan that nobody has ticked. The game does not know how these will go, so each one is a gamble settled when you set off.
- **What the mentor can see is wrong, and what it will do.** Loose or missing fasteners, connections left apart, faults carried over from the engine build, and clearances tacked wrong at mock-up.

The mentor setting works as it does in the garage: one who stops mistakes keeps the keys while anything would break or strand you, one who checks finished steps tells you everything and lets you go, and one who stays silent says nothing unless asked.

The test is a lap: out of the yard without hitting anything, 45 mph on the straight, stop in the box, hold the road through two bends, cross the speed bump at 15 mph or less, and back into the garage. Whatever is wrong shows up on the way: it will not start, it will not move, it overheats, it loses oil pressure, the driveshaft drops, the throttle sticks. Watch the gauges. Switching the ignition off in time (I) is the difference between a tow and an engine.

**Damage follows where and how hard.** A hit is placed on the Jeep (head-on, a front or rear corner, a side, the rear, underneath) and judged by closing speed. Each zone lists what lives there and the speed at which it gives: a head-on tap scuffs the bumper, 12 mph holes the radiator, 22 mph bends the frame horns; a front corner takes the fender and then the tie rod; the rear takes the bumper, the tailpipe, then the fuel tank. Sheet metal bends on the model to match, and a holed radiator starts leaking on the spot.

**Damage stays.** Whatever broke, from a crash or from the work, is still on the Jeep back in the garage. Damaged parts glow red on the Vehicle tab; click one and repair it for time and money. Until then it does its harm on every drive and the mentor lists it at the door. Replacing a part that was bolted on during the swap takes its fasteners out again.

**Diagnosis.** With the mentor who stays silent, the drive ends with symptoms and no causes. They are listed on the Vehicle tab: pick one, click the part you think is behind it, and say so. Right earns score. Wrong costs fifteen minutes. Asking the mentor gives the answer and no credit.

**Heat cycles.** The first drive that gets the swapped engine up to temperature relaxes the mounts, skid plate and U-joint straps. Go back over each bolt with the torque wrench at its figure. Leave it for a second heat cycle and they are loose. The Shakedown step in the plan checks both.

**The trail.** A dirt track leaves the first straight at the TRAIL sign, climbs a hill, crosses a rock ledge and rejoins the road. Rear-wheel drive spins out on the climb; stop and press L for low range. Take the ledge slowly or the underside pays. With the V8 on the stock light-duty rear axle, full throttle in low range on a climb snaps an axle shaft: hold Shift for a light foot.

Controls: W or up for gas, S or down for brake and then reverse, A and D or left and right to steer, Shift for a light foot, X for the handbrake, Space for boost (free drives only: about three seconds of shove, then it refills), L for low range (stopped), I for the ignition, H for the horn, C to switch between the chase and dashboard cameras, R for the radio, B to be put back on the road, Esc to end the drive.

The rules are in `data/drive.js`. They are game values with the same unverified status as everything else.
