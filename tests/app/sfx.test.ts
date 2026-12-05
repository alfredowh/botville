import { describe, expect, it } from "vitest";
import { Cues, MIN_GAP_S, SOUNDS } from "../../src/app/sfx";
import type { LogEvent } from "../../src/core/types";

const ev = (t: number, kind: LogEvent["kind"], msg = ""): LogEvent => ({ t, kind, msg });

describe("sound cues", () => {
  it("plays nothing for a loaded home's log, then a cue per new moment", () => {
    const c = new Cues();
    const log = [ev(10, "task_done", "Clear the table"), ev(12, "task_fail", "Water")];
    expect(c.update(log, [], 0)).toEqual([]);
    log.push(ev(20, "task_done", "Clear the table (3 min)"), ev(20, "request_new", "a drink"));
    expect(c.update(log, [], 1)).toEqual(["done", "request"]);
    log.push(ev(20, "help", "needs help"));
    expect(c.update(log, [], 2)).toEqual(["help"]); // same tick, logged later: still new
  });

  it("does not chime for jobs a robot does for itself", () => {
    const c = new Cues();
    const log: LogEvent[] = [];
    c.update(log, [], 0);
    log.push(ev(5, "task_done", "Charging (40 min)"), ev(6, "task_done", "Return to dock (1 min)"));
    expect(c.update(log, [], 1)).toEqual([]);
  });

  it("warns once when a battery crosses low, and chimes when it is charged", () => {
    const c = new Cues();
    expect(c.update([], [{ id: "g1", battery: 31 }], 0)).toEqual([]);
    expect(c.update([], [{ id: "g1", battery: 29.9 }], 1)).toEqual(["lowBattery"]);
    expect(c.update([], [{ id: "g1", battery: 25 }], 2)).toEqual([]);
    expect(c.update([], [{ id: "g1", battery: 95 }], 3)).toEqual(["charged"]);
  });

  it("plays a burst of the same moment once", () => {
    const c = new Cues();
    const log: LogEvent[] = [];
    c.update(log, [], 0);
    log.push(ev(1, "task_done", "a"), ev(2, "task_done", "b"));
    expect(c.update(log, [], 1)).toEqual(["done"]);
    log.push(ev(3, "task_done", "c"));
    expect(c.update(log, [], 1 + MIN_GAP_S / 2)).toEqual([]);
    expect(c.direct("grasp", 5)).toEqual(["grasp"]);
  });

  it("a new home (the clock goes back) starts quiet", () => {
    const c = new Cues();
    c.update([ev(500, "task_done", "x")], [], 0);
    expect(c.update([ev(3, "task_done", "y")], [], 5)).toEqual([]);
  });

  it("every cue is short and gentle", () => {
    for (const [cue, notes] of Object.entries(SOUNDS)) {
      const end = Math.max(...notes.map((n) => n.at + n.len));
      expect(end, cue).toBeLessThan(1.5);
      for (const n of notes) expect(n.gain, cue).toBeLessThanOrEqual(0.6);
    }
  });
});
