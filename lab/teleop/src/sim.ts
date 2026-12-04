// The teleop physics: the exported G1 scene in MuJoCo (WebAssembly), driven by an operator input.
// No DOM: runs in a Web Worker in the browser and in Node for tests.
//
// Rules copied from measure/g1 (g1lib.Player), so teleop and measured outcomes mean the same:
// hand joints PD-tracked (kp 3, kd 0.05) plus bias compensation toward open + closure x (closed -
// open); the grasp-assist weld switches on while closing past 0.6 x pad closure with the pad within
// 2.5 cm of the rim, off when opening below 0.5; contacts deeper than 4 mm (hand 15 mm) with the
// furniture count as a collision.
import type loadMujoco from "@mujoco/mujoco";
import { Monitor, type Sample, type TaskSpec, type Verdict } from "./monitor";

type MJ = Awaited<ReturnType<typeof loadMujoco>>;
type Model = InstanceType<MJ["MjModel"]>;
type Data = InstanceType<MJ["MjData"]>;

export interface Meta {
  timestep: number;
  table_h: number;
  pad_in_wrist: number[];
  pinch_quat: number[];
  grasp_capture_m: number;
  bowl_rim: { r: number; dz: number };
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

/** Teleop-only rule (not in the measured programs, whose PD arm hits furniture fast): an operator
 * pressing the hand or arm onto the table with more than this normal force (N) is a collision. */
export const PRESS_LIMIT_N = 30;

/** What the operator asks for this frame (robot frame: x forward, y left, z up, metres). */
export interface Command {
  /** hand velocity (m/s), from keys or a gamepad */
  vel?: [number, number, number];
  /** absolute pad target, from hand tracking */
  target?: [number, number, number];
  /** wanted hand closure 0..1 */
  pinch: number;
}

export interface State {
  t: number;
  /** hinge angles by joint name (dynamic joints only) */
  joints: Record<string, number>;
  /** item base: x y z, quaternion w x y z (MuJoCo frame) */
  item: number[];
  /** pinch pad target and actual pad position */
  target: number[];
  pad: number[];
  closure: number;
  grasped: boolean;
  featureDist: number;
  status: string;
  verdict: Verdict | null;
}

/** Reachable box for the pad in front of the robot (m), clamps every target. */
export const WORKSPACE = { x: [0.12, 0.62], y: [-0.5, 0.1], z: [0.72, 1.25] } as const;

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));

export class TeleopSim {
  readonly model: Model;
  readonly data: Data;
  monitor: Monitor;
  private padTarget: [number, number, number] = [0.3, -0.25, 0.95];
  private closure = 0;
  private grasped = false;
  private stepCount = 0;
  private ids: {
    wrist: number;
    item: number;
    pad: number;
    graspEq: number;
    mocap: number;
    table: number;
    hand: Set<number>;
    robot: Set<number>;
  };
  private hand: { act: number; qadr: number; dadr: number; open: number; closed: number }[] = [];
  private joints: { name: string; qadr: number }[] = [];
  private wristQ: number[];
  private homeKey: number;
  private furnitureHit = false;
  /** total normal force of the robot on the table at the last check (N) */
  pressN = 0;

  constructor(
    private mj: MJ,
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
    const id = (acc: { id: number; delete(): void }) => {
      const i = acc.id;
      acc.delete();
      return i;
    };
    const bodyName = (b: number) => {
      const a = m.body(b);
      const n = a.name;
      a.delete();
      return n;
    };
    const hand = new Set<number>();
    const robot = new Set<number>();
    for (let b = 1; b < m.nbody; b++) {
      const n = bodyName(b);
      if (n === "item" || n === "table" || n === "hand_target") continue;
      robot.add(b);
      if (n.includes("hand") || n.includes("wrist")) hand.add(b);
    }
    this.ids = {
      wrist: id(m.body("right_wrist_yaw_link")),
      item: id(m.body("item")),
      pad: id(m.site("right_pad")),
      graspEq: id(m.eq("grasp")),
      mocap: 0,
      table: id(m.body("table")),
      hand,
      robot,
    };
    for (let a = 0; a < m.nu; a++) {
      const j = m.actuator_trnid[2 * a] as number;
      const ja = m.jnt(j);
      const jn = ja.name;
      ja.delete();
      const k = jn.replace("right_hand_", "").replace("_joint", "");
      this.hand.push({
        act: a,
        qadr: m.jnt_qposadr[j] as number,
        dadr: m.jnt_dofadr[j] as number,
        open: meta.hand_open[k] ?? 0,
        closed: meta.hand_closed[k] ?? 0,
      });
    }
    for (const name of meta.dynamic_joints) {
      const ja = m.jnt(name);
      this.joints.push({ name, qadr: m.jnt_qposadr[ja.id] as number });
      ja.delete();
    }
    this.homeKey = id(m.key("home"));
    this.wristQ = meta.pinch_quat;
    this.monitor = new Monitor(task);
    this.reset();
  }

  /** Back to the start: home pose, bowl on the table, a fresh attempt. */
  reset(): void {
    const { mj, model: m, data: d } = this;
    mj.mj_resetDataKeyframe(m, d, this.homeKey);
    d.eq_active[this.ids.graspEq] = 0;
    mj.mj_forward(m, d);
    this.grasped = false;
    this.closure = 0;
    this.furnitureHit = false;
    // start the pad where the wrist is, so the arm does not jump
    const p = this.padWorld();
    this.padTarget = [p[0], p[1], p[2]];
    this.monitor = new Monitor(this.monitor.task);
    this.started = false;
  }

  private started = false;

  private padWorld(): number[] {
    const sx = this.data.site_xpos;
    const i = this.ids.pad * 3;
    return [sx[i], sx[i + 1], sx[i + 2]];
  }

  /** Distance from the pad to the bowl's rim circle (item frame). */
  featureDistance(): number {
    const d = this.data;
    const p = this.padWorld();
    const i = this.ids.item;
    const x = d.xpos;
    const R = d.xmat;
    const rel = [p[0] - x[3 * i], p[1] - x[3 * i + 1], p[2] - x[3 * i + 2]];
    // loc = R^T rel (xmat is row-major 3x3)
    const loc = [0, 1, 2].map(
      (c) => R[9 * i + c] * rel[0] + R[9 * i + 3 + c] * rel[1] + R[9 * i + 6 + c] * rel[2],
    );
    const { r, dz } = this.meta.bowl_rim;
    return Math.hypot(Math.hypot(loc[0], loc[1]) - r, loc[2] - dz);
  }

  /** Advance `seconds` of physics under the command. Returns a verdict when the attempt ends. */
  advance(cmd: Command, seconds: number): Verdict | null {
    const { mj, model: m, data: d, meta } = this;
    const dt = meta.timestep;
    const n = Math.max(1, Math.round(seconds / dt));
    if (!this.started && (cmd.target || cmd.vel?.some((v) => v !== 0) || cmd.pinch > 0))
      this.started = true;
    let verdict: Verdict | null = null;
    for (let s = 0; s < n; s++) {
      // pad target: velocity integrates, an absolute target is followed at up to 0.6 m/s
      const tgt = this.padTarget;
      if (cmd.target) {
        for (let k = 0; k < 3; k++) {
          const e = (cmd.target[k] as number) - tgt[k];
          tgt[k] += Math.max(-0.6 * dt, Math.min(0.6 * dt, e));
        }
      } else if (cmd.vel) for (let k = 0; k < 3; k++) tgt[k] += (cmd.vel[k] as number) * dt;
      tgt[0] = clamp(tgt[0], WORKSPACE.x);
      tgt[1] = clamp(tgt[1], WORKSPACE.y);
      tgt[2] = clamp(tgt[2], WORKSPACE.z);
      this.placeMocap();
      // closure moves toward the wanted pinch over about half a second
      const want = Math.max(0, Math.min(1, cmd.pinch));
      this.closure += Math.max(-2 * dt, Math.min(2 * dt, want - this.closure));
      const qpos = d.qpos;
      const qvel = d.qvel;
      const bias = d.qfrc_bias;
      const ctrl = d.ctrl;
      for (const h of this.hand) {
        const q = h.open + this.closure * (h.closed - h.open);
        ctrl[h.act] =
          meta.hand_kp * (q - qpos[h.qadr]) - meta.hand_kd * qvel[h.dadr] + bias[h.dadr];
      }
      mj.mj_step(m, d);
      this.stepCount++;
      if (this.stepCount % 10 === 0) {
        this.graspRule(want);
        this.furnitureHit ||= this.furnitureContact();
        if (this.started && !verdict) verdict = this.monitor.update(this.sample());
      }
    }
    return verdict;
  }

  private placeMocap(): void {
    // wrist = pad target - R * pad_in_wrist, R = the palm-down pinch orientation
    const [w, x, y, z] = this.wristQ as [number, number, number, number];
    const R = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ];
    const p = this.meta.pad_in_wrist;
    const mp = this.data.mocap_pos;
    const mq = this.data.mocap_quat;
    for (let r = 0; r < 3; r++)
      mp[r] = this.padTarget[r] - (R[r][0] * p[0] + R[r][1] * p[1] + R[r][2] * p[2]);
    mq[0] = w;
    mq[1] = x;
    mq[2] = y;
    mq[3] = z;
  }

  private graspRule(want: number): void {
    const { model: m, data: d, meta } = this;
    const closing = want > this.closure - 1e-6;
    if (!this.grasped && closing && this.closure > meta.grasp_on_closure) {
      if (this.featureDistance() < meta.grasp_capture_m) this.weld();
    } else if (this.grasped && !closing && this.closure < meta.grasp_off_closure) {
      d.eq_active[this.ids.graspEq] = 0;
      this.grasped = false;
    }
    void m;
  }

  /** Weld the item to the wrist at their current relative pose (g1lib.Player.weld). */
  private weld(): void {
    const { mj, model: m, data: d } = this;
    const w = this.ids.wrist;
    const i = this.ids.item;
    const R = Array.from(d.xmat.slice(9 * w, 9 * w + 9)) as number[];
    const dp = [0, 1, 2].map((k) => d.xpos[3 * i + k] - d.xpos[3 * w + k]);
    const relP = [0, 1, 2].map((c) => R[c] * dp[0] + R[3 + c] * dp[1] + R[6 + c] * dp[2]);
    const qw = new Float64Array(4);
    const qb = new Float64Array(4);
    const relQ = new Float64Array(4);
    qw.set(d.xquat.slice(4 * w, 4 * w + 4));
    qb.set(d.xquat.slice(4 * i, 4 * i + 4));
    // relQ = conj(qw) * qb
    const [aw, ax, ay, az] = [qw[0], -qw[1], -qw[2], -qw[3]];
    const [bw, bx, by, bz] = qb;
    relQ[0] = aw * bw - ax * bx - ay * by - az * bz;
    relQ[1] = aw * bx + ax * bw + ay * bz - az * by;
    relQ[2] = aw * by - ax * bz + ay * bw + az * bx;
    relQ[3] = aw * bz + ax * by - ay * bx + az * bw;
    const e = m.eq_data;
    const o = 11 * this.ids.graspEq;
    e[o] = e[o + 1] = e[o + 2] = 0;
    for (let k = 0; k < 3; k++) e[o + 3 + k] = relP[k];
    for (let k = 0; k < 4; k++) e[o + 6 + k] = relQ[k];
    e[o + 10] = 1;
    d.eq_active[this.ids.graspEq] = 1;
    this.grasped = true;
    void mj;
  }

  /** The robot pressing into the table deeper than the measured programs allow. */
  private forceBuf: { GetView(): Float64Array; delete(): void } | null = null;

  private furnitureContact(): boolean {
    const { mj, model: m, data: d, meta } = this;
    if (d.ncon === 0) return false;
    const contacts = d.contact;
    let hit = false;
    let press = 0;
    this.forceBuf ??= new mj.DoubleBuffer(6);
    const gb = m.geom_bodyid;
    for (let c = 0; c < contacts.size() && !hit; c++) {
      const k = contacts.get(c);
      if (!k) continue;
      const b1 = gb[k.geom1] as number;
      const b2 = gb[k.geom2] as number;
      const robotBody = this.ids.robot.has(b1) ? b1 : this.ids.robot.has(b2) ? b2 : -1;
      const other = robotBody === b1 ? b2 : b1;
      if (robotBody >= 0 && other === this.ids.table) {
        const lim = this.ids.hand.has(robotBody) ? meta.contact_depth_m.hand : meta.contact_depth_m.furniture;
        if (-k.dist > lim) hit = true;
        mj.mj_contactForce(m, d, c, this.forceBuf);
        press += Math.abs(this.forceBuf.GetView()[0] as number);
      }
      k.delete();
    }
    contacts.delete();
    this.pressN = press;
    return hit || press > PRESS_LIMIT_N;
  }

  private sample(): Sample {
    const d = this.data;
    const i = this.ids.item;
    return {
      t: this.stepCount * this.meta.timestep,
      itemZ: d.xpos[3 * i + 2],
      itemUp: d.xmat[9 * i + 8],
      grasped: this.grasped,
      closure: this.closure,
      featureDist: this.featureDistance(),
      furnitureHit: this.furnitureHit,
    };
  }

  state(): State {
    const d = this.data;
    const i = this.ids.item;
    const joints: Record<string, number> = {};
    for (const j of this.joints) joints[j.name] = d.qpos[j.qadr];
    return {
      t: this.stepCount * this.meta.timestep,
      joints,
      item: [...d.xpos.slice(3 * i, 3 * i + 3), ...d.xquat.slice(4 * i, 4 * i + 4)],
      target: [...this.padTarget],
      pad: this.padWorld(),
      closure: this.closure,
      grasped: this.grasped,
      featureDist: this.featureDistance(),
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
