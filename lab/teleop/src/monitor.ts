// Success monitor for a teleop task: decides per attempt whether the task was done, and why not.
// Pure (no DOM, no physics): fed one sample every few physics steps, so it is unit-tested alone.

/** One observation of the task state. Heights in metres, world frame (z up). */
export interface Sample {
  t: number;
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
  id: "pickBowl",
  label: "Pick up the bowl",
  surfaceZ: 0.75,
  liftM: 0.05,
  holdS: 1,
  timeoutS: 90,
  closeAt: 0.54,
  captureM: 0.025,
};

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
      return end("knocked_over", "The bowl tipped over");
    if (s.furnitureHit) return end("collision", "The hand or arm pressed hard into the table");
    if (this.wasGrasped && !s.grasped && above > 0.02)
      return end("dropped", "The bowl was let go in the air");
    this.wasGrasped = s.grasped;

    if (s.grasped && above >= this.task.liftM) {
      this.liftedSince ??= s.t;
      if (s.t - this.liftedSince >= this.task.holdS)
        return end("done", `Lifted ${(above * 100).toFixed(0)} cm and held`);
      this.status = "holding it up…";
    } else {
      this.liftedSince = null;
      this.status = s.grasped
        ? "grasped: lift it 5 cm"
        : s.featureDist < 0.08
          ? `rim ${(s.featureDist * 100).toFixed(1)} cm away: close the hand within 2.5 cm`
          : "move the hand to the bowl rim";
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
