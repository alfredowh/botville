import { describe, expect, it } from "vitest";
import { AWAY_SPEED, awaySpeedChange, awayWords, everyoneOut } from "../../src/app/time";
import { DEFAULT_FLEET, defaultHome } from "../../src/core/scenario";
import { GAME_CLOCK, Simulation } from "../../src/core/sim";

describe("speed up while the residents are out", () => {
  const sim = new Simulation(defaultHome(), {
    seed: 3,
    fleet: DEFAULT_FLEET,
    autonomy: true,
    resident: true,
    clock: GAME_CLOCK,
  });
  const ps = sim.residents;

  it("nobody is out at first", () => {
    expect(ps.length).toBe(2);
    expect(everyoneOut(ps)).toBe(false);
  });

  it("switches to the Fastest speed once everyone is out, and says why", () => {
    let n = 0;
    let oneOut = false;
    while (!everyoneOut(ps) && n++ < 400_000) {
      sim.step();
      if (ps.some((p) => p.away) && !everyoneOut(ps)) oneOut = true; // the other is still home
    }
    expect(oneOut).toBe(true);
    expect(everyoneOut(ps)).toBe(true);
    const c = awaySpeedChange(ps, true, 3, null, "live", true);
    expect(c?.speed).toBe(AWAY_SPEED);
    expect(c?.before).toBe(3);
    expect(c?.toast).toMatch(/Miko|Mika/);
  });

  it("not when paused, already that fast, switched off, building, or nobody lives here", () => {
    expect(awaySpeedChange(ps, true, 0, null, "live", true)).toBeNull();
    expect(awaySpeedChange(ps, true, AWAY_SPEED, null, "live", true)).toBeNull();
    expect(awaySpeedChange(ps, true, 3, null, "live", false)).toBeNull();
    expect(awaySpeedChange(ps, true, 3, null, "build", true)).toBeNull();
    expect(everyoneOut([])).toBe(false);
  });

  it("when someone is back: the speed from before, unless the player changed it", () => {
    const [a] = ps;
    if (!a) throw new Error("a resident");
    a.away = false;
    const back = awaySpeedChange(ps, false, AWAY_SPEED, 3, "live", true);
    expect(back?.speed).toBe(3);
    expect(back?.before).toBeNull();
    expect(back?.toast).toContain(a.name);
    // slowed down to Normal while they were out: stays at Normal, nothing to undo
    expect(awaySpeedChange(ps, false, 1, 3, "live", true)).toEqual({
      speed: 1,
      before: null,
      toast: null,
    });
    // it never sped up: nothing happens
    expect(awaySpeedChange(ps, false, 3, null, "live", true)).toBeNull();
    a.away = true;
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
