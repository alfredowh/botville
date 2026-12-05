# Roadmap

Each version is a complete release (see [releases](releases.md)): one headline claim, a figure or demo, and a LinkedIn-ready story. Ideas behind each item live in [`ideas/`](../ideas/). This plan is a proposal; the order can change after each release.

## Where v0.1 stands

- **Works:** job-level supervision, autonomy, collision-free fleets, build mode, fleet planner.
- **Weak spot 1:** every fleet is busy less than 3% of the day ([benchmark](results/benchmark-v0.1.0.md)). The workload is too light, so the planner can only answer _which kinds_ of robots a home needs, never _how many_.
- **Weak spot 2:** robots are symbolic. A skill attempt fails by a dice roll against one assumed success rate per robot; nothing in the home makes it more or less likely, so failures do not matter for play.

## Overview

| Version   | Theme                            | Headline claim (target)                                                                                                     | New deps / decisions                   | Size |
| --------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---- |
| **v0.2**  | Realistic fleet ops              | "Battery runtime and realistic robot speed change which fleet you should buy"                                               | none                                   | M    |
| **v0.3**  | G1 in Botville                   | "A Unitree G1, measured in physics, doing the chores in your home: and failing for reasons you can see"                     | ANTS G1 cell (offline), asset licences | L    |
| **v0.4**  | Your home, shareable             | "Draw your floor plan, share a link, get a fleet recommendation"                                                            | none                                   | M    |
| **v0.5**  | Measured G1, robot-friendly home | "The assumed humanoid is gone: seven G1 skills are programs measured in physics, and your furniture decides what it can do" | none (measure/g1, uv)                  | L    |
| **v0.6**  | G1 only                          | "One robot, measured: the furniture, not the fleet, decides what gets done"                                                 | none (removes Rover, Sweeper, planner) | M    |
| **v0.7**  | Drive it yourself                | "Teleop the G1 in live browser physics, and see your success rate next to the measured program's"                           | @mujoco/mujoco, MediaPipe (approved)   | L    |
| **v0.8**  | Hands on, in the house           | "Watch the G1 do the chore in live physics, take its hand at any moment, give it back"                                      | none (live scenes from measure/g1)     | L    |
| **v0.9**  | A living home                    | "Robots that work around people: avoid, yield, respect quiet hours"                                                         | none                                   | M    |
| **v0.10** | Open robot & skill library       | "Add your own robot from a spec sheet; every number shows its source"                                                       | none                                   | M    |
| **v0.11** | Language supervision             | "Tell the house what you want; the plan is checked before robots move"                                                      | LLM API + key handling (ask)           | M    |
| **v0.12** | Scan your room                   | "From a phone scan to a robot-ready home"                                                                                   | twinkit / scan format (ask)            | L    |
| **v0.13** | Skills from one demo             | "Teach a new household skill from one video" (ANTS)                                                                         | ANTS pipeline (ask)                    | L    |
| **v1.0**  | Accounts & community             | "Share homes, compete on fleet challenges"                                                                                  | backend hosting, auth, privacy (ask)   | L    |
| **v1.x**  | Factory district                 | "Same engine, factory floor: throughput instead of comfort"                                                                 | none                                   | L    |

v0.6 (requested 2026-12-04) narrows Botville to the measured G1: the assumed Rover and Sweeper, floors and laundry, prices and the fleet planner are gone; later versions moved up by one. v0.7 (requested 2026-12-04) adds cameras and teleop in live physics; later versions moved up by one again. v0.8 (requested 2026-12-05) moves teleop into the house: live physics runs the chore you are looking at, with take-over; later versions moved up by one again.

Order logic: v0.2 first, because measured failures only matter once robots are busy. v0.3 makes the robots real, the second half of the core claim. v0.4 to v0.9 are pure TypeScript (plus offline measurement for v0.5, and the approved WebAssembly physics and hand tracking in v0.7) and widen who can use it. v0.10 onwards each needs a decision (API key, data or hosting).

## v0.2: Realistic fleet ops

**Goal:** make capacity matter, so "how many robots?" has a real answer.

- **Workload calibration.** Scale chore durations and frequencies to published household time-use figures and give each embodiment a speed factor vs. a human (today's robots are several times slower). Document the sources; keep the numbers labelled as assumptions.
- **Batteries.** Capacity and drain per second moving/working per robot; docks charge; a `charge` job with rising urgency. ([idea](../ideas/2026-11-28-robot-battery-need.md))
- **Preemption.** Urgent resident requests may interrupt low-priority jobs when no idle robot can make the deadline; interrupted jobs resume. ([idea](../ideas/2026-11-28-preempt-for-requests.md))
- **Robot cost.** Assumed purchase price per embodiment; the planner ranks by "cheapest fleet above a comfort target". ([idea](../ideas/2026-11-29-robot-cost-model.md))
- **Metrics:** requests served on time, uptime, time on charger, cost.

**Benchmark / figure:** comfort vs. fleet cost (Pareto plot); ablation of preemption on/off (on-time requests vs. jobs done).
**Done when:** at least one fleet is busy over 30% of the day, and the cheapest good fleet differs from v0.1's answer or the report explains why not.

**Outcome (2026-11-29, [benchmark](results/benchmark-v0.2.0.md)):** built as planned. A person needs 81 min/day for this home's chores (ATUS-based target about 90). At the default 4× work factor the busiest robot works 22% of the day, so the 30% bar is only passed when robots are slower (6× and 8×); the cheapest fleet that meets the targets is still Humanoid + Sweeper at 4×, and becomes Rover + Humanoid + Sweeper at 6× and 8×. Preemption raises on-time drinks for a single humanoid from 77% to 96%.

## v0.3: G1 in Botville

**Goal:** a Unitree G1 does Botville's own chores (not the ANTS bowl-to-plate cell), measured in MuJoCo physics, visible in the Botville scene, with failures that have causes and consequences. ([idea](../ideas/2026-11-28-physics-skill-backend.md))

### One geometry, two worlds

The Botville map stays a grid, but every object involved in a measured skill gets a **metric, articulated model** that is the single source of truth for both worlds:

```
Botville catalog (dims, heights, slots, articulation)
   ├─► MJCF generator ─► MuJoCo station: G1 + this furniture + these items   (ANTS, offline, uv)
   └─► three.js detail model in Botville style                              (browser)
```

- **Stations are Botville scenes, not the ANTS cell:** the dining table with its dirty dishes at their slots, the dishwasher with a pull-out rack, the kitchen cabinet with shelves at 0.9 / 1.3 / 1.6 m, the fridge with a hinged door. Same dimensions as in Botville.
- **The scene switches to true metric scale.** v0.1 draws furniture 1.3x enlarged (`M` in `ObjectMesh.tsx`); next to a real 1.32 m G1 that would lie about reach.

### Engines (decided 2026-11-29)

- **Physics measurement: MuJoCo**, reusing the ANTS G1 stack. Unity (PhysX) and Godot physics are game-grade for dexterous grasping and would mean rebuilding the G1 stack.
- **Game: stays TypeScript + three.js in the browser** (one link, any device). Godot only if Botville ever becomes a downloadable desktop game.
- **Blender for assets:** each furniture piece modelled once at real size with its moving parts, exported as glTF for three.js and as collision meshes for MuJoCo; also for polished renders of recorded clips.
- **Later, optional:** MuJoCo WebAssembly for a live re-run in the skill inspector; Isaac Lab or MJX only if large-scale learning or photoreal camera data is needed (Botville would still only read tables and clips).

### Findings from the lab check (2026-11-29, [`lab/g1_station`](../lab/g1_station/))

A G1 at Botville's dining table in MuJoCo, with a whole-body reach check:

- From Botville's standing spot (0.30 m from the edge) the G1 reaches only the dish right in front of it (about 0.48 m from the pelvis; 0.70 m when it may lean). **Reach is per item, not per table:** surfaces need item slots and a map of which standing cell serves which slot, and the stand-off becomes a per-furniture parameter.
- **Flat plates cannot be top-pinched** (the Dex3 fingers hit the table); bowls can. Measured skills start with bowls and cups, and "plate rim too low for a pinch" becomes a failure with a cause.
- The same layout numbers drive both worlds, and with Botville's colours the MuJoCo render reads as the same room. Botville's 1.3× furniture scale must go.
- The G1 meshes are about 31 MB of STL: decimate to glTF before shipping; the model is BSD 3-Clause (ship the notice, no endorsement implied).

### Offline measurement (in ANTS, run with uv)

- Reuse the ANTS G1 stack: 29-DoF G1 with Dex3 hands, Cartesian hand control with IK, the deterministic gait with whole-body IK for walking, the twin, the failure catalog.
- For each measured skill, sweep **context bins** that Botville can compute from the home: surface height, item depth on the surface, clutter, item size class, stand-off distance. Several seeds per bin.
- Output, versioned and committed to Botville: `skill-models/g1.json` (per bin: runs, successes, counts per failure mode, duration p50/p90, ANTS commit and seeds) and **trajectory clips** (joint angles of the G1 plus item poses over time, compact JSON) for successes and for every failure mode.
- First measured chain, one complete job: **clear the table → load the dishwasher → put dishes away** (closest to the existing cell tasks: pick, drawer, shelf). Other skills stay "assumed" and say so.

### In the sim (`src/core`)

- The skill attempt in `sim.ts` (today: `skillDuration()` and `rng.next() > successRate`) calls a `SkillModel` instead: `estimate(spec, skill, context) -> { seconds, outcome, clip, source }`. Outcomes are drawn from the table with the seeded RNG, so the sim stays deterministic and a day still runs in about a second.
- Outcomes have consequences: `miss` (time lost, retry), `drop` (the item lands on the floor as new mess), `stuck` (the robot asks you for help), `unreachable` (greyed out before it starts: _"measured 0/40 at 1.6 m on G1"_).
- **"G1 (measured)"** is a new robot next to the archetypes, with reach and payload from the robot model and spec sheet.

### What you see (`src/app`)

1. **Map view (as today):** the G1 is a real G1 model (simplified mesh, Botville colours) walking along its A* path with a recorded gait cycle.
2. **At the object:** the camera can follow; the table shows the actual dishes; the G1 plays back the recorded arm and hand motion for the drawn outcome, and the dishes move with it. A drop shows the plate falling, and the mess stays.
3. **Skill inspector:** click the robot or a log entry: _"Measured on G1: 34/40 at 0.72 m. This attempt: grasp missed the rim by 2.8 cm"_, the replay, and the raw MuJoCo render of the same clip next to it.
4. **Escalation:** a stuck robot raises a help request; you choose retry, hand off to another robot, skip, or move the object. The planner reports "help requests per day" per fleet.

**Honest limits (shown in the UI and docs):** legs are kinematic (no balance), grasps use the weld assist (no slip), right arm only at first, playback snaps items to the clip's poses within a bin, contexts outside the swept range fall back to "assumed".

**Benchmark / figure:** archetype humanoid vs. measured G1 in the same apartment (comfort, help requests, jobs it cannot do); a GIF of the G1 clearing the table and dropping a plate.
**Done when:** the dish chain runs end to end with measured outcomes and visible playback in the deployed page, the benchmark is re-run, and the G1 model and item asset licences allow publishing (checked before shipping).

**Outcome (2026-11-29, [benchmark](results/benchmark-v0.3.0.md)):** picking from the table and shelving are measured (physics rollouts, 20 per situation) and play in the scene; loading the dishwasher is still assumed. The G1 reaches shelves up to 1.3 m, so it cannot put dishes away in this apartment; G1 + Sweeper scores 77.8 vs 91.8 for the assumed humanoid + sweeper, with 0.2 help requests a day. The G1 model ships without the wordmark, with the BSD-3 licence and a no-endorsement notice.

## v0.4: Your home, shareable

**Goal:** people design their own home and share it; the most viral release.

- **Wall and room editing:** draw and remove walls, paint rooms, resize the lot. ([idea](../ideas/2026-11-28-build-mode-walls-and-sharing.md))
- **Share link:** the layout compressed into the URL hash; opening the link loads the home.
- **Preset homes:** studio, family house, shared flat, so the benchmark is not one apartment. ([idea](../ideas/2026-11-29-preset-homes.md))
- **Fast first load and phones:** lazy-load the planner, build panel and G1 assets, split bundles, touch controls. ([idea](../ideas/2026-11-28-bundle-size.md))

**Benchmark / figure:** fleet ranking across the preset homes (does the best fleet depend on the home?).
**Done when:** a home built on a phone can be shared and opened elsewhere with identical results for the same seed.

**Outcome (2026-11-29, [benchmark](results/benchmark-v0.4.0.md)):** wall editing, three preset homes and share links work end to end, checked on desktop and at phone width (a shared link reproduces the home exactly; the same seed gives the same day). Humanoid + Sweeper is the cheapest fleet meeting the targets in all three homes. Not done: room painting, resizing the lot, touch-specific controls, and a much smaller first load (three.js dominates; the panels now load on demand).

## v0.5: Measured G1, robot-friendly home

**Goal:** no assumed humanoid abilities left. Requested 2026-11-30: collect household skills as code-as-policy programs for the G1 with the palm-down gripper pose of the ANTS deployment, and replace the simplified humanoid.

- **Skills as programs** (`measure/g1/programs`): pick and shelve a bowl, take a can from the fridge and serve it, load and unload the dishwasher rack, lift a trash bag, on a small robot API modelled on the ANTS recovery API, with a wrist-camera second look before grasping.
- **Physics fixes:** motor torque limits enforced and the carried load not compensated (so payload is measured); the kinematic base no longer absorbs arm torques.
- **G1 replaces the humanoid** everywhere (fleets, saves and share links); reach and payload come from the rollouts.
- **Robot-friendly furniture:** cabinet, fridge, wardrobe and bin each have a variant a short robot can serve; reach, payload and coverage now depend on the actual piece. ([idea](../ideas/2026-11-30-robot-friendly-furniture.md))

**Outcome (2026-11-30, [benchmark](results/benchmark-v0.5.0.md)):** measured reach 1.1 m and payload 3 kg. As furnished, no fleet meets the targets (best 77.9); putting dishes away, drinks, trash and laundry have no robot. Robot-friendly, G1 + Sweeper reaches 92.0 comfort but 71% of drinks on time (the 1.05 m fridge shelf works 7 times in 20, so it asks for help 3.2 times a day); the cheapest fleet meeting both targets is Rover + Sweeper ($26k), with the rover still assumed. Folding laundry stays uncovered (two arms and 3.5 kg). Not done: the hinged fridge door, the left hand, cloth, a measured rover.

## v0.6: G1 only

**Goal:** requested 2026-12-04: release a Botville with only the measured G1, and no fleet planner optimization.

- **Remove the assumed robots:** Rover and Sweeper, their meshes, glyphs and specs; no prices anywhere.
- **Remove what only they did:** floors (vacuuming) and laundry (basket, washing machine, folding, wardrobe shelf) leave the needs, comfort, skills and catalog.
- **Remove the fleet planner** (panel, Web Worker, cost ranking and targets).
- **Old saves, share links and imports** drop retired robots and furniture and say what was removed.
- **Visible robot-friendly marker:** the v0.5 floor ring was hidden under tall furniture.

**Benchmark / figure:** comfort per home, as furnished vs robot-friendly, 1 and 2 G1s.

**Outcome (2026-12-04, [benchmark](results/benchmark-v0.6.0.md)):** done as planned. A person needs 33 min/day for the remaining chores. As furnished, one G1 lifts comfort from 60.2 to 72.8 and serves no drinks (cabinet, drinks shelf and full bag out of measured reach and payload); robot-friendly it reaches 94.9 with 72% of drinks on time. Two or three G1s do not raise on-time drinks (65%, 74%): the bottleneck is the 7-in-20 can grasp from the 1.05 m shelf ([idea](../ideas/2026-12-04-fridge-can-grasp.md)).

## v0.7: Drive it yourself

**Goal:** requested 2026-12-04: zoom to the G1 doing a task or see through its eyes; teleoperate it with a joystick, the keyboard or the hands (webcam, as in ANTS/hurobo), in full physics in the browser, with success monitoring per task.

- **Cameras:** Home, Follow, Eyes.
- **Live physics:** MuJoCo's official WebAssembly build (single-threaded, works on GitHub Pages), scene exported from `measure/g1` with the measured skills' physics and grasp rule.
- **Inputs:** keyboard, gamepad, webcam hand tracking (MediaPipe, self-hosted, CPU).
- **Success monitor:** a verdict with the cause per attempt, session rate with a Wilson interval next to the measured program's rate, JSON export.

**Outcome (2026-12-04, [benchmark](results/benchmark-v0.7.0.md), [lab notes](../lab/teleop/README.md)):** built as planned for three tasks (a bowl at the table; a can from the robot-friendly fridge's 1.05 m shelf, where entering with the hand above about 1.18 m scrapes the shelf above; a bowl from the dishwasher rack, where the near rim puts the thumb on the rack's front wall). The G1 stands still with a compliant waist; a rigid waist could not reach into the fridge at all. In headless Chrome the physics is ready in about 4 s and runs at about 500 steps/s (real time); Node measures about 6,000 steps/s for the scene. The browser build matches the Python MuJoCo of the measurements on the same script (wrist within 4.8 mm, bowl within 0.01 mm). Household results unchanged. Not done: a real gamepad and a person at a webcam have not been tried yet, and no human success rates are reported.

## v0.8: Hands on, in the house

**Goal:** requested 2026-12-05: no separate teleop mode. Zoomed in on a G1 doing a real household task (Side or Eyes camera), you see it do the task in live physics, driven by its code-as-policy program, and you can take over the hand (keyboard, gamepad, webcam hand, touch) and give it back. Start with real chores: clear the table and put the dishes where they belong, take a can from the fridge and hand it to the person, fill the watering can and water the plants (two-handed: two-finger touch).

- **Live attempts in the house:** the core hands a measured attempt to live physics and takes back the outcome (`goLive` / `finishLive`); scenes exported per measured bin from `measure.py`'s situation builders; programs run in the browser by a small interpreter; take over / give back with re-entrant programs.
- **Side camera**, touch input (drag, Reach slider, Open / Grip / Close).
- **Hand the drink to the resident** on the sofa (measured handover into the palm).
- **Watering, two-handed:** a watering can, a sink with a lever tap the left hand pushes, pouring over the pot; the left arm in the measurement and in live physics; two-finger touch.

**Benchmark / figure:** live vs measured per situation (`npm run bench:live`); the household benchmark re-run (the handover replaces setting the can down). A GIF: the G1 takes a can from the fridge in live physics, you take over, it hands the can to the resident.

## v0.9: A living home

**Goal:** human-aware robots, and a scene that feels alive.

- **Residents as agents** with daily schedules; they occupy cells in the reservation table with the highest priority. ([idea](../ideas/2026-11-28-residents-as-agents.md))
- **Needs at the resident's location** (a mess where they ate, a request from where they sit).
- **Quiet hours and no-go rules:** "don't clean the bathroom while someone showers", set per room in the UI.
- **Metrics:** close passes to people, rule violations, waits caused by people.

**Benchmark / figure:** a side-by-side GIF of a G1 yielding in a hallway; comfort and on-time drinks with 1 vs. 3 residents.

## v0.10: Open robot & skill library

**Goal:** turn the hand-written catalog into data, so others can add robots, skills and furniture.

- **Robot editor:** create a robot from a spec sheet (speed, reach, payload, arms, battery, price); import/export as JSON. ([idea](../ideas/2026-11-29-custom-robot-editor.md))
- **Skill registry as data** on top of v0.3's `SkillModel`; more measured skills and a second measured robot (e.g. a one-arm mobile manipulator).
- **Source badges** on every number in the UI: assumed, from a spec sheet, measured.

**Done when:** v0.6's behavior is reproduced exactly by the data-driven registry (same benchmark numbers), plus one user-made robot works end to end.

## v0.11: Language supervision

- "Make the house ready for guests at 18:00" → an LLM proposes a job plan over the existing job types; the simulator checks every step against preconditions and robot limits before you approve. ([idea](../ideas/2026-11-28-natural-language-commands.md))
- **Decisions needed:** which model and who pays (bring-your-own-key in the browser vs. a small proxy server).

## v0.12: Scan your room

- Import a room scan into walls, rooms and catalog objects; keep scanned meshes for rendering. ([idea](../ideas/2026-11-28-real2sim-import.md))
- Furniture models from the web (e.g. retailer CAD) only where the license allows it.
- **Decisions needed:** scan format (phone room-scan export vs. twinkit output), and how much articulation (doors, drawers) to support.

## v0.13: Skills from one demonstration

- Record a task, convert it with ANTS into a skill, harden it in simulation on the v0.3 stations, and register it as a new affordance on a furniture type. ([idea](../ideas/2026-11-28-demo-to-skill.md))

## v1.0: Accounts & community

- Accounts, saved homes, a public gallery, remixing other people's homes.
- **Fleet challenges:** "keep this home above 90 comfort at the lowest fleet cost", with a leaderboard. ([idea](../ideas/2026-11-29-fleet-challenges.md))
- **Decisions needed:** hosting and auth provider, data and privacy policy, moderation. Monetization ideas (pro planner, vendor robot packs) are recorded here, not built.

## v1.x: Factory district

- Same engine with an industrial pack: conveyors, shelves, machines with cycle times, mobile robots and arms; needs become production orders; comfort becomes throughput. ([idea](../ideas/2026-11-28-factory-district.md))
- The ANTS G1 cell tasks (order picking, machine tending) become factory stations.

## Every release

- Lint, typecheck, tests, build; manual walk-through ([checklist](releases.md)).
- `npm run bench` re-run on the tagged code; README headline only from logged results.
- CHANGELOG entry, new demo GIF/video, idea files marked `done in vX`.
