// Vibration feedback while you drive the G1's hand, adaptive to the scene: you can feel the task
// without looking at the screen. Pure: `Haptics.update` turns the live physics state into vibration
// patterns (milliseconds on, off, on, ...) for navigator.vibrate; the caller sends them.
//
// - Getting close to the grip: ticks that speed up as the hand nears the item's grasp feature, a
//   fast buzz once it is within the grasp rule's capture radius ("close now").
// - Pressing on furniture: a buzz whose strength (the share of each 100 ms that vibrates; phones
//   cannot set amplitude from a browser) follows the contact force.
// - Water (watering tasks): a soft fast ripple while it runs where it should (into the can, into
//   the pot), firmer pulses while it spills.
// - Grasp caught: a crisp double tap. Let go: one short tap.
// - The attempt ends: three rising taps when done, one long buzz when not.
import type { Verdict } from "../../core/teleop";

export interface HapticInput {
  /** seconds (any clock) */
  now: number;
  grasped: boolean;
  /** pad to the item's grasp feature (m) */
  featureDist: number;
  /** robot pressing on the furniture (N) */
  pressN: number;
  /** grasp capture radius of the scene (m) */
  captureM: number;
  verdict: Verdict | null;
  /** watering tasks: water runs into the can or the pot / is being spilled */
  water?: { running: boolean; spilling: boolean };
}

export const PATTERN = {
  grasp: [25, 45, 25],
  release: [15],
  done: [40, 60, 50, 60, 90],
  fail: [320],
} as const;

/** contact force that starts to buzz, and the force of a full buzz (N) */
export const PRESS = { from: 4, full: 30 };
/** distance from which the approach ticks start (m) */
export const NEAR_M = 0.1;
/** water pulses: [on ms, period s] while it runs where it should / while it spills */
export const WATER = { running: [8, 0.18], spilling: [30, 0.15] } as const;

export class Haptics {
  private grasped: boolean | null = null;
  private ended = false;
  private nextTick = 0;

  /** Feed one state; returns a pattern to play now, or null. */
  update(s: HapticInput): number[] | null {
    if (s.verdict) {
      if (this.ended) return null;
      this.ended = true;
      return [...(s.verdict.outcome === "ok" ? PATTERN.done : PATTERN.fail)];
    }
    this.ended = false;
    const was = this.grasped;
    this.grasped = s.grasped;
    if (was !== null && was !== s.grasped) {
      this.nextTick = s.now + 0.15;
      return [...(s.grasped ? PATTERN.grasp : PATTERN.release)];
    }
    if (s.now < this.nextTick) return null;
    if (s.pressN > PRESS.from) {
      const u = Math.min(1, (s.pressN - PRESS.from) / (PRESS.full - PRESS.from));
      this.nextTick = s.now + 0.1;
      return [Math.round(15 + 70 * u)];
    }
    const w = s.water;
    if (w?.spilling || w?.running) {
      const [on, period] = w.spilling ? WATER.spilling : WATER.running;
      this.nextTick = s.now + period;
      return [on];
    }
    if (!s.grasped && s.featureDist < NEAR_M) {
      if (s.featureDist < s.captureM) {
        this.nextTick = s.now + 0.09;
        return [30];
      }
      const u = (s.featureDist - s.captureM) / (NEAR_M - s.captureM);
      this.nextTick = s.now + 0.12 + 0.55 * u;
      return [10];
    }
    return null;
  }

  reset(): void {
    this.grasped = null;
    this.ended = false;
    this.nextTick = 0;
  }
}
