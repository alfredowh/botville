import { describe, expect, it } from "vitest";
import { type HapticInput, Haptics, PATTERN } from "../../src/app/live/haptics";

const base: HapticInput = {
  now: 0,
  grasped: false,
  featureDist: 0.3,
  pressN: 0,
  captureM: 0.025,
  verdict: null,
};

/** run for `seconds` at 60 Hz; returns the patterns played */
function run(h: Haptics, from: number, seconds: number, s: Partial<HapticInput>): number[][] {
  const out: number[][] = [];
  for (let t = from; t < from + seconds; t += 1 / 60) {
    const p = h.update({ ...base, ...s, now: t });
    if (p) out.push(p);
  }
  return out;
}

describe("adaptive vibration", () => {
  it("is quiet far from the item and off the furniture", () => {
    expect(run(new Haptics(), 0, 2, {})).toEqual([]);
  });

  it("ticks faster as the hand nears the grip, and buzzes within the capture radius", () => {
    const h = new Haptics();
    const far = run(h, 0, 2, { featureDist: 0.09 }).length;
    const near = run(h, 2, 2, { featureDist: 0.04 }).length;
    const inside = run(h, 4, 2, { featureDist: 0.01 });
    expect(far).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(far);
    expect(inside.length).toBeGreaterThan(near);
    expect(inside[0]?.[0]).toBeGreaterThan(10); // a stronger pulse than the approach ticks
  });

  it("buzzes harder the harder the hand presses on the furniture", () => {
    const soft = run(new Haptics(), 0, 1, { pressN: 8 });
    const hard = run(new Haptics(), 0, 1, { pressN: 28 });
    expect(soft.length).toBeGreaterThan(5);
    expect(hard[0]?.[0] ?? 0).toBeGreaterThan(soft[0]?.[0] ?? 0);
  });

  it("ripples softly while water runs where it should and pulses firmer while it spills", () => {
    const h = new Haptics();
    const running = run(h, 0, 1, { grasped: true, water: { running: true, spilling: false } });
    const g = new Haptics();
    const spilling = run(g, 0, 1, { grasped: true, water: { running: false, spilling: true } });
    expect(running.length).toBeGreaterThan(3);
    expect(spilling.length).toBeGreaterThan(3);
    expect(spilling[0]?.[0] ?? 0).toBeGreaterThan(running[0]?.[0] ?? 0);
    expect(
      run(new Haptics(), 0, 1, { grasped: true, water: { running: false, spilling: false } }),
    ).toEqual([]);
  });

  it("taps twice when the grasp catches and once when the item is let go", () => {
    const h = new Haptics();
    run(h, 0, 0.5, {});
    expect(h.update({ ...base, now: 1, grasped: true })).toEqual([...PATTERN.grasp]);
    expect(h.update({ ...base, now: 2, grasped: false })).toEqual([...PATTERN.release]);
  });

  it("plays the end of the attempt once: rising taps when done, a long buzz when not", () => {
    const h = new Haptics();
    const done = { outcome: "ok" as const, t: 3, why: "" };
    expect(h.update({ ...base, verdict: done })).toEqual([...PATTERN.done]);
    expect(h.update({ ...base, now: 0.1, verdict: done })).toBeNull();
    const g = new Haptics();
    expect(g.update({ ...base, verdict: { outcome: "collision", t: 3, why: "" } })).toEqual([
      ...PATTERN.fail,
    ]);
  });
});
