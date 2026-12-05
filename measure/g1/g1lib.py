"""Shared pieces for measuring Botville skills on the Unitree G1 in MuJoCo.

Frames (MuJoCo): the robot stands at the origin facing +x, its left is +y, z is up. The feet are
at y = +-FOOT_Y. Furniture stands in front of it with the near edge at x = standoff.
Botville / three.js frame (exports): three = (mj_y, mj_z, mj_x), i.e. Y up, the robot faces +Z
and its left is +X. See README.md, "Coordinate frames".

Every scene has one graspable item, the body "item" (a bowl, a drink can or a trash bag) with a
free joint "item_free", and the furniture its skill needs.
"""

from __future__ import annotations

import functools
import math
import os
import subprocess
from pathlib import Path

import mink
import mujoco
import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ANTS = Path(os.environ.get("ANTS_ROOT", REPO.parent / "ANTS"))
RL_GYM = ANTS / "sims/unitree_rl_gym"
ROBOT_XML = RL_GYM / "resources/robots/g1_description/g1_29dof_with_hand_rev_1_0.xml"

DT = 0.002  # physics step (s), as in ANTS
STAND_Z = 0.76  # pelvis height of the manipulation stance (ANTS tools/g1/sim.py)
ANKLE_Z = 0.036  # ankle-roll origin with the sole on the floor (ANTS tools/g1_stations.py)
FOOT_Y = 0.11
FOOT_HALF = (0.12, 0.04)  # sole half length / width, approximate support area
PINCH_IN_WRIST = np.array([0.145, 0.05, 0.0])  # right hand, wrist-yaw frame (ANTS)
GRASP_CAPTURE_M = 0.025  # ANTS weld capture radius around the grasp feature
IK_TOL = 0.015  # m, pad position error that still counts as reached (ANTS cell)
ARM_POSE = {"shoulder_pitch": 0.25, "shoulder_roll": 0.18, "elbow": 0.95}  # ANTS relaxed arms
LEFT_TUCK = {"shoulder_pitch": 0.45, "shoulder_roll": 0.3, "elbow": 1.1}  # left arm hangs down, clear of furniture
LEG_POSE = {"hip_pitch": -0.3, "knee": 0.6, "ankle_pitch": -0.3}
HAND_OPEN = {"thumb_0": 0.0, "thumb_1": 0.3, "thumb_2": 0.0, "middle_0": 0.75, "middle_1": 0.75,
             "index_0": 0.75, "index_1": 0.75}
HAND_CLOSED = {"thumb_0": 0.0, "thumb_1": -0.2, "thumb_2": -1.1, "middle_0": 1.1, "middle_1": 1.1,
               "index_0": 1.1, "index_1": 1.1}
PAD_CLOSURE = 0.9  # hand closure at which the thumb and finger pads meet an object (ANTS grip D)

# items. The bowl: about the LIBERO akita bowl used in ANTS (rim radius 8 cm, 5.5 cm high)
BOWL_R, BOWL_H, BOWL_BASE_R = 0.08, 0.055, 0.045
BOWL_RIM_R, BOWL_RIM_DZ = 0.075, 0.05  # the grasp feature: rim circle, above the bowl origin
CAN_R, CAN_H = 0.033, 0.122  # a 330 ml drink can
CAN_GRIP_DZ = CAN_H - 0.02  # pads close across the can 2 cm below its top
BAG_XY = 0.30  # trash bag as a box BAG_XY x BAG_XY x height; a tie on top is the grasp feature
BAG_TIE_ABOVE = 0.03  # tie centre above the bag's top
# a 1.5 l watering can (item frame: origin at the centre of its base, spout along +x): a cylinder,
# a handle bar across the top at the back (the grasp feature), the fill opening in front of it and
# a spout rising forward from the front of the can
WCAN_R, WCAN_H, WCAN_MASS, WCAN_CAP_L = 0.06, 0.16, 0.3, 1.5
WCAN_HANDLE = np.array([-0.05, 0.0, 0.215])  # middle of the handle bar
WCAN_OPEN = np.array([0.03, 0.0, WCAN_H])  # fill opening centre
WCAN_OPEN_R = 0.025
WCAN_SPOUT_BASE = np.array([0.05, 0.0, 0.04])
WCAN_SPOUT = np.array([0.14, 0.0, 0.15])  # spout tip
# a kitchen knife lying flat (item frame: origin at the centre of the handle's base, blade along +x):
# the handle is the grasp feature, a segment along x; the pinch must close across it
KNIFE_HANDLE = (0.10, 0.024, 0.02)  # length, width, height
KNIFE_BLADE = (0.14, 0.032, 0.003)
KNIFE_MASS = 0.15
# a wooden cutting board lying flat (item frame: origin at the centre of its base, the long side
# along y): the grasp feature is a strip along its near (-x) edge, pinched across the board's
# thickness (thumb under the board, fingers on top) once that edge overhangs the counter
BOARD = (0.20, 0.30, 0.018)  # depth (x), width (y), thickness
BOARD_MASS = 0.6
BOARD_EDGE_IN = 0.03  # the grasp strip's centre line, in from the near edge
SLIDE_MU = 0.35  # board on the counter top: oiled wood on laminate (assumed)
GRIP_ALIGN_DEG = 30.0  # an elongated or flat item is only held when the pinch closes across it
ITEM_KINDS = ("bowl", "can", "bag", "wcan", "knife", "board")

# water (assumed rates; the stream itself is not simulated, see Water)
FLOW_LPS = 0.15  # tap flow with the lever pushed fully down (l/s)
LEVER_REST, LEVER_OPEN, LEVER_FULL = 0.25, 0.0, -0.15  # lever angle (rad, + raises the tip)
LEVER_RANGE = (-0.25, 0.30)
LEVER_LEN = 0.10
LEVER_STIFFNESS, LEVER_DAMPING = 1.5, 0.02  # Nm/rad: about 6 N at the tip when fully down
POUR_FULL_DEG = 70.0  # tilt toward the spout at which an almost empty can starts to pour
POUR_K, POUR_MAX = 0.015, 0.3  # pour rate per degree beyond the start tilt (l/s/deg), cap (l/s)
POT_R = 0.11  # plant pot inner radius (m)
SOIL_DZ = 0.03  # the soil is this far below the pot's rim

FURNITURE = ("table", "cabinet", "fridge", "dishwasher", "trashbin", "sidetable", "person", "sink", "plant", "counter")

COL = {  # Botville colours (src/core/catalog.ts)
    "table": [0.69, 0.54, 0.37, 1], "cabinet": [0.66, 0.50, 0.35, 1],
    "fridge": [0.90, 0.92, 0.94, 1], "dishwasher": [0.75, 0.78, 0.80, 1], "rack": [0.55, 0.58, 0.62, 1],
    "trashbin": [0.35, 0.37, 0.40, 1], "bag": [0.15, 0.15, 0.17, 1], "can": [0.80, 0.20, 0.18, 1],
    "floor": [0.80, 0.77, 0.72, 1], "wall": [0.93, 0.92, 0.90, 1],
    "bowl": [0.97, 0.97, 0.95, 1], "body": [0.82, 0.83, 0.85, 1], "dark": [0.22, 0.24, 0.27, 1],
    "person": [0.36, 0.55, 0.78, 1], "skin": [0.87, 0.71, 0.58, 1], "sofa": [0.47, 0.58, 0.55, 1],
    "wcan": [0.30, 0.62, 0.55, 1], "sink": [0.72, 0.77, 0.80, 1], "counter": [0.79, 0.72, 0.61, 1],
    "tap": [0.60, 0.64, 0.67, 1], "pot": [0.71, 0.40, 0.24, 1], "leaf": [0.31, 0.56, 0.29, 1],
    "board": [0.78, 0.60, 0.38, 1], "blade": [0.79, 0.81, 0.83, 1], "handle": [0.18, 0.16, 0.15, 1],
}
PALM = (0.045, 0.04, 0.01)  # half size of the resident's open palm (m): 9 x 8 cm, 2 cm thick

# three.js frame from the MuJoCo robot frame
P_MJ_TO_THREE = np.array([[0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]])


def to_three(v) -> list[float]:
    return (P_MJ_TO_THREE @ np.asarray(v, float)).tolist()


def git_rev(path: Path) -> str:
    try:
        return subprocess.run(["git", "-C", str(path), "rev-parse", "--short", "HEAD"],
                              capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def joint_qadr(m: mujoco.MjModel, name: str) -> int:
    return int(m.jnt_qposadr[m.joint(name).id])


def hinge_names(m: mujoco.MjModel) -> list[str]:
    return [m.joint(j).name for j in range(m.njnt) if m.jnt_type[j] == mujoco.mjtJoint.mjJNT_HINGE]


def frame(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Rotation whose first column is a and second column is b made orthogonal to a."""
    a = np.asarray(a, float) / np.linalg.norm(a)
    b = np.asarray(b, float) - a * (a @ b)
    b /= np.linalg.norm(b)
    return np.stack([a, b, np.cross(a, b)], 1)


def axis_rot(axis, deg: float) -> np.ndarray:
    R, q = np.zeros(9), np.zeros(4)
    mujoco.mju_axisAngle2Quat(q, np.asarray(axis, float), math.radians(deg))
    mujoco.mju_quat2Mat(R, q)
    return R.reshape(3, 3)


MIRROR = np.diag([1.0, -1.0, 1.0])  # the left arm is the right arm mirrored in the x-z plane


def left_hand(k: str, v: float) -> float:
    """A right-hand joint angle for the left hand: its finger and thumb joints about z turn the
    other way (the G1 hands are mirror images)."""
    return v if k == "thumb_0" else -v


# ---------------------------------------------------------------- the palm-down top pinch (ANTS)


@functools.lru_cache(maxsize=1)
def pad_geometry() -> dict:
    """Thumb pad, finger pad, their midpoint and the closing axis (thumb -> fingers) in the right
    wrist-yaw frame at closure PAD_CLOSURE (ANTS tools/g1/sim.py pinch_geometry): closest points
    between the distal thumb and the index / middle finger."""
    m = mujoco.MjModel.from_xml_path(str(ROBOT_XML))
    d = mujoco.MjData(m)
    for k in HAND_OPEN:
        d.qpos[joint_qadr(m, f"right_hand_{k}_joint")] = HAND_OPEN[k] + PAD_CLOSURE * (HAND_CLOSED[k] - HAND_OPEN[k])
    mujoco.mj_kinematics(m, d)
    w = m.body("right_wrist_yaw_link").id
    Rw, pw = d.xmat[w].reshape(3, 3), d.xpos[w]

    def coll(body: str) -> int:
        bid = m.body(body).id
        return next(g for g in range(m.ngeom) if m.geom_bodyid[g] == bid and m.geom_contype[g])

    th = coll("right_hand_thumb_2_link")
    tp, fp, ft = [], [], np.zeros(6)
    for f in ("right_hand_index_1_link", "right_hand_middle_1_link"):
        mujoco.mj_geomDistance(m, d, th, coll(f), 0.3, ft)
        tp.append(Rw.T @ (ft[:3] - pw))
        fp.append(Rw.T @ (ft[3:] - pw))
    tp, fp = np.mean(tp, 0), np.mean(fp, 0)
    n = fp - tp
    return {"mid": (tp + fp) / 2, "n": n / np.linalg.norm(n), "gap": float(np.linalg.norm(n))}


def pinch_rot(close_dir, tilt_deg: float = 0.0) -> np.ndarray:
    """Wrist rotation of the palm-down top pinch (ANTS grip D's hand shape, the pose of the ANTS
    pack station and recovery API): the closing axis (thumb to finger pads) along the horizontal
    direction close_dir, tilted by tilt_deg about the horizontal axis across it, palm down."""
    inward = np.array([close_dir[0], close_dir[1], 0.0])
    inward /= np.linalg.norm(inward)
    tangent = np.cross([0.0, 0.0, 1.0], inward)
    T = axis_rot(tangent, tilt_deg)
    world = frame(T @ inward, T @ tangent)
    wrist = frame(pad_geometry()["n"], np.array([0.0, 0.0, 1.0]))
    return world @ wrist.T


def left_rot(close_dir=(1.0, 0.0), tilt_deg: float = 0.0) -> np.ndarray:
    """The left wrist's rotation for the same hand pose, mirrored: palm down, fingers forward."""
    c = MIRROR @ np.array([close_dir[0], close_dir[1], 0.0])
    return MIRROR @ pinch_rot(c[:2], tilt_deg) @ MIRROR


# ---------------------------------------------------------------- scene


def base_spec(render_size=(960, 720), two_arm: bool = False) -> mujoco.MjSpec:
    """The G1 with ANTS' physics settings: base and legs kinematic (no leg collisions), motor-like
    armature on the light hand and arm links, the pad sites, Botville colours. two_arm: the left
    arm works too (its shoulder roll limited like the right one's)."""
    spec = mujoco.MjSpec.from_file(str(ROBOT_XML))
    for el in [spec.geom("floor"), *spec.lights, *spec.textures, *spec.materials]:
        el.delete()
    spec.option.timestep = DT
    for geom in spec.geoms:
        body = geom.parent.name
        if geom.group == 1:  # visual meshes: Botville colours; the torso wordmark is not shown
            dark = "hand" in body or "head" in str(geom.meshname)
            geom.rgba = COL["dark"] if dark else COL["body"]
            if "logo" in str(geom.meshname):
                geom.rgba = [0, 0, 0, 0]
        elif body != "world":  # collision geometry is simulated but not drawn
            geom.rgba = [0, 0, 0, 0]
        if body == "pelvis" or any(k in body for k in ("hip", "knee", "ankle")):
            geom.contype, geom.conaffinity = 0, 0
    for joint in spec.joints:
        if "hand" in joint.name:
            joint.armature, joint.damping = 0.005, 0.05
        elif any(k in joint.name for k in ("wrist", "elbow", "shoulder", "waist")):
            joint.armature = max(joint.armature, 0.02)
    # the idle left arm hangs at the side; its contacts with the working right arm are artefacts
    # of the hanging pose, not part of the task, so the two arms do not collide with each other
    arm = ("shoulder", "elbow", "wrist", "hand")
    lefts = [b.name for b in spec.bodies if b.name.startswith("left_") and any(k in b.name for k in arm)]
    rights = [b.name for b in spec.bodies if b.name.startswith("right_") and any(k in b.name for k in arm)]
    for a_ in lefts:
        for b_ in rights:
            spec.add_exclude(bodyname1=a_, bodyname2=b_)
    for side in ("left", "right"):  # neighbouring wrist links touch in the mesh hulls
        spec.add_exclude(bodyname1=f"{side}_wrist_roll_link", bodyname2=f"{side}_wrist_yaw_link")
    # beyond 0 rad the right upper arm hits the torso (ANTS SHOULDER_ROLL_MAX, measured contact)
    j = spec.joint("right_shoulder_roll_joint")
    j.range = [j.range[0], 0.0]
    if two_arm:
        j = spec.joint("left_shoulder_roll_joint")
        j.range = [0.0, j.range[1]]
    # the left hand's pad point, mirrored (the closed left hand pushes with it)
    spec.body("left_wrist_yaw_link").add_site(name="left_pad", pos=(MIRROR @ pad_geometry()["mid"]).tolist(),
                                              size=[0.006] * 3, rgba=[0, 0, 1, 0])
    wrist = spec.body("right_wrist_yaw_link")
    wrist.add_site(name="right_pinch", pos=PINCH_IN_WRIST.tolist(), size=[0.006] * 3, rgba=[0, 1, 0, 0])
    # midpoint between the thumb and finger pads: where a top pinch holds an object
    wrist.add_site(name="right_pad", pos=pad_geometry()["mid"].tolist(), size=[0.006] * 3, rgba=[1, 0, 0, 0])
    q = spec.visual.quality
    q.shadowsize, q.offsamples = 4096, 8
    spec.visual.global_.offwidth, spec.visual.global_.offheight = render_size
    hl = spec.visual.headlight
    hl.ambient, hl.diffuse, hl.specular = [0.40] * 3, [0.35] * 3, [0.05] * 3
    G = mujoco.mjtGeom
    wb = spec.worldbody
    wb.add_geom(name="floor", type=G.mjGEOM_PLANE, size=[0, 0, 0.05], rgba=COL["floor"])
    wb.add_light(name="sun", pos=[-1, 2, 5], dir=[0.3, -0.35, -1], directional=True,
                 castshadow=True, diffuse=[0.55] * 3, specular=[0.1] * 3)
    return spec


def yaw_quat(deg: float) -> list[float]:
    """Quaternion (w x y z) of a turn by `deg` about z."""
    a = math.radians(deg) / 2
    return [math.cos(a), 0.0, 0.0, math.sin(a)]


def add_item(spec: mujoco.MjSpec, kind: str, pos, mass: float | None = None, free: bool = True,
             bag_h: float = 0.4, yaw_deg: float = 0.0) -> None:
    """The graspable item, origin at the centre of its base: a bowl (base disc and a flared wall
    of 16 tilted boxes), a drink can, or a trash bag (a box with a tie on top)."""
    G = mujoco.mjtGeom
    b = spec.worldbody.add_body(name="item", pos=list(pos), quat=yaw_quat(yaw_deg))
    if free:
        b.add_freejoint(name="item_free")
    fr = [1.0, 0.01, 0.001]
    if kind == "bowl":
        b.add_geom(name="bowl_base", type=G.mjGEOM_CYLINDER, size=[BOWL_BASE_R, 0.004, 0],
                   pos=[0, 0, 0.004], rgba=COL["bowl"], mass=0.08, friction=fr)
        n = 16
        tilt = math.atan2(BOWL_R - BOWL_BASE_R, BOWL_H)
        seg = 2 * math.pi * (BOWL_R + BOWL_BASE_R) / 2 / n * 0.6
        for i in range(n):
            a = 2 * math.pi * i / n
            rm = (BOWL_R + BOWL_BASE_R) / 2
            qz = np.array([math.cos(a / 2), 0, 0, math.sin(a / 2)])
            qy = np.array([math.cos(tilt / 2), 0, math.sin(tilt / 2), 0])
            quat = np.zeros(4)
            mujoco.mju_mulQuat(quat, qz, qy)
            b.add_geom(name=f"bowl_wall{i}", type=G.mjGEOM_BOX, size=[0.003, seg, BOWL_H / 2 / math.cos(tilt)],
                       pos=[rm * math.cos(a), rm * math.sin(a), BOWL_H / 2], quat=quat.tolist(),
                       rgba=COL["bowl"], mass=0.005, friction=fr)
    elif kind == "can":
        b.add_geom(name="can", type=G.mjGEOM_CYLINDER, size=[CAN_R, CAN_H / 2, 0], pos=[0, 0, CAN_H / 2],
                   rgba=COL["can"], mass=mass or 0.36, friction=fr)
    elif kind == "wcan":
        c = COL["wcan"]
        b.add_geom(name="wcan", type=G.mjGEOM_CYLINDER, size=[WCAN_R, WCAN_H / 2, 0], pos=[0, 0, WCAN_H / 2],
                   rgba=c, mass=mass or WCAN_MASS, friction=fr)
        hx, hz = WCAN_HANDLE[0], WCAN_HANDLE[2]
        b.add_geom(name="wcan_handle", type=G.mjGEOM_CAPSULE, size=[0.008, 0.045, 0], pos=[hx, 0, hz],
                   quat=[0.7071068, 0.7071068, 0, 0], rgba=c, mass=0.01)
        for sy in (-1, 1):
            b.add_geom(name=f"wcan_post{sy}", type=G.mjGEOM_BOX, size=[0.008, 0.006, (hz - WCAN_H) / 2],
                       pos=[hx, sy * 0.045, (hz + WCAN_H) / 2], rgba=c, mass=0.005)
        sp = WCAN_SPOUT - WCAN_SPOUT_BASE
        q = np.zeros(4)
        mujoco.mju_quatZ2Vec(q, sp / np.linalg.norm(sp))
        b.add_geom(name="wcan_spout", type=G.mjGEOM_CAPSULE, size=[0.009, np.linalg.norm(sp) / 2, 0],
                   pos=((WCAN_SPOUT + WCAN_SPOUT_BASE) / 2).tolist(), quat=q.tolist(), rgba=c, mass=0.01)
    elif kind == "knife":
        L_, W_, H_ = KNIFE_HANDLE
        b.add_geom(name="knife_handle", type=G.mjGEOM_BOX, size=[L_ / 2, W_ / 2, H_ / 2], pos=[0, 0, H_ / 2],
                   rgba=COL["handle"], mass=KNIFE_MASS * 0.6, friction=fr)
        bl, bw, bh = KNIFE_BLADE
        b.add_geom(name="knife_blade", type=G.mjGEOM_BOX, size=[bl / 2, bw / 2, bh / 2], pos=[L_ / 2 + bl / 2, 0, bh / 2],
                   rgba=COL["blade"], mass=KNIFE_MASS * 0.4, friction=fr)
    elif kind == "board":
        bd, bw, bh = BOARD
        b.add_geom(name="board", type=G.mjGEOM_BOX, size=[bd / 2, bw / 2, bh / 2], pos=[0, 0, bh / 2],
                   rgba=COL["board"], mass=mass or BOARD_MASS, friction=[SLIDE_MU, 0.01, 0.001])
    elif kind == "bag":
        b.add_geom(name="bag", type=G.mjGEOM_BOX, size=[BAG_XY / 2, BAG_XY / 2, bag_h / 2], pos=[0, 0, bag_h / 2],
                   rgba=COL["bag"], mass=mass or 3.0, friction=fr)
        b.add_geom(name="bag_tie", type=G.mjGEOM_SPHERE, size=[0.025, 0, 0], pos=[0, 0, bag_h + BAG_TIE_ABOVE - 0.01],
                   rgba=COL["bag"], mass=0.01, contype=0, conaffinity=0)
    else:
        raise ValueError(kind)


def grip_point(kind: str, bag_h: float = 0.4) -> np.ndarray:
    """A point grasp feature in the item frame (can top, bag tie, watering-can handle); for the
    knife and the board the middle of their grasp segment."""
    if kind == "wcan":
        return WCAN_HANDLE.copy()
    if kind == "knife":
        return np.array([0.0, 0.0, KNIFE_HANDLE[2] / 2])
    if kind == "board":
        return np.array([-BOARD[0] / 2 + BOARD_EDGE_IN, 0.0, BOARD[2] / 2])
    return np.array([0.0, 0.0, CAN_GRIP_DZ if kind == "can" else bag_h + BAG_TIE_ABOVE])


def grip_dz(kind: str, bag_h: float = 0.4) -> float:
    """Height of a point grasp feature above the item's base centre."""
    return float(grip_point(kind, bag_h)[2])


def item_feature_distance(kind: str, loc: np.ndarray, bag_h: float = 0.4) -> float:
    """Distance from a point in the item frame to the item's grasp feature."""
    if kind == "bowl":  # any point of the rim circle
        return float(math.hypot(math.hypot(loc[0], loc[1]) - BOWL_RIM_R, loc[2] - BOWL_RIM_DZ))
    if kind in SEGMENT:  # any point of the grasp segment
        axis, half = SEGMENT[kind]
        c = grip_point(kind)
        t = max(-half, min(half, float((loc - c) @ axis)))
        return float(np.linalg.norm(loc - (c + t * axis)))
    return float(np.linalg.norm(loc - grip_point(kind, bag_h)))


# elongated grasp features (item frame): the axis along the segment and its half length; and the
# axis the pinch must close along (knife: across the handle, level; board: across its thickness)
SEGMENT = {"knife": (np.array([1.0, 0.0, 0.0]), KNIFE_HANDLE[0] / 2 - 0.01),
           "board": (np.array([0.0, 1.0, 0.0]), BOARD[1] / 2 - 0.04)}
CLOSE_AXIS = {"knife": np.array([0.0, 1.0, 0.0]), "board": np.array([0.0, 0.0, 1.0])}


def grip_aligned(kind: str, item_R: np.ndarray, close_axis_world: np.ndarray) -> bool:
    """Does the pinch close across the item (within GRIP_ALIGN_DEG of its closing axis)? Always
    for items without one."""
    if kind not in CLOSE_AXIS:
        return True
    c = abs(float((item_R @ CLOSE_AXIS[kind]) @ close_axis_world))
    return c >= math.cos(math.radians(GRIP_ALIGN_DEG))


def _box(body, name, pos, size, rgba, names):
    body.add_geom(name=name, type=mujoco.mjtGeom.mjGEOM_BOX, pos=list(pos), size=list(size), rgba=rgba)
    names.append(name)


def add_table(spec: mujoco.MjSpec, standoff: float, h: float = 0.75, w: float = 1.2, d: float = 1.2,
              name: str = "table") -> list[str]:
    """Botville's dining table (2 x 2 cells), near edge `standoff` in front of the pelvis. A small
    one (name "sidetable") stands in for the sofa's side when serving a drink."""
    tb = spec.worldbody.add_body(name=name, pos=[standoff + d / 2, 0, 0])
    top, names, c = 0.03, [], COL["table"]
    _box(tb, f"{name}_top", [0, 0, h - top / 2], [d / 2, w / 2, top / 2], c, names)
    for sx in (-1, 1):
        for sy in (-1, 1):
            _box(tb, f"{name}_leg{sx}{sy}", [sx * (d / 2 - 0.05), sy * (w / 2 - 0.05), (h - top) / 2],
                 [0.03, 0.03, (h - top) / 2], c, names)
    return names


def add_cabinet(spec: mujoco.MjSpec, standoff: float, shelf_h: float, w: float = 0.6, d: float = 0.4,
                h: float = 2.1, gap: float = 0.35, name: str = "cabinet", color: str = "cabinet") -> list[str]:
    """Botville's tall cabinet (1 cell wide, 2.1 m) open at the front: side walls, back, the target
    shelf board at `shelf_h`, the board above it `gap` higher and the board below. With
    name="fridge" it is the fridge's inside (door open, swung out of the way)."""
    cb = spec.worldbody.add_body(name=name, pos=[standoff + d / 2, 0, 0])
    t, names, c = 0.018, [], COL[color]
    _box(cb, f"{name}_side_l", [0, w / 2 - t / 2, h / 2], [d / 2, t / 2, h / 2], c, names)
    _box(cb, f"{name}_side_r", [0, -w / 2 + t / 2, h / 2], [d / 2, t / 2, h / 2], c, names)
    _box(cb, f"{name}_back", [d / 2 - t / 2, 0, h / 2], [t / 2, w / 2, h / 2], c, names)
    _box(cb, f"{name}_top", [0, 0, h - t / 2], [d / 2, w / 2, t / 2], c, names)
    _box(cb, f"{name}_shelf", [0, 0, shelf_h - t / 2], [d / 2 - t, w / 2 - t, t / 2], c, names)
    if shelf_h + gap < h - 0.05:
        _box(cb, f"{name}_shelf_above", [0, 0, shelf_h + gap - t / 2], [d / 2 - t, w / 2 - t, t / 2], c, names)
    if shelf_h - gap > 0.15:
        _box(cb, f"{name}_shelf_below", [0, 0, shelf_h - gap - t / 2], [d / 2 - t, w / 2 - t, t / 2], c, names)
    return names


def add_fridge(spec: mujoco.MjSpec, standoff: float, shelf_h: float) -> list[str]:
    """A fridge's inside, door open: 0.6 m wide, 0.5 m deep, 1.8 m tall, shelves 0.30 m apart."""
    return add_cabinet(spec, standoff, shelf_h, w=0.6, d=0.5, h=1.8, gap=0.30, name="fridge", color="fridge")


def add_dishwasher(spec: mujoco.MjSpec, standoff: float, rack_h: float) -> list[str]:
    """A dishwasher with the door folded down and one rack pulled out over it, the rack's near
    edge `standoff` in front of the pelvis: the rack (wire floor at rack_h, 10 cm walls), the
    open door 0.18 m above the floor under it, and the machine (0.85 m tall) behind."""
    body = spec.worldbody.add_body(name="dishwasher", pos=[0, 0, 0])
    names, c, r = [], COL["dishwasher"], COL["rack"]
    rw, rd, wall = 0.50, 0.50, 0.10
    x0 = standoff
    _box(body, "dw_rack_floor", [x0 + rd / 2, 0, rack_h - 0.005], [rd / 2, rw / 2, 0.005], r, names)
    _box(body, "dw_rack_front", [x0 + 0.005, 0, rack_h + wall / 2], [0.005, rw / 2, wall / 2], r, names)
    _box(body, "dw_rack_back", [x0 + rd - 0.005, 0, rack_h + wall / 2], [0.005, rw / 2, wall / 2], r, names)
    _box(body, "dw_rack_l", [x0 + rd / 2, rw / 2 - 0.005, rack_h + wall / 2], [rd / 2, 0.005, wall / 2], r, names)
    _box(body, "dw_rack_r", [x0 + rd / 2, -rw / 2 + 0.005, rack_h + wall / 2], [rd / 2, 0.005, wall / 2], r, names)
    door_x0 = x0 - 0.05
    if rack_h > 0.25:
        _box(body, "dw_door", [door_x0 + 0.3, 0, 0.18], [0.3, 0.3, 0.02], c, names)
    else:  # lower rack: it rests on the open door
        _box(body, "dw_door", [door_x0 + 0.3, 0, rack_h - 0.04], [0.3, 0.3, 0.02], c, names)
    _box(body, "dw_body", [door_x0 + 0.6 + 0.3, 0, 0.425], [0.3, 0.3, 0.425], c, names)
    return names


def add_trashbin(spec: mujoco.MjSpec, standoff: float, h: float = 0.65, inner: float = 0.38) -> list[str]:
    """An open kitchen trash bin (0.65 m tall, 0.38 m inside), near edge `standoff` in front."""
    body = spec.worldbody.add_body(name="trashbin", pos=[standoff + inner / 2 + 0.01, 0, 0])
    names, c, t = [], COL["trashbin"], 0.01
    _box(body, "bin_floor", [0, 0, t / 2], [inner / 2 + t, inner / 2 + t, t / 2], c, names)
    for nm, pos, size in (("bin_front", [-inner / 2 - t / 2, 0, h / 2], [t / 2, inner / 2 + t, h / 2]),
                          ("bin_back", [inner / 2 + t / 2, 0, h / 2], [t / 2, inner / 2 + t, h / 2]),
                          ("bin_l", [0, inner / 2 + t / 2, h / 2], [inner / 2, t / 2, h / 2]),
                          ("bin_r", [0, -inner / 2 - t / 2, h / 2], [inner / 2, t / 2, h / 2])):
        _box(body, nm, pos, size, c, names)
    return names


def add_person(spec: mujoco.MjSpec, standoff: float, palm_h: float) -> list[str]:
    """A resident seated on the sofa facing the robot, holding out an open palm to take a drink:
    the palm's top centre at `palm_h`, 0.12 m beyond `standoff` and 0.12 m to the robot's right
    (its working hand). A static figure (the person does not grip): handing over means setting
    the can upright into the palm and letting go. Returns the geoms the robot must not press into
    (all but the palm, which the can rests on)."""
    G = mujoco.mjtGeom
    body = spec.worldbody.add_body(name="person", pos=[0, 0, 0])
    names: list[str] = []
    seat, knee_x, hip_x = 0.45, standoff + 0.30, standoff + 0.75
    _box(body, "sofa_seat", [hip_x, 0, seat / 2], [0.35, 0.45, seat / 2], COL["sofa"], names)
    _box(body, "sofa_back", [hip_x + 0.30, 0, 0.65], [0.08, 0.45, 0.30], COL["sofa"], names)
    py = -0.12
    _box(body, "person_torso", [hip_x + 0.08, 0, seat + 0.30], [0.10, 0.17, 0.28], COL["person"], names)
    body.add_geom(name="person_head", type=G.mjGEOM_SPHERE, size=[0.10, 0, 0],
                  pos=[hip_x + 0.06, 0, seat + 0.72], rgba=COL["skin"])
    names.append("person_head")
    for side, y in (("l", 0.10), ("r", -0.10)):
        _box(body, f"person_thigh_{side}", [(knee_x + hip_x) / 2, y, seat + 0.07],
             [(hip_x - knee_x) / 2, 0.07, 0.07], COL["person"], names)
        _box(body, f"person_shin_{side}", [knee_x + 0.04, y, (seat + 0.07) / 2],
             [0.05, 0.05, (seat + 0.07) / 2], COL["person"], names)
    palm = np.array([standoff + 0.12, py, palm_h - PALM[2]])
    # the forearm runs from behind the palm, below its top, back and down to the elbow, so it
    # never touches a can standing on the palm
    wrist = np.array([palm[0] + PALM[0] + 0.03, py, palm_h - 0.04])
    elbow = np.array([hip_x - 0.05, py - 0.04, max(palm_h - 0.12, seat + 0.18)])
    mid, half = (wrist + elbow) / 2, np.linalg.norm(elbow - wrist) / 2
    q = np.zeros(4)
    mujoco.mju_quatZ2Vec(q, (elbow - wrist) / np.linalg.norm(elbow - wrist))
    body.add_geom(name="person_forearm", type=G.mjGEOM_CAPSULE, size=[0.03, half, 0], pos=mid.tolist(),
                  quat=q.tolist(), rgba=COL["skin"])
    names.append("person_forearm")
    # the palm is not in `names`: the can is set down on it
    body.add_geom(name="person_palm", type=G.mjGEOM_BOX, size=list(PALM), pos=palm.tolist(), rgba=COL["skin"],
                  friction=[1.2, 0.01, 0.001])
    return names


def add_sink(spec: mujoco.MjSpec, standoff: float, sink_h: float) -> tuple[list[str], dict]:
    """A kitchen sink (0.6 x 0.6 m counter, top at sink_h, near edge `standoff` in front): a basin
    0.4 m wide, 0.36 m deep (front to back) and 0.18 m down; a gooseneck tap behind it whose outlet
    hangs over the basin 0.26 m above the counter; and on the counter left of the basin a
    self-closing push lever (body "tap_lever", hinge "tap_lever_joint", spring-loaded up): water
    runs while it is pushed down. Returns the furniture geoms and the tap's points."""
    body = spec.worldbody.add_body(name="sink", pos=[0, 0, 0])
    names: list[str] = []
    so, h, t = standoff, sink_h, 0.03
    bx0, bx1, bw, bd = so + 0.06, so + 0.42, 0.20, 0.18  # basin front, back, half width, depth
    ct, cs = COL["counter"], COL["sink"]
    _box(body, "counter_front", [(so + bx0) / 2, 0, h - t / 2], [(bx0 - so) / 2, 0.30, t / 2], ct, names)
    _box(body, "counter_back", [(bx1 + so + 0.6) / 2, 0, h - t / 2], [(so + 0.6 - bx1) / 2, 0.30, t / 2], ct, names)
    for sy in (-1, 1):
        _box(body, f"counter_side{sy}", [(bx0 + bx1) / 2, sy * (bw + 0.30) / 2, h - t / 2],
             [(bx1 - bx0) / 2, (0.30 - bw) / 2, t / 2], ct, names)
        _box(body, f"basin_side{sy}", [(bx0 + bx1) / 2, sy * (bw - 0.005), h - bd / 2],
             [(bx1 - bx0) / 2, 0.005, bd / 2], cs, names)
    _box(body, "basin_front", [bx0 + 0.005, 0, h - bd / 2], [0.005, bw, bd / 2], cs, names)
    _box(body, "basin_back", [bx1 - 0.005, 0, h - bd / 2], [0.005, bw, bd / 2], cs, names)
    _box(body, "basin_floor", [(bx0 + bx1) / 2, 0, h - bd - 0.005], [(bx1 - bx0) / 2, bw, 0.005], cs, names)
    _box(body, "sink_cabinet", [so + 0.3, 0, (h - bd - 0.01) / 2], [0.3, 0.3, (h - bd - 0.01) / 2], ct, names)
    # gooseneck: a column at the back, an arm forward to the outlet over the basin
    outlet = np.array([so + 0.25, 0.0, h + 0.26])
    col_x, top = so + 0.50, h + 0.30
    _box(body, "tap_column", [col_x, 0, (h + top) / 2], [0.015, 0.015, (top - h) / 2], COL["tap"], names)
    _box(body, "tap_arm", [(outlet[0] + col_x) / 2, 0, top - 0.012], [(col_x - outlet[0]) / 2 + 0.015, 0.012, 0.012],
         COL["tap"], names)
    _box(body, "tap_outlet", [outlet[0] + 0.012, 0, (outlet[2] + top) / 2], [0.012, 0.012, (top - outlet[2]) / 2],
         COL["tap"], names)
    # the push lever: a pivot block on the counter, the lever pointing back toward the robot
    pivot = np.array([so + 0.20, 0.25, h + 0.06])
    _box(body, "lever_block", [pivot[0] + 0.02, pivot[1], h + 0.03], [0.025, 0.03, 0.03], COL["tap"], names)
    lv = spec.worldbody.add_body(name="tap_lever", pos=pivot.tolist())
    lv.add_joint(name="tap_lever_joint", type=mujoco.mjtJoint.mjJNT_HINGE, axis=[0, 1, 0], range=list(LEVER_RANGE),
                 stiffness=LEVER_STIFFNESS, springref=LEVER_REST, damping=LEVER_DAMPING, armature=0.001)
    lv.add_geom(name="tap_lever", type=mujoco.mjtGeom.mjGEOM_BOX, size=[LEVER_LEN / 2, 0.025, 0.006],
                pos=[-LEVER_LEN / 2, 0, 0], rgba=COL["tap"], mass=0.05, friction=[1.0, 0.01, 0.001])
    spec.add_exclude(bodyname1="sink", bodyname2="tap_lever")  # the joint's range is its stop
    tip = pivot + LEVER_LEN * np.array([-math.cos(LEVER_REST), 0.0, math.sin(LEVER_REST)]) + [0, 0, 0.006]
    return names, {"outlet": outlet, "lever_tip": tip, "pivot": pivot}


def add_plant(spec: mujoco.MjSpec, standoff: float, pot_h: float, y: float = -0.10) -> tuple[list[str], np.ndarray]:
    """A potted plant, the pot's rim at pot_h (on the floor, or on a stand when taller), its centre
    0.30 m beyond `standoff` (Botville's plant in the middle of its cell) and `y` to the side.
    The soil is 3 cm below the rim. The foliage above is drawn but soft (no contacts): a can's
    spout may reach in under the leaves. Returns the furniture geoms and the rim centre."""
    body = spec.worldbody.add_body(name="plant", pos=[0, 0, 0])
    names: list[str] = []
    c = np.array([standoff + 0.30, y, pot_h])
    G = mujoco.mjtGeom
    soil = pot_h - SOIL_DZ
    body.add_geom(name="pot", type=G.mjGEOM_CYLINDER, size=[POT_R + 0.01, soil / 2, 0], pos=[c[0], c[1], soil / 2],
                  rgba=COL["pot"])
    names.append("pot")
    body.add_geom(name="foliage", type=G.mjGEOM_ELLIPSOID, size=[0.16, 0.16, 0.22], pos=[c[0] + 0.03, c[1], pot_h + 0.32],
                  rgba=COL["leaf"], contype=0, conaffinity=0)
    return names, c


def add_counter(spec: mujoco.MjSpec, standoff: float, h: float, w: float = 1.2, d: float = 0.6,
                board_at=None) -> list[str]:
    """Botville's kitchen counter (2 cells wide, 1 deep): a 3 cm top at `h` over a base cabinet set
    back 5 cm for the toes, the top's front edge `standoff` in front of the pelvis. The top is
    laminate: the cutting board slides on it (SLIDE_MU). board_at (x, y): a cutting board lying
    there, part of the counter (the knife lies on it)."""
    body = spec.worldbody.add_body(name="counter", pos=[standoff + d / 2, 0, 0])
    names: list[str] = []
    t = 0.03
    body.add_geom(name="counter_top", type=mujoco.mjtGeom.mjGEOM_BOX, pos=[0, 0, h - t / 2], size=[d / 2, w / 2, t / 2],
                  rgba=COL["counter"], friction=[SLIDE_MU, 0.01, 0.001])
    names.append("counter_top")
    _box(body, "counter_base", [0.05, 0, (h - t) / 2], [d / 2 - 0.05, w / 2, (h - t) / 2], COL["cabinet"], names)
    if board_at is not None:
        _box(body, "counter_board", [board_at[0] - standoff - d / 2, board_at[1], h + BOARD[2] / 2],
             [BOARD[0] / 2, BOARD[1] / 2, BOARD[2] / 2], COL["board"], names)
    return names


def add_grasp(spec: mujoco.MjSpec, two_arm: bool = False, touch: bool = False) -> None:
    """Grasp assist (ANTS): a weld from the right wrist to the item, switched on when the closed
    pad is within GRASP_CAPTURE_M of the item's grasp feature; the robot does not collide with
    the item (the weld models the grip; a held item jammed against the torso would lock the arm).
    touch: the right hand does collide with the item (it pushes the item before grasping it)."""
    furniture = [b.name for b in spec.bodies if b.name in FURNITURE]
    for body in [b.name for b in spec.bodies if b.name.startswith("left_") and any(
            k in b.name for k in ("shoulder", "elbow", "wrist", "hand"))]:
        for f in furniture if not two_arm else []:  # the idle left arm is not part of the task (see README)
            spec.add_exclude(bodyname1=body, bodyname2=f)
    robot = [b.name for b in spec.bodies if b.name not in ("world", "item", "tap_lever", *FURNITURE)]
    for body in robot:
        if touch and (body.startswith("right_hand") or body == "right_wrist_yaw_link"):
            continue
        spec.add_exclude(bodyname1=body, bodyname2="item")
    spec.add_equality(type=mujoco.mjtEq.mjEQ_WELD, name="grasp", name1="right_wrist_yaw_link",
                      name2="item", objtype=mujoco.mjtObj.mjOBJ_BODY, active=False, solref=[0.01, 1.0])


# ---------------------------------------------------------------- IK


def foot_targets() -> dict[str, mink.SE3]:
    return {side: mink.SE3.from_translation(np.array([0.0, s * FOOT_Y, ANKLE_Z]))
            for side, s in (("left", 1), ("right", -1))}


def support_margin(com: np.ndarray) -> float:
    hx, hy = FOOT_HALF[0], FOOT_Y + FOOT_HALF[1]
    return min(hx - abs(com[0] - 0.02), hy - abs(com[1]))


def home_q(m: mujoco.MjModel, two_arm: bool = False) -> np.ndarray:
    """The manipulation stance; two_arm: the left hand closed (it pushes, it does not grasp)."""
    q = m.qpos0.copy()
    q[:3] = [0, 0, STAND_Z]
    q[3:7] = [1, 0, 0, 0]
    for side, sg in (("left", 1), ("right", -1)):
        for j, v in (LEFT_TUCK if side == "left" else ARM_POSE).items():
            q[joint_qadr(m, f"{side}_{j}_joint")] = v * (sg if "roll" in j else 1)
        for j, v in LEG_POSE.items():
            q[joint_qadr(m, f"{side}_{j}_joint")] = v
        for k, v in HAND_OPEN.items():
            if side == "right":
                q[joint_qadr(m, f"right_hand_{k}_joint")] = v
            elif two_arm:
                q[joint_qadr(m, f"left_hand_{k}_joint")] = left_hand(k, HAND_CLOSED[k])
    if "tap_lever_joint" in [m.joint(j).name for j in range(m.njnt)]:
        q[joint_qadr(m, "tap_lever_joint")] = LEVER_REST
    return q


class Planner:
    """Whole-body IK (mink) with the feet fixed: the pelvis may lower and pitch (knees bend), the
    waist is free, the centre of mass stays over the feet, arms and torso keep clear of the
    furniture. two_arm: the left arm works too; every solve then holds both hands' targets."""

    def __init__(self, m: mujoco.MjModel, furniture: list[str], two_arm: bool = False):
        self.m = m
        self.two_arm = two_arm
        self.d = mujoco.MjData(m)
        self.cfg = mink.Configuration(m)
        self.furn = sorted(mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_GEOM, n) for n in furniture)

        def geoms(pred):
            return [g for g in range(m.ngeom) if (m.geom_contype[g] or m.geom_conaffinity[g])
                    and pred(m.body(m.geom_bodyid[g]).name)]

        # the working right arm and the torso; the idle left arm is excluded from furniture contact
        sides = ("right_", "left_") if two_arm else ("right_",)
        arm = geoms(lambda n: n == "torso_link" or n.startswith(sides) and any(
            k in n for k in ("shoulder", "elbow", "wrist_roll", "wrist_pitch")))
        hand = geoms(lambda n: any(n.startswith(f"{s}hand") or n == f"{s}wrist_yaw_link" for s in sides))
        self.robot_geoms = {g for g in range(m.ngeom) if m.geom_bodyid[g] != 0
                            and m.body(m.geom_bodyid[g]).name not in ("item", "tap_lever", *FURNITURE)
                            and (two_arm or not m.body(m.geom_bodyid[g]).name.startswith("left_"))}
        self.limits = [
            mink.ConfigurationLimit(m),
            mink.CollisionAvoidanceLimit(m, [(arm, self.furn)], gain=0.5, minimum_distance_from_collisions=0.02,
                                         collision_detection_distance=0.2),
            # the hand must come close: a pinch puts the fingertips about 1 cm above a surface
            mink.CollisionAvoidanceLimit(m, [(hand, self.furn)], gain=0.5, minimum_distance_from_collisions=0.004,
                                         collision_detection_distance=0.1),
        ]
        self.home = home_q(m, two_arm)
        self.left_arm = [m.jnt_dofadr[m.joint(f"left_{j}_joint").id] for j in
                         ("shoulder_pitch", "shoulder_roll", "shoulder_yaw", "elbow", "wrist_roll", "wrist_pitch", "wrist_yaw")]
        self.fixed = [] if two_arm else list(self.left_arm)
        self.fixed += [m.jnt_dofadr[j] for j in range(m.njnt) if "hand" in m.joint(j).name or "lever" in m.joint(j).name]
        self.waist = [m.jnt_dofadr[m.joint(f"waist_{j}_joint").id] for j in ("yaw", "roll", "pitch")]

    def solve(self, target: np.ndarray, R: np.ndarray | None, q0: np.ndarray, iters: int,
              rot_cost: float = 0.6, site: str = "right_pad",
              other: tuple[str, np.ndarray, np.ndarray] | None = None) -> tuple[np.ndarray, dict]:
        """Upright first; if the arm alone cannot reach, again allowing the torso to lean and the
        knees to bend. `other` (site, position, rotation): the other hand's target, held too
        (r["other_err"] reports how far it ends from it)."""
        q, r = self._solve(target, R, q0, iters, rot_cost, lean=False, site=site, other=other)
        if r["err"] >= IK_TOL or r["rot_err"] > 10:
            q2, r2 = self._solve(target, R, q, iters, rot_cost, lean=True, site=site, other=other)
            if r2["err"] + r2["rot_err"] / 500 < r["err"] + r["rot_err"] / 500:
                return q2, r2
        return q, r

    def _solve(self, target, R, q0, iters, rot_cost, lean: bool, site: str,
               other: tuple[str, np.ndarray, np.ndarray] | None = None) -> tuple[np.ndarray, dict]:
        m = self.m
        self.cfg.update(q0)
        tasks = []
        for side, tgt in foot_targets().items():
            ft = mink.FrameTask(f"{side}_ankle_roll_link", "body", position_cost=200.0, orientation_cost=50.0)
            ft.set_target(tgt)
            tasks.append(ft)
        hand = mink.FrameTask(site, "site", position_cost=20.0,
                              orientation_cost=rot_cost if R is not None else 0.0)
        hand.set_target(mink.SE3.from_rotation_and_translation(
            mink.SO3.from_matrix(R if R is not None else np.eye(3)), target))
        tasks.append(hand)
        if other is not None:
            oth = mink.FrameTask(other[0], "site", position_cost=20.0, orientation_cost=rot_cost)
            oth.set_target(mink.SE3.from_rotation_and_translation(mink.SO3.from_matrix(other[2]), other[1]))
            tasks.append(oth)
        com = mink.ComTask(cost=np.array([30.0, 30.0, 0.0]))
        com.set_target(np.array([0.02, 0.0, 0.6]))
        tasks.append(com)
        up = mink.FrameTask("pelvis", "body", position_cost=0.0, orientation_cost=2.0 if lean else 5.0)
        up.set_target(mink.SE3.from_translation(np.array([0, 0, STAND_Z])))
        tasks.append(up)
        cost = np.full(m.nv, 0.02)
        cost[:6] = 0.0
        cost[self.fixed] = 5.0  # left arm (unless it works) and both hands keep their pose
        if self.two_arm and "left_pad" not in (site, other[0] if other else None):
            cost[self.left_arm] = 5.0  # a resting left arm keeps its posture
        cost[self.waist] = 0.02 if lean else 0.3
        post = mink.PostureTask(m, cost=cost)
        post.set_target(self._post(q0))
        tasks.append(post)
        for _ in range(iters):
            try:
                v = mink.solve_ik(self.cfg, tasks, 0.02, "daqp", 1e-3, limits=self.limits)
            except mink.exceptions.NoSolutionFound:
                break
            self.cfg.integrate_inplace(v, 0.02)
        q = self.cfg.q.copy()
        r = self.check(q, target, site, R)
        if other is not None:
            r["other_err"] = float(np.linalg.norm(self.d.site_xpos[self.m.site(other[0]).id] - other[1]))
        return q, r

    def _post(self, q0: np.ndarray) -> np.ndarray:
        q = self.home.copy()
        # keep the current hand closure and left arm in the posture target
        for j in range(self.m.njnt):
            n = self.m.joint(j).name
            if "hand" in n or "lever" in n or n.startswith("left_") and any(k in n for k in ("shoulder", "elbow", "wrist")):
                a = self.m.jnt_qposadr[j]
                q[a] = q0[a]
        return q

    def check(self, q: np.ndarray, target: np.ndarray | None = None, site: str = "right_pad",
              R: np.ndarray | None = None) -> dict:
        m, d = self.m, self.d
        d.qpos[: len(q)] = q
        mujoco.mj_forward(m, d)
        sid = m.site(site).id
        rot_err = 0.0
        if R is not None:
            Rs = d.site_xmat[sid].reshape(3, 3)
            rot_err = math.degrees(math.acos(max(-1.0, min(1.0, (np.trace(R.T @ Rs) - 1) / 2))))
        return {"err": float(np.linalg.norm(d.site_xpos[sid] - target)) if target is not None else 0.0,
                "rot_err": rot_err,
                "com_margin": support_margin(d.subtree_com[m.body("pelvis").id]),
                "contact": self.furniture_contact(d)}

    def furniture_contact(self, d: mujoco.MjData, depth: float = 0.0, hand_depth: float | None = None) -> str | None:
        """The first robot-furniture contact deeper than `depth` (the hand: `hand_depth`, since
        fingertips may brush a surface while grasping), as "robot body/furniture geom"."""
        furn = set(self.furn)
        for i in range(d.ncon):
            c = d.contact[i]
            a, b = c.geom1, c.geom2
            if (a in furn and b in self.robot_geoms) or (b in furn and a in self.robot_geoms):
                r, f = (b, a) if a in furn else (a, b)
                body = self.m.body(self.m.geom_bodyid[r]).name
                is_hand = "hand" in body or body.endswith("wrist_yaw_link")  # the palm sits on wrist_yaw
                lim = hand_depth if hand_depth is not None and is_hand else depth
                if c.dist < -lim:
                    return f"{body}/{self.m.geom(f).name}"
        return None


# ---------------------------------------------------------------- physics rollout


class Rollout:
    """Plays joint-space trajectories: base and legs kinematic (written every step), waist, arms
    and hands PD-tracked with gravity compensation of the robot only (ANTS gains), torques
    limited by the motors' force ranges, grasp assist on the item. A carried load is not
    compensated: the arm must hold it within its motor limits."""

    def __init__(self, m: mujoco.MjModel, planner: Planner, kind: str, bag_h: float = 0.4,
                 water: Water | None = None):
        self.m, self.p, self.kind, self.bag_h = m, planner, kind, bag_h
        self.water = water
        self.d = mujoco.MjData(m)
        kin_q, kin_v, acts = list(range(7)), list(range(6)), []
        for i in range(m.nu):
            j = m.actuator_trnid[i, 0]
            name = m.joint(j).name
            if any(k in name for k in ("hip", "knee", "ankle")):
                kin_q.append(m.jnt_qposadr[j])
                kin_v.append(m.jnt_dofadr[j])
            else:
                acts.append(i)
        self.kin_q, self.kin_v, self.acts = np.array(kin_q), np.array(kin_v), np.array(acts)
        # the base and legs are replayed kinematically; as free bodies in the dynamics they would take
        # up part of every arm torque (reaction), leaving a steady 1-2 cm offset at the hand. Huge
        # armature makes them immovable by those reactions, i.e. a base fixed for the arm's dynamics.
        m.dof_armature[self.kin_v] = 1e6
        self.act_q = m.jnt_qposadr[m.actuator_trnid[self.acts, 0]]
        self.act_v = m.jnt_dofadr[m.actuator_trnid[self.acts, 0]]
        kp, kd = np.zeros(len(self.acts)), np.zeros(len(self.acts))
        for n, i in enumerate(self.acts):
            name = m.joint(m.actuator_trnid[i, 0]).name
            if "hand" in name:
                kp[n], kd[n] = 3, 0.05
            elif "waist" in name:
                kp[n], kd[n] = 600, 12
            elif name.startswith("right_") or planner.two_arm:  # a working arm
                kp[n], kd[n] = (100.0, 3.0) if "wrist" in name else (400.0, 12.0)
            else:
                kp[n], kd[n] = (20, 0.5) if "wrist" in name else (80, 3)
        self.kp, self.kd = kp, kd
        self.eq = m.equality("grasp").id
        self.item = m.body("item").id
        self.wrist = m.body("right_wrist_yaw_link").id
        self.pad = m.site("right_pad").id
        self.item_q = m.jnt_qposadr[m.joint("item_free").id]
        self.item_geoms = {g for g in range(m.ngeom) if m.geom_bodyid[g] == self.item}
        self.hand_q = {k: joint_qadr(m, f"right_hand_{k}_joint") for k in HAND_OPEN}
        self.frames: list[np.ndarray] = []
        self.item_track: list[np.ndarray] = []
        self.events: list[tuple] = []
        self.t = 0.0
        self.collided = False
        self.closure = 0.0
        self.grasped = False
        self.max_track_err = 0.0  # worst pad tracking error while holding (load sag)
        self.line: int | None = None  # program line being executed

    def reset(self, q: np.ndarray, item_pos) -> None:
        m, d = self.m, self.d
        mujoco.mj_resetData(m, d)
        nq = self.item_q
        d.qpos[:nq] = q[:nq]
        d.qpos[self.item_q:self.item_q + 3] = item_pos
        d.qpos[self.item_q + 3:self.item_q + 7] = m.qpos0[self.item_q + 3:self.item_q + 7]  # as placed (yaw)
        d.eq_active[self.eq] = 0
        if "tap_lever_joint" in [m.joint(j).name for j in range(m.njnt)]:
            d.qpos[joint_qadr(m, "tap_lever_joint")] = LEVER_REST
        mujoco.mj_forward(m, d)
        self.grasped, self.collided, self.closure, self.t = False, False, 0.0, 0.0
        self.frames, self.item_track, self.events = [], [], []
        self.water_track: list[list[float]] = []
        if self.water:
            self.water.reset(self)
        self.max_track_err = 0.0
        self.line = None

    def item_pos(self) -> np.ndarray:
        return self.d.xpos[self.item].copy()

    def item_tilt_deg(self) -> float:
        R = self.d.xmat[self.item].reshape(3, 3)
        return math.degrees(math.acos(max(-1.0, min(1.0, R[2, 2]))))

    def aligned(self) -> bool:
        """The pinch closes across the item (knife: across the handle; board: across its
        thickness)."""
        d = self.d
        n = d.xmat[self.wrist].reshape(3, 3) @ pad_geometry()["n"]
        return grip_aligned(self.kind, d.xmat[self.item].reshape(3, 3), n)

    def feature_distance(self) -> float:
        d = self.d
        rel = d.site_xpos[self.pad] - d.xpos[self.item]
        loc = d.xmat[self.item].reshape(3, 3).T @ rel
        return item_feature_distance(self.kind, loc, self.bag_h)

    def weld(self) -> None:
        m, d = self.m, self.d
        Rw = d.xmat[self.wrist].reshape(3, 3)
        rel_p = Rw.T @ (d.xpos[self.item] - d.xpos[self.wrist])
        qw, qb, rel_q = np.zeros(4), np.zeros(4), np.zeros(4)
        mujoco.mju_mat2Quat(qw, d.xmat[self.wrist])
        mujoco.mju_mat2Quat(qb, d.xmat[self.item])
        mujoco.mju_negQuat(qw, qw)
        mujoco.mju_mulQuat(rel_q, qw, qb)
        m.eq_data[self.eq, 0:3] = 0.0
        m.eq_data[self.eq, 3:6] = rel_p
        m.eq_data[self.eq, 6:10] = rel_q
        m.eq_data[self.eq, 10] = 1.0
        d.eq_active[self.eq] = 1
        self.grasped = True

    def release(self) -> None:
        self.d.eq_active[self.eq] = 0
        self.grasped = False

    def held_item_contact(self, depth: float) -> str | None:
        """The held item pressed into furniture: the robot hit something with what it carries."""
        furn = set(self.p.furn)
        for i in range(self.d.ncon):
            c = self.d.contact[i]
            a, b = c.geom1, c.geom2
            if ((a in furn and b in self.item_geoms) or (b in furn and a in self.item_geoms)) and c.dist < -depth:
                f = a if a in furn else b
                return f"{self.kind}/{self.m.geom(f).name}"
        return None

    def place_in_hand(self, item_pos: np.ndarray) -> None:
        """Start a skill already holding the item upright at item_pos (the closed hand's pad on
        its grasp feature), welded."""
        m, d = self.m, self.d
        for k, a in self.hand_q.items():
            d.qpos[a] = HAND_CLOSED[k]
        d.qpos[self.item_q:self.item_q + 3] = item_pos
        d.qpos[self.item_q + 3:self.item_q + 7] = [1, 0, 0, 0]
        mujoco.mj_forward(m, d)
        self.closure = 1.0
        self.weld()

    def play(self, q_goal: np.ndarray, t: float, closure: float | None = None, event: str | None = None,
             pad_goal: np.ndarray | None = None, fps: int = 20) -> None:
        """One smooth joint-space segment to q_goal in t seconds (closure 0..1 at the end). event
        "close" grasps when the closing pad is near the item's feature, "open" releases it."""
        m, d = self.m, self.d
        nq = self.item_q
        q_prev = d.qpos[:nq].copy()
        q_goal = q_goal[:nq]
        c0 = self.closure
        c1 = c0 if closure is None else closure
        n = max(1, round(t / DT))
        rec_every = round(1 / fps / DT)
        for i in range(n):
            s = (i + 1) / n
            ss = s * s * (3 - 2 * s)
            q_t = q_prev + (q_goal - q_prev) * ss
            self.closure = c0 + (c1 - c0) * ss
            for k, a in self.hand_q.items():
                q_t[a] = HAND_OPEN[k] + self.closure * (HAND_CLOSED[k] - HAND_OPEN[k])
            d.qpos[self.kin_q] = q_t[self.kin_q]
            d.qvel[self.kin_v] = 0.0
            tau = self.kp * (q_t[self.act_q] - d.qpos[self.act_q]) - self.kd * d.qvel[self.act_v]
            d.ctrl[:] = 0
            d.ctrl[self.acts] = tau + d.qfrc_bias[self.act_v]
            mujoco.mj_step(m, d)
            step = round(self.t / DT)
            if step % 10 == 0:
                if self.water:
                    self.water.update(self, 10 * DT)
                if not self.grasped and event == "close" and self.closure > PAD_CLOSURE * 0.6:
                    if self.feature_distance() < GRASP_CAPTURE_M and self.aligned():
                        self.weld()
                        self.events.append(("grasp", self.t))
                if self.grasped and event == "open" and self.closure < 0.5:
                    self.release()
                    self.events.append(("release", self.t))
                hit = None if self.collided else self.p.furniture_contact(d, depth=0.004, hand_depth=0.015)
                if not hit and not self.collided and self.grasped:
                    hit = self.held_item_contact(depth=0.004)
                if hit:
                    self.collided = True
                    self.events.append(("collision", self.t, hit, self.line))
            if step % rec_every == 0:
                self.frames.append(d.qpos[:nq].copy())
                self.item_track.append(np.r_[d.xpos[self.item], d.xquat[self.item]])
                if self.water:
                    self.water_track.append(self.water.sample())
            self.t += DT
        if self.grasped and pad_goal is not None:  # settle error at the end of a loaded move
            self.max_track_err = max(self.max_track_err, float(np.linalg.norm(d.site_xpos[self.pad] - pad_goal)))


class Water:
    """Water as quantities, not fluid: litres in the watering can, poured into the pot, spilled.

    - The tap runs while its lever is pushed down past LEVER_OPEN (full flow FLOW_LPS at
      LEVER_FULL). The stream falls straight down from the outlet: it goes into the can when the
      can's fill opening is below the outlet, within WCAN_OPEN_R of the stream's line and the can is
      less than 30 degrees from upright; otherwise into the sink.
    - The can pours from its spout when tipped toward it past a start angle that grows as it
      empties (0 degrees full, POUR_FULL_DEG empty), at POUR_K l/s per degree beyond it (at most
      POUR_MAX). The water falls straight down from the spout tip: into the pot when the tip is
      above the soil, within the pot's radius less 1.5 cm; anywhere else it is spilled.
    - The can's mass is its own plus the water's (1 kg per litre).
    These rules and rates are assumptions (see docs/assumptions.md)."""

    def __init__(self, m: mujoco.MjModel, start_l: float, outlet=None, pot=None, pivot=None):
        self.start_l = start_l
        self.outlet = None if outlet is None else np.asarray(outlet, float)
        self.pot = None if pot is None else np.asarray(pot, float)
        self.pivot = None if pivot is None else np.asarray(pivot, float)  # the lever's (for drawing)
        names = [m.joint(j).name for j in range(m.njnt)]
        self.lever_q = joint_qadr(m, "tap_lever_joint") if "tap_lever_joint" in names else None
        self.item = m.body("item").id
        self.mass0, self.inertia0 = float(m.body_mass[self.item]), m.body_inertia[self.item].copy()

    def reset(self, roll: Rollout) -> None:
        self.litres, self.poured, self.spilled, self.flow, self.pour = self.start_l, 0.0, 0.0, 0.0, 0.0
        self._mass(roll.m)

    def _mass(self, m: mujoco.MjModel) -> None:
        mass = WCAN_MASS + self.litres
        m.body_mass[self.item] = mass
        m.body_inertia[self.item] = self.inertia0 * mass / self.mass0

    def tap_flow(self, d: mujoco.MjData) -> float:
        if self.lever_q is None:
            return 0.0
        a = float(d.qpos[self.lever_q])
        return FLOW_LPS * min(1.0, max(0.0, (LEVER_OPEN - a) / (LEVER_OPEN - LEVER_FULL)))

    def lever(self, d: mujoco.MjData) -> float | None:
        return None if self.lever_q is None else float(d.qpos[self.lever_q])

    def update(self, roll: Rollout, dt: float) -> None:
        d = roll.d
        R, p = d.xmat[self.item].reshape(3, 3), d.xpos[self.item]
        before = self.litres
        self.flow = self.tap_flow(d)
        if self.flow > 0:
            o = p + R @ WCAN_OPEN
            into = (self.outlet is not None and o[2] < self.outlet[2] and R[2, 2] > math.cos(math.radians(30))
                    and math.hypot(o[0] - self.outlet[0], o[1] - self.outlet[1]) < WCAN_OPEN_R)
            if into:
                self.litres = min(WCAN_CAP_L, self.litres + self.flow * dt)
        tip_down = math.degrees(math.asin(max(-1.0, min(1.0, -R[2, 0]))))  # spout axis below level
        start = POUR_FULL_DEG * (1 - self.litres / WCAN_CAP_L)
        self.pour = min(POUR_MAX, POUR_K * (tip_down - start)) if self.litres > 0 and tip_down > start else 0.0
        if self.pour > 0:
            out = min(self.litres, self.pour * dt)
            self.litres -= out
            tip = p + R @ WCAN_SPOUT
            in_pot = (self.pot is not None and tip[2] > self.pot[2] - SOIL_DZ
                      and math.hypot(tip[0] - self.pot[0], tip[1] - self.pot[1]) < POT_R - 0.015)
            if in_pot:
                self.poured += out
            else:
                self.spilled += out
        if abs(self.litres - before) > 1e-6:
            self._mass(roll.m)

    def sample(self) -> list[float]:
        """[litres in the can, tap flow l/s, pour l/s] for the clip."""
        return [round(self.litres, 3), round(self.flow, 3), round(self.pour, 3)]


def segment_time(q0: np.ndarray, q1: np.ndarray, vmax: float = 1.5, tmin: float = 0.5) -> float:
    """Seconds for a joint-space move at most `vmax` rad/s on any joint (base: 0.25 m/s)."""
    dq = np.abs(q1[7:] - q0[7:])
    dp = np.linalg.norm(q1[:3] - q0[:3])
    return float(max(tmin, dq.max() / vmax * 1.5, dp / 0.25 * 1.5))  # 1.5: smoothstep peak speed
