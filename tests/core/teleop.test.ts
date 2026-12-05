import { describe, expect, it } from "vitest";
import {
  type ItemSample,
  type JudgeSpec,
  judge,
  stats,
  Watch,
  wilson,
} from "../../src/core/teleop";

const LIFT: JudgeSpec = { kind: "lifted", dz: 0.05, maxTiltDeg: 25, outBeforeX: null };
const OUT: JudgeSpec = { kind: "lifted", dz: 0.05, maxTiltDeg: 25, outBeforeX: 0.2 };
const SHELF: JudgeSpec = {
  kind: "resting_on",
  z: 0.9,
  xRange: [0.22, 0.58],
  yHalf: 0.27,
  maxTiltDeg: 15,
};

const at = (x: number, z: number, grasped: boolean, tiltDeg = 0): ItemSample => ({
  t: 0,
  pos: [x, -0.15, z],
  tiltDeg,
  grasped,
});

describe("the measurement's end-state rules", () => {
  it("lifted: held, upright and 5 cm above where it started", () => {
    expect(judge(LIFT, at(0.45, 0.81, true), 0.75)).toBe(true);
    expect(judge(LIFT, at(0.45, 0.78, true), 0.75)).toBe(false);
    expect(judge(LIFT, at(0.45, 0.81, false), 0.75)).toBe(false);
    expect(judge(LIFT, at(0.45, 0.81, true, 40), 0.75)).toBe(false);
  });

  it("lifted out of a fridge: the item must come out past its face", () => {
    expect(judge(OUT, at(0.15, 1.06, true), 1.05)).toBe(true);
    expect(judge(OUT, at(0.3, 1.2, true), 1.05)).toBe(false);
  });

  it("resting on: on the surface, in the region, upright and let go", () => {
    expect(judge(SHELF, at(0.34, 0.905, false), 0.9)).toBe(true);
    expect(judge(SHELF, at(0.34, 0.905, true), 0.9)).toBe(false);
    expect(judge(SHELF, at(0.1, 0.905, false), 0.9)).toBe(false);
    expect(judge(SHELF, at(0.34, 0.95, false), 0.9)).toBe(false);
  });
});

/** Feed samples every 20 ms for `seconds` from `from`; returns the verdict. */
function feed(w: Watch, from: number, seconds: number, s: ItemSample, collided = false) {
  let v = null;
  for (let t = from; t < from + seconds && !v; t += 0.02) v = w.update({ ...s, t, collided });
  return v;
}

describe("watching an operator", () => {
  it("is done once the rule has held for a second", () => {
    const w = new Watch(LIFT, "bowl", 0.75, false);
    expect(feed(w, 0, 2, at(0.45, 0.75, false))).toBeNull();
    expect(w.status).toMatch(/grasp the bowl/);
    expect(feed(w, 2, 0.9, at(0.45, 0.81, true))).toBeNull();
    const v = feed(w, 2.9, 0.5, at(0.45, 0.81, true));
    expect(v?.outcome).toBe("ok");
    expect(v?.t).toBeGreaterThan(2.9);
  });

  it("a bowl let go above the surface is a miss with that cause", () => {
    const w = new Watch(SHELF, "bowl", 0.9, true);
    feed(w, 0, 0.5, at(0.3, 1.0, true));
    const v = feed(w, 0.5, 0.1, at(0.3, 1.0, false));
    expect(v?.outcome).toBe("miss");
    expect(v?.why).toMatch(/let go in the air/);
  });

  it("setting it down and letting go on the shelf is not a drop", () => {
    const w = new Watch(SHELF, "bowl", 0.9, true);
    feed(w, 0, 0.5, at(0.34, 0.905, true));
    const v = feed(w, 0.5, 2, at(0.34, 0.905, false));
    expect(v?.outcome).toBe("ok");
  });

  it("a collision ends it at once; a tipped item is a miss; time runs out", () => {
    expect(
      feed(new Watch(LIFT, "bowl", 0.75, false), 0, 1, at(0.45, 0.75, false), true)?.outcome,
    ).toBe("collision");
    expect(feed(new Watch(LIFT, "can", 0.75, false), 0, 1, at(0.45, 0.75, false, 80))?.why).toMatch(
      /tipped/,
    );
    const w = new Watch(LIFT, "bowl", 0.75, false, 1, 3);
    expect(feed(w, 0, 4, at(0.45, 0.75, false))?.why).toMatch(/within 3 s/);
  });
});

const FILLED: JudgeSpec = { kind: "filled", minL: 0.8, maxTiltDeg: 25 };
const WATERED: JudgeSpec = { kind: "watered", minL: 0.5, maxSpillL: 0.15, maxTiltDeg: 25 };
const wet = (can: number, poured: number, spilled: number, tapOn = false, grasped = true) => ({
  ...at(0.3, 0.95, grasped),
  water: { can, poured, spilled, tapOn },
});

describe("watering: the measurement's rules", () => {
  it("filled: enough water, held upright, and the tap off again", () => {
    expect(judge(FILLED, wet(1.1, 0, 0), 0)).toBe(true);
    expect(judge(FILLED, wet(0.6, 0, 0), 0)).toBe(false);
    expect(judge(FILLED, wet(1.1, 0, 0, true), 0)).toBe(false);
    expect(judge(FILLED, wet(1.1, 0, 0, false, false), 0)).toBe(false);
    expect(judge(FILLED, { ...wet(1.1, 0, 0), tiltDeg: 40 }, 0)).toBe(false);
  });

  it("watered: enough into the pot, little spilled, the can upright in the hand", () => {
    expect(judge(WATERED, wet(0.35, 0.6, 0.05), 0)).toBe(true);
    expect(judge(WATERED, wet(0.6, 0.4, 0), 0)).toBe(false);
    expect(judge(WATERED, wet(0.2, 0.6, 0.2), 0)).toBe(false);
  });

  it("an operator filling: the status follows the water, done when full and the tap is off", () => {
    const w = new Watch(FILLED, "watering can", 0.9, true);
    expect(feed(w, 0, 1, wet(0, 0, 0))).toBeNull();
    expect(w.status).toMatch(/push the tap lever/);
    expect(feed(w, 1, 1, wet(0.4, 0, 0, true))).toBeNull();
    expect(w.status).toMatch(/water running/);
    expect(feed(w, 2, 1, wet(1.0, 0, 0, true))).toBeNull();
    expect(w.status).toMatch(/let go of the lever/);
    expect(feed(w, 3, 1.5, wet(1.0, 0, 0))?.outcome).toBe("ok");
  });

  it("letting go of the can, or spilling too much, ends the attempt as a miss", () => {
    const w = new Watch(FILLED, "watering can", 0.9, true);
    expect(feed(w, 0, 0.5, wet(0.2, 0, 0, false, false))?.why).toMatch(/let go/);
    const p = new Watch(WATERED, "watering can", 0.9, true);
    expect(feed(p, 0, 0.5, wet(0.6, 0.1, 0.2))?.why).toMatch(/spilled/);
  });
});

describe("statistics", () => {
  it("Wilson interval and outcome counts", () => {
    const [lo, hi] = wilson(7, 20);
    expect(lo).toBeCloseTo(0.181, 2);
    expect(hi).toBeCloseTo(0.567, 2);
    const s = stats([
      { outcome: "ok", t: 3, why: "" },
      { outcome: "miss", t: 5, why: "" },
      { outcome: "ok", t: 4, why: "" },
    ]);
    expect(s.ok).toBe(2);
    expect(s.rate).toBeCloseTo(2 / 3);
    expect(s.outcomes.miss).toBe(1);
  });
});
