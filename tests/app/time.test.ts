import { describe, expect, it } from "vitest";
import { AWAY_SPEED, awayFastForward, awayWords } from "../../src/app/time";
import { DEFAULT_FLEET, defaultHome } from "../../src/core/scenario";
import { GAME_CLOCK, Simulation } from "../../src/core/sim";

describe("fast forward while the residents are out", () => {
  const sim = new Simulation(defaultHome(), {
    seed: 3,
    fleet: DEFAULT_FLEET,
    autonomy: true,
    resident: true,
    clock: GAME_CLOCK,
  });
  const ps = sim.residents;

  it("holds the chosen speed while someone is home", () => {
    expect(ps.length).toBe(2);
    expect(awayFastForward(ps, 1, "live", true)).toBeNull();
  });

  it("runs the house at AWAY_SPEED once everyone is out, and says why", () => {
    let n = 0;
    let oneOut = false;
    while (!ps.every((p) => p.away) && n++ < 400_000) {
      sim.step();
      if (ps.some((p) => p.away) && !ps.every((p) => p.away)) {
        oneOut = true;
        expect(awayFastForward(ps, 1, "live", true)).toBeNull(); // the other is still home
      }
    }
    expect(oneOut).toBe(true);
    expect(ps.every((p) => p.away)).toBe(true);
    const ff = awayFastForward(ps, 1, "live", true);
    expect(ff?.speed).toBe(AWAY_SPEED);
    expect(ff?.why).toMatch(/Miko|Mika/);
  });

  it("not when paused, already faster, switched off, building, or nobody lives here", () => {
    expect(awayFastForward(ps, 0, "live", true)).toBeNull();
    expect(awayFastForward(ps, AWAY_SPEED, "live", true)).toBeNull();
    expect(awayFastForward(ps, 1, "live", false)).toBeNull();
    expect(awayFastForward(ps, 1, "build", true)).toBeNull();
    expect(awayFastForward([], 1, "live", true)).toBeNull();
  });

  it("says who is where", () => {
    const [a, b] = ps;
    if (!a || !b) throw new Error("two residents");
    a.activity = "work";
    b.activity = "work";
    expect(awayWords([a, b])).toBe(`${a.name} and ${b.name} are at work`);
    b.activity = "shop";
    expect(awayWords([a, b])).toBe(`${a.name} is at work, ${b.name} is out shopping`);
    expect(awayWords([a])).toBe(`${a.name} is at work`);
  });
});
