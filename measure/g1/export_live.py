"""Export the live-physics scenes from measure/g1: for every measured situation ("bin") of the skills
that run live in the house, the G1 with the measured physics in front of that furniture with that
item, as MuJoCo XML for the browser (MuJoCo WebAssembly), plus what the skill program is told
(`task`), how the measurement judges the result, and where an attempt starts.

The geometry comes from measure.py's own situation builders, so a live scene is the measured
situation. Physics as in the measured skills (g1lib.base_spec), with two simplifications so it runs
in real time in a browser and the hand can be driven directly: the pelvis, legs and the idle left
arm are rigid at the home pose (the waist on springs toward it), and a mocap body "hand_target" is
welded to the right wrist (programs and the operator move it; no whole-body IK, no motor torque
limits). The grasp assist weld ("grasp", on when the closing pad is within 2.5 cm of the item's
grasp feature) is the measured one.

Visual geoms are dropped (Botville renders its own glTF); collision meshes are decimated.

    cd measure/g1 && uv run python export_live.py
Writes public/live/{index.json, <scene>.xml, <scene>.json, meshes/*.stl, licence notice}.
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
import measure as M  # noqa: E402
import policy as P  # noqa: E402

ROOT = HERE.parents[1]
OUT = ROOT / "public" / "live"
MAX_FACES = 400  # per collision mesh after decimation
WAIST_STIFFNESS = 120.0  # Nm/rad, spring of each waist joint toward the home pose
WAIST_DAMPING = 12.0
# skills that run live in the house; takeTrash stays measured-only: its limit is the arm's payload,
# and the live hand follows a weld target without motor torque limits
LIVE = ("pickDishes", "putAwayDishes", "takeDrink", "serveDrink", "loadDishes", "unloadDishes",
        "fillWater", "waterPlant", "pickKnife", "pickBoard")
FURNITURE_BODY = {"pickDishes": "table", "putAwayDishes": "cabinet", "takeDrink": "fridge",
                  "serveDrink": "person", "loadDishes": "dishwasher", "unloadDishes": "dishwasher",
                  "fillWater": "sink", "waterPlant": "plant", "pickKnife": "counter", "pickBoard": "counter"}
LABEL = {"pickDishes": "Pick up a bowl", "putAwayDishes": "Put the bowl on the shelf",
         "takeDrink": "Take a can from the fridge", "serveDrink": "Hand the can to the resident",
         "loadDishes": "Put the bowl into the rack", "unloadDishes": "Take a bowl out of the rack",
         "fillWater": "Fill the watering can (both hands)", "waterPlant": "Water the plant",
         "pickKnife": "Pick up the knife", "pickBoard": "Pick up the cutting board"}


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


def quat_of(R: np.ndarray) -> list[float]:
    q = np.zeros(4)
    mujoco.mju_mat2Quat(q, np.asarray(R, float).flatten())
    return q.tolist()


def pinch_quat(close_dir) -> list[float]:
    return quat_of(g.pinch_rot(np.asarray(close_dir, float)))


def build(skill: str, b: dict, pose: dict[str, float]) -> tuple[mujoco.MjSpec, list[str], M.Situation]:
    """The G1 with the measured physics, baked to a fixed base, plus the bin's furniture and item.
    Two-handed skills: the left arm is simulated too (its closed hand rigid), welded to a second
    mocap body "left_target"."""
    cfg = M.SKILLS[skill]
    two = cfg["make"](g.base_spec(), b).two_arm
    spec = g.base_spec(two_arm=two)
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
    if two:
        dynamic += [n for n in pose if n.startswith("left_") and any(k in n for k in ("shoulder", "elbow", "wrist"))]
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
    for body in spec.bodies:  # the weld holds the hand; gravity compensation keeps the upper body up
        upper = body.name in ("waist_yaw_link", "waist_roll_link", "torso_link", "head_link") or any(
            k in body.name for k in ("shoulder", "elbow", "wrist", "hand"))
        if upper:
            body.gravcomp = 1

    sit = cfg["make"](spec, b)  # the measured situation's furniture, task and judge
    g.add_item(spec, cfg["item"], sit.item_start.tolist(), mass=b.get("massKg"), yaw_deg=sit.item_yaw)
    g.add_grasp(spec, two_arm=two, touch=sit.touch)

    # wrist poses at the home arm pose: the mocap targets start there, welded with identity offset
    m1 = spec.compile()
    d1 = mujoco.MjData(m1)
    for n in dynamic:
        d1.qpos[m1.jnt_qposadr[m1.joint(n).id]] = pose[n]
    mujoco.mj_kinematics(m1, d1)
    mpos, mquat = [], []
    for side, target in (("right", "hand_target"), ("left", "left_target")) if two else (("right", "hand_target"),):
        w = m1.body(f"{side}_wrist_yaw_link").id
        wpos, wquat = d1.xpos[w].copy(), d1.xquat[w].copy()
        tgt = spec.worldbody.add_body(name=target, mocap=True, pos=wpos.tolist(), quat=wquat.tolist())
        tgt.add_site(name=f"{target}_site", size=[0.01] * 3, rgba=[0.1, 0.7, 0.5, 0.4])
        spec.add_equality(type=mujoco.mjtEq.mjEQ_WELD, name="teleop" if side == "right" else "teleop_left",
                          name1=target, name2=f"{side}_wrist_yaw_link", objtype=mujoco.mjtObj.mjOBJ_BODY,
                          data=[0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1], solref=[0.02, 1.0])
        mpos += wpos.tolist()
        mquat += wquat.tolist()
    m = spec.compile()
    d = mujoco.MjData(m)
    for n in dynamic:
        d.qpos[m.jnt_qposadr[m.joint(n).id]] = pose[n]
    if "tap_lever_joint" in [m.joint(j).name for j in range(m.njnt)]:
        d.qpos[m.jnt_qposadr[m.joint("tap_lever_joint").id]] = g.LEVER_REST
    spec.add_key(name="home", qpos=d.qpos.tolist(), mpos=mpos, mquat=mquat)
    return spec, dynamic, sit


def hand_start(skill: str, sit: M.Situation) -> dict | None:
    """Where a skill that starts with the item in the hand begins (as measure.run_bin): the pad at
    the carry pose with the carrying rotation, the item held upright on its grasp feature."""
    if not sit.start_in_hand:
        return None
    kind = M.SKILLS[skill]["item"]
    pad = np.array(sit.task["carry"], float)
    if kind == "bowl":  # the rim grip of a bowl in front of the right hip (measure.run_bin)
        u = P.SHOULDER_XY - np.array([0.3, -0.2])
        u /= np.linalg.norm(u)
        R0 = g.pinch_rot(-u, P.GRIP_D_TILT)
        inward = R0 @ g.pad_geometry()["n"]
        inward[2] = 0
        inward /= np.linalg.norm(inward)
        item = pad + inward * g.BOWL_RIM_R - [0, 0, g.BOWL_RIM_DZ + P.RIM_PAD_DZ]
    else:
        R0 = g.pinch_rot([1.0, 0.0])
        item = pad - g.grip_point(kind)
    return {"pad": pad.round(4).tolist(), "quat": [round(v, 6) for v in quat_of(R0)],
            "itemPos": item.round(4).tolist()}


def start_posture(skill: str, b: dict, joints: list[str]) -> dict[str, float]:
    """The measured rollout's starting posture (measure.run_bin): the standing IK pose, or for skills
    that start holding the item the IK pose at the carry pose with the carrying grip; the angles of
    the joints the live scene simulates. Starting the live arm here keeps it on the measured IK
    branch (driving the weld target there from home can fold the arm into a joint-limit pose)."""
    m, _, _, _, _, q, _ = M.setup(skill, b)
    return {n: round(float(q[m.jnt_qposadr[m.joint(n).id]]), 5) for n in joints}


def water_meta(sit: M.Situation) -> dict | None:
    """The water rules (g1lib.Water) and where the water runs, for the live physics."""
    if not sit.water:
        return None
    w = sit.water
    return {
        "start_l": w["start_l"],
        "outlet": None if w.get("outlet") is None else np.round(w["outlet"], 4).tolist(),
        "pivot": None if w.get("pivot") is None else np.round(w["pivot"], 4).tolist(),
        "pot": None if w.get("pot") is None else np.round(w["pot"], 4).tolist(),
        "pot_r": g.POT_R, "soil_dz": g.SOIL_DZ, "lever_joint": "tap_lever_joint" if w.get("outlet") is not None else None,
        "lever_open": g.LEVER_OPEN, "lever_full": g.LEVER_FULL, "flow_lps": g.FLOW_LPS,
        "can_mass": g.WCAN_MASS, "cap_l": g.WCAN_CAP_L, "opening": g.WCAN_OPEN.tolist(), "opening_r": g.WCAN_OPEN_R,
        "spout": g.WCAN_SPOUT.tolist(), "pour_full_deg": g.POUR_FULL_DEG, "pour_k": g.POUR_K, "pour_max": g.POUR_MAX,
    }


def scene_id(skill: str, b: dict) -> str:
    """As the measured clips are named (measure.run_bin), without the outcome."""
    return f"{skill}_" + "_".join(f"{k[0]}{int(round(v * 100)):03d}" for k, v in b.items())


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

    def pose_of(two_arm: bool) -> dict[str, float]:
        home = g.home_q(m0, two_arm)
        return {m0.joint(i).name: float(home[m0.jnt_qposadr[i]]) for i in range(m0.njnt)
                if m0.jnt_type[i] == mujoco.mjtJoint.mjJNT_HINGE}
    measured = json.loads(M.OUT_SKILLS.read_text(encoding="utf-8"))["skills"]
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "meshes").mkdir(parents=True)
    meshdir = g.ROBOT_XML.parent / g.base_spec().meshdir
    raw = small = 0
    index: dict[str, list[dict]] = {}
    for skill in LIVE:
        cfg = M.SKILLS[skill]
        keys = list(cfg["bins"][0])
        for mb in measured[skill]["bins"]:  # the bins Botville uses (best stand-off per height)
            b = {k: mb[k] for k in keys}
            sid = scene_id(skill, b)
            two = cfg["make"](g.base_spec(), b).two_arm
            pose = pose_of(two)
            spec, dynamic, sit = build(skill, b, pose)
            used = {geom.meshname for geom in spec.geoms if geom.type == mujoco.mjtGeom.mjGEOM_MESH}
            for mesh in list(spec.meshes):
                if mesh.name not in used:
                    mesh.delete()
            for mesh in spec.meshes:  # decimated collision meshes, shared by all scenes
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
            (OUT / f"{sid}.xml").write_text(spec.to_xml())
            kind = cfg["item"]
            gp = g.grip_point(kind)
            if kind == "bowl":
                feature = {"kind": "rim", "r": g.BOWL_RIM_R, "dz": g.BOWL_RIM_DZ}
            elif kind in g.SEGMENT:  # an elongated feature, pinched across (g1lib.SEGMENT, CLOSE_AXIS)
                axis, half = g.SEGMENT[kind]
                feature = {"kind": "segment", "dx": float(gp[0]), "dz": float(gp[2]), "axis": axis.tolist(),
                           "half": float(half), "close": g.CLOSE_AXIS[kind].tolist(), "align_deg": g.GRIP_ALIGN_DEG}
            else:
                feature = {"kind": "point", "dx": float(gp[0]), "dz": float(gp[2])}
            meta = {
                "scene": sid,
                "skill": skill,
                "bin": b,
                "label": LABEL[skill],
                "program": cfg["program"],
                "source": f"measure/g1 measure.{cfg['make'].__name__} + g1lib.add_item({kind}) + add_grasp",
                "mujoco_python": mujoco.__version__,
                "timestep": m.opt.timestep,
                "item": kind,
                "item_pos": sit.item_start.round(4).tolist(),
                # what the program is told about the furniture (measure.py: the believed situation)
                "task": sit.task,
                # how the measurement judges the end state (measure.lifted / resting_on)
                "judge": sit.judge.spec,
                "hand_start": hand_start(skill, sit),
                # the measured rollout's starting posture of the simulated joints
                "start_q": start_posture(skill, b, [n for n in dynamic if "_hand_" not in n]),
                # the hand an operator takes over starts here: the task's ready point, or above the
                # spot / at the carry pose for skills that start holding the item
                "ready": sit.task.get("ready", sit.task["carry"]),
                "feature": feature,
                "furniture_body": FURNITURE_BODY[skill],
                # task points the head camera sees, believed with its noise (measure.Situation.seen)
                "seen": list(sit.seen),
                "two_arm": two,
                # the left hand pushes with its pad point (palm down, fingers forward), held closed
                "left_pad_in_wrist": (g.MIRROR @ g.pad_geometry()["mid"]).tolist() if two else None,
                "left_quat": quat_of(g.left_rot()) if two else None,
                "water": water_meta(sit),
                "boxes": furniture_boxes(m, FURNITURE_BODY[skill]),
                "pad_in_wrist": g.pad_geometry()["mid"].tolist(),
                # palm-down top pinch, closing forward (+x): the wrist orientation an operator holds
                "pinch_quat": pinch_quat([1.0, 0.0, 0.0]),
                "grasp_capture_m": g.GRASP_CAPTURE_M,
                "hand_open": g.HAND_OPEN,
                "hand_closed": g.HAND_CLOSED,
                "pad_closure": g.PAD_CLOSURE,
                "pad_normal": g.pad_geometry()["n"].tolist(),
                "dynamic_joints": dynamic,
                # hinge angles of the home pose (baked joints are rigid at these); pelvis fixed here
                "pose": pose,
                "stand_z": g.STAND_Z,
                # measured-program rules (g1lib.Rollout): hand PD gains, grasp on while closing past
                # 0.6 x pad closure within the capture radius, off when opening below 0.5
                "hand_kp": 3.0,
                "hand_kd": 0.05,
                "grasp_on_closure": 0.6 * g.PAD_CLOSURE,
                "grasp_off_closure": 0.5,
                "contact_depth_m": {"furniture": 0.004, "hand": 0.015},
                # policy.py constants the program API needs
                "api": {"sigma": P.SIGMA, "sigma_z": P.SIGMA_Z, "wrist_sigma": P.WRIST_SIGMA,
                        "wrist_range_m": P.WRIST_RANGE_M, "shoulder_xy": P.SHOULDER_XY.tolist(),
                        "rim_r": g.BOWL_RIM_R, "rim_dz": g.BOWL_RIM_DZ, "rim_pad_dz": P.RIM_PAD_DZ,
                        "grip_d_tilt": P.GRIP_D_TILT, "ik_tol": g.IK_TOL,
                        "yaw_sigma_deg": P.YAW_SIGMA_DEG, "wrist_yaw_sigma_deg": P.WRIST_YAW_SIGMA_DEG,
                        "edge_tilt": P.EDGE_TILT},
            }
            (OUT / f"{sid}.json").write_text(json.dumps(meta, indent=1))
            index.setdefault(skill, []).append({**b, "scene": sid})
            print(f"{sid}: nq={m.nq} nu={m.nu} ngeom={m.ngeom}")
    (OUT / "index.json").write_text(json.dumps(index, indent=1))
    shutil.copy(ROOT / "public" / "g1" / "LICENSE-unitree.txt", OUT / "LICENSE-unitree.txt")
    (OUT / "NOTICE.md").write_text(
        "# Notice\n\nThe collision meshes in `meshes/` are decimated from the Unitree G1 model "
        "(`g1_29dof_with_hand_rev_1_0`, unitree_rl_gym, BSD-3-Clause, see `LICENSE-unitree.txt`). "
        "Botville is not affiliated with or endorsed by Unitree.\n")
    print(f"wrote {OUT}: meshes {raw / 1e6:.1f} MB -> {small / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
