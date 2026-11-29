# Measuring Botville skills on the Unitree G1

This folder produces everything Botville v0.3 needs for the measured G1:

| Output                                                     | Made by         | What                                                                                    |
| ---------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------- |
| `src/data/g1/skills.json`                                  | `measure.py`    | outcome counts and durations per situation ("bin") for `pickDishes` and `putAwayDishes` |
| `public/g1/clips/*.json`                                   | `measure.py`    | one recorded rollout per bin and outcome: joint angles, pelvis pose, bowl track         |
| `public/g1/g1.gltf.json`, `joints.json`, `clips/walk.json` | `export_glb.py` | the robot model for three.js, the joint order and standing pose, a walking cycle        |
| `public/g1/LICENSE-unitree.txt`, `NOTICE.md`               | `export_glb.py` | the model's BSD-3 licence and source                                                    |
| `docs/images/g1-*.png`, `g1-measured.mp4`                  | `render.py`     | MuJoCo renders of measured clips                                                        |

## Run

The robot model comes from the ANTS checkout next to this repo (read-only): `../ANTS/sims/unitree_rl_gym`. Set `ANTS_ROOT` to use another path.

```bash
cd measure/g1
uv sync                                    # Python 3.10, MuJoCo 3.3.0, mink 0.0.13 (pinned in uv.lock)
uv run python measure.py                   # 20 seeds per bin; about 3 minutes on 16 cores
MUJOCO_GL=egl uv run python export_glb.py  # about 1 minute; --with-logo keeps the torso wordmark
MUJOCO_GL=egl uv run python render.py      # needs the clips from measure.py
cd ../.. && npx biome format --write src/data/g1/skills.json public/g1/joints.json
```

The clips in `public/g1/clips/` are generated data (minified JSON), excluded from Biome.

`uv run python measure.py --seeds 4 --skills pickDishes` is a quick check. Behind a proxy that `uv` cannot resolve: `HTTPS_PROXY= https_proxy= uv sync`.

## What "measured" means here

A rollout is a **physics simulation in MuJoCo**, set up like the ANTS G1 cell:

1. **Plan.** Whole-body IK (mink) computes keyframes for where the robot _believes_ the bowl or shelf is: the true position plus Gaussian perception noise (1.5 cm in x and y, 0.5 cm in height for shelves). The feet stay fixed, the centre of mass stays over the feet, the torso leans only when the arm alone cannot reach, and the working arm, hand and torso keep clear of the furniture (2 cm, the hand 4 mm).
2. **Play.** The keyframes are interpolated in joint space at up to 1.5 rad/s. Base and legs are kinematic (no balance simulation, as in ANTS); waist, arms and hands are PD-tracked with gravity compensation.
3. **Grasp.** A weld locks the bowl to the wrist when the closed pinch is within 2.5 cm of the bowl rim (the ANTS grasp assist). Slip is not simulated.
4. **Judge.**
   - `ok`: the bowl is lifted at least 5 cm (pick), or rests upright on the shelf (put).
   - `miss`: no grasp, the bowl was not lifted, or it fell or tipped.
   - `collision`: an arm link or the torso pressed more than 4 mm into the furniture, the held bowl did, or the hand did by more than 1.5 cm. Fingertips may brush the table while grasping.
   - `unreachable`: IK cannot bring the pinch within 1.5 cm of a believed keyframe target (3 cm when placing), or the centre of mass leaves the feet.

`seconds` is the simulated duration of the motion (reach, grasp, lift or place, retreat), **not** including perception, planning or walking.

### The situations

- **`pickDishes`:** a bowl (rim radius 8 cm, 5.5 cm high, about the LIBERO bowl used in ANTS) on Botville's dining table (0.75 m). The pelvis stands 0.15 m from the table edge.
  - Bins: forward distance pelvis to bowl centre {0.25, 0.35, 0.45, 0.55, 0.65, 0.75} m × sideways offset {0, 0.15, 0.30} m towards the working (right) hand.
  - Grip: a top-down rim pinch on the rim nearest the robot (ANTS grip).
- **`putAwayDishes`:** the robot holds the bowl and puts it 12 cm deep onto a shelf of Botville's tall cabinet (0.6 m wide, shelves 35 cm apart).
  - Bins: shelf height {0.9, 1.1, 1.3, 1.5, 1.6, 1.8} m.
  - Stand-off: each height tries standing 0.20 m and 0.28 m from the cabinet and keeps the better one (`standoffM` in the bin), as a person would step closer or back.
  - Grip: the hand level, fingers forward, pinching the bowl's right rim.

## Coordinate frames

- **MuJoCo / robot frame:** origin on the floor between the feet, x forward, y left, z up. `root` in clips and `rootStand` in `joints.json` are the pelvis pose in this frame (position, quaternion x y z w). Assign it to the `pelvis` node.
- **three.js:** the GLB's top node `G1` rotates the robot frame into three.js. three = (mj_y, mj_z, mj_x): Y up, the robot faces +Z, its left is +X.
  - Clip `item` positions (bowl centre) are already in three.js coordinates in this frame. Add them under the same parent as `G1`, without `G1`'s rotation.
  - Body nodes keep MuJoCo's local transforms. A hinge body has `extras.joint` and `extras.axis`; apply an angle q as `node.quaternion = rest * axisAngle(axis, q)`.
  - Checked: GLB forward kinematics equal MuJoCo's body positions (max error < 1e-12 m).
- **Mirroring:** `lateralM` is towards the working hand. For a bowl on the other side, mirror the situation (the robot would use its left hand).
- **Walk cycle:** `walk.json` is a steady gait cycle with the forward progression removed (`speedMps` is its natural speed). Scale playback by Botville's walking speed divided by `speedMps`.

## Simplifications (say them wherever the numbers are shown)

- Legs and base are kinematic: no balance or falling. The feet do not move during a skill.
- Grasping uses the weld assist: no slip, no finger forces.
- Only the right hand works. The idle left arm hangs at the side and is not collision-checked against furniture. The held bowl does not collide with the robot's own body.
- The joint-space motion is a planned trajectory, not a learned or teleoperated policy. A real controller may be faster, slower or more careful.

## Results (logged run, 2026-11-29, ANTS `89411d7`, unitree_rl_gym `276801e`)

From `src/data/g1/skills.json` (20 rollouts per bin).

**pickDishes**, bowl on the 0.75 m table, pelvis 0.15 m from the edge (forward = pelvis to bowl centre, sideways = towards the right hand):

| Forward \ sideways | 0.00 m                        | 0.15 m                               | 0.30 m               |
| ------------------ | ----------------------------- | ------------------------------------ | -------------------- |
| 0.25 m             | 0/20 ok, 20 miss              | 6/20 ok, 14 miss                     | 19/20 ok, 1 miss     |
| 0.35 m             | 16/20 ok, 3 miss, 1 coll.     | 18/20 ok, 2 coll.                    | 12/20 ok, 8 miss     |
| 0.45 m             | 6/20 ok, 5 miss, 9 coll.      | 3/20 ok, 4 miss, 13 coll.            | 15/20 ok, 5 miss     |
| 0.55 m             | 3/20 ok, 16 miss, 1 coll.     | 14/20 ok, 6 miss                     | 9/20 ok, 11 miss     |
| 0.65 m             | 0/20 ok, 20 unreach.          | 0/20 ok, 8 miss, 5 coll., 7 unreach. | 0/20 ok, 20 unreach. |
| 0.75 m             | 0/20 ok, 4 coll., 16 unreach. | 0/20 ok, 20 unreach.                 | 0/20 ok, 20 unreach. |

- The G1 reaches bowls up to 0.55 m in front of its pelvis (a bowl 0.40 m in from the table edge); at 0.65 m and beyond it mostly cannot reach. A bowl straight in front at 0.25 m is too close to the body for the pinch.
- Collisions are the wrist or hand pressing into the table top when the arm is stretched (0.45 m).
- Picks that succeed take 8.9 to 13.4 s of motion (median per bin).

**putAwayDishes**, bowl placed 12 cm deep on a cabinet shelf:

| Shelf height | Stand-off | Result                         | Seconds (p50) |
| ------------ | --------- | ------------------------------ | ------------- |
| 0.9 m        | 0.20 m    | 19/20 ok, 1 coll. (bowl/shelf) | 7.55          |
| 1.1 m        | 0.28 m    | 8/20 ok, 12 coll. (bowl/shelf) | 8.3           |
| 1.3 m        | 0.20 m    | 20/20 ok                       | 6.72          |
| 1.5 m        | 0.28 m    | 0/20 ok, 20 unreach.           | –             |
| 1.6 m        | 0.20 m    | 0/20 ok, 20 unreach.           | –             |
| 1.8 m        | 0.20 m    | 0/20 ok, 20 unreach.           | –             |

- Highest shelf with any success: **1.3 m**. Botville's tall cabinet is used at 1.6 m, which the G1 cannot reach with a bowl (0/20).
- The 1.1 m failures are the held bowl pressing into the shelf edge while sliding it in.
