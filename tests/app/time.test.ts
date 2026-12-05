import { describe, expect, it } from "vitest";
import { AWAY_SPEED, awayFastForward } from "../../src/app/time";
import { DEFAULT_FLEET, defaultHome } from "../../src/core/scenario";
import { GAME_CLOCK, Simulation } from "../../src/core/sim";

describe("fast forward while the resident is out", () => {
  const sim = new Simulation(defaultHome(), {
    seed: 3,
    fleet: DEFAULT_FLEET,
    autonomy: true,
    resident: true,
    clock: GAME_CLOCK,
  });
  const p = sim.resident;
  if (!p) throw new Error("no resident");

  it("holds the chosen speed while they are home", () => {
    expect(p.away).toBe(false);
    expect(awayFastForward(p, 1, "live", true)).toBeNull();
  });

  it("runs the house at AWAY_SPEED once they leave for work, and says why", () => {
    let n = 0;
    while (!p.away && n++ < 400_000) sim.step();
    expect(p.away).toBe(true);
    const ff = awayFastForward(p, 1, "live", true);
    expect(ff?.speed).toBe(AWAY_SPEED);
    expect(ff?.why).toMatch(/^Mika is (at work|out shopping)$/);
  });

  it("not when paused, already faster, switched off, or building", () => {
    expect(awayFastForward(p, 0, "live", true)).toBeNull();
    expect(awayFastForward(p, AWAY_SPEED, "live", true)).toBeNull();
    expect(awayFastForward(p, 30, "live", true)).toBeNull();
    expect(awayFastForward(p, 1, "live", false)).toBeNull();
    expect(awayFastForward(p, 1, "build", true)).toBeNull();
  });
});
