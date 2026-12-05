// Water in the live physics, as quantities (measure/g1 g1lib.Water, the same rules and assumed
// rates, exported with each watering scene): litres in the watering can, poured into the pot,
// spilled. Pure: fed the can's pose and the tap lever's angle; no fluid is simulated.
//
// - The tap runs while its lever is pushed down past `lever_open` (full flow at `lever_full`); the
//   stream falls straight down from the outlet into the can when the can's fill opening is below
//   it, within `opening_r` of its line, and the can is within 30 degrees of upright.
// - The can pours from its spout when tipped toward it past a start angle that grows as it
//   empties; the water falls straight down from the spout tip, into the pot when the tip is above
//   the soil within the pot's radius less 1.5 cm, else it is spilled.
import type { Vec3 } from "../teleop/command";

export interface WaterMeta {
  start_l: number;
  /** tap outlet (fill scenes), robot frame */
  outlet: Vec3 | null;
  /** the tap lever's pivot (fill scenes), for drawing */
  pivot: Vec3 | null;
  /** centre of the pot's rim (watering scenes) */
  pot: Vec3 | null;
  pot_r: number;
  soil_dz: number;
  lever_joint: string | null;
  lever_open: number;
  lever_full: number;
  flow_lps: number;
  can_mass: number;
  cap_l: number;
  /** fill opening and spout tip in the can's frame */
  opening: Vec3;
  opening_r: number;
  spout: Vec3;
  pour_full_deg: number;
  pour_k: number;
  pour_max: number;
}

/** Rotation as rows (R[i][j]: world axis i, can axis j). */
type Mat = [Vec3, Vec3, Vec3];

export interface WaterState {
  /** litres in the can */
  can: number;
  poured: number;
  spilled: number;
  /** tap flow right now (l/s) */
  flow: number;
  /** the tap's water goes into the can right now */
  into: boolean;
  /** pour rate from the spout right now (l/s), and whether it lands in the pot */
  pour: number;
  inPot: boolean;
}

const apply = (R: Mat, p: Vec3, v: Vec3): Vec3 => [
  p[0] + R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
  p[1] + R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
  p[2] + R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
];

export class Water {
  state: WaterState;

  constructor(readonly meta: WaterMeta) {
    this.state = this.fresh();
  }

  private fresh(): WaterState {
    return {
      can: this.meta.start_l,
      poured: 0,
      spilled: 0,
      flow: 0,
      into: false,
      pour: 0,
      inPot: false,
    };
  }

  reset(): void {
    this.state = this.fresh();
  }

  /** the can's mass with its water (kg) */
  mass(): number {
    return this.meta.can_mass + this.state.can;
  }

  tapFlow(lever: number | null): number {
    const w = this.meta;
    if (lever == null) return 0;
    const u = (w.lever_open - lever) / (w.lever_open - w.lever_full);
    return w.flow_lps * Math.min(1, Math.max(0, u));
  }

  /** the spout tip in the robot frame */
  spoutTip(itemPos: Vec3, R: Mat): Vec3 {
    return apply(R, itemPos, this.meta.spout);
  }

  /** Advance `dt` seconds with the can at (itemPos, R) and the lever at `lever` (rad). */
  update(itemPos: Vec3, R: Mat, lever: number | null, dt: number): void {
    const w = this.meta;
    const s = this.state;
    s.flow = this.tapFlow(lever);
    s.into = false;
    if (s.flow > 0 && w.outlet) {
      const o = apply(R, itemPos, w.opening);
      s.into =
        o[2] < w.outlet[2] &&
        R[2][2] > Math.cos(Math.PI / 6) &&
        Math.hypot(o[0] - w.outlet[0], o[1] - w.outlet[1]) < w.opening_r;
      if (s.into) s.can = Math.min(w.cap_l, s.can + s.flow * dt);
    }
    // how far the spout axis (the can's x) points below level
    const tipDown = (Math.asin(Math.max(-1, Math.min(1, -R[2][0]))) * 180) / Math.PI;
    const start = w.pour_full_deg * (1 - s.can / w.cap_l);
    s.pour = s.can > 0 && tipDown > start ? Math.min(w.pour_max, w.pour_k * (tipDown - start)) : 0;
    s.inPot = false;
    if (s.pour > 0) {
      const out = Math.min(s.can, s.pour * dt);
      s.can -= out;
      const tip = this.spoutTip(itemPos, R);
      s.inPot =
        !!w.pot &&
        tip[2] > w.pot[2] - w.soil_dz &&
        Math.hypot(tip[0] - w.pot[0], tip[1] - w.pot[1]) < w.pot_r - 0.015;
      if (s.inPot) s.poured += out;
      else s.spilled += out;
    }
  }
}
