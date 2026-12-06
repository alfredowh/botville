# Architecture

```
 browser
 ┌───────────────────────────────────────────────────────────────────────┐
 │ src/app   UI (React)  ── bottom bar, action ring, info popups, build  │
 │           scene (three.js / r3f)  ── renders state, never mutates it  │
 │           store  ── game loop: fixed-step sim, interpolated rendering │
 ├───────────────────────────────────────────────────────────────────────┤
 │ src/core  headless, deterministic simulation (no DOM, unit-tested)    │
 │   Layout ─► Grid (walls, walkability, access cells, memoized BFS)     │
 │   Catalog (object types)   RobotSpecs (the G1)                        │
 │   Skills  (affordances: pre, effect, duration, assumed success)       │
 │   Tasks   (multi-step jobs, re-evaluated after every step)            │
 │   Needs   (household dynamics ─► job candidates, comfort metric)      │
 │   Allocator (greedy utility / travel-time matching, claims)           │
 │   Reservations + space-time A* (collision-free multi-robot motion)    │
 │   Simulation (tick = 0.25 s, seeded RNG, event log, metrics)          │
 │   Benchmark (full-day runs, summaries; scripts/benchmark.ts)          │
 └───────────────────────────────────────────────────────────────────────┘
```

## Layers

**Layout and grid.** A `Layout` is the serializable design: size, rooms, wall edges, objects with state. `Grid` derives walkability, wall-respecting adjacency, rooms and the cells a robot must stand on to use each object (front / around / on top). The grid is immutable; a build edit creates a new one, so BFS distance fields and access cells are memoized safely.

**Skills (affordances).** Each object type offers primitive skills, which become its click menu. A skill declares:

- static requirements, checked once per embodiment: arms, two arms, reach height, payload of the item it picks up;
- a runtime precondition with a human-readable reason ("Fridge is closed", "Hands full");
- an effect on world and robot state;
- the time a **person** needs for one attempt, multiplied by the embodiment's work factor (how many times slower than a person the robot is, an assumption), and, for manipulation, an **assumed** per-attempt success rate. A failed attempt costs time and is retried up to 3 times. The person times are calibrated against time-use data ([assumptions](assumptions.md)).

This is the seam for other backends, and the G1 uses it: for a robot with a **measured model** (`src/core/measured.ts`, data in `src/data/g1/skills.json` from `measure/g1`), a measured skill looks up the situation (dish position relative to where the robot stands; the shelf, rack or bin height and the bag's weight of the actual piece of furniture) and draws its outcome and duration from the recorded rollouts. Since v0.5 each measured skill is a program run in physics (`measure/g1/programs`), and a measured skill's reach and load replace the static checks: whether a robot can ever do a job is decided per piece of furniture in the home (`taskBlocker` with the home's objects), so robot-friendly variants (`catalog.ts` `FRIENDLY`) change which jobs the G1 covers. The attempt carries the clip id of a recorded rollout with the same outcome, which the scene plays on the G1 model (`public/g1`). After three failed measured attempts the robot asks the user for help (try again, or skip; skipped after 5 minutes without an answer).

**Places on surfaces.** The dining table has four places, one per seat (`src/core/slots.ts`); meals put one dish on each. Robots that reach the whole table take from any place; the G1 only from places it reaches from the side it stands on, so its job walks to the sides that have reachable dishes.

**Tasks (jobs).** A task is a method that returns the next step from the current world state: `goto`, `skill(object)` or `work(at cells)`. Because it is re-evaluated after every step, it reacts to changes by other robots or the user (dishwasher started meanwhile, so put the dishes back). Every task has a claim key so two robots never do the same job.

**Needs and comfort.** Needs grow over a 07:00–23:00 day (plant water, toilet, trash), meals put dishes on the table, groceries restock the fridge, and residents ask for drinks with an 8-minute deadline (Poisson arrivals). Needs generate job candidates with an urgency. Comfort = 100 × (1 − weighted mess index). Floors and laundry were modelled until v0.5 and removed with the robots that did them.

**The residents (app).** `src/core/resident.ts` adds people (two by default, Miko and Mika) with needs, a mood made of reasons and activities as data (stages at furniture with durations, effects and need restores). They choose by need (utility, seeded), walk on reserved space-time paths like the robots (robots standing still in their way step aside), and what they do changes object state (dishes on the table, the board and knife, the pot, a towel, groceries, drink requests), which `candidates()` turns into jobs. The household clock (`Simulation.houseTime`) runs faster than physical time in the app (32x by day, 255x while they sleep) and equals it in the benchmark; physical motion and measured skills stay real time.

**Allocation.** Once per simulated second, idle autonomous robots are matched to open, unclaimed, statically feasible jobs by greedy maximization of `priority × urgency / (1 + travel_time / 120 s)`. Robots holding items get a stow job first. Idle robots return to their dock. Failed jobs cool down for 60 s.

**Batteries.** Each robot drains its battery while moving or working (100% over its assumed runtime) and at a tenth of that rate while standing; it charges while waiting at its own dock. Policy: an idle robot below 30% goes to charge until 95%; a charging robot above 60% counts as free for jobs; a robot below 10% drops its job and goes to charge (logged as a low-battery stop). A robot without a dock eventually runs flat and stops.

**Preemption.** After the normal assignment, an urgent job nobody idle took (a resident's drink request, priority 3) may interrupt the cheapest suitable robot: one running a lower-priority auto job (including stowing or charging above 30%) with a free hand, chosen by travel time plus a quarter of the work in progress it would throw away. The interrupted job is not stored: its need persists, so the allocator offers it again later, and items in hand are stowed. A switch in the home details popup (and `SimOptions.preempt`) turns this off; the benchmark compares both.

**Motion.** Prioritized cooperative A* in space-time (Silver 2005). Each robot reserves the cells it occupies over time, both cells during a move, and parks at its goal indefinitely. Planners route around reservations, so robots never share a cell or swap. Goals parked on by others are pruned before searching. When blocked, a robot asks idle robots on its path to step aside; after 2 minutes blocked the job fails.

**Build mode and sharing.** Furniture, walls (any inner cell edge; never the outer walls or through furniture) and robots are edited through the public `Simulation` API, which rebuilds the immutable `Grid` and warns about furniture or rooms robots can no longer reach. Three preset homes live in `core/scenario.ts`. A share link carries the layout and robots as deflated JSON in the URL hash (`app/share.ts`), so it works on any static host and nothing is uploaded. Saves, share links and imports from older versions pass through `upgradeHome` (`core/scenario.ts`), which drops retired robots (Rover, Sweeper) and furniture (laundry basket, washing machine) and tells the player what was removed.

**Interruption.** A user command either replaces the queue (the robot stops at the next cell boundary, cancels the current job and releases its claims) or is appended. Items in hand stay in hand and are stowed later.

**Determinism.** Fixed tick (0.25 s), seeded RNG, no wall-clock in the core, so a full day with the same seed and layout reproduces exactly (a unit test checks this).

**Live physics in the house.** When the selected G1 starts a measured skill at 1x (any camera), or while the camera looks closely at it (Side or Eyes) at any speed, `src/app/live/controller.ts` hands that attempt to MuJoCo's official WebAssembly build (single-threaded, so no cross-origin-isolation headers are needed on GitHub Pages) in a Web Worker, through the core's public API: `Simulation.goLive` sets the drawn outcome and clip aside (the seeded draw has already happened, so the day's random stream is unchanged) and the robot keeps working until `finishLive` reports the outcome. The scene is the measured situation itself: `measure/g1/export_live.py` builds it with `measure.py`'s own situation builders (`public/live/<skill>_<bin>.xml` and `.json`, one per measured bin of the eight live skills), with the measured rollout's starting posture, what the program is told (`task`), and the measurement's end-state rule. The skill's program (`measure/g1/programs/*.py`, the source shipped in `skills.json`) runs in the browser through `src/core/program.ts`, a small interpreter for the Python subset the programs use, whose robot API calls are generators so physics steps between them; `src/app/live/physics.ts` implements the API (look with perception noise, rim and top grips, straight-line moves with the measured reach check, carry, close and open with the measured grasp rule). "Take over" (T) hands the right hand to the operator (keyboard, gamepad, MediaPipe hand tracking from the webcam, or touch drags with Open / Grip / Close buttons, `src/app/teleop/`); "Give back" runs the program again from its first line, and the programs are written to skip what is already done. `src/core/teleop.ts` (pure, unit-tested) holds the end-state rule and the watch that ends an operator's attempt. Watering is two-handed: in those scenes the left arm is simulated too and its closed hand follows a second weld target (`left_move`, `left_rest` in the programs; one finger per hand on touch, I/K J/L U/O on the keyboard); the tap lever is a spring-loaded hinge, and `src/app/live/water.ts` tracks the water as quantities with the measurement's rules (`g1lib.Water`): litres in the can, poured into the pot, spilled. The live robot holds its pelvis and legs still and its hand follows a weld target (no whole-body IK, no torque limits), so where the measured whole-body IK leans or bends the knees the live program fails; `npm run bench:live` runs every scene's program in Node and writes the gate `public/live/parity.json`, and those situations play the measured rollout instead. While an attempt is live the house runs at most at real time.

**Drive.** `Simulation.startDrive` takes a G1 out of the job loop; `setDrive` walks it one floor tile at a time in the pushed direction on reserved space-time paths, and `stopDrive` gives it back. Everything else is in the app: `src/app/drive.ts` reads keys, gamepad or the on-screen joysticks every frame (walk mode maps the push to the camera's view) and keeps, for Hands mode, a target point per hand in the torso's frame and the wrist's twist, tilt and turn. `scene/G1Mesh.tsx` poses the model: the walk-mode arms as a gesture, and in Hands mode `scene/armIk.ts` (cyclic coordinate descent over shoulder pitch, roll, yaw and elbow, clamped to the G1's limits, restarting from seed poses when it stalls) bends the arm so the palm reaches the target, which is kept within the arm's reach. It never touches physics or the measured skills.

## Performance

A simulated day with one to three G1s runs in well under a second in Node; `npm run bench` (about 190 days) takes about 100 s.

## Extension points

| Extension       | Where                                                                |
| --------------- | -------------------------------------------------------------------- |
| New object type | `CATALOG` + optional `REACH_HEIGHT` + mesh in `scene/ObjectMesh.tsx` |
| New skill       | `SKILL_LIST` in `core/skills.ts`                                     |
| New job         | `DEFS` in `core/tasks.ts` + candidate generation in `core/needs.ts`  |
| New robot       | `ROBOT_SPECS` + mesh in `scene/RobotMesh.tsx`                        |
| New scenario    | a `Layout` (JSON); build mode exports one                            |
