# lab/teleop: G1 teleop in browser physics (spike, not shipped)

Goal (requested 2026-12-04, planned for v0.7): drive the G1 yourself, with a gamepad, the keyboard or your hand in front of the laptop webcam, in **live MuJoCo physics in the browser**, and see per attempt whether the task was done, plus a running success rate next to the G1's measured autonomous rate.

## Decisions so far

- **Physics:** DeepMind's official `@mujoco/mujoco` WebAssembly build (4.1.0, Apache-2.0), single-threaded, so it runs on GitHub Pages without cross-origin-isolation headers. About 1.6 MB gzipped; loaded only when teleop opens. Research notes and sources: see the session report summarised in the v0.7 roadmap entry.
- **Same physics as the measured skills** (`measure/g1/g1lib.base_spec`): base and legs kinematic (baked into the model here: pelvis fixed at the manipulation stance, legs, waist and idle left arm rigid at the home pose), right arm and right Dex3 hand simulated with ANTS' armature and damping, the same grasp-assist weld (on when the closed pad is within 2.5 cm of the grasp feature). So "teleop success" and "measured success" use the same grasp rule.
- **Arm control:** a mocap body `hand_target` welded to the right wrist; the input moves it. The wrist orientation is held at the ANTS palm-down top pinch (`meta.json` `pinch_quat`); the input steers position, pinch open/close and the closing direction.
- **Hand tracking:** MediaPipe Tasks Vision HandLandmarker in the browser (the model `../ANTS/hurobo` uses), from npm, model file self-hosted (no runtime download from Google); webcam frames never leave the laptop. As in hurobo: the thumb-index midpoint is the hand position, the thumb-index distance the pinch. Not added yet.

## Status

**Superseded (2026-12-05):** the separate teleop overlay is gone. Live physics now runs inside the house view (`src/app/live/`): when you look at a G1 with the Side or Eyes camera as it starts a measured skill, the skill's own program drives the hand in the scene of that measured situation (`public/live/`, `measure/g1/export_live.py`), and you can take over and give back. The scripts here (`bench.mjs`, `parity/`) now load `public/live/pickDishes_f045_l015_s075`; their logged results below were taken with the old v0.7 `table_bowl` scene. The notes below describe v0.7.

**Promoted to the app (2026-12-04):** teleop now lives in `src/app/teleop/` (physics worker, view, inputs, overlay) and `src/core/teleop.ts` (success monitor), opened with the Teleop button of a selected G1; the scene is exported by `measure/g1/export_teleop.py` into `public/teleop/scene/`, MediaPipe is self-hosted by `scripts/setup-teleop.ts`. Tests: `tests/core/teleop.test.ts`, `tests/app/teleop.test.ts`. What stays here: the WebAssembly benchmark (`bench.mjs`) and the Python vs WebAssembly parity check (`parity/`).

**Tasks (2026-12-04), each from a measured situation** (`measure/g1/export_teleop.py` `TASKS`):

| Task | Situation | Measured program | What makes it hard in teleop (from the scripted tests) |
| --- | --- | --- | --- |
| Bowl at the table | bowl 0.45 m ahead, 0.18 m to the right, table 0.75 m | 20/20 (nearest bin) | little: pressing on the table harder than 30 N is a collision |
| Can in the fridge | robot-friendly drinks shelf 1.05 m, fridge front 0.20 m ahead | 7/20 | a corridor under the shelf above: entering with the pad above about 1.18 m scrapes the wrist |
| Bowl in the dishwasher | upper rack at 0.55 m, 10 cm walls | 16/20 | at the near rim the open thumb hits the rack's front wall; the far rim works |

Since the fridge task the waist gives way (springs toward the home pose, 120 Nm/rad); with a rigid waist the hand cannot reach into the fridge. Every attempt starts with the hand at the task's ready point (simulated during reset, not counted). The JSON export carries every attempt's trajectory at 10 Hz.

**Not yet tried:** a real gamepad, a person at a webcam (only a hurobo clip as fake webcam), success rates from people. A first operator session (5 attempts per task, each input) would give the first human numbers next to the measured ones.

## Measured so far (Python MuJoCo 3.3.0, the exported scene)

- 15,000 steps/s on this machine (real time needs 500 at the 2 ms step).
- Tracking: with the palm-down pinch orientation the pad reaches a point 6 cm above the bowl's near rim with 0.0 mm error (closing forward), 7.3 mm closing sideways.
- WebAssembly (`@mujoco/mujoco` 4.1.0 single-threaded, Node 26, this machine, [`results/bench-2026-12-04.json`](results/bench-2026-12-04.json)): **about 6,000 steps/s, about 12× real time**; compiling the XML with its convex hulls takes about 2.3 s (a precompiled MJB could cut that). Python exported with MuJoCo 3.3.0, the browser runs 4.1.0: contacts at the end 32 vs 35, so grasp outcomes must be compared between the two before teleop rates are put next to measured ones.

- **Parity, Python 3.3.0 vs WebAssembly 4.1.0** (`parity/`: the same open-loop script, approach the rim, close, weld at a fixed step, lift, carry sideways, 5000 steps): with the rigid waist the wrist was at most 1.2 mm apart (mean 0.04 mm); with the compliant waist (since 2026-12-04, needed for the fridge) at most 4.8 mm (mean 0.19 mm); the bowl 0.01 to 0.02 mm apart at the end, the same contact counts. So browser teleop and the measured Python rollouts run the same physics. Re-run: `uv run python ../../lab/teleop/parity/run_py.py` (in `measure/g1`) and `node lab/teleop/parity/run_wasm.mjs` (repo root).

## Plan

1. ~~Bench in WebAssembly~~: done, about 12× real time.
2. **Worker + render:** physics in a Web Worker (8 to 9 steps per 60 Hz frame, accumulator with a catch-up cap); body poses posted each frame; rendered with the existing G1 glTF in a three.js view (an "Eyes" camera from the head and a side view).
2b. ~~Worker + render~~: done. Checked in headless Chrome (software rendering): physics ready in 3.7 s, about 500 steps/s (real time), a scripted grasp ends "done", no console errors.
3. **Inputs:** keyboard (WASD + R/F height, Space pinch), gamepad (Gamepad API: left stick x/y, triggers height and pinch), hand (MediaPipe, with a calibration step: a box in the camera image maps to the reachable box in front of the G1).
4. **Success monitor:** per attempt a verdict with the cause: done (bowl lifted 5 cm above the table and held 1 s with the grasp active), missed (pinch closed farther than 2.5 cm from the rim), dropped (grasp released above the table), knocked over (bowl tilted > 45°), timed out. Session table per task: attempts, successes, Wilson 95% interval, mean time, next to the measured autonomous rate for the same situation; JSON export.
5. **More tasks:** can from the 1.05 m fridge shelf, bowl into the dishwasher rack (scenes from the same builders).
6. **Promote to `src/`** when wired into the home (Teleop button in the robot panel, scene chosen from the furniture the G1 stands at) and tested.
