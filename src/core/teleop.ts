// Judging live-physics attempts. Pure (no DOM, no physics): fed item and hand samples by the live
// physics (src/app/live/physics.ts).
//
// - `judge` is the measurement's own end-state rule (measure/g1/measure.py lifted / resting_on /
//   filled / watered),
//   exported with every live scene, so a live attempt is judged as a measured rollout is.
// - `Watch` decides when an attempt a person drives is over, and why: the judge holds for a
//   second (done), or the item was let go in the air, tipped over, the arm hit the furniture, or
//   time ran out.
import type { Outcome } from "./measured";

/** How the measurement judges an attempt's end state (exported per live scene). */
export type JudgeSpec =
  | {
      kind: "lifted";
      /** lift above the start height that counts (m) */
      dz: number;
      maxTiltDeg: number;
      /** instead of a lift: the item's base must be nearer than this (taken out of a fridge) */
      outBeforeX: number | null;
    }
  | {
      kind: "resting_on";
      /** surface height (m) */
      z: number;
      /** forward range on the surface (m) */
      xRange: [number, number];
      yHalf: number;
      /** sideways centre of the region (m; 0 when absent) */
      yCenter?: number;
      maxTiltDeg: number;
    }
  | {
      /** the watering can holds at least minL litres, held upright, the tap off again */
      kind: "filled";
      minL: number;
      maxTiltDeg: number;
    }
  | {
      /** at least minL litres went into the pot, at most maxSpillL elsewhere, can held upright */
      kind: "watered";
      minL: number;
      maxSpillL: number;
      maxTiltDeg: number;
    };

/** Water quantities of a watering attempt (litres). */
export interface WaterSample {
  can: number;
  poured: number;
  spilled: number;
  /** the tap is running */
  tapOn: boolean;
}

/** One observation of the item. Robot frame, metres. */
export interface ItemSample {
  t: number;
  pos: [number, number, number];
  tiltDeg: number;
  /** the grasp-assist weld is on (the same rule as the measured programs) */
  grasped: boolean;
  /** watering skills */
  water?: WaterSample;
}

/** The measurement's verdict on an end state (measure.lifted / resting_on / filled / watered);
 * `z0` is the item's start height. */
export function judge(spec: JudgeSpec, s: ItemSample, z0: number): boolean {
  const [x, y, z] = s.pos;
  if (spec.kind === "filled") {
    const w = s.water;
    return !!w && s.grasped && w.can >= spec.minL && !w.tapOn && s.tiltDeg < spec.maxTiltDeg;
  }
  if (spec.kind === "watered") {
    const w = s.water;
    return (
      !!w &&
      s.grasped &&
      w.poured >= spec.minL &&
      w.spilled <= spec.maxSpillL &&
      s.tiltDeg < spec.maxTiltDeg
    );
  }
  if (spec.kind === "lifted") {
    const moved = spec.outBeforeX != null ? x < spec.outBeforeX : z - z0 >= spec.dz;
    return s.grasped && moved && s.tiltDeg < spec.maxTiltDeg;
  }
  return (
    z >= spec.z - 0.01 &&
    z <= spec.z + 0.025 &&
    x >= spec.xRange[0] &&
    x <= spec.xRange[1] &&
    Math.abs(y - (spec.yCenter ?? 0)) <= spec.yHalf &&
    s.tiltDeg < spec.maxTiltDeg &&
    !s.grasped
  );
}

export interface Verdict {
  /** the measured outcome classes, so a live attempt feeds the house like a measured one */
  outcome: Outcome;
  /** seconds from the start of the attempt */
  t: number;
  why: string;
}

/** Watches an attempt a person drives; `update` returns the verdict once. */
export class Watch {
  private t0: number | null = null;
  private okSince: number | null = null;
  private wasGrasped: boolean;
  verdict: Verdict | null = null;
  /** what the watch sees right now, for the HUD */
  status = "";

  constructor(
    private readonly spec: JudgeSpec,
    private readonly item: string,
    /** the item's start height (m) */
    private readonly z0: number,
    /** the attempt started with the item in the hand */
    startGrasped: boolean,
    private readonly holdS = 1,
    private readonly timeoutS = 120,
  ) {
    this.wasGrasped = startGrasped;
  }

  update(s: ItemSample & { collided: boolean; collidedWhy?: string }): Verdict | null {
    if (this.verdict) return null;
    this.t0 ??= s.t;
    const t = s.t - this.t0;
    const end = (outcome: Outcome, why: string): Verdict => {
      this.verdict = { outcome, t, why };
      this.status = why;
      return this.verdict;
    };
    if (s.collided) return end("collision", s.collidedWhy ?? "The hand or arm hit the furniture");
    const sp = this.spec;
    if (sp.kind === "filled" || sp.kind === "watered") return this.water(sp, s, t, end);
    const surface = this.spec.kind === "resting_on" ? this.spec.z : this.z0;
    const above = s.pos[2] - surface;
    if (s.tiltDeg > 45 && !s.grasped) return end("miss", `The ${this.item} tipped over`);
    if (this.wasGrasped && !s.grasped && above > 0.03 && !judge(this.spec, s, this.z0))
      return end("miss", `The ${this.item} was let go in the air`);
    this.wasGrasped = s.grasped;
    if (judge(this.spec, s, this.z0)) {
      this.okSince ??= s.t;
      if (s.t - this.okSince >= this.holdS)
        return end(
          "ok",
          this.spec.kind === "lifted"
            ? `The ${this.item} is held and lifted`
            : `The ${this.item} stands in place`,
        );
      this.status = "holding it there…";
    } else {
      this.okSince = null;
      this.status =
        this.spec.kind === "lifted"
          ? s.grasped
            ? this.spec.outBeforeX != null
              ? `grasped: bring the ${this.item} out`
              : `grasped: lift it ${Math.round(this.spec.dz * 100)} cm`
            : `grasp the ${this.item}: close the hand on it`
          : s.grasped
            ? `set the ${this.item} down on the marked spot, then open the hand`
            : `the ${this.item} is not where it belongs`;
    }
    if (t >= this.timeoutS) return end("miss", `Not done within ${this.timeoutS} s`);
    return null;
  }

  /** Watering: the can must stay in the hand; done once the judge holds for a second. */
  private water(
    sp: Extract<JudgeSpec, { kind: "filled" | "watered" }>,
    s: ItemSample,
    t: number,
    end: (o: Outcome, why: string) => Verdict,
  ): Verdict | null {
    const w = s.water ?? { can: 0, poured: 0, spilled: 0, tapOn: false };
    if (!s.grasped) return end("miss", "The watering can was let go");
    if (sp.kind === "watered" && w.spilled > sp.maxSpillL)
      return end("miss", `${w.spilled.toFixed(2)} l spilled next to the pot`);
    if (judge(sp, s, this.z0)) {
      this.okSince ??= s.t;
      if (s.t - this.okSince >= this.holdS)
        return end(
          "ok",
          sp.kind === "filled"
            ? `The can holds ${w.can.toFixed(2)} l`
            : `${w.poured.toFixed(2)} l went into the pot`,
        );
      this.status = "holding it there…";
    } else {
      this.okSince = null;
      const l = (v: number) => `${v.toFixed(2)} l`;
      this.status =
        sp.kind === "filled"
          ? w.can < sp.minL
            ? w.tapOn
              ? `water running: ${l(w.can)} in the can, ${sp.minL} l wanted`
              : `push the tap lever with the left hand (${l(w.can)} in the can)`
            : w.tapOn
              ? "full: let go of the lever"
              : "hold the can upright"
          : w.poured < sp.minL
            ? `tip the can over the pot: ${l(w.poured)} of ${sp.minL} l in`
            : "enough: tip the can upright again";
    }
    if (t >= this.timeoutS) return end("miss", `Not done within ${this.timeoutS} s`);
    return null;
  }
}

/** Wilson score interval for k successes in n trials (95 %). */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

export interface Stats {
  attempts: number;
  ok: number;
  rate: number;
  ci95: [number, number];
  outcomes: Record<Outcome, number>;
}

/** Success statistics of a set of live verdicts. */
export function stats(verdicts: Verdict[]): Stats {
  const outcomes: Record<Outcome, number> = { ok: 0, miss: 0, collision: 0, unreachable: 0 };
  for (const v of verdicts) outcomes[v.outcome]++;
  const ok = outcomes.ok;
  return {
    attempts: verdicts.length,
    ok,
    rate: verdicts.length ? ok / verdicts.length : 0,
    ci95: wilson(ok, verdicts.length),
    outcomes,
  };
}
