"""Spike: the ANTS Unitree G1 at Botville's dining table (MuJoCo), with a reach check and renders.

Builds a MuJoCo scene from a small Botville-like description (grid cell 0.6 m, the catalog's
dining table 2 x 2 cells, 0.75 m high, plates at seat positions), stands the G1 in each cell next
to the table at several stand-off distances, and solves whole-body IK (feet fixed on the floor)
for a pinch at the near rim of every plate, with each hand. Two modes:

- ``arm``: pelvis held at the ANTS manipulation stance (0.76 m), waist held: the ANTS cell setup.
- ``lean``: pelvis may lower and pitch, waist free, centre of mass kept over the feet.

Reach = position error of the pinch point below 1.5 cm (ANTS cell tolerance) for both the
pre-grasp (8 cm above the rim) and the grasp (1 cm above the rim), no robot-table contact, and
(lean) the centre of mass inside the foot support area. Legs are kinematic as in ANTS: balance is
not simulated, only the static centre-of-mass check.

Run from the ANTS root, a sibling checkout of botville (it loads the robot from ANTS, read-only;
set ANTS_ROOT to point elsewhere):

    cd ../ANTS
    MUJOCO_GL=egl sims/.venv-g1/bin/python ../botville/lab/g1_station/botville_scene.py

Writes ``out/reach.json`` and PNG renders next to this file.
"""

from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path

import imageio
import mink
import mujoco
import numpy as np

HERE = Path(__file__).resolve().parent
ANTS = Path(os.environ.get("ANTS_ROOT", HERE.parents[2] / "ANTS"))
ROBOT_XML = (
    ANTS / "sims/unitree_rl_gym/resources/robots/g1_description/g1_29dof_with_hand_rev_1_0.xml"
)

STAND_Z = 0.76  # ANTS manipulation stance (tools/g1/sim.py)
ANKLE_Z = 0.036  # ankle-roll origin height with the sole on the floor (tools/g1_stations.py)
FOOT_Y = 0.11  # half foot separation (tools/g1_stations.py)
PINCH = {"right": [0.145, 0.05, 0.0], "left": [0.145, -0.05, 0.0]}  # in the wrist-yaw frame
TOL = 0.015  # m, ANTS cell IK tolerance
PRE_DZ, GRASP_DZ = 0.08, 0.01
FOOT_HALF = (0.12, 0.04)  # sole half length / width around the ankle, approximate support area

# Botville look (src/core/catalog.ts colours, app background)
COL = {
    "table": [0.69, 0.54, 0.37, 1],
    "floor": [0.80, 0.77, 0.72, 1],
    "wall": [0.93, 0.92, 0.90, 1],
    "plate": [0.97, 0.97, 0.95, 1],
    "dirt": [0.55, 0.42, 0.25, 1],
}

DEFAULT_LAYOUT = {
    "cell": 0.6,
    "table": {"x": 0, "y": 0, "w": 2, "d": 2, "h": 0.75, "top": 0.03},
    # plate centres in metres from the table's (x, y) corner: one per side, 0.2 m in from the edge
    "plates": [
        {"id": "south", "x": 0.6, "y": 0.2},
        {"id": "north", "x": 0.6, "y": 1.0},
        {"id": "west", "x": 0.2, "y": 0.6},
        {"id": "east", "x": 1.0, "y": 0.6},
    ],
    "cells": ["S0", "S1"],  # the table and plates are symmetric: other sides mirror these
    "standoffs": [0.30, 0.20, 0.15],  # pelvis to table edge; Botville's cell centre is 0.30
}


# ---------------------------------------------------------------- scene


def access_stands(lay: dict) -> list[dict]:
    """Botville access cells around the table ('all' access): two per side, facing the table."""
    c, t = lay["cell"], lay["table"]
    x0, y0, w, d = t["x"] * c, t["y"] * c, t["w"] * c, t["d"] * c
    out = []
    for i in range(t["w"]):
        lx = x0 + (i + 0.5) * c
        out.append({"cell": f"S{i}", "edge": (lx, y0), "dir": (0, 1)})
        out.append({"cell": f"N{i}", "edge": (lx, y0 + d), "dir": (0, -1)})
    for j in range(t["d"]):
        ly = y0 + (j + 0.5) * c
        out.append({"cell": f"W{j}", "edge": (x0, ly), "dir": (1, 0)})
        out.append({"cell": f"E{j}", "edge": (x0 + w, ly), "dir": (-1, 0)})
    return out


def stand_pose(stand: dict, standoff: float) -> tuple[float, float, float]:
    ex, ey = stand["edge"]
    dx, dy = stand["dir"]
    return ex - dx * standoff, ey - dy * standoff, math.atan2(dy, dx)


def build_spec(lay: dict, markers: list[tuple[np.ndarray, list[float]]] | None = None):
    spec = mujoco.MjSpec.from_file(str(ROBOT_XML))
    for el in [spec.geom("floor"), *spec.lights, *spec.textures, *spec.materials]:
        el.delete()
    for name, off in PINCH.items():
        spec.body(f"{name}_wrist_yaw_link").add_site(name=f"{name}_pinch", pos=off, size=[0.008] * 3)
    q = spec.visual.quality
    q.shadowsize, q.offsamples = 4096, 8
    spec.visual.global_.offwidth, spec.visual.global_.offheight = 1280, 960
    hl = spec.visual.headlight
    hl.ambient, hl.diffuse, hl.specular = [0.38] * 3, [0.35] * 3, [0.05] * 3
    G = mujoco.mjtGeom
    wb = spec.worldbody
    c, t = lay["cell"], lay["table"]
    x0, y0, w, d, h = t["x"] * c, t["y"] * c, t["w"] * c, t["d"] * c, t["h"]
    wb.add_geom(name="floor", type=G.mjGEOM_PLANE, size=[0, 0, 0.05], rgba=COL["floor"])
    # two room walls behind the table, like Botville's cut-away walls
    wb.add_geom(name="wall_n", type=G.mjGEOM_BOX, pos=[x0 + w / 2, y0 + d + 1.5, 1.2],
                size=[2.4, 0.05, 1.2], rgba=COL["wall"])
    wb.add_geom(name="wall_e", type=G.mjGEOM_BOX, pos=[x0 + w + 1.5, y0 + d / 2, 1.2],
                size=[0.05, 2.4, 1.2], rgba=COL["wall"])
    wb.add_light(name="sun", pos=[x0 - 1, y0 - 2, 5], dir=[0.25, 0.4, -1], directional=True,
                 castshadow=True, diffuse=[0.55] * 3, specular=[0.1] * 3)
    tb = wb.add_body(name="table", pos=[x0 + w / 2, y0 + d / 2, 0])
    tb.add_geom(name="table_top", type=G.mjGEOM_BOX, pos=[0, 0, h - t["top"] / 2],
                size=[w / 2, d / 2, t["top"] / 2], rgba=COL["table"])
    for sx in (-1, 1):
        for sy in (-1, 1):
            tb.add_geom(name=f"table_leg{sx}{sy}", type=G.mjGEOM_BOX,
                        pos=[sx * (w / 2 - 0.05), sy * (d / 2 - 0.05), (h - t["top"]) / 2],
                        size=[0.03, 0.03, (h - t["top"]) / 2], rgba=COL["table"])
    r, ph = 0.12, 0.02  # rendered dishes are plates
    for p in lay["plates"]:
        b = wb.add_body(name=f"plate_{p['id']}", pos=[x0 + p["x"], y0 + p["y"], h + ph / 2])
        b.add_geom(type=G.mjGEOM_CYLINDER, size=[r, ph / 2, 0], rgba=COL["plate"], contype=0,
                   conaffinity=0)
        b.add_geom(type=G.mjGEOM_CYLINDER, size=[r * 0.45, ph / 2 + 0.001, 0], rgba=COL["dirt"],
                   contype=0, conaffinity=0)
    for i, (pos, rgba) in enumerate(markers or []):
        wb.add_site(name=f"marker{i}", pos=pos.tolist(), size=[0.018] * 3, rgba=rgba)
    return spec


# ---------------------------------------------------------------- IK


def foot_targets(x: float, y: float, yaw: float) -> dict[str, mink.SE3]:
    out = {}
    for side, s in (("left", 1), ("right", -1)):
        px = x - math.sin(yaw) * s * FOOT_Y
        py = y + math.cos(yaw) * s * FOOT_Y
        out[side] = mink.SE3.from_rotation_and_translation(
            mink.SO3.from_z_radians(yaw), np.array([px, py, ANKLE_Z])
        )
    return out


def support_margin(com: np.ndarray, x: float, y: float, yaw: float) -> float:
    """Signed distance (m) of the CoM ground projection inside the feet's bounding support box."""
    c, s = math.cos(yaw), math.sin(yaw)
    lx = c * (com[0] - x) + s * (com[1] - y)
    ly = -s * (com[0] - x) + c * (com[1] - y)
    hx, hy = FOOT_HALF[0], FOOT_Y + FOOT_HALF[1]
    return min(hx - abs(lx - 0.02), hy - abs(ly))  # ankle sits ~2 cm behind the sole centre


class Solver:
    def __init__(self, model: mujoco.MjModel):
        self.model = model
        self.data = mujoco.MjData(model)
        self.cfg = mink.Configuration(model)
        self.limits = [mink.ConfigurationLimit(model)]
        self.table_geoms = {
            mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_GEOM, n)
            for n in ["table_top"] + [f"table_leg{a}{b}" for a in (-1, 1) for b in (-1, 1)]
        }
        upper = [
            g for g in range(model.ngeom)
            if (model.geom_contype[g] or model.geom_conaffinity[g]) and any(
                k in model.body(model.geom_bodyid[g]).name
                for k in ("shoulder", "elbow", "wrist", "hand", "torso")
            )
        ]
        # keep arms, hands and torso clear of the table while solving, as a motion planner would
        self.limits.append(mink.CollisionAvoidanceLimit(
            model, [(upper, sorted(self.table_geoms))], gain=0.2, minimum_distance_from_collisions=0.005,
            collision_detection_distance=0.2,
        ))
        self.waist = [
            model.jnt_dofadr[mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, f"waist_{j}_joint")]
            for j in ("yaw", "roll", "pitch")
        ]

    def home(self, x: float, y: float, yaw: float) -> np.ndarray:
        q = self.model.qpos0.copy()
        q[:3] = [x, y, STAND_Z]
        q[3:7] = [math.cos(yaw / 2), 0, 0, math.sin(yaw / 2)]
        for side in ("left", "right"):
            for j, v in {"hip_pitch": -0.3, "knee": 0.6, "ankle_pitch": -0.3, "elbow": 0.0}.items():
                jid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_JOINT, f"{side}_{j}_joint")
                q[self.model.jnt_qposadr[jid]] = v
        return q

    def solve(self, stand: tuple, hand: str, target: np.ndarray, mode: str, q0=None, iters=400):
        x, y, yaw = stand
        m = self.model
        self.cfg.update(self.home(x, y, yaw) if q0 is None else q0)
        feet = foot_targets(x, y, yaw)
        tasks = []
        for side in ("left", "right"):
            ft = mink.FrameTask(f"{side}_ankle_roll_link", "body", position_cost=200.0,
                                orientation_cost=50.0)
            ft.set_target(feet[side])
            tasks.append(ft)
        hand_task = mink.FrameTask(f"{hand}_pinch", "site", position_cost=20.0, orientation_cost=0.0)
        hand_task.set_target(mink.SE3.from_translation(target))
        tasks.append(hand_task)
        cost = np.full(m.nv, 0.02)
        cost[:6] = 0.0
        if mode == "arm":
            pel = mink.FrameTask("pelvis", "body", position_cost=200.0, orientation_cost=100.0)
            pel.set_target(mink.SE3.from_rotation_and_translation(
                mink.SO3.from_z_radians(yaw), np.array([x, y, STAND_Z])))
            tasks.append(pel)
            cost[self.waist] = 50.0
        else:
            com = mink.ComTask(cost=np.array([30.0, 30.0, 0.0]))
            com.set_target(np.array([x + 0.02 * math.cos(yaw), y + 0.02 * math.sin(yaw), 0.6]))
            tasks.append(com)
            up = mink.FrameTask("pelvis", "body", position_cost=0.0, orientation_cost=2.0)
            up.set_target(mink.SE3.from_rotation_and_translation(
                mink.SO3.from_z_radians(yaw), np.array([x, y, STAND_Z])))
            tasks.append(up)
        post = mink.PostureTask(m, cost=cost)
        post.set_target(self.home(x, y, yaw))
        tasks.append(post)
        for _ in range(iters):
            try:
                v = mink.solve_ik(self.cfg, tasks, 0.02, "daqp", 1e-3, limits=self.limits)
            except mink.exceptions.NoSolutionFound:  # stuck against the table: keep the pose
                break
            self.cfg.integrate_inplace(v, 0.02)
        q = self.cfg.q.copy()
        self.data.qpos[:] = q
        mujoco.mj_forward(m, self.data)
        sid = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_SITE, f"{hand}_pinch")
        err = float(np.linalg.norm(self.data.site_xpos[sid] - target))
        feet_err = max(
            float(np.linalg.norm(self.data.body(f"{s}_ankle_roll_link").xpos - feet[s].translation()))
            for s in ("left", "right")
        )
        return q, {
            "err": err,
            "feet_err": feet_err,
            "contact": self.table_contact(),
            "com_margin": support_margin(self.data.subtree_com[1], x, y, yaw),
            "pelvis_z": float(self.data.qpos[2]),
        }

    def table_contact(self) -> bool:
        for i in range(self.data.ncon):
            con = self.data.contact[i]
            pair = {con.geom1, con.geom2}
            if pair & self.table_geoms and not pair <= self.table_geoms and con.dist < 0:
                return True
        return False


# ---------------------------------------------------------------- run


ITEMS = {  # rim radius and height of a dish lying on the table
    "plate": {"radius": 0.12, "height": 0.02},
    "bowl": {"radius": 0.08, "height": 0.055},  # about the LIBERO akita bowl used in ANTS
}


def plate_targets(lay: dict, plate: dict, stand_xy: tuple, item: str = "plate"):
    """Pre-grasp (8 cm above) and grasp (1 cm above) pinch targets on the rim nearest the robot."""
    c, t, it = lay["cell"], lay["table"], ITEMS[item]
    centre = np.array([t["x"] * c + plate["x"], t["y"] * c + plate["y"]])
    v = np.array(stand_xy) - centre
    rim = centre + v / np.linalg.norm(v) * it["radius"] * 0.9
    z = t["h"] + it["height"]
    return np.array([*rim, z + PRE_DZ]), np.array([*rim, z + GRASP_DZ])


def sweep(lay: dict, solver: Solver) -> tuple[list[dict], dict]:
    rows, poses = [], {}
    stands = [s for s in access_stands(lay) if s["cell"] in lay.get("cells", ["S0", "S1"])]
    for stand in stands:
        for so in lay["standoffs"]:
            sp = stand_pose(stand, so)
            for plate in lay["plates"]:
                for mode in ("arm", "lean"):
                    for hand in ("right", "left"):
                        pre, _ = plate_targets(lay, plate, sp[:2], "plate")
                        q1, r1 = solver.solve(sp, hand, pre, mode)
                        reach = (
                            r1["err"] < TOL and not r1["contact"] and r1["feet_err"] < 0.01
                            and (mode == "arm" or r1["com_margin"] > 0)
                        )
                        row = {
                            "cell": stand["cell"], "standoff": so, "plate": plate["id"],
                            "mode": mode, "hand": hand,
                            "pre_err_cm": round(100 * r1["err"], 1),
                            "pre_contact": r1["contact"],
                            "com_margin_cm": round(100 * r1["com_margin"], 1),
                            "pelvis_z": round(r1["pelvis_z"], 3),
                            "reach": bool(reach),
                        }
                        for item in ITEMS:
                            _, grasp = plate_targets(lay, plate, sp[:2], item)
                            q2, r2 = solver.solve(sp, hand, grasp, mode, q0=q1, iters=200)
                            ok = reach and r2["err"] < TOL and not r2["contact"] and (
                                mode == "arm" or r2["com_margin"] > 0)
                            row[f"{item}_grasp_err_cm"] = round(100 * r2["err"], 1)
                            row[f"{item}_grasp_contact"] = r2["contact"]
                            row[f"{item}_grasp"] = bool(ok)
                        rows.append(row)
                        poses[(stand["cell"], so, plate["id"], mode, hand)] = (q1, reach, r1["err"])
            print(stand["cell"], so, "done", flush=True)
    return rows, poses


def summarize(lay: dict, rows: list[dict]) -> dict:
    """Which plates each cell reaches / can grasp (any hand), per mode and stand-off."""
    out: dict = {}
    for key in ("reach", "plate_grasp", "bowl_grasp"):
        for mode in ("arm", "lean"):
            for so in lay["standoffs"]:
                for cell in sorted({r["cell"] for r in rows}):
                    got = sorted({r["plate"] for r in rows if r["mode"] == mode
                                  and r["standoff"] == so and r["cell"] == cell and r[key]})
                    out.setdefault(key, {}).setdefault(mode, {}).setdefault(f"{so:.2f}", {})[cell] = got
    return out


def render(lay: dict, rows: list[dict], q: np.ndarray, cell: str, so: float, mode: str,
           out: Path, prefix: str, views: tuple[str, ...]) -> list[str]:
    stand = next(s for s in access_stands(lay) if s["cell"] == cell)
    sp = stand_pose(stand, so)
    markers = []
    for plate in lay["plates"]:
        pre, _ = plate_targets(lay, plate, sp[:2])
        hit = any(r["reach"] for r in rows if r["cell"] == cell and r["standoff"] == so
                  and r["plate"] == plate["id"] and r["mode"] == mode)
        markers.append((pre, [0.15, 0.75, 0.3, 1] if hit else [0.85, 0.2, 0.15, 1]))
    model = build_spec(lay, markers).compile()
    data = mujoco.MjData(model)
    data.qpos[:] = q
    mujoco.mj_forward(model, data)
    ren = mujoco.Renderer(model, 960, 1280)
    c, t = lay["cell"], lay["table"]
    tc = np.array([t["x"] * c + t["w"] * c / 2, t["y"] * c + t["d"] * c / 2, 0.6])
    yaw = math.degrees(sp[2])
    cams = {
        "overview": (tc, 3.4, -28, yaw - 45),
        "across_table": (np.array([*((np.array(sp[:2]) + tc[:2]) / 2), 0.85]), 1.7, -32, yaw + 200),
        "top": (tc, 3.2, -89.5, 90),
    }
    files = []
    for name in views:
        look, dist, elev, azim = cams[name]
        cam = mujoco.MjvCamera()
        cam.lookat[:], cam.distance, cam.elevation, cam.azimuth = look, dist, elev, azim
        ren.update_scene(data, camera=cam)
        f = out / f"{prefix}_{name}.png"
        imageio.imwrite(f, ren.render())
        files.append(f.name)
    ren.close()
    return files


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--layout", type=Path, help="JSON layout (default: Botville dining table)")
    ap.add_argument("--out", type=Path, default=HERE / "out")
    args = ap.parse_args()
    lay = json.loads(args.layout.read_text(encoding="utf-8")) if args.layout else DEFAULT_LAYOUT
    args.out.mkdir(parents=True, exist_ok=True)
    solver = Solver(build_spec(lay).compile())
    rows, poses = sweep(lay, solver)
    result = {"layout": lay, "items": ITEMS, "tolerance_m": TOL, "summary": summarize(lay, rows),
              "rows": rows, "renders": []}

    # A: Botville's default stand (cell centre, 0.30 m), ANTS stance, hovering over the near plate
    # B: the farthest successful reach (lean mode), to show what leaning buys
    def best(pred):
        c = [(k, v) for k, v in poses.items() if pred(k)]
        c.sort(key=lambda kv: (not kv[1][1], kv[1][2]))
        return c[0] if c else None

    shots = [
        ("A_default_stand", best(lambda k: k[0] == "S0" and k[1] == 0.30 and k[2] == "south"
                                 and k[3] == "arm"), ("overview", "across_table", "top")),
        ("B_lean_side_plate", best(lambda k: k[0] == "S0" and k[2] == "west" and k[3] == "lean"),
         ("overview", "across_table")),
    ]
    for prefix, pick, views in shots:
        if pick is None:
            continue
        (cell, so, plate, mode, hand), (q, ok, err) = pick
        files = render(lay, rows, q, cell, so, mode, args.out, f"g1_table_{prefix}", views)
        result["renders"].append({"name": prefix, "cell": cell, "standoff": so, "plate": plate,
                                  "mode": mode, "hand": hand, "reach": ok,
                                  "pre_err_cm": round(100 * err, 1), "files": files})
    (args.out / "reach.json").write_text(json.dumps(result, indent=1, default=lambda o: o.item()), encoding="utf-8")
    print(json.dumps(result["summary"], indent=1, default=lambda o: o.item()))
    print(json.dumps(result["renders"], indent=1, default=lambda o: o.item()))


if __name__ == "__main__":
    main()
