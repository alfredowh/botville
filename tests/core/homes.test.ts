import { describe, expect, it } from "vitest";
import { runDay } from "../../src/core/benchmark";
import { distanceField } from "../../src/core/pathfinding";
import {
  DEFAULT_FLEET,
  PRESETS,
  robotFriendly,
  starterApartment,
  validateLayout,
} from "../../src/core/scenario";
import { Simulation } from "../../src/core/sim";

describe.each(PRESETS)("preset home $id", ({ make }) => {
  const layout = make();
  const sim = new Simulation(layout, { seed: 1 });

  it("is a valid layout", () => {
    expect(validateLayout(layout)).toBeNull();
  });

  it("every object fits: in bounds, no overlap, no wall through it", () => {
    for (const o of layout.objects)
      expect(sim.canPlace(o.type, o.x, o.y, o.rot, o.id), o.id).toBeNull();
  });

  it("every object can be used and every room reached", () => {
    const dock = sim.objectsOfType("dock")[0];
    if (!dock) throw new Error("no dock");
    const start = sim.grid.accessCells(dock)[0];
    if (!start) throw new Error("no dock cell");
    const d = distanceField(sim.grid, start);
    for (const o of layout.objects) {
      const cells = sim.grid.accessCells(o);
      expect(
        cells.some((c) => (d[sim.grid.idx(c)] ?? -1) >= 0),
        o.id,
      ).toBe(true);
    }
    for (const r of sim.grid.rooms)
      expect(
        sim.grid.roomCells(r.id).some((c) => (d[sim.grid.idx(c)] ?? -1) >= 0),
        r.id,
      ).toBe(true);
  });

  it("a full day with the default fleet keeps the home tidier than no robots", () => {
    const none = runDay(layout, [], 1);
    // as furnished for people some jobs are out of the G1's measured reach (drinks at 1.2 m, a
    // 6 kg bag) and watering a plant on the floor succeeds 9/20, so the margin is smaller
    const fleet = runDay(layout, DEFAULT_FLEET, 1);
    expect(fleet.avgComfort).toBeGreaterThan(none.avgComfort + 5);
    expect(fleet.ranFlat).toBe(0);
    // with robot-friendly furniture (how the app starts) it can do every job
    const friendly = runDay(robotFriendly(layout), DEFAULT_FLEET, 1);
    expect(friendly.avgComfort).toBeGreaterThan(none.avgComfort + 20);
    expect(friendly.ranFlat).toBe(0);
  });

  it("the measured G1 does not loop on jobs it cannot reach", () => {
    expect(runDay(layout, ["g1"], 1).tasksFailed).toBeLessThan(10);
  });
});

describe("wall editing", () => {
  it("builds and removes inner walls, never outer ones or through furniture", () => {
    const sim = new Simulation(starterApartment(), { seed: 1 });
    const n = sim.layout.walls.length;
    expect(sim.toggleWall({ o: "v", x: 2, y: 9 })).toBeNull();
    expect(sim.layout.walls).toHaveLength(n + 1);
    expect(sim.grid.hasWall({ x: 2, y: 9 }, { x: 3, y: 9 })).toBe(true);
    expect(sim.toggleWall({ o: "v", x: 2, y: 9 })).toBeNull();
    expect(sim.layout.walls).toHaveLength(n);
    expect(sim.toggleWall({ o: "h", x: 3, y: 11 })).toMatch(/outer/);
    // the dining table spans cells (2,2)-(3,3)
    expect(sim.toggleWall({ o: "v", x: 2, y: 2 })).toMatch(/table/);
  });

  it("closing the bathroom door leaves the bathroom unreachable", () => {
    const sim = new Simulation(starterApartment(), { seed: 1 });
    expect(sim.unreachable()).toEqual([]);
    expect(sim.toggleWall({ o: "v", x: 10, y: 8 })).toBeNull();
    expect(sim.unreachable()).toEqual(expect.arrayContaining(["Bathroom", "Toilet"]));
  });
});
