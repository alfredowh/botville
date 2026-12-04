"""Export the browser teleop scenes from measure/g1: the G1 at Botville's dining table with a bowl,
and at the robot-friendly fridge with a can on the 1.05 m shelf.

Physics as in the measured skills (g1lib.base_spec): base and legs kinematic, here baked into the
model (pelvis fixed at the manipulation stance, legs, waist and the idle left arm rigid at the home
pose), the right arm and right Dex3 hand simulated. A mocap body "hand_target" is welded to the
right wrist; the browser moves it (keyboard, gamepad or a tracked hand). The grasp assist weld of
the measured programs ("grasp", off until the closed pad is within 2.5 cm of the rim) is kept, so
teleop success uses the same grasp rule as the measured rollouts. Each task's furniture and success
condition follow the measured situation it is compared with (measure.py).

Visual geoms are dropped (Botville renders its own glTF); collision meshes are decimated.

    cd measure/g1 && uv run python export_teleop.py
Writes public/teleop/scene/{<task>.xml, <task>.json, meshes/*.stl, licence notice} for every task
in TASKS (the meshes are shared).
"""

from __future__ import annotations

import json
import shutil
import struct
import sys
from pathlib import Path

import fast_simplification
import mujoco
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import g1lib as g  # noqa: E402

ROOT = HERE.parents[1]
OUT = ROOT / "public" / "teleop" / "scene"
MAX_FACES = 400  # per collision mesh after decimation
WAIST_STIFFNESS = 120.0  # Nm/rad, spring of each waist joint toward the home pose
WAIST_DAMPING = 12.0

# The teleop tasks. Furniture and item placement follow the measured situation in measure.py that
# the teleop rate is shown next to; "out_before_x": the item must also leave the furniture (x below).
TASKS = {
    "table_bowl": {
        "label": "Pick up the bowl",
        "furniture": lambda spec: g.add_table(spec, 0.30),
        "furniture_body": "table",
        "item": "bowl",
        "item_pos": [0.45, -0.18, 0.75],  # bowl base centre, right of the robot's midline
        "ready": [0.18, -0.2, 0.92],  # pad position an attempt starts from (in front, above)
        "surface_z": 0.75,
        "lift_m": 0.05,
        "out_before_x": None,
        "feature": {"kind": "rim", "r": g.BOWL_RIM_R, "dz": g.BOWL_RIM_DZ},
        "measured": {"skill": "pickDishes", "forwardM": 0.45, "lateralM": 0.15},
    },
    "fridge_can": {
        "label": "Take a can from the fridge",
        # robot-friendly fridge: drinks on the 1.05 m shelf, front 0.20 m ahead (measure.take_drink)
        "furniture": lambda spec: g.add_fridge(spec, 0.20, 1.05),
        "furniture_body": "fridge",
        "item": "can",
        "item_pos": [0.32, -0.08, 1.051],
        "ready": [0.1, -0.08, 1.175],  # in front of the fridge, at the height that fits in
        "surface_z": 1.05,
        "lift_m": 0.01,
        "out_before_x": 0.20,
        "feature": {"kind": "point", "dz": g.CAN_GRIP_DZ},
        "measured": {"skill": "takeDrink", "shelfH": 1.05, "standoffM": 0.20},
    },
    "rack_bowl": {
        "label": "Unload a bowl from the dishwasher",
        # upper rack pulled out at 0.55 m, near edge 0.20 m ahead (measure.unload_dishes)
        "furniture": lambda spec: g.add_dishwasher(spec, 0.20, 0.55),
        "furniture_body": "dishwasher",
        "item": "bowl",
        "item_pos": [0.34, -0.10, 0.551],
        "ready": [0.12, -0.12, 0.8],
        "surface_z": 0.55,
        "lift_m": 0.12,  # clear of the rack's 10 cm walls (measure: lifted(0.12))
        "out_before_x": None,
        "feature": {"kind": "rim", "r": g.BOWL_RIM_R, "dz": g.BOWL_RIM_DZ},
        "measured": {"skill": "unloadDishes", "rackH": 0.55},
    },
}


def read_stl(path: Path) -> tuple[np.ndarray, np.ndarray]:
    data = path.read_bytes()
    n = struct.unpack_from("<I", data, 80)[0] if len(data) >= 84 else 0
    if len(data) == 84 + 50 * n:  # binary
        tri = np.frombuffer(data, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]),
                            count=n, offset=84)["v"].reshape(-1, 3)
    else:  # ascii
        tri = np.array([[float(x) for x in ln.split()[1:4]] for ln in data.decode().splitlines()
                        if ln.strip().startswith("vertex")], dtype=np.float32)
    verts, inv = np.unique(np.round(tri, 6), axis=0, return_inverse=True)
    return verts.astype(np.float32), inv.reshape(-1, 3).astype(np.int64)


def write_stl(path: Path, v: np.ndarray, f: np.ndarray) -> None:
    tri = v[f].astype(np.float32)
    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
    rec = np.zeros(len(f), dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]))
    rec["n"], rec["v"] = nrm, tri
    path.write_bytes(b"\0" * 80 + struct.pack("<I", len(f)) + rec.tobytes())


def bake(spec: mujoco.MjSpec, joint: str, angle: float) -> None:
    """Make a hinge rigid at `angle`: rotate its body about the joint axis, delete the joint."""
    j = spec.joint(joint)
    body = j.parent
    assert np.allclose(j.pos, 0), f"{joint}: off-origin hinge"
    q = np.zeros(4)
    mujoco.mju_axisAngle2Quat(q, np.asarray(j.axis, float), angle)
    out = np.zeros(4)
    mujoco.mju_mulQuat(out, np.asarray(body.quat, float), q)
    body.quat = out.tolist()
    j.delete()


def pinch_quat(close_dir) -> list[float]:
    q = np.zeros(4)
    mujoco.mju_mat2Quat(q, g.pinch_rot(np.asarray(close_dir, float)).flatten())
    return q.tolist()


def build(task: dict, pose: dict[str, float]) -> tuple[mujoco.MjSpec, list[str], np.ndarray, np.ndarray]:
    """The G1 with the measured physics, baked to a fixed base, plus the task's furniture and item."""
    spec = g.base_spec()
    for geom in list(spec.geoms):
        # visual geoms are drawn by Botville's own glTF; the wordmark plate is not shipped at all
        if geom.group == 1 or "logo" in str(geom.meshname):
            geom.delete()
    for j in list(spec.joints):
        if j.type == mujoco.mjtJoint.mjJNT_FREE and j.parent.name == "pelvis":
            j.delete()
    spec.body("pelvis").pos = [0, 0, g.STAND_Z]
    dynamic = [n for n in pose if n.startswith("right_") and any(
        k in n for k in ("shoulder", "elbow", "wrist", "hand"))]
    # the waist gives way: springs toward the home pose, so reaching far or high leans the torso
    # (the measured programs use whole-body IK with a free waist; a rigid waist cannot reach into
    # the fridge at all)
    waist = [n for n in pose if n.startswith("waist_")]
    dynamic += waist
    for name, angle in pose.items():
        if name not in dynamic:
            bake(spec, name, angle)
    for name in waist:
        j = spec.joint(name)
        j.stiffness, j.springref, j.damping = WAIST_STIFFNESS, pose[name], WAIST_DAMPING
    for a in list(spec.actuators):
        if not a.target.startswith("right_hand_"):
            a.delete()
    for b in spec.bodies:  # the weld holds the hand; gravity compensation keeps the upper body up
        upper = b.name in ("waist_yaw_link", "waist_roll_link", "torso_link", "head_link") or any(
            k in b.name for k in ("shoulder", "elbow", "wrist", "hand"))
        if upper:
            b.gravcomp = 1

    task["furniture"](spec)
    g.add_item(spec, task["item"], task["item_pos"])
    g.add_grasp(spec)

    # wrist pose at the home arm pose: the mocap target starts there, welded with identity offset
    m1 = spec.compile()
    d1 = mujoco.MjData(m1)
    for n in dynamic:
        d1.qpos[m1.jnt_qposadr[m1.joint(n).id]] = pose[n]
    mujoco.mj_kinematics(m1, d1)
    w = m1.body("right_wrist_yaw_link").id
    wpos, wquat = d1.xpos[w].copy(), d1.xquat[w].copy()
    tgt = spec.worldbody.add_body(name="hand_target", mocap=True, pos=wpos.tolist(), quat=wquat.tolist())
    tgt.add_site(name="hand_target_site", size=[0.01] * 3, rgba=[0.1, 0.7, 0.5, 0.4])
    spec.add_equality(type=mujoco.mjtEq.mjEQ_WELD, name="teleop", name1="hand_target",
                      name2="right_wrist_yaw_link", objtype=mujoco.mjtObj.mjOBJ_BODY,
                      data=[0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1], solref=[0.02, 1.0])
    m = spec.compile()
    d = mujoco.MjData(m)
    for n in dynamic:
        d.qpos[m.jnt_qposadr[m.joint(n).id]] = pose[n]
    spec.add_key(name="home", qpos=d.qpos.tolist(), mpos=wpos.tolist(), mquat=wquat.tolist())
    return spec, dynamic, wpos, wquat


def furniture_boxes(m: mujoco.MjModel, body: str) -> list[dict]:
    """The furniture's box geoms in world coordinates, so the browser can draw any task's scene."""
    d = mujoco.MjData(m)
    mujoco.mj_kinematics(m, d)
    b = m.body(body).id
    out = []
    for i in range(m.ngeom):
        if m.geom_bodyid[i] != b or m.geom_type[i] != mujoco.mjtGeom.mjGEOM_BOX:
            continue
        q = np.zeros(4)
        mujoco.mju_mat2Quat(q, d.geom_xmat[i])
        out.append({"pos": d.geom_xpos[i].round(4).tolist(), "quat": q.round(5).tolist(),
                    "size": m.geom_size[i].round(4).tolist(), "rgba": m.geom_rgba[i].round(3).tolist()})
    return out


def main() -> None:
    m0 = mujoco.MjModel.from_xml_path(str(g.ROBOT_XML))
    home = g.home_q(m0)
    pose = {m0.joint(i).name: float(home[m0.jnt_qposadr[i]]) for i in range(m0.njnt)
            if m0.jnt_type[i] == mujoco.mjtJoint.mjJNT_HINGE}
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "meshes").mkdir(parents=True)
    meshdir = g.ROBOT_XML.parent / g.base_spec().meshdir
    raw = small = 0
    for name, task in TASKS.items():
        spec, dynamic, _, _ = build(task, pose)
        used = {geom.meshname for geom in spec.geoms if geom.type == mujoco.mjtGeom.mjGEOM_MESH}
        for mesh in list(spec.meshes):
            if mesh.name not in used:
                mesh.delete()
        for mesh in spec.meshes:  # decimated collision meshes, shared by all tasks
            dst = OUT / "meshes" / Path(mesh.file).name
            if not dst.exists():
                src = meshdir / mesh.file
                v, f = read_stl(src)
                if len(f) > MAX_FACES:
                    v, f = fast_simplification.simplify(v, f, target_reduction=1 - MAX_FACES / len(f))
                write_stl(dst, v, f)
                raw += src.stat().st_size
                small += dst.stat().st_size
            mesh.file = Path(mesh.file).name
        spec.meshdir = "meshes"
        m = spec.compile()  # check the decimated hulls compile
        (OUT / f"{name}.xml").write_text(spec.to_xml())
        meta = {
            "task": name,
            "label": task["label"],
            "source": f"measure/g1 g1lib.base_spec + furniture + add_item({task['item']}) + add_grasp",
            "mujoco_python": mujoco.__version__,
            "timestep": m.opt.timestep,
            "item": task["item"],
            "item_pos": task["item_pos"],
            "ready": task["ready"],
            "surface_z": task["surface_z"],
            "lift_m": task["lift_m"],
            "out_before_x": task["out_before_x"],
            "feature": task["feature"],
            "furniture_body": task["furniture_body"],
            "boxes": furniture_boxes(m, task["furniture_body"]),
            "measured": task["measured"],
            "pad_in_wrist": g.pad_geometry()["mid"].tolist(),
            # palm-down top pinch, closing forward (+x): the wrist orientation teleop holds (ANTS grip D)
            "pinch_quat": pinch_quat([1.0, 0.0, 0.0]),
            "grasp_capture_m": g.GRASP_CAPTURE_M,
            "hand_open": g.HAND_OPEN,
            "hand_closed": g.HAND_CLOSED,
            "pad_closure": g.PAD_CLOSURE,
            "dynamic_joints": dynamic,
            # hinge angles of the home pose (baked joints are rigid at these); pelvis fixed here
            "pose": pose,
            "stand_z": g.STAND_Z,
            # measured-program rules (g1lib.Player): hand PD gains, grasp on while closing past
            # 0.6 x pad closure within the capture radius, off when opening below 0.5
            "hand_kp": 3.0,
            "hand_kd": 0.05,
            "grasp_on_closure": 0.6 * g.PAD_CLOSURE,
            "grasp_off_closure": 0.5,
            "contact_depth_m": {"furniture": 0.004, "hand": 0.015},
        }
        (OUT / f"{name}.json").write_text(json.dumps(meta, indent=1))
        print(f"{name}: nq={m.nq} nu={m.nu} ngeom={m.ngeom}")
    shutil.copy(ROOT / "public" / "g1" / "LICENSE-unitree.txt", OUT / "LICENSE-unitree.txt")
    (OUT / "NOTICE.md").write_text(
        "# Notice\n\nThe collision meshes in `meshes/` are decimated from the Unitree G1 model "
        "(`g1_29dof_with_hand_rev_1_0`, unitree_rl_gym, BSD-3-Clause, see `LICENSE-unitree.txt`). "
        "Botville is not affiliated with or endorsed by Unitree.\n")
    print(f"wrote {OUT}: meshes {raw / 1e6:.1f} MB -> {small / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
