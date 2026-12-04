// Teleop success monitor: decides per attempt whether the operator did the task, and why not.
// Pure (no DOM, no physics): fed one sample every few physics steps by src/app/teleop/sim.ts.

/** One observation of the task state. Heights in metres, world frame (z up). */
export interface Sample {
  t: number;
  /** forward position of the item's base (robot frame) */
  itemX: number;
  /** height of the item's base above the floor */
  itemZ: number;
  /** z component of the item's up axis: 1 upright, 0 on its side */
  itemUp: number;
  /** the grasp-assist weld is on (the same rule as the measured programs) */
  grasped: boolean;
  /** hand closure 0 (open) .. 1 (closed) */
  closure: number;
  /** distance from the pinch pad to the item's grasp feature (the bowl rim) */
  featureDist: number;
  /** the hand or arm pressed into furniture deeper than the measured programs allow */
  furnitureHit: boolean;
}

export type Outcome = "done" | "dropped" | "knocked_over" | "collision" | "timed_out";

export interface Verdict {
  outcome: Outcome;
  /** seconds from the start of the attempt */
  t: number;
  why: string;
  /** closes of the hand that did not catch the rim, before the verdict */
  misses: number;
}

export interface TaskSpec {
  id: string;
  label: string;
  /** what is picked ("bowl", "can"), for the status lines */
  item: string;
  /** the item must also leave the furniture: its base forward of the robot below this (m) */
  outBeforeX?: number | null;
  /** surface the item starts on (m) */
  surfaceZ: number;
  /** lift above the surface that counts as done (m) */
  liftM: number;
  /** how long it must be held there (s) */
  holdS: number;
  timeoutS: number;
  /** pinch closure from which a close counts as a grasp attempt */
  closeAt: number;
  captureM: number;
}

export const PICK_BOWL: TaskSpec = {
  id: "table_bowl",
  label: "Pick up the bowl",
  item: "bowl",
  surfaceZ: 0.75,
  liftM: 0.05,
  holdS: 1,
  timeoutS: 90,
  closeAt: 0.54,
  captureM: 0.025,
};

/** A task from an exported teleop scene's description (public/teleop/scene/<task>.json). */
export function taskFromScene(m: {
  task: string;
  label: string;
  item: string;
  surface_z: number;
  lift_m: number;
  out_before_x: number | null;
  grasp_on_closure: number;
  grasp_capture_m: number;
}): TaskSpec {
  return {
    id: m.task,
    label: m.label,
    item: m.item,
    surfaceZ: m.surface_z,
    liftM: m.lift_m,
    outBeforeX: m.out_before_x,
    holdS: 1,
    timeoutS: 90,
    closeAt: m.grasp_on_closure,
    captureM: m.grasp_capture_m,
  };
}

/** Tracks one attempt; `update` returns a verdict once, then the attempt is over. */
export class Monitor {
  private t0: number | null = null;
  private liftedSince: number | null = null;
  private wasGrasped = false;
  private closing = false;
  misses = 0;
  verdict: Verdict | null = null;
  /** what the monitor sees right now, for the HUD */
  status = "waiting for you to start";

  constructor(readonly task: TaskSpec) {}

  /** The attempt starts at the first sample (the operator's first input). */
  update(s: Sample): Verdict | null {
    if (this.verdict) return null;
    if (this.t0 === null) this.t0 = s.t;
    const t = s.t - this.t0;
    const end = (outcome: Outcome, why: string): Verdict => {
      this.verdict = { outcome, t, why, misses: this.misses };
      this.status = why;
      return this.verdict;
    };
    const above = s.itemZ - this.task.surfaceZ;

    // a close that did not catch the rim counts as a miss (once per close)
    if (s.closure >= this.task.closeAt && !this.closing) {
      this.closing = true;
      if (!s.grasped && s.featureDist >= this.task.captureM) this.misses++;
    } else if (s.closure < this.task.closeAt * 0.5) this.closing = false;

    if (s.itemUp < Math.cos((45 * Math.PI) / 180) && !s.grasped)
      return end("knocked_over", `The ${this.task.item} tipped over`);
    if (s.furnitureHit) return end("collision", "The hand or arm hit the furniture hard");
    if (this.wasGrasped && !s.grasped && above > 0.02)
      return end("dropped", `The ${this.task.item} was let go in the air`);
    this.wasGrasped = s.grasped;

    const out = this.task.outBeforeX == null || s.itemX < this.task.outBeforeX;
    if (s.grasped && above >= this.task.liftM && out) {
      this.liftedSince ??= s.t;
      if (s.t - this.liftedSince >= this.task.holdS)
        return end(
          "done",
          this.task.outBeforeX == null
            ? `Lifted ${(above * 100).toFixed(0)} cm and held`
            : `Taken out and held`,
        );
      this.status = "holding it…";
    } else {
      this.liftedSince = null;
      const item = this.task.item;
      this.status = s.grasped
        ? this.task.outBeforeX == null
          ? `grasped: lift it ${(this.task.liftM * 100).toFixed(0)} cm`
          : `grasped: lift it and bring it out`
        : s.featureDist < 0.08
          ? `${item} ${(s.featureDist * 100).toFixed(1)} cm away: close the hand within ${(this.task.captureM * 100).toFixed(1)} cm`
          : `move the hand to the ${item}`;
    }
    if (t >= this.task.timeoutS) return end("timed_out", `No grasp within ${this.task.timeoutS} s`);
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

export interface TaskStats {
  task: string;
  attempts: number;
  done: number;
  rate: number;
  ci95: [number, number];
  meanDoneS: number | null;
  outcomes: Record<Outcome, number>;
  misses: number;
}

/** Session statistics per task, from the verdicts. */
export function stats(task: string, verdicts: Verdict[]): TaskStats {
  const outcomes: Record<Outcome, number> = {
    done: 0,
    dropped: 0,
    knocked_over: 0,
    collision: 0,
    timed_out: 0,
  };
  for (const v of verdicts) outcomes[v.outcome]++;
  const done = verdicts.filter((v) => v.outcome === "done");
  return {
    task,
    attempts: verdicts.length,
    done: done.length,
    rate: verdicts.length ? done.length / verdicts.length : 0,
    ci95: wilson(done.length, verdicts.length),
    meanDoneS: done.length ? done.reduce((s, v) => s + v.t, 0) / done.length : null,
    outcomes,
    misses: verdicts.reduce((s, v) => s + v.misses, 0),
  };
}
