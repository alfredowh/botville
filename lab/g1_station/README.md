# Spike: the Unitree G1 at Botville's dining table

Lab experiment for v0.3 (not built, not shipped). Question: can the ANTS G1 (29-DoF, Dex3 hands) reach and grasp dishes on Botville's real dining table from Botville's standing spots, and does a "Botville layout to MuJoCo scene" generator work?

![G1 at the Botville table, seen from across the table](out/g1_table_A_default_stand_across_table.png)

## Run

The robot model and the Python environment come from ANTS (read-only), checked out next to botville (or set `ANTS_ROOT`). Run from the ANTS root:

```bash
cd ../ANTS
MUJOCO_GL=egl sims/.venv-g1/bin/python ../botville/lab/g1_station/botville_scene.py
```

About 6 minutes on the RTX A5500 laptop. Writes `out/reach.json` (every IK result plus a summary) and the PNGs. `--layout file.json` takes another table and plate set (same keys as `DEFAULT_LAYOUT`).

## Setup

- **Scene, built with MjSpec from a Botville-like layout:** grid cell 0.6 m; the catalog's dining table, 2 x 2 cells (1.2 x 1.2 m), 0.75 m high; 4 plates, one per side, 0.2 m in from the edge; Botville colours.
- **Standing spots:** the table's access cells (`access: "all"`, two per side). The table and plates are symmetric, so cells S0 and S1 (south side) are computed and the other sides mirror them. The stand-off is pelvis to table edge: 0.30 m (Botville's cell centre), 0.20 m and 0.15 m.
- **Targets:** the pinch point between thumb and fingers (ANTS `PINCH_IN_WRIST`) on the dish rim nearest the robot. Pre-grasp is 8 cm above the rim, grasp is 1 cm above it. Dishes: a plate (rim 2 cm high, r 12 cm) and a bowl (rim 5.5 cm, r 8 cm, about the LIBERO bowl used in ANTS).
- **Whole-body IK** (mink, as in ANTS) with the feet fixed on the floor, both hands tried. Two modes:
  - `arm`: pelvis held at the ANTS manipulation stance (0.76 m), waist held. This is the ANTS cell setup.
  - `lean`: pelvis may lower and tilt, waist free, centre of mass kept over the feet.
- **Pass criteria:**
  - pinch error under 1.5 cm (the ANTS cell tolerance)
  - no robot-table contact (an IK collision limit, then a contact check on the final pose)
  - feet in place
  - in `lean`, the centre of mass inside the foot support area

## Results (from `out/reach.json`)

Which plates the G1 can reach (pre-grasp) from cell S0, with either hand. S1 mirrors S0, with east in place of west.

| Stand-off | `arm` (ANTS stance) | `lean` |
| --- | --- | --- |
| 0.30 m (Botville default) | near plate | near plate |
| 0.20 m | near plate | near + the side plate on its half |
| 0.15 m | near plate | near + the side plate on its half |

- **Horizontal reach, pelvis to pinch target:** up to 0.48 m in `arm` and up to 0.70 m in `lean`. Nothing beyond 0.70 m was reached; the next tested distance was 0.80 m. The plate on the far side (0.92 m and more) is never reachable.
- **Grasp:**
  - **Flat plate:** in no case can the hand reach the rim without touching the table. A pinch 1 cm above a 2 cm rim is 3 cm above the tabletop, and the Dex3 fingers hit the table. This matches the ANTS note that the pinch stops about 4.4 cm above the table (`dev/g1_upside_down/NOTES.md`).
  - **Bowl:** graspable at the near position from every stand-off (with the hand on the bowl's side). At the side position it is graspable only at 0.15 m in `lean`; at 0.20 m the side bowl is reachable but the grasp IK failed.
- 28 of 96 hand/mode/stand-off/plate combinations reach the pre-grasp. In all 28, the centre of mass stays at least 8.6 cm inside the support area.

Renders: `out/g1_table_A_default_stand_{overview,across_table,top}.png` (cell S0, 0.30 m, `arm`, right hand over the near plate) and `out/g1_table_B_lean_side_plate_{overview,across_table}.png` (0.15 m, `lean`, reaching the side plate). The markers show pre-grasp targets for that stand: green is reachable, red is not.

## Limits

- **IK starts from one pose, so results are a lower bound.** Some misses are local minima: the left hand reaching the near plate fails at 0.30 m but succeeds at 0.20 m.
- **Hand orientation is free:** position-only target, no grasp-pose search. A grasp planner could find pinches the IK did not, especially for the bowl.
- **Legs are kinematic, as in ANTS:** no balance simulation, only the static centre-of-mass check.
- **Collision uses MuJoCo's convex hulls of the robot meshes.** Plates are primitives.
- **No grasp physics or weld assist here:** this is reach and clearance only.

## What it means for v0.3

1. **Access is per item, not per table.** From Botville's standing spot the G1 reaches a band about 0.45 m in front of its pelvis. To clear a 1.2 m table it must walk to the side nearest each dish, or step in to 0.15–0.20 m and lean, which reaches the side seat too. Botville needs item slots on surfaces and a "which access cell serves which slot" map; `pickDishes` must stop taking all dishes from any side.
2. **The stand-off becomes a per-furniture parameter.** 0.15 m worked here because the table has corner legs only; chairs or crossbars would block the feet.
3. **Dish type matters.** Flat plates cannot be top-pinched by the Dex3 on a table. Either measured dishes are bowls and cups, or plates need a slide-to-edge strategy (like the ANTS edge flip). That is a good "failure with a cause" for the UI: *"Plate rim too low for a pinch (2 cm, needs about 4.5 cm)"*.
4. **Two worlds, one geometry works.** The same layout numbers drive the MuJoCo scene, and with Botville's palette the MuJoCo render already reads as the same room (see the renders). The remaining visual gap is the detailed G1 mesh next to Botville's low-poly furniture. Botville draws furniture 1.3x enlarged (`M` in `ObjectMesh.tsx`), which would misrepresent reach next to a true-scale G1.
5. **Browser assets:** the model's meshes total about 31 MB of STL (49 files). They need decimation to glTF before shipping in the page.

## Licences

- **G1 model** (`g1_29dof_with_hand_rev_1_0.xml` and meshes) comes from `unitreerobotics/unitree_rl_gym`, commit `276801e`, under the BSD 3-Clause licence (Copyright 2016-2023 HangZhou YuShu Technology / Unitree Robotics). Redistribution, including modified meshes, is allowed if the copyright notice and licence text ship with them. The licence forbids using the Unitree name to endorse or promote derived products: name the robot, don't imply endorsement. The torso mesh carries the Unitree wordmark.
- **Plates and bowls** are primitives, so no asset licence is needed. The LIBERO assets used in ANTS were not used here.
