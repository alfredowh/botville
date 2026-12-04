# lab/teleop: G1 teleop in browser physics (spike, not shipped)

Goal (requested 2026-12-04, planned for v0.7): drive the G1 yourself, with a gamepad, the keyboard or your hand in front of the laptop webcam, in **live MuJoCo physics in the browser**, and see per attempt whether the task was done, plus a running success rate next to the G1's measured autonomous rate.

## Decisions so far

- **Physics:** DeepMind's official `@mujoco/mujoco` WebAssembly build (4.1.0, Apache-2.0), single-threaded, so it runs on GitHub Pages without cross-origin-isolation headers. About 1.6 MB gzipped; loaded only when teleop opens. Research notes and sources: see the session report summarised in the v0.7 roadmap entry.
- **Same physics as the measured skills** (`measure/g1/g1lib.base_spec`): base and legs kinematic (baked into the model here: pelvis fixed at the manipulation stance, legs, waist and idle left arm rigid at the home pose), right arm and right Dex3 hand simulated with ANTS' armature and damping, the same grasp-assist weld (on when the closed pad is within 2.5 cm of the grasp feature). So "teleop success" and "measured success" use the same grasp rule.
- **Arm control:** a mocap body `hand_target` welded to the right wrist; the input moves it. The wrist orientation is held at the ANTS palm-down top pinch (`meta.json` `pinch_quat`); the input steers position, pinch open/close and the closing direction.
- **Hand tracking:** MediaPipe Tasks Vision HandLandmarker in the browser (the model `../ANTS/hurobo` uses), from npm, model file self-hosted (no runtime download from Google); webcam frames never leave the laptop. As in hurobo: the thumb-index midpoint is the hand position, the thumb-index distance the pinch. Not added yet.

## Run it

```bash
cd lab/teleop
npm install
npm run setup     # self-host MediaPipe (copies the runtime and the hand model; hurobo's cache if present)
npm run dev       # http://127.0.0.1:5174/
npm test          # scripted teleop in Node: done, miss, collision, drop
```

Keyboard: W/S A/D R/F move the pinch point, hold Space to close, Shift for fine moves. Gamepad: left stick, right stick up/down, right trigger closes. Hand: thumb-index pinch closes, move the hand to steer, closer to the camera reaches forward, K re-centres. N starts a new attempt.

Inputs status (2026-12-04): keyboard and gamepad mapped (gamepad not tried with a real pad yet); hand tracking runs on the CPU and was checked headless with a hurobo phone clip as a fake webcam (tracked, steered, pinch 0 to 71 %, holds still when the hand is lost). Not yet tried with a person at a webcam.

## Files

- `export_scene.py`: builds the scene from `measure/g1` and writes `public/scene/` (XML, decimated collision meshes 26.3 MB -> 2.3 MB, `meta.json`). Run: `cd measure/g1 && uv run python ../../lab/teleop/export_scene.py`.
- `bench.mjs`: steps per second of that scene in the WebAssembly build (Node). Run: `cd lab/teleop && npm install && npm run bench`.

## Measured so far (Python MuJoCo 3.3.0, the exported scene)

- 15,000 steps/s on this machine (real time needs 500 at the 2 ms step).
- Tracking: with the palm-down pinch orientation the pad reaches a point 6 cm above the bowl's near rim with 0.0 mm error (closing forward), 7.3 mm closing sideways.
- WebAssembly (`@mujoco/mujoco` 4.1.0 single-threaded, Node 26, this machine, [`results/bench-2026-12-04.json`](results/bench-2026-12-04.json)): **about 6,000 steps/s, about 12× real time**; compiling the XML with its convex hulls takes about 2.3 s (a precompiled MJB could cut that). Python exported with MuJoCo 3.3.0, the browser runs 4.1.0: contacts at the end 32 vs 35, so grasp outcomes must be compared between the two before teleop rates are put next to measured ones.

- **Parity, Python 3.3.0 vs WebAssembly 4.1.0** (`parity/`: the same open-loop script, approach the rim, close, weld at a fixed step, lift, carry sideways, 5000 steps): wrist at most 1.2 mm apart (mean 0.04 mm), bowl 0.02 mm apart at the end, the same contact counts. So browser teleop and the measured Python rollouts run the same physics. Re-run: `uv run python ../../lab/teleop/parity/run_py.py` (in `measure/g1`) and `node parity/run_wasm.mjs` (here).

## Plan

1. ~~Bench in WebAssembly~~: done, about 12× real time.
2. **Worker + render:** physics in a Web Worker (8 to 9 steps per 60 Hz frame, accumulator with a catch-up cap); body poses posted each frame; rendered with the existing G1 glTF in a three.js view (an "Eyes" camera from the head and a side view).
2b. ~~Worker + render~~: done. Checked in headless Chrome (software rendering): physics ready in 3.7 s, about 500 steps/s (real time), a scripted grasp ends "done", no console errors.
3. **Inputs:** keyboard (WASD + R/F height, Space pinch), gamepad (Gamepad API: left stick x/y, triggers height and pinch), hand (MediaPipe, with a calibration step: a box in the camera image maps to the reachable box in front of the G1).
4. **Success monitor:** per attempt a verdict with the cause: done (bowl lifted 5 cm above the table and held 1 s with the grasp active), missed (pinch closed farther than 2.5 cm from the rim), dropped (grasp released above the table), knocked over (bowl tilted > 45°), timed out. Session table per task: attempts, successes, Wilson 95% interval, mean time, next to the measured autonomous rate for the same situation; JSON export.
5. **More tasks:** can from the 1.05 m fridge shelf, bowl into the dishwasher rack (scenes from the same builders).
6. **Promote to `src/`** when wired into the home (Teleop button in the robot panel, scene chosen from the furniture the G1 stands at) and tested.
