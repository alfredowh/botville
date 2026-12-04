// Teleop physics: the exported G1 scene (public/teleop/scene, from measure/g1/export_teleop.py) in
// MuJoCo WebAssembly, driven by an operator command. No DOM: runs in a Web Worker in the browser and
// in Node for tests.
//
// Rules copied from measure/g1 (g1lib.Player), so teleop and measured outcomes mean the same thing:
// hand joints PD-tracked (kp 3, kd 0.05) plus bias compensation toward open + closure x (closed -
// open); the grasp-assist weld switches on while closing past 0.6 x pad closure with the pad within
// 2.5 cm of the grasp feature, and off when opening below 0.5. Pressing on the furniture harder than PRESS_LIMIT_N
// is a teleop-only collision rule (an operator presses slowly; the measured depth rule rarely fires).
import type loadMujoco from "@mujoco/mujoco";
import { Monitor, type Sample, type TaskSpec, type Verdict } from "../../core/teleop";

type MJ = Awaited<ReturnType<typeof loadMujoco>>;
type Model = InstanceType<MJ["MjModel"]>;
type Data = InstanceType<MJ["MjData"]>;
/** MuJoCo arrays are typed as `any` by the bindings; read them as numbers through this view. */
type Arr = { [i: number]: number; length: number };
export type Vec3 = [number, number, number];
type Quat = [number, number, number, number];

/** A furniture box of the scene, world frame (for drawing it). */
export interface SceneBox {
  pos: Vec3;
  quat: Quat;
  size: Vec3;
  rgba: [number, number, number, number];
}

/** Description of an exported teleop scene (public/teleop/scene/<task>.json). */
export interface Meta {
  task: string;
  label: string;
  timestep: number;
  item: "bowl" | "can";
  item_pos: Vec3;
  /** pad position an attempt starts from: in front of the furniture, above its surface */
  ready: Vec3;
  surface_z: number;
  lift_m: number;
  out_before_x: number | null;
  /** the grasp feature: the bowl's rim circle, or a point (the can's grip height) */
  feature: { kind: "rim"; r: number; dz: number } | { kind: "point"; dz: number };
  furniture_body: string;
  boxes: SceneBox[];
  /** the measured situation the teleop rate is compared with */
  measured: { skill: string } & Record<string, number | string>;
  pad_in_wrist: Vec3;
  pinch_quat: Quat;
  grasp_capture_m: number;
  pad_closure: number;
  hand_open: Record<string, number>;
  hand_closed: Record<string, number>;
  dynamic_joints: string[];
  pose: Record<string, number>;
  stand_z: number;
  hand_kp: number;
  hand_kd: number;
  grasp_on_closure: number;
  grasp_off_closure: number;
  contact_depth_m: { furniture: number; hand: number };
}

/** What the operator asks for (robot frame: x forward, y left, z up, metres). */
export interface Command {
  /** hand velocity (m/s), from keys or a gamepad */
  vel?: Vec3;
  /** absolute pad target, from hand tracking */
  target?: Vec3;
  /** wanted hand closure 0..1 */
  pinch: number;
}

/** One sample of an attempt's trajectory (10 Hz), for the JSON export: a teleop demonstration. */
export interface TrajectorySample {
  /** seconds since the attempt started */
  t: number;
  target: Vec3;
  pad: Vec3;
  closure: number;
  grasped: boolean;
  itemPos: Vec3;
  itemQuat: Quat;
}

export interface TeleopState {
  t: number;
  /** hinge angles by joint name (the simulated joints) */
  joints: Record<string, number>;
  /** item base position and quaternion (w x y z), MuJoCo frame */
  itemPos: Vec3;
  itemQuat: Quat;
  target: Vec3;
  pad: Vec3;
  closure: number;
  grasped: boolean;
  featureDist: number;
  pressN: number;
  status: string;
  verdict: Verdict | null;
}

/** Reachable box for the pad in front of the robot (m); every target is clamped to it. */
export const WORKSPACE = { x: [0.08, 0.62], y: [-0.5, 0.1], z: [0.5, 1.25] } as const;
export const PRESS_LIMIT_N = 30;

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));
const v3 = (a: Arr, i: number): Vec3 => [a[3 * i] ?? 0, a[3 * i + 1] ?? 0, a[3 * i + 2] ?? 0];
const q4 = (a: Arr, i: number): Quat => [
  a[4 * i] ?? 1,
  a[4 * i + 1] ?? 0,
  a[4 * i + 2] ?? 0,
  a[4 * i + 3] ?? 0,
];
/** rows of a 3x3 matrix stored row-major at offset 9 i */
const m3 = (a: Arr, i: number): [Vec3, Vec3, Vec3] => [
  [a[9 * i] ?? 0, a[9 * i + 1] ?? 0, a[9 * i + 2] ?? 0],
  [a[9 * i + 3] ?? 0, a[9 * i + 4] ?? 0, a[9 * i + 5] ?? 0],
  [a[9 * i + 6] ?? 0, a[9 * i + 7] ?? 0, a[9 * i + 8] ?? 0],
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mulT = (R: [Vec3, Vec3, Vec3], v: Vec3): Vec3 => [
  R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2],
  R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2],
  R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2],
];
const quatMat = ([w, x, y, z]: Quat): [Vec3, Vec3, Vec3] => [
  [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
];
const quatMul = (a: Quat, b: Quat): Quat => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];

interface HandJoint {
  act: number;
  qadr: number;
  dadr: number;
  open: number;
  closed: number;
}

export class TeleopSim {
  readonly model: Model;
  readonly data: Data;
  monitor: Monitor;
  /** total normal force of the robot on the furniture at the last check (N) */
  pressN = 0;
  private padTarget: Vec3 = [0.3, -0.25, 0.95];
  private closure = 0;
  private grasped = false;
  private started = false;
  private resetting = false;
  private startStep = 0;
  /** the current attempt's trajectory at 10 Hz, from the operator's first input */
  trajectory: TrajectorySample[] = [];
  private furnitureHit = false;
  private stepCount = 0;
  private readonly wristR: [Vec3, Vec3, Vec3];
  private readonly ids: {
    wrist: number;
    item: number;
    pad: number;
    graspEq: number;
    furniture: number;
    home: number;
    hand: Set<number>;
    robot: Set<number>;
  };
  private readonly hand: HandJoint[] = [];
  private readonly joints: { name: string; qadr: number }[] = [];
  private forceBuf: { GetView(): Arr; delete(): void } | null = null;

  constructor(
    private readonly mj: MJ,
    xml: string,
    meshes: Record<string, Uint8Array>,
    readonly meta: Meta,
    task: TaskSpec,
  ) {
    const vfs = new mj.MjVFS();
    for (const [name, buf] of Object.entries(meshes)) vfs.addBuffer(name, buf);
    this.model = mj.MjModel.from_xml_string(xml, vfs);
    vfs.delete();
    this.data = new mj.MjData(this.model);
    const m = this.model;
    // accessors are Embind handles: read the id, then free the handle
    const idOf = (acc: { id: number; delete(): void }) => {
      const id = acc.id;
      acc.delete();
      return id;
    };
    const hand = new Set<number>();
    const robot = new Set<number>();
    for (let b = 1; b < m.nbody; b++) {
      const acc = m.body(b);
      const n = acc.name;
      acc.delete();
      if (n === "item" || n === meta.furniture_body || n === "hand_target") continue;
      robot.add(b);
      if (n.includes("hand") || n.includes("wrist")) hand.add(b);
    }
    this.ids = {
      wrist: idOf(m.body("right_wrist_yaw_link")),
      item: idOf(m.body("item")),
      pad: idOf(m.site("right_pad")),
      graspEq: idOf(m.eq("grasp")),
      furniture: idOf(m.body(meta.furniture_body)),
      home: idOf(m.key("home")),
      hand,
      robot,
    };
    const trn = m.actuator_trnid as Arr;
    const qadr = m.jnt_qposadr as Arr;
    const dadr = m.jnt_dofadr as Arr;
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
    this.wristR = quatMat(meta.pinch_quat);
    this.monitor = new Monitor(task);
    this.reset();
  }

  /** Back to the start: home pose, the item where it was, the hand moved to the task's ready
   * point (like the measured programs' ready pose), and a fresh attempt. The move to the ready
   * point is simulated before the attempt starts and does not count. */
  reset(): void {
    const { mj, model: m, data: d } = this;
    mj.mj_resetDataKeyframe(m, d, this.ids.home);
    (d.eq_active as Arr)[this.ids.graspEq] = 0;
    mj.mj_forward(m, d);
    this.grasped = false;
    this.closure = 0;
    this.started = false;
    this.padTarget = this.padWorld();
    this.monitor = new Monitor(this.monitor.task);
    this.resetting = true;
    this.advance({ target: this.meta.ready, pinch: 0 }, 1.5);
    this.advance({ pinch: 0 }, 0.3); // settle
    this.resetting = false;
    this.started = false;
    this.furnitureHit = false;
    this.pressN = 0;
    this.trajectory = [];
    this.monitor = new Monitor(this.monitor.task);
  }

  private padWorld(): Vec3 {
    return v3(this.data.site_xpos as Arr, this.ids.pad);
  }

  /** Distance from the pad to the item's grasp feature, in the item frame
   * (g1lib.item_feature_distance): the bowl's rim circle, or the can's grip point. */
  featureDistance(): number {
    const d = this.data;
    const i = this.ids.item;
    const loc = mulT(m3(d.xmat as Arr, i), sub(this.padWorld(), v3(d.xpos as Arr, i)));
    const f = this.meta.feature;
    if (f.kind === "rim") return Math.hypot(Math.hypot(loc[0], loc[1]) - f.r, loc[2] - f.dz);
    return Math.hypot(loc[0], loc[1], loc[2] - f.dz);
  }

  /** Advance `seconds` of physics under the command; returns a verdict when the attempt ends. */
  advance(cmd: Command, seconds: number): Verdict | null {
    const { mj, model: m, data: d, meta } = this;
    const dt = meta.timestep;
    const n = Math.max(1, Math.round(seconds / dt));
    if (
      !this.resetting &&
      !this.started &&
      (cmd.target || cmd.vel?.some((v) => v !== 0) || cmd.pinch > 0)
    ) {
      this.started = true;
      this.startStep = this.stepCount;
      this.record();
    }
    let verdict: Verdict | null = null;
    const want = Math.max(0, Math.min(1, cmd.pinch));
    for (let s = 0; s < n; s++) {
      // pad target: velocity integrates, an absolute target is followed at up to 0.6 m/s
      const t = this.padTarget;
      for (let k = 0 as 0 | 1 | 2; k < 3; k = (k + 1) as 0 | 1 | 2) {
        if (cmd.target) t[k] += Math.max(-0.6 * dt, Math.min(0.6 * dt, cmd.target[k] - t[k]));
        else if (cmd.vel) t[k] += cmd.vel[k] * dt;
      }
      this.padTarget = [
        clamp(t[0], WORKSPACE.x),
        clamp(t[1], WORKSPACE.y),
        clamp(t[2], WORKSPACE.z),
      ];
      this.placeMocap();
      // closure moves toward the wanted pinch over about half a second
      this.closure += Math.max(-2 * dt, Math.min(2 * dt, want - this.closure));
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
        this.graspRule(want);
        this.furnitureHit ||= this.furnitureContact();
        if (this.started && !verdict) verdict = this.monitor.update(this.sample());
      }
      if (this.started && !this.monitor.verdict && (this.stepCount - this.startStep) % 50 === 0)
        this.record();
    }
    return verdict;
  }

  /** wrist = pad target - R * pad_in_wrist, R = the palm-down pinch orientation */
  private placeMocap(): void {
    const R = this.wristR;
    const p = this.meta.pad_in_wrist;
    const mp = this.data.mocap_pos as Arr;
    const mq = this.data.mocap_quat as Arr;
    for (let r = 0 as 0 | 1 | 2; r < 3; r = (r + 1) as 0 | 1 | 2)
      mp[r] = this.padTarget[r] - (R[r][0] * p[0] + R[r][1] * p[1] + R[r][2] * p[2]);
    this.meta.pinch_quat.forEach((v, k) => {
      mq[k] = v;
    });
  }

  private graspRule(want: number): void {
    const { meta } = this;
    const closing = want > this.closure - 1e-6;
    if (!this.grasped && closing && this.closure > meta.grasp_on_closure) {
      if (this.featureDistance() < meta.grasp_capture_m) this.weld();
    } else if (this.grasped && !closing && this.closure < meta.grasp_off_closure) {
      (this.data.eq_active as Arr)[this.ids.graspEq] = 0;
      this.grasped = false;
    }
  }

  /** Weld the item to the wrist at their current relative pose (g1lib.Player.weld). */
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

  /** The robot pressing into the furniture: deeper than the measured programs allow, or harder
   * than PRESS_LIMIT_N. */
  private furnitureContact(): boolean {
    const { mj, model: m, data: d, meta } = this;
    if (d.ncon === 0) {
      this.pressN = 0;
      return false;
    }
    const contacts = d.contact;
    const gb = m.geom_bodyid as Arr;
    this.forceBuf ??= new mj.DoubleBuffer(6) as unknown as { GetView(): Arr; delete(): void };
    let hit = false;
    let press = 0;
    for (let c = 0; c < contacts.size(); c++) {
      const k = contacts.get(c);
      if (!k) continue;
      const b1 = gb[k.geom1] ?? -1;
      const b2 = gb[k.geom2] ?? -1;
      const body = this.ids.robot.has(b1) ? b1 : this.ids.robot.has(b2) ? b2 : -1;
      const other = body === b1 ? b2 : b1;
      if (body >= 0 && other === this.ids.furniture) {
        const lim = this.ids.hand.has(body)
          ? meta.contact_depth_m.hand
          : meta.contact_depth_m.furniture;
        if (-k.dist > lim) hit = true;
        mj.mj_contactForce(m, d, c, this.forceBuf);
        press += Math.abs(this.forceBuf.GetView()[0] ?? 0);
      }
      k.delete();
    }
    contacts.delete();
    this.pressN = press;
    return hit || press > PRESS_LIMIT_N;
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
      itemPos: v3(d.xpos as Arr, this.ids.item).map(r) as Vec3,
      itemQuat: q4(d.xquat as Arr, this.ids.item).map(r) as Quat,
    });
  }

  private sample(): Sample {
    const d = this.data;
    const i = this.ids.item;
    const p = v3(d.xpos as Arr, i);
    return {
      t: this.stepCount * this.meta.timestep,
      itemX: p[0],
      itemZ: p[2],
      itemUp: m3(d.xmat as Arr, i)[2][2],
      grasped: this.grasped,
      closure: this.closure,
      featureDist: this.featureDistance(),
      furnitureHit: this.furnitureHit,
    };
  }

  state(): TeleopState {
    const d = this.data;
    const qpos = d.qpos as Arr;
    const joints: Record<string, number> = {};
    for (const j of this.joints) joints[j.name] = qpos[j.qadr] ?? 0;
    return {
      t: this.stepCount * this.meta.timestep,
      joints,
      itemPos: v3(d.xpos as Arr, this.ids.item),
      itemQuat: q4(d.xquat as Arr, this.ids.item),
      target: [...this.padTarget],
      pad: this.padWorld(),
      closure: this.closure,
      grasped: this.grasped,
      featureDist: this.featureDistance(),
      pressN: this.pressN,
      status: this.monitor.status,
      verdict: this.monitor.verdict,
    };
  }

  dispose(): void {
    this.forceBuf?.delete();
    this.data.delete();
    this.model.delete();
  }
}
