"""Measure Botville skills on the Unitree G1 in MuJoCo: run each skill's program (programs/*.py,
code as policy, palm-down top pinch) over a grid of situations ("bins") with seeded rollouts;
write src/data/g1/skills.json and one clip per bin and outcome to public/g1/clips.

    cd measure/g1 && uv sync && uv run python measure.py       # about 20 min on 24 cores
    uv run python measure.py --seeds 4 --skills takeDrink       # quick check

A rollout runs the program in physics the ANTS way: whole-body IK keyframes (mink, feet fixed,
centre of mass over the feet) for what the robot *believes* (true positions + Gaussian
perception noise), base and legs kinematic, waist, arms and hands PD-tracked with gravity
compensation of the robot's own weight and torques capped at the motors' limits, and a weld
grasp assist when the closing pad is within 2.5 cm of the item's grasp feature. Outcomes:
ok, miss (no grasp, item not lifted or not resting where it should, load too heavy to lift
clear, too little water in the can or the pot), collision (an arm link or the torso pressed
more than 4 mm into the furniture, the held item did, or the hand did by more than 1.5 cm),
unreachable (IK cannot bring the pad within 1.5 cm of a believed target, 3 cm when carrying,
holds the hand more than 30 degrees off the palm-down pinch, or the centre of mass leaves the
feet).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from typing import Callable

import mujoco
import numpy as np

import g1lib as L
import policy as P

OUT_SKILLS = L.REPO / "src/data/g1/skills.json"
OUT_CLIPS = L.REPO / "public/g1/clips"
FPS = 20
MAX_FRAMES = 160
TABLE_H = 0.75
OUTCOMES = ("ok", "miss", "collision", "unreachable")
MAX_SAG_M = 0.05  # a loaded hand further than this below its commanded pose: the arm is overloaded


@dataclass
class Situation:
    """One bin: the scene, where the item starts, what the program is told, how truth is judged."""

    furniture: list[str]
    item_start: np.ndarray  # item base centre; in the hand when start_in_hand
    task: dict
    judge: Callable[[L.Rollout, dict], str]  # -> ok | miss (collision and unreachable come first)
    start_in_hand: bool = False
    two_arm: bool = False  # the left arm works too
    seen: tuple[str, ...] = ()  # task points the head camera sees (believed with perception noise)
    water: dict | None = None  # Water model: {"start_l", "outlet", "pot"}
    item_yaw: float = 0.0  # the item turned about z (degrees)
    touch: bool = False  # the right hand collides with the item (it slides it before grasping)


def _carry(z: float, front: float | None = None) -> list:
    """Carry pose of the pad: in front of the right hip and chest, palm down; in front of the
    furniture face `front` (a cabinet or fridge) when given."""
    return [0.24, -0.26, z] if front is None else [front - 0.10, -0.18, z]


def lifted(dz: float = 0.05, max_tilt: float = 25.0, out_before: float | None = None):
    """Held, upright, and lifted dz (or, from a fridge, carried out in front of its face)."""
    def judge(roll: L.Rollout, s: dict) -> str:
        p = roll.item_pos()
        moved = p[0] < out_before if out_before is not None else p[2] - s["z0"] >= dz
        return "ok" if roll.grasped and moved and roll.item_tilt_deg() < max_tilt else "miss"
    judge.spec = {"kind": "lifted", "dz": dz, "maxTiltDeg": max_tilt, "outBeforeX": out_before}  # for live physics
    return judge


def resting_on(z: float, x_range: tuple[float, float], y_half: float, max_tilt: float = 15.0,
               y_center: float = 0.0):
    def judge(roll: L.Rollout, s: dict) -> str:
        p = roll.item_pos()
        ok = (z - 0.01 <= p[2] <= z + 0.025 and x_range[0] <= p[0] <= x_range[1]
              and abs(p[1] - y_center) <= y_half and roll.item_tilt_deg() < max_tilt and not roll.grasped)
        return "ok" if ok else "miss"
    judge.spec = {"kind": "resting_on", "z": z, "xRange": list(x_range), "yHalf": y_half,  # for live physics
                  "yCenter": y_center, "maxTiltDeg": max_tilt}
    return judge


def filled(min_l: float, max_tilt: float = 25.0):
    """The can holds at least min_l litres, is held upright, and the tap is off again."""
    def judge(roll: L.Rollout, s: dict) -> str:
        w = roll.water
        ok = roll.grasped and w.litres >= min_l and w.tap_flow(roll.d) == 0 and roll.item_tilt_deg() < max_tilt
        return "ok" if ok else "miss"
    judge.spec = {"kind": "filled", "minL": min_l, "maxTiltDeg": max_tilt}  # for live physics
    return judge


def watered(min_l: float, max_spill_l: float, max_tilt: float = 25.0):
    """At least min_l litres went into the pot, at most max_spill_l elsewhere, and the can is held
    upright again."""
    def judge(roll: L.Rollout, s: dict) -> str:
        w = roll.water
        ok = (roll.grasped and w.poured >= min_l and w.spilled <= max_spill_l and roll.item_tilt_deg() < max_tilt)
        return "ok" if ok else "miss"
    judge.spec = {"kind": "watered", "minL": min_l, "maxSpillL": max_spill_l, "maxTiltDeg": max_tilt}
    return judge


# ---------------------------------------------------------------- situations per skill


def pick_dishes(spec: mujoco.MjSpec, b: dict) -> Situation:
    so = 0.15
    furn = L.add_table(spec, so, TABLE_H)
    start = np.array([b["forwardM"], -b["lateralM"], TABLE_H + 0.001])
    task = {"ready": [0.20, -0.24, TABLE_H + 0.22], "carry": _carry(TABLE_H + 0.20)}
    return Situation(furn, start, task, lifted())


def put_away_dishes(spec: mujoco.MjSpec, b: dict) -> Situation:
    so, h = b["standoffM"], b["shelfH"]
    furn = L.add_cabinet(spec, so, h)
    spot = [so + 0.14, 0.0, h]
    task = {"spot": spot, "carry": _carry(1.0, so)}
    return Situation(furn, np.array([0.30, -0.22, 0.90]), task,
                     resting_on(h, (so + 0.02, so + 0.38), 0.27), start_in_hand=True)


def take_drink(spec: mujoco.MjSpec, b: dict) -> Situation:
    so, h = b["standoffM"], b["shelfH"]
    furn = L.add_fridge(spec, so, h)
    start = np.array([so + 0.12, -0.08, h + 0.001])
    task = {"front_x": so - 0.04, "carry": _carry(1.0, so)}
    return Situation(furn, start, task, lifted(out_before=so))


def serve_drink(spec: mujoco.MjSpec, b: dict) -> Situation:
    """Hand the can to the resident on the sofa: upright into their open palm, let go (a static
    figure; the can must end standing on the palm)."""
    so, h = 0.15, b["handH"]
    furn = L.add_person(spec, so, h)
    palm = [so + 0.12, -0.12, h]
    task = {"palm": palm, "carry": _carry(0.95)}
    # the can's base centre within 2.5 cm of the palm centre, standing on it
    return Situation(furn, np.array([0.30, -0.22, 0.90]), task,
                     resting_on(h, (palm[0] - 0.025, palm[0] + 0.025), 0.025, y_center=palm[1]),
                     start_in_hand=True)


def load_dishes(spec: mujoco.MjSpec, b: dict) -> Situation:
    so, h = 0.20, b["rackH"]
    furn = L.add_dishwasher(spec, so, h)
    spot = [so + 0.14, -0.10, h]
    task = {"spot": spot, "wall_top": h + 0.10, "carry": _carry(0.95)}
    return Situation(furn, np.array([0.30, -0.22, 0.90]), task,
                     resting_on(h, (so + 0.01, so + 0.49), 0.24), start_in_hand=True)


def unload_dishes(spec: mujoco.MjSpec, b: dict) -> Situation:
    so, h = 0.20, b["rackH"]
    furn = L.add_dishwasher(spec, so, h)
    start = np.array([so + 0.14, -0.10, h + 0.001])
    task = {"wall_top": h + 0.10, "ready": [0.20, -0.24, max(h + 0.30, 0.75)], "carry": _carry(0.95)}
    return Situation(furn, start, task, lifted(0.12))


def fill_water(spec: mujoco.MjSpec, b: dict) -> Situation:
    """Fill the watering can at the sink with both hands: the right hand holds the empty can under
    the tap, the left hand pushes the push lever down; full, it lets the lever spring back."""
    so, h = 0.15, b["sinkH"]
    furn, tap = L.add_sink(spec, so, h)
    task = {"tap": tap["outlet"].round(4).tolist(), "lever": tap["lever_tip"].round(4).tolist(),
            "opening": L.WCAN_OPEN.tolist(), "fill_l": 1.0, "flow_lps": L.FLOW_LPS,
            # carried close to the body, the can above the counter
            "carry": [0.10, -0.24, h + 0.25]}
    return Situation(furn, np.array([0.0, -0.45, 0.0]), task, filled(0.8), start_in_hand=True,
                     two_arm=True, seen=("tap", "lever"), water={"start_l": 0.0, "outlet": tap["outlet"], "pivot": tap["pivot"]})


def water_plant(spec: mujoco.MjSpec, b: dict) -> Situation:
    """Water a potted plant from the filled can (1 l): spout over the soil, tip it, upright again."""
    so, h = 0.15, b["potH"]
    furn, pot = L.add_plant(spec, so, h)
    task = {"pot": pot.round(4).tolist(), "pour_s": 3.0, "keep_l": 0.3, "carry": _carry(0.95)}
    return Situation(furn, np.array([0.0, -0.45, 0.0]), task, watered(0.5, 0.15), start_in_hand=True,
                     seen=("pot",), water={"start_l": 1.0, "pot": pot})


KNIFE_YAW = 110.0  # the knife as left after cutting: lying across, blade to the left, handle to the right hand,
# turned 20 degrees


def pick_knife(spec: mujoco.MjSpec, b: dict) -> Situation:
    """Pick up the knife lying flat on the cutting board on the counter: a palm-down pinch across
    the middle of its handle (2.4 cm wide, 2 cm high), closing across it."""
    so, h = 0.15, b["counterH"]
    board = (so + 0.20, -0.10)
    furn = L.add_counter(spec, so, h, board_at=board)
    start = np.array([board[0] - 0.02, -0.20, h + L.BOARD[2] + 0.001])  # the handle's base centre
    task = {"ready": [0.20, -0.24, h + 0.22], "carry": _carry(h + 0.20)}
    return Situation(furn, start, task, lifted(), item_yaw=KNIFE_YAW)


BOARD_STANDOFF = 0.22  # a step back from the counter: the edge pinch needs room for the torso to lean


def pick_board(spec: mujoco.MjSpec, b: dict) -> Situation:
    """Pick up the cutting board lying flat on the counter, its near edge 5 cm in from the counter's
    front: press on it and slide it toward the body until its edge overhangs the counter, then
    pinch the overhang (thumb under, fingers on top) and lift it."""
    so, h = BOARD_STANDOFF, b["counterH"]
    furn = L.add_counter(spec, so, h)
    start = np.array([so + 0.05 + L.BOARD[0] / 2, -0.12, h + 0.001])
    task = {"edge_x": so, "overhang": 0.07, "board": list(L.BOARD), "ready": [0.20, -0.24, h + 0.22],
            "carry": _carry(h + 0.20)}
    return Situation(furn, start, task, lifted(), touch=True)


def bag_height(bin_h: float) -> float:
    """A full bag fills the bin to 10 cm below its rim."""
    return bin_h - 0.10


def take_trash(spec: mujoco.MjSpec, b: dict) -> Situation:
    so, bin_h = 0.15, b["binH"]
    furn = L.add_trashbin(spec, so, bin_h)
    start = np.array([so + 0.20, 0.0, 0.011])
    task = {"bin_top": bin_h, "bag_h": bag_height(bin_h), "ready": [0.20, -0.22, bin_h + 0.15],
            "carry": _carry(1.10)}

    def judge(roll: L.Rollout, s: dict) -> str:
        # lifted clear of the rim, and the arm held its pose under the load (sagged at most 5 cm)
        ok = roll.grasped and roll.item_pos()[2] >= bin_h + 0.02 and roll.max_track_err <= MAX_SAG_M
        return "ok" if ok else "miss"
    return Situation(furn, start, task, judge)


# skill id -> program, item, bins, situation, bin keys
SKILLS: dict[str, dict] = {
    "pickDishes": {"program": "pick_bowl", "item": "bowl", "make": pick_dishes,
                   "bins": [{"forwardM": f, "lateralM": lat, "surfaceH": TABLE_H}
                            for f in (0.25, 0.35, 0.45, 0.55, 0.65, 0.75) for lat in (0.0, 0.15, 0.30)]},
    "putAwayDishes": {"program": "put_bowl_on_shelf", "item": "bowl", "make": put_away_dishes,
                      "bins": [{"shelfH": h, "standoffM": so} for h in (0.9, 1.1, 1.3, 1.5, 1.6, 1.8)
                               for so in (0.20, 0.28)], "best_of": "shelfH"},
    "takeDrink": {"program": "take_can_from_fridge", "item": "can", "make": take_drink,
                  "bins": [{"shelfH": h, "standoffM": so} for h in (0.45, 0.75, 1.05, 1.2, 1.35, 1.5)
                           for so in (0.20, 0.28)], "best_of": "shelfH"},
    "serveDrink": {"program": "hand_can_to_person", "item": "can", "make": serve_drink,
                   "bins": [{"handH": h} for h in (0.6, 0.7, 0.85)]},
    "loadDishes": {"program": "load_bowl_into_rack", "item": "bowl", "make": load_dishes,
                   "bins": [{"rackH": h} for h in (0.25, 0.4, 0.55)]},
    "unloadDishes": {"program": "unload_bowl_from_rack", "item": "bowl", "make": unload_dishes,
                     "bins": [{"rackH": h} for h in (0.25, 0.4, 0.55)]},
    "fillWater": {"program": "fill_watering_can", "item": "wcan", "make": fill_water,
                  "bins": [{"sinkH": h} for h in (0.8, 0.9, 1.0)]},
    "waterPlant": {"program": "water_plant", "item": "wcan", "make": water_plant,
                   "bins": [{"potH": h} for h in (0.3, 0.5, 0.7)]},
    "pickKnife": {"program": "pick_knife", "item": "knife", "make": pick_knife,
                  "bins": [{"counterH": h} for h in (0.8, 0.9, 1.0)]},
    "pickBoard": {"program": "pick_board", "item": "board", "make": pick_board,
                  "bins": [{"counterH": h} for h in (0.8, 0.9, 1.0)]},
    "takeTrash": {"program": "lift_trash_bag", "item": "bag", "make": take_trash,
                  "bins": [{"massKg": m, "binH": h} for h in (0.45, 0.7) for m in (1.0, 2.0, 3.0, 4.0, 5.0, 6.0)]},
}


# ---------------------------------------------------------------- rollouts


def standing(planner: L.Planner) -> np.ndarray:
    q0 = planner.home
    planner.check(q0)
    tgt = planner.d.site_xpos[planner.m.site("right_pad").id].copy()
    q, _ = planner.solve(tgt, None, q0, iters=80)
    return q


def clip_of(m: mujoco.MjModel, roll: L.Rollout, meta: dict) -> dict:
    names = L.hinge_names(m)
    adr = [L.joint_qadr(m, n) for n in names]
    frames, items = roll.frames, roll.item_track
    step = max(1, math.ceil(len(frames) / MAX_FRAMES))
    frames, items = frames[::step], items[::step]
    root = []
    for q in frames:
        w, x, y, z = q[3:7]
        root.append([round(float(v), 4) for v in (*q[0:3], x, y, z, w)])
    item, item_q = [], []
    for it in items:
        item.append([round(v, 3) for v in L.to_three(it[:3])])
        w, x, y, z = it[3:7]
        v = L.P_MJ_TO_THREE @ np.array([x, y, z])  # the rotation axis maps like a vector
        item_q.append([round(float(a), 3) for a in (*v, w)])
    out = {**meta, "fps": round(FPS / step, 3), "joints": names,
           "frames": [[round(float(q[a]), 3) for a in adr] for q in frames],
           "root": root, "item": item, "itemQ": item_q, "seconds": round(roll.t, 2)}
    if roll.water:  # litres in the can, tap flow and pour rate per frame, and where the water runs
        out["water"] = roll.water_track[::step][: len(frames)]
        w = roll.water
        three = lambda v: None if v is None else [round(x, 3) for x in L.to_three(v)]  # noqa: E731
        # three.js frame: the tap outlet, the lever pivot, the pot's rim centre; the spout tip in
        # the can's frame; the pot's radius and soil depth
        out["waterAt"] = {"outlet": three(w.outlet), "pivot": three(w.pivot), "pot": three(w.pot),
                          "spout": three(L.WCAN_SPOUT), "potR": L.POT_R, "soilDz": L.SOIL_DZ}
    return out


def setup(skill_id: str, b: dict):
    """The bin's scene, planner and rollout, the standing pose and the pose an attempt starts from
    (for skills that start holding the item: the carry pose with the item in the pinch)."""
    cfg = SKILLS[skill_id]
    probe = cfg["make"](L.base_spec(), b)  # is it two-handed?
    spec = L.base_spec(two_arm=probe.two_arm)
    # build the furniture first so the situation knows its geometry, then add the item
    sit = cfg["make"](spec, b)
    bag_h = bag_height(b["binH"]) if "binH" in b else 0.4
    L.add_item(spec, cfg["item"], sit.item_start.tolist(), mass=b.get("massKg"), bag_h=bag_h, yaw_deg=sit.item_yaw)
    L.add_grasp(spec, two_arm=sit.two_arm, touch=sit.touch)
    m = spec.compile()
    planner = L.Planner(m, sit.furniture, two_arm=sit.two_arm)
    water = (L.Water(m, sit.water["start_l"], sit.water.get("outlet"), sit.water.get("pot"), sit.water.get("pivot"))
             if sit.water else None)
    roll = L.Rollout(m, planner, cfg["item"], bag_h, water=water)
    q_stand = standing(planner)
    q_start, R0 = q_stand, None
    if sit.start_in_hand:  # carry pose with the item already held in the palm-down pinch
        R0 = P.Robot(planner, roll, q_stand, np.random.default_rng(0)).rim_grip([0.3, -0.2, 0.9])[1] \
            if cfg["item"] == "bowl" else L.pinch_rot([1.0, 0.0])
        q_start, _ = planner.solve(np.array(sit.task["carry"]), R0, q_stand, 400, rot_cost=1.0)
    return m, sit, planner, roll, q_stand, q_start, R0


def run_bin(args: tuple) -> dict:
    skill_id, b, n_seeds, seed0 = args
    cfg = SKILLS[skill_id]
    m, sit, planner, roll, q_stand, q_start, R0 = setup(skill_id, b)
    code = P.load_program(cfg["program"])
    bag_h = roll.bag_h
    rows, clips = [], {}
    for s in range(n_seeds):
        rng = np.random.default_rng(seed0 + s)
        roll.reset(q_start, sit.item_start)
        if sit.start_in_hand:
            pad = roll.d.site_xpos[roll.pad].copy()
            if cfg["item"] == "bowl":
                inward = R0 @ L.pad_geometry()["n"]
                inward[2] = 0
                inward /= np.linalg.norm(inward)
                start = pad + inward * L.BOWL_RIM_R - [0, 0, L.BOWL_RIM_DZ + P.RIM_PAD_DZ]
            else:
                start = pad - L.grip_point(cfg["item"], bag_h)
            roll.place_in_hand(start)
        z0 = roll.item_pos()[2]
        robot = P.Robot(planner, roll, q_start.copy(), rng)
        if sit.start_in_hand:
            robot.R = R0
        task = P.perceive(json.loads(json.dumps(sit.task)), sit.seen, rng)
        out = P.run_program(code, robot, task, q_stand)
        roll.play(roll.d.qpos[: roll.item_q].copy(), 0.6)  # settle
        if out["status"] == "unreachable":
            outcome = "unreachable"
        elif roll.collided:
            outcome = "collision"
        else:
            outcome = sit.judge(roll, {"z0": z0})
        col = next((e for e in roll.events if e[0] == "collision"), None)
        hit = col[2] if col else None
        rows.append({"seed": seed0 + s, "outcome": outcome,
                     "seconds": None if outcome == "unreachable" else round(roll.t - 0.6, 2),
                     "hit": hit, "line": col[3] if col else (out["line"] if out["status"] == "unreachable" else None),
                     "ikErr": round(out["worst"]["err"], 4),
                     "rotErrDeg": round(out["worst"]["rot_err"], 1),
                     "sagM": round(roll.max_track_err, 4),
                     "itemEnd": [round(float(v), 3) for v in roll.item_pos()] + [round(roll.item_tilt_deg(), 1)],
                     "water": ({"can": round(roll.water.litres, 3), "poured": round(roll.water.poured, 3),
                                "spilled": round(roll.water.spilled, 3)} if roll.water else None),
                     "log": out["log"][-1] if out["log"] else None, "trace": out["trace"]})
        if outcome not in clips:
            key = "_".join(f"{k[0]}{int(round(v * 100)):03d}" for k, v in b.items())
            cid = f"{skill_id}_{key}_{outcome}"
            clips[outcome] = (cid, clip_of(m, roll, {"skill": skill_id, "outcome": outcome, "bin": b,
                                                      "itemKind": cfg["item"], "program": cfg["program"]}))
    return {"skill": skill_id, "bin": b, "rows": rows, "clips": clips}


def summarize(res: dict) -> dict:
    rows = res["rows"]
    out = dict(res["bin"])
    out["n"] = len(rows)
    for o in OUTCOMES:
        out[o] = sum(r["outcome"] == o for r in rows)
    secs = sorted(r["seconds"] for r in rows if r["seconds"] is not None)
    out["seconds"] = ({"p50": round(float(np.percentile(secs, 50)), 2),
                       "p90": round(float(np.percentile(secs, 90)), 2)} if secs else None)
    out["clips"] = {o: cid for o, (cid, _) in res["clips"].items()}
    hits: dict[str, int] = {}
    for r in rows:
        if r["outcome"] == "collision" and r.get("hit"):
            hits[r["hit"]] = hits.get(r["hit"], 0) + 1
    out["collisionWith"] = dict(sorted(hits.items(), key=lambda kv: -kv[1])[:3])
    sags = [r["sagM"] for r in rows if r["outcome"] != "unreachable"]
    if sags:
        out["sagM"] = round(float(np.median(sags)), 3)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--seeds", type=int, default=20)
    ap.add_argument("--skills", nargs="*", default=list(SKILLS))
    ap.add_argument("--workers", type=int, default=min(24, os.cpu_count() or 4))
    ap.add_argument("--dry", action="store_true", help="print results, write nothing")
    args = ap.parse_args()
    OUT_CLIPS.mkdir(parents=True, exist_ok=True)
    old = json.loads(OUT_SKILLS.read_text(encoding="utf-8")) if OUT_SKILLS.exists() else {}
    skills = old.get("skills", {}) if old.get("version") == 2 else {}
    jobs = []
    for sid in args.skills:
        for i, b in enumerate(SKILLS[sid]["bins"]):
            jobs.append((sid, b, args.seeds, 1000 * (list(SKILLS).index(sid) * 100 + i)))
    with ProcessPoolExecutor(args.workers) as ex:
        results = list(ex.map(run_bin, jobs))
    for sid in args.skills:
        cfg = SKILLS[sid]
        tried = [r for r in results if r["skill"] == sid]
        if "best_of" in cfg:  # several stand-offs per height: keep the better one, as a person would
            k = cfg["best_of"]
            score = lambda r: (sum(x["outcome"] == "ok" for x in r["rows"]),  # noqa: E731
                               -sum(x["outcome"] == "collision" for x in r["rows"]))
            tried = [max((r for r in tried if r["bin"][k] == h), key=score)
                     for h in dict.fromkeys(r["bin"][k] for r in tried)]
        for r in tried:
            print(sid, r["bin"], {o: sum(x["outcome"] == o for x in r["rows"]) for o in OUTCOMES},
                  "|", [(x["outcome"][:4], x["line"], x["hit"]) for x in r["rows"] if x["outcome"] != "ok"][:2],
                  next((x["log"] for x in r["rows"] if x["log"]), "")[:90], flush=True)
            if not args.dry:
                for _, (cid, c) in r["clips"].items():
                    (OUT_CLIPS / f"{cid}.json").write_text(json.dumps(c, separators=(",", ":")), encoding="utf-8")
        skills[sid] = {"item": cfg["item"], "program": cfg["program"],
                       "source": P.load_program(cfg["program"]),
                       "bins": [summarize(r) for r in tried]}
    if args.dry:
        return
    put = skills.get("putAwayDishes", {}).get("bins", [])
    trash = skills.get("takeTrash", {}).get("bins", [])
    out = {
        "version": 2,
        "robot": "g1",
        "generatedBy": {
            "script": "measure/g1/measure.py",
            "date": dt.date.today().isoformat(),
            "antsCommit": L.git_rev(L.ANTS),
            "unitreeRlGymCommit": L.git_rev(L.RL_GYM),
            "seedsPerBin": args.seeds,
            "method": (
                "Each skill is a short program (code as policy) on a small robot API with the ANTS palm-down "
                "top pinch, run in MuJoCo physics: whole-body IK with the feet fixed, base and legs kinematic, "
                "waist, arms and hands PD-tracked with torques capped at the motor limits (a carried load is not "
                "compensated), weld grasp assist within 2.5 cm of the grasp feature, perception noise "
                f"{P.SIGMA * 100:.1f} cm."
            ),
        },
        "spec": {
            "heightM": 1.32, "standoffM": 0.15, "hand": "right", "grip": "palm-down top pinch",
            "maxShelfH": max((b["shelfH"] for b in put if b["ok"] > 0), default=None),
            # heaviest trash bag lifted clear of the bin in at least half the rollouts
            "payloadKg": max((b["massKg"] for b in trash if b["ok"] * 2 >= b["n"] and b["binH"] == min(x["binH"] for x in trash)), default=None),
            "payloadBinH": min((b["binH"] for b in trash), default=None),
            "lateral": "positive lateralM is to the side of the hand used; mirror for the other hand",
        },
        "skills": skills,
    }
    OUT_SKILLS.write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"wrote {OUT_SKILLS.relative_to(L.REPO)}")


if __name__ == "__main__":
    main()
