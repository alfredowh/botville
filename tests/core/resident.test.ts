import { describe, expect, it } from "vitest";
import { runMoodDay } from "../../src/core/benchmark";
import { candidates } from "../../src/core/needs";
import { DEFAULT_RESIDENTS, kitchenMess, moodReasons } from "../../src/core/resident";
import { DEFAULT_FLEET, defaultHome, robotFriendly, studioFlat } from "../../src/core/scenario";
import { GAME_CLOCK, Simulation } from "../../src/core/sim";

const HOUR = 3600;
const lively = (fleet: string[] = DEFAULT_FLEET, seed = 3) =>
  new Simulation(defaultHome(), { seed, fleet, autonomy: true, resident: true, clock: GAME_CLOCK });

/** step until the household clock reaches `h` hours after 07:00 on day 1 */
function until(sim: Simulation, h: number, each?: () => void): void {
  while (sim.houseTime < h * HOUR) {
    sim.step();
    each?.();
  }
}

describe("the household clock", () => {
  it("runs a 16-hour day in about 30 real minutes in the app", () => {
    const sim = lively();
    until(sim, 16);
    expect(sim.time).toBeGreaterThan(25 * 60);
    expect(sim.time).toBeLessThan(31 * 60);
  });

  it("is real time without a resident (the benchmark)", () => {
    const sim = new Simulation(defaultHome(), { seed: 1, fleet: DEFAULT_FLEET });
    sim.runFor(600);
    expect(sim.houseTime).toBeCloseTo(sim.time, 6);
  });

  it("passes the night quickly while the resident sleeps", () => {
    const sim = lively();
    until(sim, 23);
    expect(sim.resident?.asleep).toBe(true);
    const t0 = sim.time;
    until(sim, 24 + 0.5); // 07:30 next morning
    expect(sim.time - t0).toBeLessThan(4 * 60);
    expect(sim.resident?.asleep).toBe(false);
  });
});

describe("the resident", () => {
  it("cooks and eats, leaving dishes, the board and knife and the pot for the robot", () => {
    const sim = lively([]);
    let leftovers = false;
    let jobs = new Set<string>();
    until(sim, 3, () => {
      if (kitchenMess(sim) >= 5) {
        leftovers = true;
        jobs = new Set(candidates(sim).map((c) => c.def));
      }
    });
    expect(leftovers).toBe(true);
    expect(jobs.has("tidyKitchen")).toBe(true);
    const table = sim.objectsOfType("table")[0];
    expect(Number(table?.state.dirty ?? 0)).toBeGreaterThan(0);
  });

  it("asks the G1 for drinks and gets them; alone, fetches them", () => {
    const sim = lively();
    until(sim, 16);
    expect(sim.metrics.requests).toBeGreaterThan(2);
    expect(sim.metrics.requestsServed).toBeGreaterThan(0);
    const alone = lively([]);
    until(alone, 16);
    expect(alone.metrics.requests).toBe(0); // nobody to ask
    expect(alone.resident?.needs.thirst).toBeGreaterThan(20);
  });

  it("is in a better mood with a G1 keeping the home than alone", () => {
    const avg = (fleet: string[]) => {
      const sim = lively(fleet);
      let sum = 0;
      let n = 0;
      until(sim, 16, () => {
        if (sim.tick % 40 === 0) {
          sum += sim.resident?.mood ?? 0;
          n++;
        }
      });
      return sum / n;
    };
    expect(avg(DEFAULT_FLEET)).toBeGreaterThan(avg([]) + 5);
  });

  it("feels the mess: a reason explains the mood", () => {
    const sim = lively([]);
    let felt = false;
    until(sim, 3, () => {
      const p = sim.resident;
      if (!p || p.away || p.asleep || kitchenMess(sim) === 0) return;
      if (moodReasons(p).some((r) => r.key === "kitchen")) felt = true;
    });
    expect(felt).toBe(true);
  });

  it("never stands on a robot's cell (off the furniture)", () => {
    const sim = lively();
    let clash = 0;
    until(sim, 16, () => {
      const p = sim.resident;
      // on the sofa, in bed or in the bath they are on the furniture, off the floor
      if (!p || p.away || p.path || ["sit", "sleep", "bath"].includes(p.pose)) return;
      for (const r of sim.robots)
        if (!r.path && r.cell.x === p.cell.x && r.cell.y === p.cell.y) clash++;
    });
    expect(clash).toBe(0);
  });

  it("is deterministic for a seed", () => {
    const run = () => {
      const sim = lively(DEFAULT_FLEET, 7);
      until(sim, 6);
      return [Math.round(sim.resident?.mood ?? 0), sim.metrics.tasksDone, sim.resident?.activity];
    };
    expect(run()).toEqual(run());
  });

  it("the mood benchmark runs Mika's waking day and counts what happened", () => {
    const r = runMoodDay(defaultHome(), ["g1"], 1);
    expect(r.avgMood).toBeGreaterThan(0);
    expect(r.avgMood).toBeLessThanOrEqual(100);
    expect(r.minMood).toBeLessThanOrEqual(r.avgMood);
    expect(r.requests).toBeGreaterThan(0);
    expect(r.served + r.fetched).toBeLessThanOrEqual(r.requests);
    expect(r.tasksDone).toBeGreaterThan(5);
  });
});

describe("Miko and Mika live together", () => {
  it("the default household is both, each with a name and an occupation", () => {
    const sim = lively();
    expect(sim.residents.map((p) => p.name)).toEqual(["Miko", "Mika"]);
    expect(sim.residents.every((p) => p.occupation === "Prompt engineer at agAIn")).toBe(true);
    expect(DEFAULT_RESIDENTS.map((d) => d.look)).toEqual(["miko", "mika"]);
  });

  it("never stand on the same floor cell, never share the bath, the toilet or the stove", () => {
    const sim = lively();
    let clash = 0;
    let shared = 0;
    until(sim, 16, () => {
      const [a, b] = sim.residents;
      if (!a || !b || a.away || b.away) return;
      const floor = (p: typeof a) => !p.path && !["sit", "sleep", "bath"].includes(p.pose);
      if (floor(a) && floor(b) && a.cell.x === b.cell.x && a.cell.y === b.cell.y) clash++;
      const using = (p: typeof a) => (p.stageEnd >= 0 && p.at ? sim.obj(p.at) : undefined);
      const oa = using(a);
      if (oa && oa === using(b) && ["bathtub", "toilet", "stove"].includes(oa.type)) shared++;
    });
    expect(clash).toBe(0);
    expect(shared).toBe(0);
  });

  it("the home's mood is the mean of theirs", () => {
    const sim = lively();
    until(sim, 3);
    const [a, b] = sim.residents;
    expect(sim.householdMood()).toBeCloseTo(((a?.mood ?? 0) + (b?.mood ?? 0)) / 2, 6);
  });

  it("one moves out (their drink request goes with them) and comes back", () => {
    const sim = lively();
    until(sim, 2);
    sim.removeResident("mika");
    expect(sim.residents.map((p) => p.id)).toEqual(["miko"]);
    until(sim, 4);
    expect(
      sim.addResident(DEFAULT_RESIDENTS[1] as (typeof DEFAULT_RESIDENTS)[number]),
    ).not.toBeNull();
    expect(sim.addResident(DEFAULT_RESIDENTS[1] as (typeof DEFAULT_RESIDENTS)[number])).toBeNull();
    until(sim, 6);
    expect(sim.residents.length).toBe(2);
  });
});

describe("two residents in a narrow home", () => {
  it("do not jam each other: in the studio a G1 still lifts the household's mood", () => {
    const studio = robotFriendly(studioFlat());
    const mean = (fleet: string[]) =>
      [1, 2, 3].reduce((s, seed) => s + runMoodDay(studio, fleet, seed).avgMood, 0) / 3;
    expect(mean(["g1"])).toBeGreaterThan(mean([]) + 2);
  }, 180_000);
});
