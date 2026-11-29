"""Measure Botville skills on the Unitree G1 in MuJoCo; write src/data/g1/skills.json and clips.

Two skills, each over a grid of situations ("bins") with 20 seeded rollouts per bin:

- pickDishes: pick a bowl from Botville's dining table (0.75 m) at a forward / lateral offset
  from the pelvis.
- putAwayDishes: put a held bowl on a shelf of Botville's tall cabinet at a given height.

A rollout plans whole-body IK keyframes (mink, feet fixed, centre of mass over the feet) for the
position the robot *believes* the bowl or shelf is at (true position + Gaussian perception noise),
then plays them in MuJoCo physics the ANTS way: base and legs kinematic, waist, arms and hands
PD-tracked with gravity compensation, grasp assist (weld) when the closed pinch is within 2.5 cm of
the bowl rim. Outcomes: ok, miss (no grasp, bowl not lifted, or not resting on the shelf),
collision (robot touched the furniture, > 4 mm penetration), unreachable (IK cannot bring the
pinch within 1.5 cm of a believed keyframe target, or the centre of mass leaves the feet).

    cd measure/g1 && uv sync && uv run python measure.py            # about 15 min on 16 cores
    uv run python measure.py --seeds 4 --skills pickDishes          # quick check
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import mujoco
import numpy as np

import g1lib as L

OUT_SKILLS = L.REPO / "src/data/g1/skills.json"
OUT_CLIPS = L.REPO / "public/g1/clips"
STANDOFF = 0.15  # pelvis to the near edge of the table
CAB_STANDOFFS = (0.20, 0.28)  # pelvis to the cabinet front; each shelf keeps the better one
SIGMA = 0.015  # perception noise on the believed item / shelf position (m, x and y)
SIGMA_Z = 0.005
TABLE_H = 0.75
PICK_FORWARD = [0.25, 0.35, 0.45, 0.55, 0.65, 0.75]
PICK_LATERAL = [0.0, 0.15, 0.30]
SHELVES = [0.9, 1.1, 1.3, 1.5, 1.6, 1.8]
PUT_DEPTH = 0.12  # bowl centre this far into the shelf
PUT_TOL = 0.03  # placing needs less precision than a rim pinch: the shelf is large
CARRY = np.array([0.10, -0.30, 0.98])  # pinch while carrying a bowl (bowl at y -0.225), clear of the furniture
FPS = 20
MAX_FRAMES = 150


# ---------------------------------------------------------------- helpers


def rim_point(centre_xy: np.ndarray, z_bottom: float) -> tuple[np.ndarray, np.ndarray]:
    """The rim point nearest the robot and the inward direction (towards the bowl centre)."""
    v = -centre_xy / max(1e-6, np.linalg.norm(centre_xy))
    rim = centre_xy + v * L.BOWL_RIM_R
    return np.array([rim[0], rim[1], z_bottom + L.BOWL_RIM_DZ]), -v


def standing(planner: L.Planner) -> np.ndarray:
    """A consistent standing pose: the home posture with the feet exactly on their targets."""
    q0 = planner.home
    planner.check(q0)
    tgt = planner.d.site_xpos[planner.m.site("right_pinch").id].copy()
    q, _ = planner.solve(tgt, None, q0, iters=80)
    return q


def clip(m: mujoco.MjModel, res: dict, meta: dict) -> dict:
    names = L.hinge_names(m)
    names = [n for n in names]  # every robot hinge (the bowl has a free joint)
    adr = [L.joint_qadr(m, n) for n in names]
    frames, bowl = res["frames"], res["bowl"]
    step = max(1, math.ceil(len(frames) / MAX_FRAMES))
    frames, bowl = frames[::step], bowl[::step]
    root = []
    for q in frames:
        w, x, y, z = q[3:7]
        root.append([round(float(v), 4) for v in (*q[0:3], x, y, z, w)])
    return {
        **meta,
        "fps": round(FPS / step, 3),
        "joints": names,
        "frames": [[round(float(q[a]), 3) for a in adr] for q in frames],
        "root": root,
        "item": [[round(v, 3) for v in L.to_three(b + np.array([0, 0, L.BOWL_H / 2]))] for b in bowl],
        "standoffM": meta.get("standoffM", STANDOFF),
        "seconds": round(res["seconds"], 2),
    }


# ---------------------------------------------------------------- pick


def pick_bin(args: tuple) -> dict:
    forward, lateral, n_seeds, seed0 = args
    spec = L.base_spec()
    furn = L.add_table(spec, STANDOFF, TABLE_H)
    centre = np.array([forward, -lateral])  # the right hand side is -y
    L.add_bowl(spec, [centre[0], centre[1], TABLE_H + 0.001])
    L.add_grasp(spec)
    m = spec.compile()
    planner = L.Planner(m, furn)
    roll = L.Rollout(m, planner)
    q_home = standing(planner)
    nq = roll.bowl_q  # robot part of qpos (the bowl free joint comes after)

    def plan(c: np.ndarray, q_start: dict | None, iters: tuple[int, int, int, int]):
        rim, inward = rim_point(c, TABLE_H)
        R = L.grasp_rotation(inward)
        raise_ = np.array([0.08, -0.24, TABLE_H + 0.20])  # hand up before it moves over the table
        pre, grasp = rim + [0, 0, 0.08], rim + [0, 0, 0.01]  # pinch 1 cm above the rim
        lift = grasp + [0, 0, 0.11]
        back = np.array([STANDOFF + 0.06, -0.22, lift[2]])  # pull the bowl back over the table edge
        st = q_start or {}
        q_up, _ = planner.solve(raise_, R, st.get("raise", q_home), iters[0], rot_cost=0.2)
        q_pre, r_pre = planner.solve(pre, R, st.get("pre", q_up), iters[0])
        q_gr, r_gr = planner.solve(grasp, R, st.get("grasp", q_pre), iters[1])
        q_li, r_li = planner.solve(lift, R, st.get("lift", q_gr), iters[2])
        q_bk, _ = planner.solve(back, R, st.get("back", q_li), iters[2], rot_cost=1.0)
        q_ca, r_ca = planner.solve(CARRY, R, st.get("carry", q_bk), iters[3], rot_cost=1.0)
        err = max(r_pre["err"], r_gr["err"])
        reach = err < L.IK_TOL and min(r_pre["com_margin"], r_gr["com_margin"]) > 0
        return {"raise": q_up, "pre": q_pre, "grasp": q_gr, "lift": q_li, "back": q_bk, "carry": q_ca}, reach, err

    nominal, reach0, err0 = plan(centre, None, (500, 200, 150, 150))
    rows, clips = [], {}
    hopeless = err0 > L.IK_TOL + 0.04  # beyond the arm by far: noise cannot fix it
    for s in range(n_seeds):
        rng = np.random.default_rng(seed0 + s)
        believed = centre + rng.normal(0, SIGMA, 2)
        if hopeless:
            qs, reach, ik_err = nominal, False, err0
        else:
            qs, reach, ik_err = plan(believed, nominal, (200, 120, 80, 80))
        if not reach:
            outcome, res = "unreachable", None
            if "unreachable" not in clips:  # the attempt: reach for it, give up, come back
                roll.reset(q_home, [centre[0], centre[1], TABLE_H + 0.001])
                res = roll.run([
                    {"q": qs["raise"][:nq], "t": L.segment_time(q_home, qs["raise"]), "closure": 0.0},
                    {"q": qs["pre"][:nq], "t": L.segment_time(qs["raise"], qs["pre"]), "closure": 0.0},
                    {"q": qs["pre"][:nq], "t": 0.6, "closure": 0.0},
                    {"q": qs["raise"][:nq], "t": L.segment_time(qs["pre"], qs["raise"]), "closure": 0.0},
                    {"q": q_home[:nq], "t": L.segment_time(qs["raise"], q_home), "closure": 0.0},
                ])
        else:
            roll.reset(q_home, [centre[0], centre[1], TABLE_H + 0.001])
            segs = [
                {"q": qs["raise"][:nq], "t": L.segment_time(q_home, qs["raise"]), "closure": 0.0},
                {"q": qs["pre"][:nq], "t": L.segment_time(qs["raise"], qs["pre"]), "closure": 0.0},
                {"q": qs["grasp"][:nq], "t": L.segment_time(qs["pre"], qs["grasp"], tmin=0.6), "closure": 0.0},
                {"q": qs["grasp"][:nq], "t": 0.3, "closure": 0.0},
                {"q": qs["grasp"][:nq], "t": 0.5, "closure": 1.0, "event": "close"},
                {"q": qs["lift"][:nq], "t": L.segment_time(qs["grasp"], qs["lift"]), "closure": 1.0, "event": "close"},
                {"q": qs["back"][:nq], "t": L.segment_time(qs["lift"], qs["back"]), "closure": 1.0},
                {"q": qs["carry"][:nq], "t": L.segment_time(qs["back"], qs["carry"]), "closure": 1.0},
            ]
            res = roll.run(segs)
            lifted = res["bowl"][-1][2] - (TABLE_H + 0.001) >= 0.05
            if res["collision"]:
                outcome = "collision"
            elif roll.grasped and lifted:
                outcome = "ok"
            else:
                outcome = "miss"
        rows.append({"seed": seed0 + s, "outcome": outcome,
                     "seconds": None if outcome == "unreachable" else round(res["seconds"], 2),
                     "hit": next((e[2] for e in res["events"] if e[0] == "collision"), None) if res else None,
                     "ikErr": round(float(ik_err), 4)})
        if res is not None and outcome not in clips:
            cid = f"pick_f{int(forward * 100):03d}_l{int(lateral * 100):02d}_{outcome}"
            clips[outcome] = (cid, clip(m, res, {
                "skill": "pickDishes", "outcome": outcome,
                "bin": {"forwardM": forward, "lateralM": lateral, "surfaceH": TABLE_H},
                "surfaceH": TABLE_H}))
    return {"forwardM": forward, "lateralM": lateral, "surfaceH": TABLE_H, "rows": rows,
            "nominalErr": round(err0, 4), "clips": clips}


# ---------------------------------------------------------------- put


def put_bin(args: tuple) -> dict:
    shelf_h, n_seeds, seed0, cab_standoff = args
    put_forward = cab_standoff + PUT_DEPTH
    spec = L.base_spec()
    furn = L.add_cabinet(spec, cab_standoff, shelf_h)
    L.add_bowl(spec, [0.3, -0.2, 0.05])
    L.add_grasp(spec)
    m = spec.compile()
    planner = L.Planner(m, furn)
    roll = L.Rollout(m, planner)
    q_stand = standing(planner)
    nq = roll.bowl_q
    R_carry = L.R_PUT
    q_carry, _ = planner.solve(CARRY, R_carry, q_stand, 400, rot_cost=1.0)

    def plan(p: np.ndarray, start: dict | None, iters: tuple[int, int, int]):
        R = L.R_PUT
        place = np.array([p[0], p[1], p[2] + 0.012])  # bowl origin 1.2 cm above the shelf board
        pre = place + [-0.10, 0, 0.05]
        align = np.array([cab_standoff - 0.12, p[1], pre[2]])  # bowl fully in front of the cabinet
        pinch_at_place = place + [0, -L.BOWL_RIM_R, L.BOWL_RIM_DZ]
        retreat_pinch = pinch_at_place + [-0.02, -0.06, 0.03]  # open hand moves off the rim
        st = start or {}
        bowl = "held_bowl"
        q_al, _ = planner.solve(align, R, st.get("align", q_carry), iters[0], rot_cost=0.6, site=bowl)
        q_pre, r_pre = planner.solve(pre, R, st.get("pre", q_al), iters[0], rot_cost=0.6, site=bowl)
        q_pl, r_pl = planner.solve(place, R, st.get("place", q_pre), iters[1], rot_cost=1.0, site=bowl)
        q_re, _ = planner.solve(retreat_pinch, R, st.get("retreat", q_pl), iters[2], rot_cost=0.6)
        err = max(r_pre["err"], r_pl["err"])
        reach = err < PUT_TOL and min(r_pre["com_margin"], r_pl["com_margin"]) > 0
        return {"align": q_al, "pre": q_pre, "place": q_pl, "retreat": q_re}, reach, err

    target = np.array([put_forward, 0.0, shelf_h])
    nominal, _, err0 = plan(target, None, (500, 200, 150))
    hopeless = err0 > PUT_TOL + 0.04
    rows, clips = [], {}
    for s in range(n_seeds):
        rng = np.random.default_rng(seed0 + s)
        believed = target + np.array([*rng.normal(0, SIGMA, 2), rng.normal(0, SIGMA_Z)])
        if hopeless:
            qs, reach, ik_err = nominal, False, err0
        else:
            qs, reach, ik_err = plan(believed, nominal, (200, 120, 80))
        rest = None
        roll.reset(q_carry, [0.3, -0.2, 0.05])
        roll.place_in_hand(R_carry)
        if not reach:
            outcome, res = "unreachable", None
            if "unreachable" not in clips:
                # the attempt: lift the bowl in front of the cabinet as high as the arm gets, give up
                res = roll.run([
                    {"q": qs["align"][:nq], "t": L.segment_time(q_carry, qs["align"]), "closure": 1.0},
                    {"q": qs["align"][:nq], "t": 0.8, "closure": 1.0},
                    {"q": q_carry[:nq], "t": L.segment_time(qs["align"], q_carry), "closure": 1.0},
                ])
        else:
            segs = [
                {"q": qs["align"][:nq], "t": L.segment_time(q_carry, qs["align"]), "closure": 1.0},
                {"q": qs["pre"][:nq], "t": L.segment_time(qs["align"], qs["pre"]), "closure": 1.0},
                {"q": qs["place"][:nq], "t": L.segment_time(qs["pre"], qs["place"], tmin=0.6), "closure": 1.0},
                {"q": qs["place"][:nq], "t": 0.4, "closure": 0.0, "event": "open"},
                {"q": qs["retreat"][:nq], "t": L.segment_time(qs["place"], qs["retreat"]), "closure": 0.0},
                {"q": q_stand[:nq], "t": L.segment_time(qs["retreat"], q_stand), "closure": 0.0},
                {"q": q_stand[:nq], "t": 0.6, "closure": 0.0},
            ]
            res = roll.run(segs)
            b = res["bowl"][-1]
            R = roll.d.xmat[roll.bowl].reshape(3, 3)
            tilt = math.degrees(math.acos(max(-1.0, min(1.0, R[2, 2]))))
            on_shelf = (shelf_h - 0.01 <= b[2] <= shelf_h + 0.025 and cab_standoff + 0.02 <= b[0] <= cab_standoff + 0.38
                        and abs(b[1]) < 0.27 and tilt < 15 and not roll.grasped)
            rest = [round(float(v), 3) for v in b] + [round(tilt, 1), bool(roll.grasped)]
            outcome = "collision" if res["collision"] else "ok" if on_shelf else "miss"
        rows.append({"seed": seed0 + s, "outcome": outcome,
                     "seconds": None if outcome == "unreachable" else round(res["seconds"], 2),
                     "hit": next((e[2] for e in res["events"] if e[0] == "collision"), None) if res else None,
                     "ikErr": round(float(ik_err), 4), "bowlEnd": rest})
        if res is not None and outcome not in clips:
            cid = f"put_h{int(round(shelf_h * 100)):03d}_{outcome}"
            clips[outcome] = (cid, clip(m, res, {
                "skill": "putAwayDishes", "outcome": outcome,
                "bin": {"shelfH": shelf_h, "forwardM": put_forward, "lateralM": 0.0}, "shelfH": shelf_h,
                "standoffM": cab_standoff}))
    return {"shelfH": shelf_h, "forwardM": put_forward, "lateralM": 0.0, "standoffM": cab_standoff, "rows": rows,
            "nominalErr": round(err0, 4), "clips": clips}


# ---------------------------------------------------------------- summary


def summarize(b: dict, keys: tuple[str, ...]) -> dict:
    rows = b["rows"]
    out = {k: b[k] for k in keys}
    out["n"] = len(rows)
    for o in ("ok", "miss", "collision", "unreachable"):
        out[o] = sum(r["outcome"] == o for r in rows)
    secs = sorted(r["seconds"] for r in rows if r["seconds"] is not None)
    out["seconds"] = ({"p50": round(float(np.percentile(secs, 50)), 2),
                       "p90": round(float(np.percentile(secs, 90)), 2)} if secs else None)
    out["clips"] = {o: cid for o, (cid, _) in b["clips"].items()}
    hits: dict[str, int] = {}
    for r in rows:
        if r["outcome"] == "collision" and r.get("hit"):
            hits[r["hit"]] = hits.get(r["hit"], 0) + 1
    # "robot body/furniture geom" of collisions, most frequent first (Botville's failure reason)
    out["collisionWith"] = dict(sorted(hits.items(), key=lambda kv: -kv[1])[:3])
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--seeds", type=int, default=20)
    ap.add_argument("--skills", nargs="*", default=["pickDishes", "putAwayDishes"])
    ap.add_argument("--workers", type=int, default=min(16, os.cpu_count() or 4))
    args = ap.parse_args()
    OUT_CLIPS.mkdir(parents=True, exist_ok=True)
    OUT_SKILLS.parent.mkdir(parents=True, exist_ok=True)
    skills = json.loads(OUT_SKILLS.read_text(encoding="utf-8"))["skills"] if OUT_SKILLS.exists() else {}
    with ProcessPoolExecutor(args.workers) as ex:
        if "pickDishes" in args.skills:
            jobs = [(f, l, args.seeds, 1000 * i) for i, (f, l) in
                    enumerate((f, l) for f in PICK_FORWARD for l in PICK_LATERAL)]
            bins = list(ex.map(pick_bin, jobs))
            for b in bins:
                for _, (cid, c) in b["clips"].items():
                    (OUT_CLIPS / f"{cid}.json").write_text(json.dumps(c, separators=(",", ":")), encoding="utf-8")
                print("pick", b["forwardM"], b["lateralM"], {o: sum(r["outcome"] == o for r in b["rows"])
                      for o in ("ok", "miss", "collision", "unreachable")}, flush=True)
            skills["pickDishes"] = {"item": "bowl", "bins": [summarize(b, ("forwardM", "lateralM", "surfaceH"))
                                                            for b in bins]}
        if "putAwayDishes" in args.skills:
            jobs = [(h, args.seeds, 50000 + 1000 * i, so) for i, h in enumerate(SHELVES) for so in CAB_STANDOFFS]
            tried = list(ex.map(put_bin, jobs))
            score = lambda b: (sum(r["outcome"] == "ok" for r in b["rows"]), -sum(r["outcome"] == "collision" for r in b["rows"]))  # noqa: E731
            bins = [max((b for b in tried if b["shelfH"] == h), key=score) for h in SHELVES]
            for b in bins:
                for _, (cid, c) in b["clips"].items():
                    (OUT_CLIPS / f"{cid}.json").write_text(json.dumps(c, separators=(",", ":")), encoding="utf-8")
                print("put", b["shelfH"], {o: sum(r["outcome"] == o for r in b["rows"])
                      for o in ("ok", "miss", "collision", "unreachable")}, flush=True)
            skills["putAwayDishes"] = {"item": "bowl", "bins": [summarize(b, ("shelfH", "forwardM", "lateralM", "standoffM"))
                                                               for b in bins]}
    put = skills.get("putAwayDishes", {}).get("bins", [])
    max_shelf = max((b["shelfH"] for b in put if b["ok"] > 0), default=None)
    out = {
        "version": 1,
        "robot": "g1",
        "generatedBy": {
            "script": "measure/g1/measure.py",
            "date": dt.date.today().isoformat(),
            "antsCommit": L.git_rev(L.ANTS),
            "unitreeRlGymCommit": L.git_rev(L.RL_GYM),
            "seedsPerBin": args.seeds,
            "method": (
                "Physics rollout in MuJoCo (ANTS style: base and legs kinematic from whole-body IK, waist, "
                "arms and hands PD-tracked with gravity compensation, weld grasp assist within 2.5 cm of the "
                f"bowl rim) planned for a believed item position with {SIGMA * 100:.1f} cm Gaussian noise; "
                "ok = bowl lifted 5 cm (pick) or resting upright on the shelf (put) without touching the furniture."
            ),
        },
        "spec": {"heightM": 1.32, "standoffM": STANDOFF, "cabinetStandoffsM": list(CAB_STANDOFFS), "maxShelfH": max_shelf, "hand": "right",
                 "lateral": "positive lateralM is to the side of the hand used; mirror for the other hand"},
        "skills": skills,
    }
    OUT_SKILLS.write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"wrote {OUT_SKILLS.relative_to(L.REPO)}")


if __name__ == "__main__":
    main()
