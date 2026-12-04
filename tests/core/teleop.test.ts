import { describe, expect, it } from "vitest";
import { Monitor, PICK_BOWL, type Sample, stats, wilson } from "../../src/core/teleop";

const base: Sample = {
  t: 0,
  itemX: 0.45,
  itemZ: 0.75,
  itemUp: 1,
  grasped: false,
  closure: 0,
  featureDist: 0.2,
  furnitureHit: false,
};

/** Feed samples every 20 ms from `from` seconds with the given overrides; returns the verdict. */
function run(m: Monitor, from: number, seconds: number, s: Partial<Sample>) {
  let v = null;
  for (let t = from; t < from + seconds && !v; t += 0.02) v = m.update({ ...base, ...s, t });
  return v;
}

describe("teleop success monitor", () => {
  it("is done when the bowl is grasped, lifted 5 cm and held for a second", () => {
    const m = new Monitor(PICK_BOWL);
    expect(run(m, 0, 2, { featureDist: 0.01 })).toBeNull();
    expect(run(m, 2, 0.5, { featureDist: 0.01, closure: 1, grasped: true })).toBeNull();
    expect(run(m, 2.5, 0.9, { closure: 1, grasped: true, itemZ: 0.81 })).toBeNull();
    const v = run(m, 3.4, 0.5, { closure: 1, grasped: true, itemZ: 0.81 });
    expect(v?.outcome).toBe("done");
    expect(v?.misses).toBe(0);
  });

  it("counts a close away from the rim as a miss, once per close", () => {
    const m = new Monitor(PICK_BOWL);
    run(m, 0, 0.5, { closure: 1, featureDist: 0.06 });
    run(m, 0.5, 0.5, { closure: 0 });
    run(m, 1, 0.5, { closure: 1, featureDist: 0.06 });
    expect(m.misses).toBe(2);
    expect(m.verdict).toBeNull();
  });

  it("calls a drop, a tip-over, a collision and a timeout", () => {
    const drop = new Monitor(PICK_BOWL);
    run(drop, 0, 0.5, { grasped: true, closure: 1, itemZ: 0.8 });
    expect(run(drop, 0.5, 0.5, { itemZ: 0.8 })?.outcome).toBe("dropped");
    expect(run(new Monitor(PICK_BOWL), 0, 1, { itemUp: 0.3 })?.outcome).toBe("knocked_over");
    expect(run(new Monitor(PICK_BOWL), 0, 1, { furnitureHit: true })?.outcome).toBe("collision");
    expect(run(new Monitor(PICK_BOWL), 0, 100, {})?.outcome).toBe("timed_out");
  });

  it("a task that needs the item out of the furniture is done only once it is out", () => {
    const m = new Monitor({
      ...PICK_BOWL,
      id: "fridge_can",
      item: "can",
      surfaceZ: 1.05,
      liftM: 0.01,
      outBeforeX: 0.2,
    });
    const held = { grasped: true, closure: 1, itemZ: 1.07 };
    expect(run(m, 0, 2, { ...held, itemX: 0.3 })).toBeNull();
    expect(m.status).toMatch(/bring it out/);
    const v = run(m, 2, 1.5, { ...held, itemX: 0.15 });
    expect(v?.outcome).toBe("done");
    expect(v?.why).toMatch(/Taken out/);
  });

  it("gives one verdict per attempt", () => {
    const m = new Monitor(PICK_BOWL);
    expect(run(m, 0, 1, { furnitureHit: true })).not.toBeNull();
    expect(run(m, 1, 1, { furnitureHit: true })).toBeNull();
  });

  it("summarises a session with a Wilson interval", () => {
    const [lo, hi] = wilson(7, 20);
    expect(lo).toBeCloseTo(0.181, 2);
    expect(hi).toBeCloseTo(0.567, 2);
    const s = stats("table_bowl", [
      { outcome: "done", t: 10, why: "", misses: 1 },
      { outcome: "dropped", t: 20, why: "", misses: 0 },
    ]);
    expect(s).toMatchObject({ attempts: 2, done: 1, rate: 0.5, meanDoneS: 10, misses: 1 });
    expect(s.outcomes.dropped).toBe(1);
  });
});
