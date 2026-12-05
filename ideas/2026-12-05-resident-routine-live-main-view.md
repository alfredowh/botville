# A resident who cooks and eats, real objects, and live physics in the main view

**Context.** User request (2026-12-05), after v0.8.1. The house view should show the G1 really doing its jobs, in live physics, not only when zoomed in. Today dishes appear on the table at fixed meal times with nobody cooking, so between meals there is nothing to clear and "Clear the table" cannot be chosen; the resident is a figure on the sofa who only asks for drinks; held items the G1 has no measured skill for are drawn as boxes (the watering can was a cube in v0.8). Today the main view replays the recorded physics rollout behind each attempt; live MuJoCo runs only in the Side and Eyes cameras.

**Idea.** Decisions taken with the user:

1. **Live physics for the selected G1 in any camera.** Every measured job of the selected G1 runs live (MuJoCo WebAssembly) wherever the camera is; the house runs at real time while it works. Other G1s replay recorded rollouts.
2. **The resident's full routine at once.** A resident walks the home on a daily schedule: takes food from the fridge, cuts it on a cutting board at the counter, cooks at the stove, eats at the table, then rests on the sofa (and still asks for drinks). They leave a plate, cup and cutlery on the table and a knife and cutting board on the counter. The G1 clears the table and the counter, in live physics. The resident's own actions are timed animations with real objects, no physics.
3. **Real-looking objects modelled in code** (three.js shapes; no downloaded models): watering can, plate, bowl, cup, cutlery, knife, cutting board, pot, pan, food. The same dimensions feed the physics scenes, so what is drawn is what the G1 grasps.
4. **Order:** v0.8.1 (phone fixes, released), then finish the two-handed watering (see `2026-12-05-finish-two-handed-watering.md`; brings the real watering can), then this.

**Why it matters.** The pitch is supervising a robot at the level of jobs; seeing the jobs come from somebody's day, and seeing the G1 actually do them in physics, is the demo. It also makes the counter a real benchmark: a knife and a flat board are hard grasps.

**Sketch.**

- _Core (`src/core`, deterministic, tested):_ a `Resident` with a seeded daily schedule of activities (go to, act for a duration, place or take items); grid paths; robots treat the resident as a moving obstacle in their space-time plans. Meals then come from the routine instead of fixed times. Items on furniture become typed (plate, cup, fork, knife, board) instead of a dish count; `clearTable` and a new `clearCounter` job take them to the dishwasher or sink.
- _Measured skills (`measure/g1`):_ new programs for a knife (thin handle, pinch at the handle) and a cutting board (flat: slide to the counter edge, then grip the overhang, or a side pinch); 20 seeds per situation, perception noise as for watering. Live scenes exported for each.
- _Live physics:_ start the live attempt for the selected robot regardless of camera; keep the recorded clip for the others; the live panel stays available.
- _Objects:_ one module of object dimensions shared by `G1Mesh`/`ObjectMesh` and the export; meshes from lathe/extrude shapes.
- _Resident view:_ an original stylised figure with walk, cut, stir, eat and sit poses.
- Gates: unit tests for the schedule and the job generation, live tests for the new skills, `npm run bench` re-run (the comfort model changes), docs and README updated.

**Status.** planned for v0.10 (after the watering in v0.9)
