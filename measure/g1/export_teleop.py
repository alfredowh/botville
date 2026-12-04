"""Export a browser teleop scene from measure/g1: the G1 at Botville's dining table with a bowl.

Physics as in the measured skills (g1lib.base_spec): base and legs kinematic, here baked into the
model (pelvis fixed at the manipulation stance, legs, waist and the idle left arm rigid at the home
pose), the right arm and right Dex3 hand simulated. A mocap body "hand_target" is welded to the
right wrist; the browser moves it (keyboard, gamepad or a tracked hand). The grasp assist weld of
the measured programs ("grasp", off until the closed pad is within 2.5 cm of the rim) is kept, so
teleop success uses the same grasp rule as the measured rollouts.

Visual geoms are dropped (Botville renders its own glTF); collision meshes are decimated.

    cd measure/g1 && uv run python export_teleop.py
Writes public/teleop/scene/{table_bowl.xml, meta.json, meshes/*.stl, licence notice}.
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
STANDOFF = 0.30  # near table edge in front of the pelvis (m)
BOWL_POS = [STANDOFF + 0.15, -0.18, 0.75]  # bowl base centre, right of the robot's midline
MAX_FACES = 400  # per collision mesh after decimation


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


def main() -> None:
    m0 = mujoco.MjModel.from_xml_path(str(g.ROBOT_XML))
    home = g.home_q(m0)
    pose = {m0.joint(i).name: float(home[m0.jnt_qposadr[i]]) for i in range(m0.njnt)
            if m0.jnt_type[i] == mujoco.mjtJoint.mjJNT_HINGE}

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
    for name, angle in pose.items():
        if name not in dynamic:
            bake(spec, name, angle)
    for a in list(spec.actuators):
        if not a.target.startswith("right_hand_"):
            a.delete()
    for b in spec.bodies:  # the weld holds the hand; gravity compensation keeps the elbow up
        if b.name.startswith("right_") and any(k in b.name for k in ("shoulder", "elbow", "wrist", "hand")):
            b.gravcomp = 1

    g.add_table(spec, STANDOFF)
    g.add_item(spec, "bowl", BOWL_POS)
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

    # decimated collision meshes, written next to the XML
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "meshes").mkdir(parents=True)
    used = {geom.meshname for geom in spec.geoms if geom.type == mujoco.mjtGeom.mjGEOM_MESH}
    for mesh in list(spec.meshes):
        if mesh.name not in used:
            mesh.delete()
    meshdir = g.ROBOT_XML.parent / spec.meshdir
    raw = small = 0
    for mesh in spec.meshes:
        src = meshdir / mesh.file
        v, f = read_stl(src)
        if len(f) > MAX_FACES:
            v, f = fast_simplification.simplify(v, f, target_reduction=1 - MAX_FACES / len(f))
        dst = OUT / "meshes" / Path(mesh.file).name
        write_stl(dst, v, f)
        raw += src.stat().st_size
        small += dst.stat().st_size
        mesh.file = Path(mesh.file).name
    spec.meshdir = "meshes"
    spec.compile()  # check the decimated hulls compile
    (OUT / "table_bowl.xml").write_text(spec.to_xml())
    meta = {
        "source": "measure/g1 g1lib.base_spec + add_table + add_item(bowl) + add_grasp",
        "mujoco_python": mujoco.__version__,
        "timestep": m.opt.timestep,
        "table_h": 0.75,
        "bowl_pos": BOWL_POS,
        "pad_in_wrist": g.pad_geometry()["mid"].tolist(),
        # palm-down top pinch, closing forward (+x): the wrist orientation teleop holds (ANTS grip D)
        "pinch_quat": pinch_quat([1.0, 0.0, 0.0]),
        "grasp_capture_m": g.GRASP_CAPTURE_M,
        "bowl_rim": {"r": g.BOWL_RIM_R, "dz": g.BOWL_RIM_DZ},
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
        "meshes_mb": {"raw": round(raw / 1e6, 1), "decimated": round(small / 1e6, 2)},
    }
    (OUT / "meta.json").write_text(json.dumps(meta, indent=1))
    shutil.copy(ROOT / "public" / "g1" / "LICENSE-unitree.txt", OUT / "LICENSE-unitree.txt")
    (OUT / "NOTICE.md").write_text(
        "# Notice\n\nThe collision meshes in `meshes/` are decimated from the Unitree G1 model "
        "(`g1_29dof_with_hand_rev_1_0`, unitree_rl_gym, BSD-3-Clause, see `LICENSE-unitree.txt`). "
        "Botville is not affiliated with or endorsed by Unitree.\n")
    print(f"wrote {OUT}: {len(spec.meshes)} meshes {raw / 1e6:.1f} MB -> {small / 1e6:.2f} MB, "
          f"nq={m.nq} nu={m.nu} ngeom={m.ngeom}")


if __name__ == "__main__":
    main()
