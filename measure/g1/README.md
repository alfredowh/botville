# Measuring Botville skills on the Unitree G1 in MuJoCo

Eleven household skills of the G1 are **programs** (code as policy): short plain-Python files in [`programs/`](programs/) that call a small robot API. `measure.py` runs every program over a grid of situations in MuJoCo physics and writes what Botville needs:

| Output                                                                              | Made by          | What                                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/data/g1/skills.json`                                                           | `measure.py`     | outcome counts and motion times per skill and situation ("bin"), each program's source, the measured reach and payload                                              |
| `public/g1/clips/*.json`                                                            | `measure.py`     | one recorded rollout per bin and outcome: joint angles, pelvis pose, the item's pose                                                                                |
| `public/g1/g1.gltf.json`, `joints.json`, `clips/walk.json`                          | `export_glb.py`  | the robot model for three.js, the joint order and standing pose, a walking cycle                                                                                    |
| `public/g1/LICENSE-unitree.txt`, `NOTICE.md`                                        | `export_glb.py`  | the model's BSD-3 licence and source                                                                                                                                |
| `public/live/*.xml`, `*.json`, `index.json`, `meshes/`                              | `export_live.py` | one live-physics scene per measured bin of the ten live skills: the measured situation (same builders), the start posture, the program's `task`, the end-state rule |
| `docs/images/g1-*-ok.png`, `g1-*-limit.png`, `g1-skills.mp4`, `g1-skills-sheet.png` | `render.py`      | MuJoCo renders of measured clips, captioned                                                                                                                         |

## Run

The robot model comes from the ANTS checkout next to this repo (read-only): `../ANTS/sims/unitree_rl_gym`. Set `ANTS_ROOT` to use another path.

```bash
cd measure/g1
uv sync                                     # Python 3.10, MuJoCo 3.3.0, mink 0.0.13 (pinned in uv.lock)
uv run python measure.py                    # 20 seeds per bin, all skills; about 20 min on 24 cores
uv run python measure.py --seeds 4 --dry --skills takeDrink   # quick check, writes nothing
MUJOCO_GL=egl uv run python export_glb.py   # about 1 minute; --with-logo keeps the torso wordmark
MUJOCO_GL=egl uv run python render.py       # needs the clips from measure.py
uv run python export_live.py                # about 5 minutes; after measure.py (reads the bins)
cd ../.. && npx biome format --write src/data/g1/skills.json public/g1/joints.json
npm run bench:live                          # live vs measured per bin; writes the gate public/live/parity.json
```

Behind a proxy that `uv` cannot resolve: `HTTPS_PROXY= https_proxy= uv sync`.

## The programs and the robot API

A program is plain Python with the API in scope and nothing else (no imports; a static check refuses imports, private attributes and `eval`-like builtins). Example, [`programs/take_can_from_fridge.py`](programs/take_can_from_fridge.py):

```python
can = look()
pad, R = top_grip(can)
move([task["front_x"], pad[1], pad[2] + 0.035], R, via=3)  # palm down at the fridge face, just above the can
move(offset(pad, dz=0.035), via=2)                    # in over the can
can = look(wrist=True)                                # closer look with the wrist camera
pad, R = top_grip(can)
move(offset(pad, dz=0.035))                           # correct the aim
move(pad, slow=True)                                  # down around its top
hold(0.3)                                             # let the arm settle
close_hand()
...
```

The API ([`policy.py`](policy.py)) follows the ANTS G1 recovery API (`ANTS/tools/g1/recovery_api.py`):

- `look(wrist=False)`: the item's base centre as the head camera believes it (true pose + 1.5 cm noise in x and y, 0.5 cm in z); with `wrist=True` and the hand within 20 cm of the grasp point, the wrist camera (0.5 cm, an assumption). For a knife or a board also `yaw_deg`, which way it points (5 degrees noise, the wrist camera 2; assumptions).
- `move(xyz, R=None, via=1, slow=False)`: move the pad point (midway between thumb and finger pads) to `xyz`; `via` splits the straight line into IK keyframes. `carry_to(xyz)` moves a held item's base centre instead.
- `top_pinch()`, `rim_grip(bowl)`, `top_grip(item)`: the **palm-down top pinch** of the ANTS deployment (pack station and recovery API default): palm down, closing axis level. On a bowl it pinches across the wall at the rim point facing the right shoulder, the closing axis tilted 20° to be normal to the flared wall (ANTS grip D); on a can it closes 2 cm below the top; on a trash bag around its tie.
- `top_grip(knife)` pinches across the middle of the knife's handle, the closing axis turned across it (the perpendicular nearest to forward). `edge_grip(board)` pinches a cutting board's near edge with the closing axis vertical: thumb under the board, fingers on top (the edge has to overhang the counter first).
- `close_hand()`, `open_hand()`, `hold(s)`, `holding()`, `pad()`, `offset(p, dx, dy, dz)`, and `task`: what the skill knows about the furniture. Points the head camera sees (the tap's outlet, the lever, the pot) are believed with its noise, drawn once per attempt.
- Two-handed skills: `left_move(xyz, via=1, slow=False)` moves the closed left hand's pad point (palm down, fingers forward); it stays there while the right hand works (every solve holds both hands) until `left_rest()` lowers the arm to its resting posture. `left_pad()` reads it.
- Watering: `water()` is the litres in the can (the robot feels its weight); `spout()` is the spout tip. Tipping the can is a hand rotation: `move(pad(), top_pinch(tilt_deg=45))` pitches the hand, and the can with it, about the pad.

Each call runs at once: whole-body IK (mink) for the believed target, then the motion plays in physics, so the program sees the real result of each step. A target the arm cannot reach raises `Unreachable`; the robot gives up and returns to its standing pose. Collisions and give-ups record the program line they happened on.

## What "measured" means here

1. **Plan.** Whole-body IK: the feet stay fixed, the centre of mass stays over the feet, the torso may lean and the knees bend when the arm alone cannot reach, the working arm, hand and torso keep clear of the furniture (2 cm, the hand 4 mm). If IK misses, it tries once more with three times the iterations.
2. **Play.** Keyframes are interpolated in joint space at up to 1.5 rad/s (0.8 rad/s for `slow` moves). Base and legs are kinematic (no balance, as in ANTS) and fixed for the arm's dynamics (huge armature, so they cannot soak up arm torques); waist, arms and hands are PD-tracked with gravity compensation of the robot's own weight. Torques are capped at the motors' limits (shoulder and elbow 25 Nm, wrist pitch and yaw 5 Nm) and a carried load is **not** compensated: the arm must hold it.
3. **Grasp.** A weld locks the item to the wrist when the closing pad is within 2.5 cm of its grasp feature (the ANTS grasp assist): the bowl's rim circle, a point 2 cm below the can's top, the bag's tie, the watering can's handle, the middle 8 cm of the knife's handle, a 22 cm strip 3 cm in from the board's near edge. For the knife and the board the pinch must also close across them, within 30 degrees (across the handle, across the board's thickness). Slip is not simulated.
   - **Sliding the board:** in this one skill the right hand collides with the item, so it can press on the board and pull it; the board slides on the counter with an assumed friction of 0.35 (oiled wood on laminate), the hand grips it with MuJoCo's default 1.0.
4. **Judge** (by simulator truth, not by what the program thinks):
   - `ok`: the item is held and lifted (bowl from a table 5 cm, from the rack over its walls), carried out of the fridge, resting upright where it should be (shelf, table, rack), or the bag clears the bin's rim with the hand sagging at most 5 cm under the load; the watering can holds at least 0.8 l, upright, with the tap off again; at least 0.5 l went into the pot and at most 0.15 l elsewhere.
   - `miss`: no grasp, the item did not end where it should, or the load was too heavy to hold.
   - `collision`: an arm link or the torso pressed more than 4 mm into the furniture, the held item did, or the hand did by more than 1.5 cm.
   - `unreachable`: IK cannot bring the pad within 1.5 cm of a believed target (3 cm when carrying), holds the hand more than 30° off the commanded pinch, or the centre of mass leaves the feet.

`seconds` is the simulated motion time (look, reach, grasp, lift or place, retreat), **not** including perception, planning or walking. Reach (`maxShelfH`) is the highest shelf with any success; payload (`payloadKg`) the heaviest bag lifted clear of the 0.45 m bin in at least half the rollouts.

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
- Grasping uses the weld assist: no slip, no finger forces; the hand passes through the item it grasps.
- Items are rigid: the trash bag is a box with a tie, so it does not swing or deform.
- A knife is a rigid box handle with a thin blade; the board a rigid slab. The knife lies across the board as left after cutting (turned 20 degrees), the board 5 cm in from the counter's front with nothing on it.
- The right hand does the work; only filling the watering can uses the left hand too (it pushes the tap lever). Otherwise the idle left arm hangs at the side and is not collision-checked against furniture. The two arms never collide with each other, and a held item does not collide with the robot's own body.
- Water is quantities, not fluid: litres in the can, poured, spilled, by assumed rates (see `g1lib.Water` and `docs/assumptions.md`).
- The fridge door is assumed open and out of the way; opening it is not measured.
- The programs were developed on these scenes (waypoints, approach heights); the numbers measure the programs as written, not the best the G1 could do.

## Results (logged run, 2026-11-30, ANTS `89411d7`, unitree_rl_gym `276801e`)

From `src/data/g1/skills.json` (20 rollouts per bin). Forward = pelvis to the item, sideways = towards the right hand.

**pickDishes** (`pick_bowl.py`), bowl on the 0.75 m table, pelvis 0.15 m from the edge:

| Forward \ sideways | 0.00 m                                | 0.15 m                        | 0.30 m               |
| ------------------ | ------------------------------------- | ----------------------------- | -------------------- |
| 0.25 m             | 20/20 ok                              | 20/20 ok                      | 20/20 ok             |
| 0.35 m             | 20/20 ok                              | 20/20 ok                      | 20/20 ok             |
| 0.45 m             | 20/20 ok                              | 20/20 ok                      | 20/20 ok             |
| 0.55 m             | 19/20 ok, 1 unreach.                  | 20/20 ok                      | 20/20 ok             |
| 0.65 m             | 8/20 ok, 1 miss, 1 coll., 10 unreach. | 12/20 ok, 1 coll., 7 unreach. | 17/20 ok, 3 unreach. |
| 0.75 m             | 1/20 ok, 1 miss, 18 unreach.          | 0/20 ok, 20 unreach.          | 0/20 ok, 20 unreach. |

**putAwayDishes** (`put_bowl_on_shelf.py`), bowl set 14 cm deep onto a cabinet shelf (35 cm apart); each height keeps the better of two stand-offs:

| Shelf height | Stand-off | Result               | Seconds (p50) |
| ------------ | --------- | -------------------- | ------------- |
| 0.9 m        | 0.28 m    | 20/20 ok             | 7.31          |
| 1.1 m        | 0.20 m    | 20/20 ok             | 5.58          |
| 1.3 m        | 0.20 m    | 0/20 ok, 20 unreach. | –             |
| 1.5 m        | 0.20 m    | 0/20 ok, 20 unreach. | –             |
| 1.6 m        | 0.20 m    | 0/20 ok, 20 unreach. | –             |
| 1.8 m        | 0.20 m    | 0/20 ok, 20 unreach. | –             |

**takeDrink** (`take_can_from_fridge.py`), a 330 ml can from a fridge shelf (shelves 30 cm apart), carried out in front of the fridge:

| Fridge shelf | Stand-off | Result                                | Seconds (p50) |
| ------------ | --------- | ------------------------------------- | ------------- |
| 0.45 m       | 0.28 m    | 0/20 ok, 4 miss, 1 coll., 15 unreach. | 14.96         |
| 0.75 m       | 0.20 m    | 18/20 ok, 2 unreach.                  | 13.09         |
| 1.05 m       | 0.20 m    | 7/20 ok, 6 miss, 7 coll.              | 13.69         |
| 1.2 m        | 0.28 m    | 0/20 ok, 20 unreach.                  | –             |
| 1.35 m       | 0.20 m    | 0/20 ok, 20 unreach.                  | –             |
| 1.5 m        | 0.20 m    | 0/20 ok, 20 unreach.                  | –             |

**serveDrink** (`hand_can_to_person.py`), hand a held can to a resident seated on the sofa: set it upright into their open palm (9 x 8 cm) and let go. The resident is a static figure (they do not grip); it counts when the can stands on the palm within 2.5 cm of its centre. Pressing into the person is a collision.

| Palm   | Result   | Seconds (p50) |
| ------ | -------- | ------------- |
| 0.6 m  | 20/20 ok | 4.21          |
| 0.7 m  | 20/20 ok | 4.58          |
| 0.85 m | 20/20 ok | 5.22          |

**loadDishes** (`load_bowl_into_rack.py`), set a held bowl into a pulled-out dishwasher rack (10 cm walls):

| Rack   | Result   | Seconds (p50) |
| ------ | -------- | ------------- |
| 0.25 m | 20/20 ok | 7.68          |
| 0.4 m  | 20/20 ok | 5.99          |
| 0.55 m | 20/20 ok | 6.36          |

**unloadDishes** (`unload_bowl_from_rack.py`), pick a bowl out of the rack and lift it over the walls:

| Rack   | Result                       | Seconds (p50) |
| ------ | ---------------------------- | ------------- |
| 0.25 m | 18/20 ok, 1 miss, 1 unreach. | 9.05          |
| 0.4 m  | 20/20 ok                     | 7.12          |
| 0.55 m | 16/20 ok, 4 miss             | 7.33          |

**takeTrash** (`lift_trash_bag.py`), lift a full bag by its tie until it clears the rim, hold it 1 s (ok only if the hand sags at most 5 cm):

| Bin · bag         | Result                    | Seconds (p50) |
| ----------------- | ------------------------- | ------------- |
| 0.45 m bin · 1 kg | 20/20 ok                  | 10.07         |
| 0.45 m bin · 2 kg | 20/20 ok                  | 10.11         |
| 0.45 m bin · 3 kg | 19/20 ok, 1 miss          | 10.11         |
| 0.45 m bin · 4 kg | 5/20 ok, 13 miss, 2 coll. | 10.06         |
| 0.45 m bin · 5 kg | 1/20 ok, 19 miss          | 10.09         |
| 0.45 m bin · 6 kg | 0/20 ok, 20 miss          | 10.1          |
| 0.7 m bin · 1 kg  | 0/20 ok, 20 unreach.      | –             |
| 0.7 m bin · 2 kg  | 0/20 ok, 20 unreach.      | –             |
| 0.7 m bin · 3 kg  | 0/20 ok, 20 unreach.      | –             |
| 0.7 m bin · 4 kg  | 0/20 ok, 20 unreach.      | –             |
| 0.7 m bin · 5 kg  | 0/20 ok, 20 unreach.      | –             |
| 0.7 m bin · 6 kg  | 0/20 ok, 20 unreach.      | –             |

**fillWater** (`fill_watering_can.py`, logged run 2026-12-05), two-handed: hold the can by its handle with its opening 9 cm under the tap, push the tap's lever down with the closed left hand until the can holds 1 l, let go (ok when it holds at least 0.8 l, upright, with the tap off):

| Sink  | Result                                | Seconds (p50) |
| ----- | ------------------------------------- | ------------- |
| 0.8 m | 9/20 ok, 11 miss                      | 24.07         |
| 0.9 m | 10/20 ok, 6 miss, 3 coll., 1 unreach. | 19.43         |
| 1.0 m | 0/20 ok, 20 unreach.                  | –             |

**waterPlant** (`water_plant.py`, logged run 2026-12-05), carry the full can over the pot, tip it until most of the water has run out, upright again (ok when at least 0.5 l went into the pot and at most 0.15 l elsewhere):

| Pot rim | Result                      | Seconds (p50) |
| ------- | --------------------------- | ------------- |
| 0.3 m   | 9/20 ok, 6 miss, 5 unreach. | 19.24         |
| 0.5 m   | 20/20 ok                    | 13.5          |
| 0.7 m   | 20/20 ok                    | 14.7          |

**pickKnife** (`pick_knife.py`, logged run 2026-12-05), the knife lying across the cutting board on the counter (turned 20 degrees), pinched across the middle of its handle (2.4 cm wide, 2 cm high):

| Counter | Result                                | Seconds (p50) |
| ------- | ------------------------------------- | ------------- |
| 0.8 m   | 20/20 ok                              | 6.01          |
| 0.9 m   | 20/20 ok                              | 6.38          |
| 1.0 m   | 0/20 ok, 6 miss, 1 coll., 13 unreach. | –             |

**pickBoard** (`pick_board.py`, logged run 2026-12-05, stand-off 0.22 m), the cutting board flat on the counter, 5 cm in from its front: press on it with the closed hand and pull it toward the body until its edge overhangs the counter by 7 cm (look again and pull again, at most three times), then pinch the overhang, thumb under, and lift it:

| Counter | Result                       | Seconds (p50) |
| ------- | ---------------------------- | ------------- |
| 0.8 m   | 14/20 ok, 4 miss, 2 unreach. | 23.11         |
| 0.9 m   | 20/20 ok                     | 26.55         |
| 1.0 m   | 1/20 ok, 3 miss, 16 unreach. | 36.91         |

- **Reach:** the palm-down pinch reaches shelves up to **1.1 m** (20/20) and none from 1.3 m. Botville's cabinet is used at 1.6 m, the fridge's drinks shelf at 1.2 m, both out of reach; the robot-friendly variants (1.1 m and 1.05 m) are in reach.
- **Fridge:** the 30 cm between fridge shelves is tight for a palm-down hand: at 1.05 m the wrist or fingers touch a shelf or the pinch misses the can in 13 of 20 rollouts; at 0.45 m the robot cannot bend low enough.
- **Payload:** with the motors' torque limits, the arm lifts a bag of up to **3 kg** clear of a 0.45 m bin; at 4 kg it sags more than 5 cm in most rollouts. A full bag cannot come out of Botville's 0.7 m bin at any weight: the tie would have to go to 1.38 m.
- **Watering:** filling misses mostly because the head camera sees the tap 1.5 cm off on average and the can's 2.5 cm opening then sits beside the stream; at 1.0 m the left arm cannot get over the counter to the lever. The first version of the filling held the can 5 cm under the tap, where its handle passed close under the tap's arm: 3/20 and 8/20 ok, with 10 and 4 collisions; holding it 9 cm under removed those. Watering a plant on the floor (0.3 m) is the hard case: the robot has to bend low with a full can.
- **Knife and board:** the knife is easy where the hand can turn across its handle (0.8 and 0.9 m); at 1.0 m the turned wrist cannot lift it from that high. The board is the hard grasp: the hand slips while pulling (a pull of 12 cm moves it about 9 cm, the next ones less), so the program looks again and pulls again; the edge pinch needs the torso to lean, so the robot stands 7 cm further back than for the knife (from 0.15 m its torso touched the counter's edge and the hand stopped 4 cm short). At 0.8 m the board sometimes ends too far out and tips off the counter; at 1.0 m the turned hand cannot get below the board's edge.
- **Development fixes on the way, not tuning to the test:** the base reaction fix (before it, the hand stayed 1 to 2 cm off target, a steady offset ANTS corrects with a one-shot trim); a 0.3 s settle and a wrist-camera look before closing; carry poses outside the furniture.
