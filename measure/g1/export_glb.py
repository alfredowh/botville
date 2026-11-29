"""Export the Unitree G1 for Botville: public/g1/g1.glb, joints.json, clips/walk.json, licence.

- g1.glb: the visual meshes, decimated, in the MJCF body hierarchy. Top node "G1" rotates the
  MuJoCo frame into three.js (Y up, the robot faces +Z, its left is +X). Below it, every body is a
  node named as in the MJCF with its rest transform (body pos/quat relative to the parent, MuJoCo
  convention); a hinge body carries extras {"joint": name, "axis": [x, y, z]} (axis in the node's
  own frame), so a joint angle q is applied as node.quaternion = rest * axisAngle(axis, q).
- joints.json: hinge joint order used by every clip, the standing pose and the pelvis height.
- clips/walk.json: one loopable walking cycle from the ANTS deterministic gait (whole-body IK on a
  footstep plan), with the forward progression removed so Botville can move the robot itself.

    cd measure/g1 && uv run python export_glb.py
"""

from __future__ import annotations

import json
import math
import shutil
import struct
import sys
from pathlib import Path

import fast_simplification
import mujoco
import numpy as np
import trimesh

import g1lib as L

OUT = L.REPO / "public/g1"
TARGET_FACES = 60_000  # whole robot after decimation


def standing_q(m: mujoco.MjModel) -> np.ndarray:
    """The measurement stance (home posture, feet on the floor) without any furniture."""
    import mink

    cfg = mink.Configuration(m)
    q0 = L.home_q(m)
    cfg.update(q0)
    tasks = []
    for side, tgt in L.foot_targets().items():
        ft = mink.FrameTask(f"{side}_ankle_roll_link", "body", position_cost=200.0, orientation_cost=50.0)
        ft.set_target(tgt)
        tasks.append(ft)
    pel = mink.FrameTask("pelvis", "body", position_cost=0.0, orientation_cost=5.0)
    pel.set_target(mink.SE3.from_translation(np.array([0, 0, L.STAND_Z])))
    tasks.append(pel)
    post = mink.PostureTask(m, cost=np.r_[np.zeros(6), np.full(m.nv - 6, 0.05)])
    post.set_target(q0)
    tasks.append(post)
    for _ in range(200):
        v = mink.solve_ik(cfg, tasks, 0.02, "daqp", 1e-3, limits=[mink.ConfigurationLimit(m)])
        cfg.integrate_inplace(v, 0.02)
    return cfg.q.copy()


# ---------------------------------------------------------------- glb writer


class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors, self.meshes, self.nodes = [], [], [], []

    def _view(self, data: bytes, target: int) -> int:
        while len(self.bin) % 4:
            self.bin.append(0)
        self.views.append({"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data), "target": target})
        self.bin.extend(data)
        return len(self.views) - 1

    def add_mesh(self, name: str, v: np.ndarray, n: np.ndarray, f: np.ndarray, material: int) -> int:
        v = v.astype(np.float32)
        n = n.astype(np.float32)
        idx = f.astype(np.uint16 if len(v) < 65536 else np.uint32).ravel()
        pv = self._view(v.tobytes(), 34962)
        self.accessors.append({"bufferView": pv, "componentType": 5126, "count": len(v), "type": "VEC3",
                               "min": v.min(0).tolist(), "max": v.max(0).tolist()})
        pa = len(self.accessors) - 1
        nv = self._view(n.tobytes(), 34962)
        self.accessors.append({"bufferView": nv, "componentType": 5126, "count": len(n), "type": "VEC3"})
        na = len(self.accessors) - 1
        iv = self._view(idx.tobytes(), 34963)
        self.accessors.append({"bufferView": iv, "componentType": 5123 if idx.dtype == np.uint16 else 5125,
                               "count": len(idx), "type": "SCALAR"})
        ia = len(self.accessors) - 1
        self.meshes.append({"name": name, "primitives": [
            {"attributes": {"POSITION": pa, "NORMAL": na}, "indices": ia, "material": material}]})
        return len(self.meshes) - 1

    def add_node(self, node: dict) -> int:
        self.nodes.append(node)
        return len(self.nodes) - 1

    def write(self, path: Path, materials: list[dict], root: int) -> None:
        gltf = {
            "asset": {"version": "2.0", "generator": "botville measure/g1/export_glb.py",
                      "copyright": "Unitree G1 model: Copyright (c) 2016-2023 HangZhou YuShu TECHNOLOGY CO.,LTD. (BSD-3-Clause)"},
            "scene": 0, "scenes": [{"nodes": [root]}], "nodes": self.nodes, "meshes": self.meshes,
            "materials": materials, "accessors": self.accessors, "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        js = json.dumps(gltf, separators=(",", ":")).encode()
        js += b" " * ((4 - len(js) % 4) % 4)
        while len(self.bin) % 4:
            self.bin.append(0)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, "wb") as fh:
            fh.write(struct.pack("<III", 0x46546C67, 2, total))
            fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            fh.write(struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))


def quat_xyzw(wxyz) -> list[float]:
    w, x, y, z = (float(c) for c in wxyz)
    return [x, y, z, w]


def export_glb(m: mujoco.MjModel, logo: bool = False) -> dict:
    vis = [g for g in range(m.ngeom) if m.geom_type[g] == mujoco.mjtGeom.mjGEOM_MESH
           and m.geom_group[g] == 1 and m.geom_bodyid[g] > 0
           and (logo or m.mesh(m.geom_dataid[g]).name != "logo_link")]  # the torso wordmark
    total = sum(int(m.mesh_facenum[m.geom_dataid[g]]) for g in vis)
    keep = min(1.0, TARGET_FACES / total)
    glb = Glb()
    materials = [
        {"name": "body", "pbrMetallicRoughness": {"baseColorFactor": L.COL["body"], "metallicFactor": 0.1,
                                                  "roughnessFactor": 0.6}},
        {"name": "dark", "pbrMetallicRoughness": {"baseColorFactor": L.COL["dark"], "metallicFactor": 0.1,
                                                  "roughnessFactor": 0.7}},
    ]
    geoms_of: dict[int, list[int]] = {}
    faces_out = 0
    for g in vis:
        mid = m.geom_dataid[g]
        va, vn = m.mesh_vertadr[mid], m.mesh_vertnum[mid]
        fa, fn = m.mesh_faceadr[mid], m.mesh_facenum[mid]
        v = m.mesh_vert[va:va + vn].copy()
        f = m.mesh_face[fa:fa + fn].copy()
        if keep < 1.0 and fn > 400:
            v, f = fast_simplification.simplify(v, f, target_reduction=1.0 - max(keep, 200 / fn))
        tm = trimesh.Trimesh(v, f, process=True)
        faces_out += len(tm.faces)
        dark = m.geom_rgba[g][0] < 0.5
        mesh = glb.add_mesh(f"{m.body(m.geom_bodyid[g]).name}:{m.mesh(mid).name}", np.asarray(tm.vertices),
                            np.asarray(tm.vertex_normals), np.asarray(tm.faces), 1 if dark else 0)
        node = glb.add_node({"name": f"{m.body(m.geom_bodyid[g]).name}__{m.mesh(mid).name}", "mesh": mesh,
                             "translation": m.geom_pos[g].tolist(), "rotation": quat_xyzw(m.geom_quat[g])})
        geoms_of.setdefault(int(m.geom_bodyid[g]), []).append(node)
    body_node: dict[int, int] = {}
    for b in range(1, m.nbody):  # parents come before children in MuJoCo's body order
        node = {"name": m.body(b).name, "translation": m.body_pos[b].tolist(),
                "rotation": quat_xyzw(m.body_quat[b]), "children": list(geoms_of.get(b, []))}
        js = [j for j in range(m.njnt) if m.jnt_bodyid[j] == b and m.jnt_type[j] == mujoco.mjtJoint.mjJNT_HINGE]
        if js:
            j = js[0]
            node["extras"] = {"joint": m.joint(j).name, "axis": [float(a) for a in m.jnt_axis[j]],
                              "range": [float(r) for r in m.jnt_range[j]]}
        body_node[b] = glb.add_node(node)
        p = m.body_parentid[b]
        if p > 0:
            glb.nodes[body_node[p]]["children"].append(body_node[b])
    for n in glb.nodes:
        if not n.get("children"):
            n.pop("children", None)
    # mj -> three: the rotation whose matrix is P (columns: images of mj x, y, z)
    P = L.P_MJ_TO_THREE
    q = np.zeros(4)
    mujoco.mju_mat2Quat(q, P.flatten())
    root = glb.add_node({"name": "G1", "rotation": quat_xyzw(q), "children": [body_node[1]],
                         "extras": {"frame": "three = (mj_y, mj_z, mj_x): Y up, robot faces +Z, left is +X"}})
    OUT.mkdir(parents=True, exist_ok=True)
    glb.write(OUT / "g1.glb", materials, root)
    return {"faces": faces_out, "sourceFaces": total}


# ---------------------------------------------------------------- walk cycle


def export_walk(fps: int = 20) -> dict:
    sys.path.insert(0, str(L.ANTS))
    sys.path.insert(0, str(L.ANTS / "tools"))
    import g1_stations as gs  # ANTS deterministic gait (read-only import)

    gs.ROBOT_XML = L.ROBOT_XML  # its default path is relative to the ANTS root

    g = gs.Gait()
    model = gs.build_scene().compile()
    walker = gs.Walker(model, g)
    steps = gs.footstep_plan((0.0, 0.0, 0.0), [("line", (2.0, 0.0))], g)
    ticks = gs.trajectory(steps, g)
    n_step = round(g.step_time / gs.CTRL_DT)
    first, last = 3 * n_step, 5 * n_step  # two steady steps (left + right) = one cycle
    qs = []
    for i, (pel, lf, rf, _phase, _k, swing) in enumerate(ticks[:last]):
        q, _ = walker.solve(pel, lf, rf, swing, iters=6 if i else 40)
        if i >= first:
            qs.append(q)
    names = L.hinge_names(model)
    adr = [L.joint_qadr(model, n) for n in names]
    dt_tick = gs.CTRL_DT
    cycle_t = (last - first) * dt_tick
    x0 = qs[0][0]
    speed = (qs[-1][0] + (qs[-1][0] - qs[-2][0]) - x0) / cycle_t
    stride = max(1, round(1 / fps / dt_tick))
    frames, root = [], []
    for k in range(0, len(qs), stride):
        q = qs[k]
        w, x, y, z = q[3:7]
        root.append([round(float(q[0] - x0 - speed * k * dt_tick), 4), round(float(q[1]), 4),
                     round(float(q[2]), 4), round(float(x), 4), round(float(y), 4), round(float(z), 4),
                     round(float(w), 4)])
        frames.append([round(float(q[a]), 3) for a in adr])
    return {"skill": "walk", "outcome": "loop", "fps": round(1 / (stride * dt_tick), 3), "joints": names,
            "frames": frames, "root": root, "speedMps": round(float(speed), 3),
            "source": "ANTS tools/g1_stations.py deterministic gait (whole-body IK), steady cycle"}


def main() -> None:
    import argparse

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--with-logo", action="store_true", help="keep the Unitree wordmark mesh on the torso")
    args = ap.parse_args()
    spec = L.base_spec()
    m = spec.compile()
    info = export_glb(m, logo=args.with_logo)
    q = standing_q(m)
    names = L.hinge_names(m)
    w, x, y, z = q[3:7]
    joints = {"joints": names, "stand": [round(float(q[L.joint_qadr(m, n)]), 4) for n in names],
              "pelvisHeightM": round(float(q[2]), 4),
              "rootStand": [round(float(v), 4) for v in (q[0], q[1], q[2], x, y, z, w)],
              "frame": "root = pelvis pose in the robot frame (MuJoCo: x forward, y left, z up), quaternion xyzw;"
                       " assign to the 'pelvis' node under 'G1'."}
    (OUT / "joints.json").write_text(json.dumps(joints, indent=1), encoding="utf-8")
    (OUT / "clips").mkdir(parents=True, exist_ok=True)
    walk = export_walk()
    (OUT / "clips/walk.json").write_text(json.dumps(walk, separators=(",", ":")), encoding="utf-8")
    shutil.copyfile(L.RL_GYM / "LICENSE", OUT / "LICENSE-unitree.txt")
    (OUT / "NOTICE.md").write_text(
        "# Unitree G1 model\n\n"
        f"`g1.glb` is derived from `g1_29dof_with_hand_rev_1_0.xml` and its meshes in "
        f"[unitreerobotics/unitree_rl_gym](https://github.com/unitreerobotics/unitree_rl_gym) "
        f"(commit `{L.git_rev(L.RL_GYM)}`): visual meshes decimated, recoloured, converted to glTF. "
        "The model is distributed under the BSD 3-Clause licence in `LICENSE-unitree.txt`.\n\n"
        "Botville is not affiliated with, sponsored or endorsed by Unitree Robotics. The robot is "
        "named only to say which model was simulated. The clips and success rates are Botville "
        "measurements in MuJoCo (`measure/g1/`), not Unitree data.\n",
        encoding="utf-8")
    size = (OUT / "g1.glb").stat().st_size
    print(f"g1.glb {size / 1e6:.2f} MB, {info['faces']} faces (from {info['sourceFaces']}); "
          f"walk {len(walk['frames'])} frames at {walk['fps']} fps, {walk['speedMps']} m/s")


if __name__ == "__main__":
    main()
