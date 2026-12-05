// Live physics for one measured skill attempt: the exported scene of the measured situation
// (public/live/<scene>.xml, from measure/g1/export_live.py) in MuJoCo WebAssembly, driven by the
// skill's program (the same measure/g1/programs/*.py, run by src/core/program.ts) or, after "take
// over", by an operator. No DOM: runs in a Web Worker in the browser and in Node for tests.
//
// Rules copied from measure/g1 so a live attempt means what a measured rollout means: hand joints
// PD-tracked (kp 3, kd 0.05) plus bias compensation; the grasp-assist weld switches on while
// closing past 0.6 x pad closure with the pad within 2.5 cm of the grasp feature, and off when
// opening below 0.5; a collision is an arm link or the torso pressed more than 4 mm into the
// furniture, the hand more than 1.5 cm, or the held item more than 4 mm; a move is unreachable
// when the pad ends more than 1.5 cm (3 cm carrying or for the left hand) from its target or the
// wrist more than 30 degrees off, except a left hand stopped by what it presses on (a lever); the end state is judged by the measurement's rule (src/core/teleop.ts judge).
// Differences, stated in the UI: the pelvis, legs and idle left arm are rigid, the waist is on
// springs, and the hand follows a weld target (no whole-body IK, no motor torque limits). In
// two-handed skills the left arm is simulated too, its closed hand following a second weld target.
// Watering skills track water as quantities (./water.ts, the measured rules).
import type loadMujoco from "@mujoco/mujoco";
import {
  type ApiFn,
  execute,
  ProgramError,
  parseProgram,
  type Run,
  type Value,
} from "../../core/program";
import { Rng } from "../../core/rng";
import { type ItemSample, type JudgeSpec, judge, type Verdict, Watch } from "../../core/teleop";
import type { Command, Vec3 } from "../teleop/command";
import { Water, type WaterMeta, type WaterState } from "./water";

type MJ = Awaited<ReturnType<typeof loadMujoco>>;
type Model = InstanceType<MJ["MjModel"]>;
type Data = InstanceType<MJ["MjData"]>;
/** MuJoCo arrays are typed as `any` by the bindings; read them as numbers through this view. */
type Arr = { [i: number]: number; length: number };
type Quat = [number, number, number, number];
type Mat = [Vec3, Vec3, Vec3];

/** A furniture box of the scene, world frame (for drawing it). */
export interface SceneBox {
  pos: Vec3;
  quat: Quat;
  size: Vec3;
  rgba: [number, number, number, number];
}

/** Description of an exported live scene (public/live/<scene>.json). */
export interface SceneMeta {
  scene: string;
  skill: string;
  bin: Record<string, number>;
  label: string;
  program: string;
  timestep: number;
  item: "bowl" | "can" | "bag" | "wcan" | "knife" | "board";
  item_pos: Vec3;
  task: Record<string, Value>;
  judge: JudgeSpec;
  hand_start: { pad: Vec3; quat: Quat; itemPos: Vec3 } | null;
  /** the measured rollout's starting posture of the simulated joints (radians) */
  start_q: Record<string, number>;
  ready: Vec3;
  feature:
    | { kind: "rim"; r: number; dz: number }
    | { kind: "point"; dx?: number; dz: number }
    | {
        /** an elongated feature (a knife's handle, a board's edge): a segment along `axis` (item
         * frame) through (dx, 0, dz), `half` long each way, pinched closing along `close`
         * within `align_deg` (g1lib.SEGMENT, CLOSE_AXIS, GRIP_ALIGN_DEG) */
        kind: "segment";
        dx: number;
        dz: number;
        axis: Vec3;
        half: number;
        close: Vec3;
        align_deg: number;
      };
  furniture_body: string;
  /** task points the head camera sees: believed with its noise, drawn when the program starts */
  seen?: string[];
  /** the left arm works too (its closed hand pushes) */
  two_arm?: boolean;
  left_pad_in_wrist?: Vec3 | null;
  /** palm down, fingers forward: the left wrist's rotation */
  left_quat?: Quat | null;
  water?: WaterMeta | null;
  boxes: SceneBox[];
  pad_in_wrist: Vec3;
  pinch_quat: Quat;
  grasp_capture_m: number;
  hand_open: Record<string, number>;
  hand_closed: Record<string, number>;
  pad_closure: number;
  pad_normal: Vec3;
  dynamic_joints: string[];
  pose: Record<string, number>;
  stand_z: number;
  hand_kp: number;
  hand_kd: number;
  grasp_on_closure: number;
  grasp_off_closure: number;
  contact_depth_m: { furniture: number; hand: number };
  api: {
    sigma: number;
    sigma_z: number;
    wrist_sigma: number;
    wrist_range_m: number;
    shoulder_xy: [number, number];
    rim_r: number;
    rim_dz: number;
    rim_pad_dz: number;
    grip_d_tilt: number;
    ik_tol: number;
    /** perception of which way an elongated item points (degrees) */
    yaw_sigma_deg?: number;
    wrist_yaw_sigma_deg?: number;
    /** the edge pinch's closing-axis tilt (policy.EDGE_TILT) */
    edge_tilt?: number;
  };
}

/** One sample of a driven attempt (10 Hz), for the JSON export: a teleop demonstration. */
export interface TrajectorySample {
  t: number;
  target: Vec3;
  pad: Vec3;
  closure: number;
  grasped: boolean;
  itemPos: Vec3;
  itemQuat: Quat;
  /** two-handed skills: the left hand's target */
  left?: Vec3;
  /** watering skills: litres in the can, poured, spilled */
  water?: [number, number, number];
}

export type Driver = "program" | "operator";

export interface LiveState {
  t: number;
  /** hinge angles by joint name (the simulated joints) */
  joints: Record<string, number>;
  /** item base position and quaternion (w x y z), robot frame */
  itemPos: Vec3;
  itemQuat: Quat;
  target: Vec3;
  pad: Vec3;
  closure: number;
  grasped: boolean;
  featureDist: number;
  /** robot pressing on the furniture at the last contact check (N) */
  pressN: number;
  /** two-handed skills: the left hand's target and pad point */
  left: { target: Vec3; pad: Vec3 } | null;
  /** watering skills */
  water: WaterState | null;
  /** the tap lever's angle (rad; + raises its tip) */
  lever: number | null;
  driver: Driver;
  /** the program line being executed (1-based), while the program drives */
  line: number | null;
  /** what is happening, for the HUD */
  status: string;
  verdict: Verdict | null;
}

/** Reachable box for the operator's pad target in front of the robot (m). */
export const WORKSPACE = { x: [0.0, 0.8], y: [-0.7, 0.3], z: [0.3, 1.8] } as const;
/** an operator pressing harder than this on the furniture is a collision too (they press slowly,
 * so the measured depth rule rarely fires) */
export const PRESS_LIMIT_N = 30;
/** Cartesian speeds of program moves (m/s) and their minimum durations (s); the measured
 * programs' joint-space moves (g1lib.segment_time) take about as long */
const SPEED = { normal: 0.35, slow: 0.15, tmin: 0.4, tminSlow: 0.6, rot: 2.0 };
const ROT_LIMIT_DEG = 30;
/** the left hand's move tolerance (m): it presses on things (a lever's slope pushes it back) */
const LEFT_TOL = 0.03;
const SETTLE_S = 0.6;

// ------------------------------------------------------------------ small 3D math

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));
const v3 = (a: Arr, i: number): Vec3 => [a[3 * i] ?? 0, a[3 * i + 1] ?? 0, a[3 * i + 2] ?? 0];
const q4 = (a: Arr, i: number): Quat => [
  a[4 * i] ?? 1,
  a[4 * i + 1] ?? 0,
  a[4 * i + 2] ?? 0,
  a[4 * i + 3] ?? 0,
];
const m3 = (a: Arr, i: number): Mat => [
  [a[9 * i] ?? 0, a[9 * i + 1] ?? 0, a[9 * i + 2] ?? 0],
  [a[9 * i + 3] ?? 0, a[9 * i + 4] ?? 0, a[9 * i + 5] ?? 0],
  [a[9 * i + 6] ?? 0, a[9 * i + 7] ?? 0, a[9 * i + 8] ?? 0],
];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.max(1e-12, norm(a)));
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const mul = (R: Mat, v: Vec3): Vec3 => [dot(R[0], v), dot(R[1], v), dot(R[2], v)];
const mulT = (R: Mat, v: Vec3): Vec3 => [
  R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2],
  R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2],
  R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2],
];
/** A B = rows of A times B (each row: B^T times the row) */
const matMul = (A: Mat, B: Mat): Mat => [mulT(B, A[0]), mulT(B, A[1]), mulT(B, A[2])];
const transpose = (A: Mat): Mat => [
  [A[0][0], A[1][0], A[2][0]],
  [A[0][1], A[1][1], A[2][1]],
  [A[0][2], A[1][2], A[2][2]],
];
/** rotation with columns a, b (made orthogonal to a), a x b (g1lib.frame) */
function frame(a0: Vec3, b0: Vec3): Mat {
  const a = unit(a0);
  const b = unit(sub(b0, scale(a, dot(a, b0))));
  const c = cross(a, b);
  return [
    [a[0], b[0], c[0]],
    [a[1], b[1], c[1]],
    [a[2], b[2], c[2]],
  ];
}
function axisRot(axis0: Vec3, deg: number): Mat {
  const [x, y, z] = unit(axis0);
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const C = 1 - c;
  return [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
}
export function quatMat([w, x, y, z]: Quat): Mat {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}
export function matQuat(R: Mat): Quat {
  const tr = R[0][0] + R[1][1] + R[2][2];
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [s / 4, (R[2][1] - R[1][2]) / s, (R[0][2] - R[2][0]) / s, (R[1][0] - R[0][1]) / s];
  } else if (R[0][0] > R[1][1] && R[0][0] > R[2][2]) {
    const s = Math.sqrt(1 + R[0][0] - R[1][1] - R[2][2]) * 2;
    q = [(R[2][1] - R[1][2]) / s, s / 4, (R[0][1] + R[1][0]) / s, (R[0][2] + R[2][0]) / s];
  } else if (R[1][1] > R[2][2]) {
    const s = Math.sqrt(1 + R[1][1] - R[0][0] - R[2][2]) * 2;
    q = [(R[0][2] - R[2][0]) / s, (R[0][1] + R[1][0]) / s, s / 4, (R[1][2] + R[2][1]) / s];
  } else {
    const s = Math.sqrt(1 + R[2][2] - R[0][0] - R[1][1]) * 2;
    q = [(R[1][0] - R[0][1]) / s, (R[0][2] + R[2][0]) / s, (R[1][2] + R[2][1]) / s, s / 4];
  }
  const n = Math.hypot(...q);
  return q.map((v) => v / n) as Quat;
}
function slerp(a: Quat, b0: Quat, t: number): Quat {
  let b = b0;
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) {
    b = b.map((v) => -v) as Quat;
    d = -d;
  }
  if (d > 0.9995) {
    const q = a.map((v, i) => v + t * ((b[i] ?? 0) - v)) as Quat;
    const n = Math.hypot(...q);
    return q.map((v) => v / n) as Quat;
  }
  const th = Math.acos(d);
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return a.map((v, i) => wa * v + wb * (b[i] ?? 0)) as Quat;
}
const quatAngleDeg = (a: Quat, b: Quat) =>
  (2 *
    Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) *
    180) /
  Math.PI;
const quatMul = (a: Quat, b: Quat): Quat => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const smooth = (s: number) => s * s * (3 - 2 * s);

class Unreachable extends Error {}

interface HandJoint {
  act: number;
  qadr: number;
  dadr: number;
  open: number;
  closed: number;
}

/** Gaussian from the seeded RNG (Box-Muller). */
function gauss(rng: Rng, sigma: number): number {
  const u = Math.max(1e-12, rng.next());
  return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
}

export class LiveSim {
  readonly model: Model;
  readonly data: Data;
  driver: Driver = "program";
  /** the person drove the hand at some point of this attempt */
  teleop = false;
  verdict: Verdict | null = null;
  /** the operator's attempt at 10 Hz, from take-over to the verdict (a demonstration) */
  trajectory: TrajectorySample[] = [];
  pressN = 0;
  status = "";
  private padTarget: Vec3 = [0.3, -0.25, 0.95];
  private quatTarget: Quat;
  private leftTarget: Vec3 = [0.1, 0.2, 0.6];
  private leftQuat: Quat = [1, 0, 0, 0];
  /** where the left hand rests (its pad at the start posture) */
  private leftRest: Vec3 = [0.1, 0.2, 0.6];
  private readonly water: Water | null;
  /** the task as the program believes it (the seen points with head-camera noise) */
  private task: Value = {};
  private closure = 0;
  private wantClosure = 0;
  /** "close" grasps when near the feature, "open" releases (g1lib.Rollout.play events) */
  private event: "close" | "open" | null = null;
  private grasped = false;
  private collided = false;
  private collidedWhy = "";
  private stepCount = 0;
  private startStep = 0;
  private z0 = 0;
  private program: Generator<void, void> | null = null;
  private run: Run = { line: 0, vars: {} };
  private readonly prog;
  private held: Vec3 | null = null;
  private watch: Watch | null = null;
  /** the operator's pinch when they took over: until their input changes it, the hand keeps the
   * closure it had (taking over must not drop what the program holds) */
  private pinchLatch: { input: number | null; closure: number } | null = null;
  private settleUntil: number | null = null;
  private endOutcome: Verdict["outcome"] | null = null;
  private endWhy = "";
  private readonly rng: Rng;
  private readonly ids: {
    wrist: number;
    item: number;
    itemQ: number;
    itemV: number;
    pad: number;
    graspEq: number;
    furniture: number;
    home: number;
    hand: Set<number>;
    /** the left hand's bodies (two-handed skills) */
    leftHand: Set<number>;
    robot: Set<number>;
    mocapR: number;
    mocapL: number;
    leftWrist: number;
    leftPad: number;
    leverQ: number;
  };
  private readonly hand: HandJoint[] = [];
  private readonly joints: { name: string; qadr: number }[] = [];
  private forceBuf: { GetView(): Arr; delete(): void } | null = null;

  constructor(
    private readonly mj: MJ,
    xml: string,
    meshes: Record<string, Uint8Array>,
    readonly meta: SceneMeta,
    /** the skill program's source (src/data/g1/skills.json, the measured file) */
    source: string,
    seed: number,
  ) {
    const vfs = new mj.MjVFS();
    for (const [name, buf] of Object.entries(meshes)) vfs.addBuffer(name, buf);
    this.model = mj.MjModel.from_xml_string(xml, vfs);
    vfs.delete();
    this.data = new mj.MjData(this.model);
    this.prog = parseProgram(source);
    this.rng = new Rng(seed);
    this.quatTarget = [...meta.pinch_quat];
    const m = this.model;
    const idOf = (acc: { id: number; delete(): void }) => {
      const id = acc.id;
      acc.delete();
      return id;
    };
    const hand = new Set<number>();
    const leftHand = new Set<number>();
    const robot = new Set<number>();
    for (let b = 1; b < m.nbody; b++) {
      const acc = m.body(b);
      const n = acc.name;
      acc.delete();
      if (["item", meta.furniture_body, "hand_target", "left_target", "tap_lever"].includes(n))
        continue;
      robot.add(b);
      if (n.includes("hand") || n.includes("wrist")) hand.add(b);
      if (n.startsWith("left_hand") || n.startsWith("left_wrist")) leftHand.add(b);
    }
    const qadr = m.jnt_qposadr as Arr;
    const dadr = m.jnt_dofadr as Arr;
    const itemJoint = idOf(m.jnt("item_free"));
    const mocap = m.body_mocapid as Arr;
    const lever = meta.water?.lever_joint ? idOf(m.jnt(meta.water.lever_joint)) : -1;
    const two = meta.two_arm === true;
    this.ids = {
      wrist: idOf(m.body("right_wrist_yaw_link")),
      item: idOf(m.body("item")),
      itemQ: qadr[itemJoint] ?? 0,
      itemV: dadr[itemJoint] ?? 0,
      pad: idOf(m.site("right_pad")),
      graspEq: idOf(m.eq("grasp")),
      furniture: idOf(m.body(meta.furniture_body)),
      home: idOf(m.key("home")),
      hand,
      leftHand,
      robot,
      mocapR: mocap[idOf(m.body("hand_target"))] ?? 0,
      mocapL: two ? (mocap[idOf(m.body("left_target"))] ?? 1) : -1,
      leftWrist: two ? idOf(m.body("left_wrist_yaw_link")) : -1,
      leftPad: two ? idOf(m.site("left_pad")) : -1,
      leverQ: lever >= 0 ? (qadr[lever] ?? -1) : -1,
    };
    this.water = meta.water ? new Water(meta.water) : null;
    const trn = m.actuator_trnid as Arr;
    for (let a = 0; a < m.nu; a++) {
      const j = trn[2 * a] ?? 0;
      const acc = m.jnt(j);
      const k = acc.name.replace("right_hand_", "").replace("_joint", "");
      acc.delete();
      this.hand.push({
        act: a,
        qadr: qadr[j] ?? 0,
        dadr: dadr[j] ?? 0,
        open: meta.hand_open[k] ?? 0,
        closed: meta.hand_closed[k] ?? 0,
      });
    }
    for (const name of meta.dynamic_joints) {
      const acc = m.jnt(name);
      this.joints.push({ name, qadr: qadr[acc.id] ?? 0 });
      acc.delete();
    }
    this.reset();
  }

  // ---------------------------------------------------------------- start

  /** Back to the measured start: home pose with the item on the furniture, or (skills that start
   * holding the item) the hand at the carry pose with the item in the pinch, welded. The setup
   * motion is simulated before the attempt starts and does not count. Then the program runs. */
  reset(): void {
    const { mj, model: m, data: d, meta } = this;
    mj.mj_resetDataKeyframe(m, d, this.ids.home);
    (d.eq_active as Arr)[this.ids.graspEq] = 0;
    mj.mj_forward(m, d);
    this.grasped = false;
    this.collided = false;
    this.closure = 0;
    this.wantClosure = 0;
    this.event = null;
    this.held = null;
    // the measured start posture (the IK pose the rollouts start from), the weld target on the
    // wrist where that posture puts it
    const qpos = d.qpos as Arr;
    const qadr = m.jnt_qposadr as Arr;
    for (const [name, q] of Object.entries(meta.start_q)) {
      const acc = m.jnt(name);
      qpos[qadr[acc.id] ?? 0] = q;
      acc.delete();
    }
    mj.mj_forward(m, d);
    this.padTarget = this.padWorld();
    this.quatTarget = q4(d.xquat as Arr, this.ids.wrist);
    if (this.ids.leftPad >= 0) {
      this.leftRest = v3(d.site_xpos as Arr, this.ids.leftPad);
      this.leftTarget = [...this.leftRest];
      this.leftQuat = q4(d.xquat as Arr, this.ids.leftWrist);
    }
    if (this.water) {
      this.water.reset();
      this.setCanMass();
    }
    const hs = meta.hand_start;
    if (hs) {
      // the item in the closed pinch, where it sits relative to the pad in the measured start
      for (const h of this.hand) qpos[h.qadr] = h.closed;
      this.closure = 1;
      this.wantClosure = 1;
      this.setItem(add(this.padTarget, sub(hs.itemPos, hs.pad)), [1, 0, 0, 0]);
      mj.mj_forward(m, d);
      this.weld();
    }
    this.settle(this.padTarget, this.quatTarget, 0.3);
    this.collided = false;
    this.collidedWhy = "";
    this.z0 = this.itemPos()[2];
    this.startStep = this.stepCount;
    this.verdict = null;
    this.endOutcome = null;
    this.settleUntil = null;
    this.teleop = false;
    this.trajectory = [];
    this.startProgram();
  }

  private setItem(p: Vec3, q: Quat): void {
    const qpos = this.data.qpos as Arr;
    const qvel = this.data.qvel as Arr;
    const a = this.ids.itemQ;
    [...p, ...q].forEach((v, k) => {
      qpos[a + k] = v;
    });
    for (let k = 0; k < 6; k++) qvel[this.ids.itemV + k] = 0;
  }

  /** Hold the hand at a pose for `s` seconds (setup, not part of the attempt). */
  private settle(pad: Vec3, quat: Quat, s: number): void {
    this.padTarget = [...pad];
    this.quatTarget = [...quat];
    const n = Math.round(s / this.meta.timestep);
    for (let i = 0; i < n; i++) this.physicsStep(false);
  }

  private startProgram(): void {
    this.driver = "program";
    this.run = { line: 0, vars: {} };
    // what the program believes: the points the head camera sees get its noise (policy.perceive)
    const task = JSON.parse(JSON.stringify(this.meta.task)) as Record<string, Value>;
    for (const k of this.meta.seen ?? []) {
      const p = task[k] as Vec3;
      const A = this.meta.api;
      task[k] = [
        p[0] + gauss(this.rng, A.sigma),
        p[1] + gauss(this.rng, A.sigma),
        p[2] + gauss(this.rng, A.sigma_z),
      ];
    }
    this.task = task;
    this.program = execute(this.prog, this.api(), this.run);
    this.status = "the program drives";
  }

  // ---------------------------------------------------------------- the program's robot API

  private api(): Record<string, Value> {
    const meta = this.meta;
    const A = meta.api;
    const task = this.task;
    const vec = (v: Value | undefined, what: string): Vec3 => {
      if (!Array.isArray(v) || v.length !== 3 || v.some((x) => typeof x !== "number"))
        throw new ProgramError(`${what} must be [x, y, z]`, this.run.line);
      return v as Vec3;
    };
    const mat = (v: Value | undefined): Mat | null => {
      if (v == null) return null;
      if (!Array.isArray(v) || v.length !== 3)
        throw new ProgramError("R must be a 3x3 rotation", this.run.line);
      return v as unknown as Mat;
    };
    const pinchRot = (dir: [number, number], tiltDeg: number): Mat => {
      const inward = unit([dir[0], dir[1], 0]);
      const tangent = cross([0, 0, 1], inward);
      const T = axisRot(tangent, tiltDeg);
      const world = frame(mul(T, inward), mul(T, tangent));
      const wrist = frame(meta.pad_normal, [0, 0, 1]);
      return matMul(world, transpose(wrist));
    };
    const self = this;
    const look: ApiFn = (_a, kw) => {
      const p = self.itemPos();
      const near = self.featureDistance() < A.wrist_range_m;
      const wrist = kw.wrist === true || _a[0] === true;
      const n: Vec3 =
        wrist && near
          ? [
              gauss(self.rng, A.wrist_sigma),
              gauss(self.rng, A.wrist_sigma),
              gauss(self.rng, A.wrist_sigma) * 0.6,
            ]
          : [gauss(self.rng, A.sigma), gauss(self.rng, A.sigma), gauss(self.rng, A.sigma_z)];
      const out: Record<string, Value> = {
        xyz: add(p, n),
        kind: meta.item,
        camera: wrist && near ? "wrist" : "head",
      };
      if (meta.feature.kind === "segment") {
        const sd = (wrist && near ? A.wrist_yaw_sigma_deg : A.yaw_sigma_deg) ?? 0;
        out.yaw_deg = self.itemYawDeg() + gauss(self.rng, sd);
      }
      return out;
    };
    const topPinch: ApiFn = (a, kw) => {
      const dir = (((kw.dir_deg ?? a[0] ?? 0) as number) * Math.PI) / 180;
      return pinchRot(
        [Math.cos(dir), Math.sin(dir)],
        (kw.tilt_deg ?? a[1] ?? 0) as number,
      ) as unknown as Value;
    };
    const rimGrip: ApiFn = ([b0]) => {
      const b = vec(b0, "the bowl position");
      const u = unit([A.shoulder_xy[0] - b[0], A.shoulder_xy[1] - b[1], 0]);
      const pad: Vec3 = [
        b[0] + A.rim_r * u[0],
        b[1] + A.rim_r * u[1],
        b[2] + A.rim_dz + A.rim_pad_dz,
      ];
      return [pad, pinchRot([-u[0], -u[1]], A.grip_d_tilt) as unknown as Value];
    };
    const topGrip: ApiFn = ([it]) => {
      const b = vec((it as Record<string, Value>)?.xyz, "the item position");
      const f = meta.feature;
      if (meta.item === "knife") {
        // across the handle, the closing direction nearest to forward (policy.top_grip)
        const yaw = ((it as Record<string, Value>).yaw_deg as number) ?? 0;
        let dd = ((((yaw - 90 + 180) % 360) + 360) % 360) - 180;
        if (Math.abs(dd) > 90) dd = ((((dd + 360) % 360) + 360) % 360) - 180;
        const a = (dd * Math.PI) / 180;
        return [
          [b[0], b[1], b[2] + f.dz],
          pinchRot([Math.cos(a), Math.sin(a)], 0) as unknown as Value,
        ];
      }
      const dx = f.kind === "point" ? (f.dx ?? 0) : 0;
      return [[b[0] + dx, b[1], b[2] + f.dz], pinchRot([1, 0], 0) as unknown as Value];
    };
    const edgeGrip: ApiFn = ([it]) => {
      // the board's near-edge strip, thumb under, fingers on top (policy.edge_grip)
      const b = vec((it as Record<string, Value>)?.xyz, "the board position");
      const f = meta.feature;
      const yaw = (((it as Record<string, Value>).yaw_deg as number) ?? 0) * (Math.PI / 180);
      const gx = f.kind === "point" || f.kind === "segment" ? (f.dx ?? 0) : 0;
      const off: Vec3 = [gx * Math.cos(yaw), gx * Math.sin(yaw), f.dz];
      return [
        add(b, off),
        pinchRot([Math.cos(yaw), Math.sin(yaw)], A.edge_tilt ?? -90) as unknown as Value,
      ];
    };
    const move: ApiFn = function* (a, kw) {
      const goal = vec(a[0], "move target");
      const R = mat(kw.R ?? a[1] ?? null);
      const via = Math.max(1, Math.round((kw.via ?? a[2] ?? 1) as number));
      const slow = (kw.slow ?? a[3] ?? false) === true;
      yield* self.moveTo(goal, R ? matQuat(R) : null, via, slow, self.held ? 0.03 : A.ik_tol);
      return null;
    };
    const carryTo: ApiFn = function* (a, kw) {
      const goal = vec(a[0], "carry target");
      self.held ??= sub(self.padTarget, self.itemPos());
      const via = Math.max(1, Math.round((kw.via ?? a[1] ?? 1) as number));
      const slow = (kw.slow ?? a[2] ?? false) === true;
      yield* self.moveTo(add(goal, self.held), null, via, slow, 0.03);
      return null;
    };
    const closeHand: ApiFn = function* () {
      yield* self.closeTo(1, 0.5, "close");
      if (self.grasped) self.held = sub(self.padTarget, self.itemPos());
      return null;
    };
    const openHand: ApiFn = function* () {
      yield* self.closeTo(0, 0.4, "open");
      self.held = null;
      return null;
    };
    const hold: ApiFn = function* (a, kw) {
      const s = (kw.seconds ?? a[0] ?? 0.5) as number;
      yield* self.wait(s);
      return null;
    };
    const leftMove: ApiFn = function* (a, kw) {
      if (self.ids.leftPad < 0) throw new ProgramError("this skill is one-handed", self.run.line);
      const goal = vec(a[0], "left_move target");
      const via = Math.max(1, Math.round((kw.via ?? a[1] ?? 1) as number));
      const slow = (kw.slow ?? a[2] ?? false) === true;
      yield* self.moveTo(goal, null, via, slow, LEFT_TOL, "left");
      return null;
    };
    const leftRest: ApiFn = function* () {
      if (self.ids.leftPad < 0) throw new ProgramError("this skill is one-handed", self.run.line);
      // the measured program lowers the arm in joint space; here the hand goes back to its rest
      yield* self.moveTo(self.leftRest, null, 1, false, 0.03, "left");
      return null;
    };
    return {
      task,
      look,
      top_pinch: topPinch,
      rim_grip: rimGrip,
      top_grip: topGrip,
      edge_grip: edgeGrip,
      move,
      carry_to: carryTo,
      close_hand: closeHand,
      open_hand: openHand,
      hold,
      holding: () => self.grasped,
      pad: () => self.padWorld(),
      left_move: leftMove,
      left_rest: leftRest,
      left_pad: () => (self.ids.leftPad >= 0 ? self.leftPadWorld() : null),
      water: () => self.water?.state.can ?? 0,
      spout: () => {
        const R = m3(self.data.xmat as Arr, self.ids.item);
        return self.water ? self.water.spoutTip(self.itemPos(), R) : self.itemPos();
      },
      offset: ([p], kw) => {
        const q = vec(p, "offset point");
        return [
          q[0] + ((kw.dx as number) ?? 0),
          q[1] + ((kw.dy as number) ?? 0),
          q[2] + ((kw.dz as number) ?? 0),
        ];
      },
    };
  }

  /** Straight-line move of the pad (and slerp of the wrist), split into `via` segments; each
   * segment must end within `tol` of its target (else Unreachable, as the measured IK check). */
  private *moveTo(
    goal: Vec3,
    quat: Quat | null,
    via: number,
    slow: boolean,
    tol: number,
    arm: "right" | "left" = "right",
  ): Generator<void> {
    const left = arm === "left";
    const p0: Vec3 = left ? [...this.leftTarget] : [...this.padTarget];
    const q0: Quat = left ? [...this.leftQuat] : [...this.quatTarget];
    const q1 = quat ?? q0;
    const dt = this.meta.timestep;
    for (let k = 1; k <= via; k++) {
      const a: Vec3 = add(p0, scale(sub(goal, p0), (k - 1) / via));
      const b: Vec3 = add(p0, scale(sub(goal, p0), k / via));
      const qa = slerp(q0, q1, (k - 1) / via);
      const qb = slerp(q0, q1, k / via);
      const dist = norm(sub(b, a));
      const ang = (quatAngleDeg(qa, qb) * Math.PI) / 180;
      const T = Math.max(
        slow ? SPEED.tminSlow : SPEED.tmin,
        (dist / (slow ? SPEED.slow : SPEED.normal)) * 1.5,
        (ang / SPEED.rot) * 1.5,
      );
      const n = Math.max(1, Math.round(T / dt));
      for (let i = 1; i <= n; i++) {
        const s = smooth(i / n);
        if (left) {
          this.leftTarget = add(a, scale(sub(b, a), s));
          this.leftQuat = slerp(qa, qb, s);
        } else {
          this.padTarget = add(a, scale(sub(b, a), s));
          this.quatTarget = slerp(qa, qb, s);
        }
        yield;
      }
      const at = () => (left ? this.leftPadWorld() : this.padWorld());
      // let the arm arrive, then check it got there
      for (let i = 0; i < Math.round(0.25 / dt); i++) {
        if (norm(sub(at(), b)) < tol * 0.5) break;
        yield;
      }
      const err = norm(sub(at(), b));
      const rot = quatAngleDeg(
        q4(this.data.xquat as Arr, left ? this.ids.leftWrist : this.ids.wrist),
        qb,
      );
      // a left hand stopped by what it presses on (the lever at its stop, its slope) has arrived:
      // the measurement checks the IK solution, which contact cannot make unreachable
      if ((err > tol || rot > ROT_LIMIT_DEG) && !(left && this.leftPressing()))
        throw new Unreachable(
          `line ${this.run.line}: unreachable: ${left ? "left hand" : "pad"} ${(err * 100).toFixed(1)} cm from its target, wrist ${rot.toFixed(0)} degrees off`,
        );
    }
  }

  private *closeTo(c1: number, s: number, event: "close" | "open"): Generator<void> {
    const c0 = this.closure;
    const n = Math.max(1, Math.round(s / this.meta.timestep));
    this.event = event;
    for (let i = 1; i <= n; i++) {
      this.wantClosure = c0 + (c1 - c0) * smooth(i / n);
      this.closure = this.wantClosure;
      yield;
    }
    this.event = null;
  }

  private *wait(s: number): Generator<void> {
    const n = Math.max(1, Math.round(s / this.meta.timestep));
    for (let i = 0; i < n; i++) yield;
  }

  // ---------------------------------------------------------------- driving

  /** The operator takes the hand: the program stops where it is. */
  takeOver(): void {
    if (this.verdict || this.driver === "operator") return;
    this.driver = "operator";
    this.teleop = true;
    this.program = null;
    this.pinchLatch = { input: null, closure: this.closure };
    this.event = null;
    this.watch = new Watch(this.meta.judge, this.meta.item, this.z0, this.grasped);
    this.trajectory = [];
    this.startStep = this.stepCount;
    this.status = "you drive";
  }

  /** The operator gives the hand back: the program runs again from its first line; it is
   * re-entrant, so it skips what is already done. */
  giveBack(): void {
    if (this.verdict || this.driver === "program") return;
    this.watch = null;
    this.held = this.grasped ? sub(this.padTarget, this.itemPos()) : null;
    this.startProgram();
  }

  /** Advance `seconds` of physics: the program or the operator's command drives. Returns the
   * verdict when the attempt ends. */
  advance(cmd: Command, seconds: number): Verdict | null {
    const n = Math.max(1, Math.round(seconds / this.meta.timestep));
    for (let s = 0; s < n && !this.verdict; s++) {
      if (this.settleUntil !== null) {
        if (this.stepCount >= this.settleUntil) this.finish();
      } else if (this.driver === "program" && this.program) {
        try {
          if (this.program.next().done) this.endProgram(null);
        } catch (e) {
          if (e instanceof Unreachable) this.endProgram(e.message);
          else if (e instanceof ProgramError) this.endProgram(`program error: ${e.message}`);
          else throw e;
        }
      } else if (this.driver === "operator") this.operate(cmd);
      this.physicsStep(this.driver === "operator");
      if (this.driver === "operator" && this.watch && this.stepCount % 10 === 0) {
        const v = this.watch.update({
          ...this.itemSample(),
          collided: this.collided,
          collidedWhy: this.collidedWhy,
        });
        this.status = this.watch.status;
        if (v) {
          this.verdict = v;
          this.record();
        } else if ((this.stepCount - this.startStep) % 50 === 0) this.record();
      }
    }
    return this.verdict;
  }

  private operate(cmd: Command): void {
    const dt = this.meta.timestep;
    const arm = cmd.right;
    const t = this.padTarget;
    for (let k = 0 as 0 | 1 | 2; k < 3; k = (k + 1) as 0 | 1 | 2) {
      if (arm.target) t[k] += Math.max(-0.6 * dt, Math.min(0.6 * dt, arm.target[k] - t[k]));
      else if (arm.vel) t[k] += arm.vel[k] * dt;
    }
    this.padTarget = [clamp(t[0], WORKSPACE.x), clamp(t[1], WORKSPACE.y), clamp(t[2], WORKSPACE.z)];
    const la = cmd.left;
    if (la && this.ids.leftPad >= 0) {
      const l = this.leftTarget;
      for (let k = 0 as 0 | 1 | 2; k < 3; k = (k + 1) as 0 | 1 | 2) {
        if (la.target) l[k] += Math.max(-0.6 * dt, Math.min(0.6 * dt, la.target[k] - l[k]));
        else if (la.vel) l[k] += la.vel[k] * dt;
      }
      // the left hand's workspace: the right one's, mirrored
      this.leftTarget = [
        clamp(l[0], WORKSPACE.x),
        clamp(l[1], [-WORKSPACE.y[1], -WORKSPACE.y[0]]),
        clamp(l[2], WORKSPACE.z),
      ];
    }
    if (cmd.tilt) this.tiltHand(cmd.tilt * dt);
    const pinch = Math.max(0, Math.min(1, arm.pinch));
    const latch = this.pinchLatch;
    if (latch) {
      latch.input ??= pinch;
      if (Math.abs(pinch - latch.input) > 0.15) this.pinchLatch = null;
    }
    this.wantClosure = this.pinchLatch ? this.pinchLatch.closure : pinch;
    // closure moves toward the wanted pinch over about half a second
    this.closure += Math.max(-2 * dt, Math.min(2 * dt, this.wantClosure - this.closure));
  }

  /** Tip the right hand forward by `rad` (pouring): about the horizontal axis across its closing
   * direction (the pinch tilt of the measured top_pinch), keeping the pad in place. */
  private tiltHand(rad: number): void {
    const R = quatMat(this.quatTarget);
    const n = mul(R, this.meta.pad_normal);
    const inward: Vec3 = [n[0], n[1], 0];
    if (norm(inward) < 1e-6) return;
    const axis = cross([0, 0, 1], unit(inward));
    const Rn = matMul(axisRot(axis, (rad * 180) / Math.PI), R);
    // the closing axis may point at most 75 degrees below (or above) level
    const down = Math.asin(Math.max(-1, Math.min(1, -mul(Rn, this.meta.pad_normal)[2])));
    if (Math.abs(down) > (75 * Math.PI) / 180) return;
    this.quatTarget = matQuat(Rn);
  }

  /** The program ended (or stopped at an unreachable move): settle, then judge. */
  private endProgram(unreachable: string | null): void {
    this.program = null;
    this.endOutcome = unreachable ? "unreachable" : null;
    this.endWhy = unreachable ?? "";
    this.status = unreachable ? "out of reach: the program stops" : "the program is done";
    this.settleUntil = this.stepCount + Math.round(SETTLE_S / this.meta.timestep);
  }

  private finish(): void {
    const t = (this.stepCount - this.startStep) * this.meta.timestep;
    const s = this.itemSample();
    let outcome = this.endOutcome;
    let why = this.endWhy;
    if (!outcome && this.collided) {
      outcome = "collision";
      why = this.collidedWhy;
    }
    if (!outcome) {
      const ok = judge(this.meta.judge, s, this.z0);
      outcome = ok ? "ok" : "miss";
      const w = s.water;
      why = ok
        ? "done"
        : this.meta.judge.kind === "filled"
          ? !s.grasped
            ? "the watering can was let go"
            : w?.tapOn
              ? "the tap is still running"
              : `only ${(w?.can ?? 0).toFixed(2)} l in the can`
          : this.meta.judge.kind === "watered"
            ? !s.grasped
              ? "the watering can was let go"
              : `${(w?.poured ?? 0).toFixed(2)} l into the pot, ${(w?.spilled ?? 0).toFixed(2)} l spilled`
            : this.meta.judge.kind === "lifted"
              ? s.grasped
                ? `the ${this.meta.item} is held but not where it should be`
                : `no grasp: the ${this.meta.item} was not picked up`
              : `the ${this.meta.item} is not resting where it belongs`;
    }
    this.verdict = { outcome, t, why };
    this.settleUntil = null;
  }

  // ---------------------------------------------------------------- physics

  private physicsStep(operator: boolean): void {
    const { mj, model: m, data: d, meta } = this;
    this.placeMocap();
    const qpos = d.qpos as Arr;
    const qvel = d.qvel as Arr;
    const bias = d.qfrc_bias as Arr;
    const ctrl = d.ctrl as Arr;
    for (const h of this.hand) {
      const q = h.open + this.closure * (h.closed - h.open);
      ctrl[h.act] =
        meta.hand_kp * (q - (qpos[h.qadr] ?? 0)) -
        meta.hand_kd * (qvel[h.dadr] ?? 0) +
        (bias[h.dadr] ?? 0);
    }
    mj.mj_step(m, d);
    this.stepCount++;
    if (this.stepCount % 10 === 0) {
      this.graspRule(operator);
      if (!this.collided) this.checkCollision(operator);
      if (this.water) {
        const before = this.water.state.can;
        this.water.update(
          this.itemPos(),
          m3(d.xmat as Arr, this.ids.item),
          this.lever(),
          10 * meta.timestep,
        );
        if (this.water.state.can !== before) this.setCanMass();
      }
    }
  }

  /** the can's mass with its water; inertia scaled with it (g1lib.Water._mass) */
  private setCanMass(): void {
    if (!this.water) return;
    const m = this.model;
    const mass = m.body_mass as Arr;
    const inertia = m.body_inertia as Arr;
    const i = this.ids.item;
    const old = mass[i] ?? 1;
    const now = this.water.mass();
    mass[i] = now;
    for (let k = 0; k < 3; k++) inertia[3 * i + k] = ((inertia[3 * i + k] ?? 0) * now) / old;
  }

  private lever(): number | null {
    return this.ids.leverQ >= 0 ? ((this.data.qpos as Arr)[this.ids.leverQ] ?? 0) : null;
  }

  /** wrist = pad target - R * pad_in_wrist, for each simulated arm's weld target */
  private placeMocap(): void {
    const mp = this.data.mocap_pos as Arr;
    const mq = this.data.mocap_quat as Arr;
    const put = (id: number, pad: Vec3, quat: Quat, inWrist: Vec3) => {
      const p = mul(quatMat(quat), inWrist);
      for (let r = 0; r < 3; r++) mp[3 * id + r] = (pad[r] ?? 0) - (p[r] ?? 0);
      quat.forEach((v, k) => {
        mq[4 * id + k] = v;
      });
    };
    put(this.ids.mocapR, this.padTarget, this.quatTarget, this.meta.pad_in_wrist);
    if (this.ids.mocapL >= 0 && this.meta.left_pad_in_wrist)
      put(this.ids.mocapL, this.leftTarget, this.leftQuat, this.meta.left_pad_in_wrist);
  }

  private graspRule(operator: boolean): void {
    const { meta } = this;
    const closing = operator
      ? this.wantClosure >= this.closure - 1e-6 && this.wantClosure > 0.5
      : this.event === "close";
    const opening = operator
      ? this.wantClosure < this.closure - 1e-6 || this.wantClosure < 0.5
      : this.event === "open";
    if (!this.grasped && closing && this.closure > meta.grasp_on_closure) {
      if (this.featureDistance() < meta.grasp_capture_m && this.aligned()) this.weld();
    } else if (this.grasped && opening && this.closure < meta.grasp_off_closure) {
      (this.data.eq_active as Arr)[this.ids.graspEq] = 0;
      this.grasped = false;
    }
  }

  /** Weld the item to the wrist at their current relative pose (g1lib.Rollout.weld). */
  private weld(): void {
    const d = this.data;
    const { wrist: w, item: i, graspEq } = this.ids;
    const relP = mulT(m3(d.xmat as Arr, w), sub(v3(d.xpos as Arr, i), v3(d.xpos as Arr, w)));
    const qw = q4(d.xquat as Arr, w);
    const relQ = quatMul([qw[0], -qw[1], -qw[2], -qw[3]], q4(d.xquat as Arr, i));
    const e = this.model.eq_data as Arr;
    const o = 11 * graspEq;
    [0, 0, 0, ...relP, ...relQ, 1].forEach((v, k) => {
      e[o + k] = v;
    });
    (d.eq_active as Arr)[graspEq] = 1;
    this.grasped = true;
  }

  /** The measured collision rule (g1lib furniture_contact and held_item_contact); an operator also
   * may not press harder than PRESS_LIMIT_N. */
  /** The left hand touches something that is not the robot (the tap lever, the counter). */
  private leftPressing(): boolean {
    const { model: m, data: d } = this;
    const gb = m.geom_bodyid as Arr;
    const contacts = d.contact;
    for (let c = 0; c < contacts.size(); c++) {
      const k = contacts.get(c);
      if (!k) continue;
      const b1 = gb[k.geom1] ?? -1;
      const b2 = gb[k.geom2] ?? -1;
      if (
        (this.ids.leftHand.has(b1) && !this.ids.robot.has(b2)) ||
        (this.ids.leftHand.has(b2) && !this.ids.robot.has(b1))
      )
        return true;
    }
    return false;
  }

  private checkCollision(operator: boolean): void {
    const { mj, model: m, data: d, meta } = this;
    if (d.ncon === 0) {
      this.pressN = 0;
      return;
    }
    const contacts = d.contact;
    const gb = m.geom_bodyid as Arr;
    this.forceBuf ??= new mj.DoubleBuffer(6) as unknown as { GetView(): Arr; delete(): void };
    let press = 0;
    let why = "";
    for (let c = 0; c < contacts.size(); c++) {
      const k = contacts.get(c);
      if (!k) continue;
      const b1 = gb[k.geom1] ?? -1;
      const b2 = gb[k.geom2] ?? -1;
      const furn = b1 === this.ids.furniture ? 1 : b2 === this.ids.furniture ? 2 : 0;
      if (furn) {
        const other = furn === 1 ? b2 : b1;
        const depth = -k.dist;
        if (this.ids.robot.has(other)) {
          const lim = this.ids.hand.has(other)
            ? meta.contact_depth_m.hand
            : meta.contact_depth_m.furniture;
          if (depth > lim && !why)
            why = `The ${this.ids.hand.has(other) ? "hand" : "arm"} pressed into the furniture`;
          mj.mj_contactForce(m, d, c, this.forceBuf);
          press += Math.abs(this.forceBuf.GetView()[0] ?? 0);
        } else if (
          other === this.ids.item &&
          this.grasped &&
          depth > meta.contact_depth_m.furniture &&
          !why
        )
          why = `The held ${meta.item} hit the furniture`;
      }
      k.delete();
    }
    contacts.delete();
    this.pressN = press;
    if (!why && operator && press > PRESS_LIMIT_N)
      why = `The hand pressed on the furniture with ${press.toFixed(0)} N`;
    if (why) {
      this.collided = true;
      this.collidedWhy = why;
    }
  }

  // ---------------------------------------------------------------- reading

  padWorld(): Vec3 {
    return v3(this.data.site_xpos as Arr, this.ids.pad);
  }

  leftPadWorld(): Vec3 {
    return v3(this.data.site_xpos as Arr, this.ids.leftPad);
  }

  itemPos(): Vec3 {
    return v3(this.data.xpos as Arr, this.ids.item);
  }

  private itemSample(): ItemSample {
    const R = m3(this.data.xmat as Arr, this.ids.item);
    return {
      t: this.stepCount * this.meta.timestep,
      pos: this.itemPos(),
      tiltDeg: (Math.acos(Math.max(-1, Math.min(1, R[2][2]))) * 180) / Math.PI,
      grasped: this.grasped,
      water: this.water
        ? {
            can: this.water.state.can,
            poured: this.water.state.poured,
            spilled: this.water.state.spilled,
            tapOn: this.water.state.flow > 0,
          }
        : undefined,
    };
  }

  /** Distance from the pad to the item's grasp feature (g1lib.item_feature_distance). */
  featureDistance(): number {
    const d = this.data;
    const i = this.ids.item;
    const loc = mulT(m3(d.xmat as Arr, i), sub(this.padWorld(), v3(d.xpos as Arr, i)));
    const f = this.meta.feature;
    if (f.kind === "rim") return Math.hypot(Math.hypot(loc[0], loc[1]) - f.r, loc[2] - f.dz);
    if (f.kind === "segment") {
      const rel = sub(loc, [f.dx, 0, f.dz]);
      const t = Math.max(-f.half, Math.min(f.half, dot(rel, f.axis)));
      return norm(sub(rel, scale(f.axis, t)));
    }
    return Math.hypot(loc[0] - (f.dx ?? 0), loc[1], loc[2] - f.dz);
  }

  /** The pinch closes across an elongated item (g1lib.grip_aligned); always for the others. */
  private aligned(): boolean {
    const f = this.meta.feature;
    if (f.kind !== "segment") return true;
    const d = this.data;
    const n = mul(m3(d.xmat as Arr, this.ids.wrist), this.meta.pad_normal);
    const c = mul(m3(d.xmat as Arr, this.ids.item), f.close);
    return Math.abs(dot(n, c)) >= Math.cos((f.align_deg * Math.PI) / 180);
  }

  /** Which way an elongated item points: its x axis about z (degrees). */
  private itemYawDeg(): number {
    const R = m3(this.data.xmat as Arr, this.ids.item);
    return (Math.atan2(R[1]?.[0] ?? 0, R[0]?.[0] ?? 1) * 180) / Math.PI;
  }

  private record(): void {
    const d = this.data;
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    this.trajectory.push({
      t: r((this.stepCount - this.startStep) * this.meta.timestep),
      target: this.padTarget.map(r) as Vec3,
      pad: this.padWorld().map(r) as Vec3,
      closure: r(this.closure),
      grasped: this.grasped,
      itemPos: this.itemPos().map(r) as Vec3,
      itemQuat: q4(d.xquat as Arr, this.ids.item).map(r) as Quat,
      ...(this.ids.leftPad >= 0 ? { left: this.leftTarget.map(r) as Vec3 } : {}),
      ...(this.water
        ? {
            water: [this.water.state.can, this.water.state.poured, this.water.state.spilled].map(
              r,
            ) as [number, number, number],
          }
        : {}),
    });
  }

  state(): LiveState {
    const qpos = this.data.qpos as Arr;
    const joints: Record<string, number> = {};
    for (const j of this.joints) joints[j.name] = qpos[j.qadr] ?? 0;
    return {
      t: (this.stepCount - this.startStep) * this.meta.timestep,
      joints,
      itemPos: this.itemPos(),
      itemQuat: q4(this.data.xquat as Arr, this.ids.item),
      target: [...this.padTarget],
      pad: this.padWorld(),
      closure: this.closure,
      grasped: this.grasped,
      featureDist: this.featureDistance(),
      pressN: this.pressN,
      left:
        this.ids.leftPad >= 0 ? { target: [...this.leftTarget], pad: this.leftPadWorld() } : null,
      water: this.water ? { ...this.water.state } : null,
      lever: this.lever(),
      driver: this.driver,
      line: this.driver === "program" && this.program ? this.run.line : null,
      status: this.status,
      verdict: this.verdict,
    };
  }

  dispose(): void {
    this.forceBuf?.delete();
    this.data.delete();
    this.model.delete();
  }
}
