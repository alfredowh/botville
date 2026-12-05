"""Code as policy for the G1: skill programs are short plain-Python files (programs/*.py) that call
a small robot API. This module is the API and the driver that runs a program in MuJoCo physics.

The API follows the ANTS G1 recovery API (ANTS tools/g1/recovery_api.py): look at the scene, move
the hand's pad point (between thumb and finger pads) in straight lines, open and close the hand.
The default hand pose is the ANTS palm-down top pinch: palm down, closing axis level and
pointing forward. Each move() is solved with whole-body IK (feet fixed) and played in physics at
once, so a program sees the real result of every step (a missed grasp, a sagging arm).

A program gets these names and nothing else (no imports; `math` is provided):

    look(wrist=False) -> {"xyz": [x, y, z], "kind": "bowl" | "can" | ..., "yaw_deg": ..., "camera": ...}
        the item's base centre as the head camera believes it (true pose + 1.5 cm noise); with
        wrist=True and the hand within 20 cm of the grasp point, the wrist camera (0.5 cm noise);
        yaw_deg: which way a knife or board points (5 degrees noise, the wrist camera 2)
    task: dict
        what the skill knows about the furniture (heights, places, the carry pose), believed
    top_pinch(dir_deg=0, tilt_deg=0) -> R
        wrist rotation of the palm-down top pinch, closing axis dir_deg left of forward
    rim_grip(bowl_xyz) -> (pad_xyz, R)
        palm-down pinch across a bowl's wall at the rim point facing the right shoulder (ANTS grip D)
    top_grip(item) -> (pad_xyz, R)
        palm-down pinch across a can near its top, around a trash bag's tie, or across the middle
        of a knife's handle
    edge_grip(board) -> (pad_xyz, R)
        pinch across a cutting board's near edge, thumb under it, fingers on top (the edge must
        overhang the counter for the thumb to get under it)
    move(xyz, R=None, via=1, slow=False)
        move the pad to xyz; R defaults to the current hand rotation; via > 1 splits the line
    carry_to(xyz, via=1, slow=False)
        move so the held item's base centre goes to xyz (the hand keeps its rotation)
    close_hand(), open_hand(), hold(seconds=0.5)
    holding() -> bool;  pad() -> [x, y, z]
    offset(p, dx=0, dy=0, dz=0) -> [x, y, z]
    left_move(xyz, via=1, slow=False), left_rest(), left_pad() -> [x, y, z]
        two-handed skills: move the closed left hand's pad point (palm down, fingers forward); it
        stays there while the right hand works, until left_rest() lowers the arm to its resting
        posture (where it moves with the torso)
    water() -> litres in the watering can;  spout() -> [x, y, z] of its spout tip
    result = ...    (optional) what the program thinks happened; the measurement judges by truth

A move the arm cannot make raises Unreachable: the program stops there, the robot gives up and
returns to its standing pose (the outcome is "unreachable").
"""

from __future__ import annotations

import ast
import builtins
import math
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

import g1lib as L

PROGRAMS = Path(__file__).resolve().parent / "programs"
SIGMA = 0.015  # perception noise on believed positions (m, x and y), as v0.3
SIGMA_Z = 0.005
WRIST_SIGMA = 0.005  # wrist-camera estimate from just above the item (assumed; ANTS G1 has a wrist camera)
WRIST_RANGE_M = 0.20  # the wrist camera sees the item only when the hand is this close
ROT_LIMIT_DEG = 30.0  # further from the commanded hand rotation than this: the pose is out of reach
SHOULDER_XY = np.array([0.0, -0.141])  # right shoulder roll link, robot frame (ANTS, measured)
RIM_PAD_DZ = 0.006  # pads close 6 mm above the bowl rim (ANTS grip D)
GRIP_D_TILT = -20.0  # closing axis tilted to be normal to the bowl's flared wall (ANTS grip D)
YAW_SIGMA_DEG = 5.0  # how far the head camera may be off on an elongated item's direction (assumed)
WRIST_YAW_SIGMA_DEG = 2.0  # the wrist camera's (assumed)
EDGE_TILT = -90.0  # the edge pinch: closing axis vertical, thumb under the board, fingers on top

ALLOWED_BUILTINS = {k: getattr(builtins, k) for k in (
    "abs", "all", "any", "bool", "dict", "enumerate", "float", "int", "len", "list", "max", "min",
    "range", "round", "sorted", "sum", "tuple", "zip")}
FORBIDDEN = {"eval", "exec", "open", "compile", "__import__", "globals", "locals", "vars", "getattr",
             "setattr", "delattr", "input", "exit", "quit", "breakpoint", "type", "object"}


class Unreachable(Exception):
    pass


def _program_line() -> int | None:
    """Line of the running skill program that called the API."""
    f = sys._getframe(1)
    while f is not None:
        if f.f_code.co_filename == "<skill>":
            return f.f_lineno
        f = f.f_back
    return None


def check_program(code: str) -> list[str]:
    """Static check (ANTS): syntax, no imports, no private attributes, no forbidden builtins."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return [f"syntax error: {exc}"]
    errs = []
    for n in ast.walk(tree):
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            errs.append(f"line {n.lineno}: no imports")
        elif isinstance(n, ast.Attribute) and n.attr.startswith("_"):
            errs.append(f"line {n.lineno}: no private attributes")
        elif isinstance(n, ast.Name) and (n.id in FORBIDDEN or n.id.startswith("__")):
            errs.append(f"line {n.lineno}: '{n.id}' is not allowed")
        elif isinstance(n, (ast.Global, ast.Nonlocal, ast.With, ast.While)):
            errs.append(f"line {n.lineno}: {type(n).__name__} is not allowed")
    return errs


def load_program(name: str) -> str:
    code = (PROGRAMS / f"{name}.py").read_text(encoding="utf-8")
    errs = check_program(code)
    if errs:
        raise ValueError(f"{name}: " + "; ".join(errs))
    return code


@dataclass
class Robot:
    """The API behind a program. Holds the commanded pad target and hand rotation."""

    planner: L.Planner
    roll: L.Rollout
    q: np.ndarray
    rng: np.random.Generator
    tol: float = L.IK_TOL
    iters: int = 160
    R: np.ndarray = field(default_factory=lambda: L.pinch_rot([1.0, 0.0]))
    log: list = field(default_factory=list)
    worst: dict = field(default_factory=lambda: {"err": 0.0, "rot_err": 0.0})
    trace: list = field(default_factory=list)
    left_R: np.ndarray = field(default_factory=L.left_rot)

    def __post_init__(self) -> None:
        self.pad_cmd = self.roll.d.site_xpos[self.roll.pad].copy()
        self.left_cmd = self.roll.d.site_xpos[self.roll.m.site("left_pad").id].copy()
        self.left_placed = False

    def _other(self, left: bool):
        """In two-handed skills a solve also holds the other hand where it was sent (the left hand
        only while it is placed, not while it rests)."""
        if not self.planner.two_arm:
            return None
        if left:
            return ("right_pad", self.pad_cmd, self.R)
        return ("left_pad", self.left_cmd, self.left_R) if self.left_placed else None

    # -- perception
    def look(self, wrist: bool = False) -> dict:
        """Head camera, or with wrist=True the wrist camera (only when the hand is within
        WRIST_RANGE_M of the item; otherwise falls back to the head camera)."""
        p = self.roll.item_pos()
        near = self.roll.feature_distance() < WRIST_RANGE_M
        if wrist and near:
            noise = self.rng.normal(0, WRIST_SIGMA, 3) * [1, 1, 0.6]
        else:
            noise = np.array([*self.rng.normal(0, SIGMA, 2), self.rng.normal(0, SIGMA_Z)])
        out = {"xyz": (p + noise).tolist(), "kind": self.roll.kind, "camera": "wrist" if wrist and near else "head"}
        if self.roll.kind in L.SEGMENT:  # which way it points: the item's x axis
            R = self.roll.d.xmat[self.roll.item].reshape(3, 3)
            sd = WRIST_YAW_SIGMA_DEG if wrist and near else YAW_SIGMA_DEG
            out["yaw_deg"] = math.degrees(math.atan2(R[1, 0], R[0, 0])) + float(self.rng.normal(0, sd))
        return out

    # -- grips
    def top_pinch(self, dir_deg: float = 0.0, tilt_deg: float = 0.0) -> np.ndarray:
        a = math.radians(dir_deg)
        return L.pinch_rot([math.cos(a), math.sin(a)], tilt_deg)

    def rim_grip(self, bowl_xyz) -> tuple[list, np.ndarray]:
        b = np.asarray(bowl_xyz, float)
        u = SHOULDER_XY - b[:2]
        u /= np.linalg.norm(u)
        pad = [b[0] + L.BOWL_RIM_R * u[0], b[1] + L.BOWL_RIM_R * u[1], b[2] + L.BOWL_RIM_DZ + RIM_PAD_DZ]
        return pad, L.pinch_rot(-u, GRIP_D_TILT)

    def top_grip(self, item: dict) -> tuple[list, np.ndarray]:
        b = np.asarray(item["xyz"], float)
        if item["kind"] == "knife":  # across the handle, the closing direction nearest to forward
            d = (item["yaw_deg"] - 90.0 + 180.0) % 360.0 - 180.0
            if abs(d) > 90.0:
                d = (d + 360.0) % 360.0 - 180.0
            return (b + L.grip_point("knife")).tolist(), self.top_pinch(d)
        return (b + L.grip_point(item["kind"], self.roll.bag_h)).tolist(), self.top_pinch()

    def edge_grip(self, item: dict) -> tuple[list, np.ndarray]:
        b = np.asarray(item["xyz"], float)
        a = math.radians(item["yaw_deg"])
        g = L.grip_point("board")
        off = [g[0] * math.cos(a) - g[1] * math.sin(a), g[0] * math.sin(a) + g[1] * math.cos(a), g[2]]
        return (b + off).tolist(), self.top_pinch(item["yaw_deg"], EDGE_TILT)

    # -- motion
    def move(self, xyz, R=None, via: int = 1, slow: bool = False, _tol: float | None = None,
             _left: bool = False) -> None:
        self.roll.line = _program_line() or self.roll.line
        if _left:
            R = self.left_R
            start, goal = self.left_cmd.copy(), np.asarray(xyz, float)
        else:
            R = self.R if R is None else np.asarray(R, float)
            start, goal = self.pad_cmd.copy(), np.asarray(xyz, float)
        site = "left_pad" if _left else "right_pad"
        other = self._other(_left)
        tol = self.tol if _tol is None else _tol
        for k in range(1, via + 1):
            p = start + (goal - start) * k / via
            q, r = self.planner.solve(p, R, self.q, self.iters, site=site, other=other)
            if r["err"] > tol or r["com_margin"] <= 0 or r["rot_err"] > ROT_LIMIT_DEG:  # try harder once
                q2, r2 = self.planner.solve(p, R, q, self.iters * 3, site=site, other=other)
                if r2["err"] + r2["rot_err"] / 500 < r["err"] + r["rot_err"] / 500:
                    q, r = q2, r2
            self.trace.append((self.roll.line, np.round(p, 3).tolist(), round(r["err"], 3), round(r["rot_err"]),
                               round(r["com_margin"], 3), r["contact"]))
            self.worst["err"] = max(self.worst["err"], r["err"])
            self.worst["rot_err"] = max(self.worst["rot_err"], r["rot_err"])
            if r["err"] > tol or r["com_margin"] <= 0 or r["rot_err"] > ROT_LIMIT_DEG:
                self.log.append(f"line {self.roll.line}: unreachable: pad {np.round(p, 3).tolist()} err {r['err']:.3f} m, "
                                f"rot {r['rot_err']:.0f} deg, com margin {r['com_margin']:.3f}")
                raise Unreachable(self.log[-1])
            t = L.segment_time(self.q, q, vmax=0.8 if slow else 1.5, tmin=0.6 if slow else 0.4)
            self.roll.play(q, t, pad_goal=None if _left else p)
            self.q = q
        if _left:
            self.left_cmd, self.left_placed = goal, True
        else:
            self.pad_cmd, self.R = goal, R

    def left_move(self, xyz, via: int = 1, slow: bool = False) -> None:
        """Move the closed left hand's pad point (palm down) to xyz; the right hand stays put."""
        self.move(xyz, via=via, slow=slow, _left=True)

    def left_rest(self) -> None:
        """Lower the left arm to its resting posture (joint space); the right hand stays put."""
        self.roll.line = _program_line() or self.roll.line
        self.left_placed = False
        q0 = self.q.copy()
        m = self.planner.m
        for dof in self.planner.left_arm:
            j = int(np.nonzero(m.jnt_dofadr == dof)[0][0])
            q0[m.jnt_qposadr[j]] = self.planner.home[m.jnt_qposadr[j]]
        q, r = self.planner.solve(self.pad_cmd, self.R, q0, self.iters)
        self.roll.play(q, L.segment_time(self.q, q), pad_goal=self.pad_cmd)
        self.q = q
        self.left_cmd = self.roll.d.site_xpos[m.site("left_pad").id].copy()

    def left_pad(self) -> list:
        return self.roll.d.site_xpos[self.roll.m.site("left_pad").id].tolist()

    def water(self) -> float:
        """Litres in the watering can (the robot feels the can's weight in its wrist)."""
        return float(self.roll.water.litres) if self.roll.water else 0.0

    def spout(self) -> list:
        d, i = self.roll.d, self.roll.item
        return (d.xpos[i] + d.xmat[i].reshape(3, 3) @ L.WCAN_SPOUT).tolist()

    def carry_to(self, xyz, via: int = 1, slow: bool = False) -> None:
        """Move the held item's base centre to xyz: the pad keeps its offset from the item."""
        held = self.pad_cmd - self.roll.item_pos() if not hasattr(self, "_held") else self._held
        self._held = held
        self.move(np.asarray(xyz, float) + held, via=via, slow=slow, _tol=0.03)

    def close_hand(self) -> None:
        self.roll.line = _program_line() or self.roll.line
        pad = self.roll.d.site_xpos[self.roll.pad]
        self.trace.append((self.roll.line, "close", round(float(np.linalg.norm(pad - self.pad_cmd)), 4),
                           round(self.roll.feature_distance(), 4)))
        self.roll.play(self.q, 0.5, closure=1.0, event="close")
        if self.roll.grasped:
            self._held = self.pad_cmd - self.roll.item_pos()

    def open_hand(self) -> None:
        self.roll.line = _program_line() or self.roll.line
        self.roll.play(self.q, 0.4, closure=0.0, event="open")
        if hasattr(self, "_held"):
            del self._held

    def hold(self, seconds: float = 0.5) -> None:
        self.roll.line = _program_line() or self.roll.line
        self.roll.play(self.q, seconds, pad_goal=self.pad_cmd)

    def holding(self) -> bool:
        return bool(self.roll.grasped)

    def pad(self) -> list:
        return self.roll.d.site_xpos[self.roll.pad].tolist()

    def scope(self, task: dict) -> dict:
        return {
            "__builtins__": ALLOWED_BUILTINS, "math": math, "task": task,
            "look": self.look, "top_pinch": self.top_pinch, "rim_grip": self.rim_grip,
            "top_grip": self.top_grip, "edge_grip": self.edge_grip, "move": self.move, "carry_to": self.carry_to,
            "close_hand": self.close_hand, "open_hand": self.open_hand, "hold": self.hold,
            "holding": self.holding, "pad": self.pad,
            "left_move": self.left_move, "left_rest": self.left_rest, "left_pad": self.left_pad, "water": self.water, "spout": self.spout,
            "offset": lambda p, dx=0.0, dy=0.0, dz=0.0: [p[0] + dx, p[1] + dy, p[2] + dz],
        }


def perceive(task: dict, seen: tuple[str, ...], rng: np.random.Generator) -> dict:
    """The task as the robot believes it: the points the head camera sees (a tap, a lever, a pot)
    get the head camera's noise (SIGMA sideways, SIGMA_Z in height), drawn once per attempt."""
    for k in seen:
        task[k] = (np.asarray(task[k], float) + [*rng.normal(0, SIGMA, 2), rng.normal(0, SIGMA_Z)]).tolist()
    return task


def run_program(code: str, robot: Robot, task: dict, home: np.ndarray) -> dict:
    """Run a program; on Unreachable the robot returns to `home` (keeping what it holds)."""
    env = robot.scope(task)
    try:
        exec(compile(code, "<skill>", "exec"), env)  # noqa: S102 - our own checked program files
        status = "done"
    except Unreachable:
        status = "unreachable"
        robot.roll.play(home, L.segment_time(robot.q, home), closure=robot.roll.closure)
    return {"status": status, "result": env.get("result"), "log": robot.log, "worst": robot.worst,
            "line": robot.roll.line, "trace": robot.trace}
