import { describe, expect, it } from "vitest";
import { runDay, uncoveredTasks } from "../../src/core/benchmark";
import { Grid } from "../../src/core/grid";
import { distanceField } from "../../src/core/pathfinding";
import {
  defaultHome,
  robotFriendly,
  starterApartment,
  upgradeHome,
  validateLayout,
} from "../../src/core/scenario";
import { Simulation } from "../../src/core/sim";
import { TEST_SPECS } from "./helpers";

const layout = starterApartment();
const friendly = robotFriendly(layout);
const tester = (l = layout, fleet = ["tester"]) =>
  new Simulation(l, { seed: 1, fleet, autonomy: false, specs: TEST_SPECS });

describe("grid", () => {
  const g = new Grid(layout);

  it("walls block movement between kitchen and bedroom", () => {
    expect(g.neighbors({ x: 3, y: 4 }).some((c) => c.y === 5)).toBe(false);
  });

  it("doors let robots through", () => {
    expect(g.neighbors({ x: 6, y: 9 }).some((c) => c.x === 7 && c.y === 9)).toBe(true);
  });

  it("every room is reachable from every other room", () => {
    const d = distanceField(g, { x: 8, y: 3 });
    for (const r of g.rooms) {
      const cells = g.roomCells(r.id);
      expect(cells.some((c) => (d[g.idx(c)] ?? -1) >= 0)).toBe(true);
    }
  });

  it("every object has at least one access cell", () => {
    for (const o of layout.objects) expect(g.accessCells(o).length, o.id).toBeGreaterThan(0);
  });

  it("front access respects rotation", () => {
    const toilet = layout.objects.find((o) => o.type === "toilet");
    expect(toilet && g.accessCells(toilet)).toEqual([{ x: 14, y: 11 }]);
  });
});

describe("what the G1 can do", () => {
  it("as furnished, the tall cabinet, the 1.2 m fridge shelf and the full bin are out of reach", () => {
    // measured: shelves up to 1.1 m, cans from the 1.05 m shelf, 3 kg bags out of a 0.45 m bin
    expect(uncoveredTasks(["g1"])).toEqual(["putAwayDishes", "serveDrink", "takeOutTrash"]);
  });

  it("robot-friendly furniture lets it do every household job", () => {
    expect(uncoveredTasks(["g1"], {}, friendly)).toEqual([]);
    const sim = new Simulation(friendly, { seed: 1 });
    const bin = sim.objectsOfType("trashbin")[0];
    expect(bin?.state.friendly).toBe(true);
    if (bin) sim.setFriendly(bin.id, false);
    expect(
      sim.exportLayout().objects.find((o) => o.id === bin?.id)?.state.friendly,
    ).toBeUndefined();
  });

  it("the click menu says why the cabinet is out of reach", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["g1"], autonomy: false });
    const r = sim.robots[0];
    const cabinet = sim.objectsOfType("cabinet")[0];
    if (!r || !cabinet) throw new Error("setup");
    const opt = sim.menuFor(r.id, cabinet.id).find((o) => o.id === "putAwayDishes");
    expect(opt?.enabled).toBe(false);
    expect(opt?.reason).toMatch(/out of reach/);
    sim.setFriendly(cabinet.id, true);
    const after = sim.menuFor(r.id, cabinet.id).find((o) => o.id === "putAwayDishes");
    expect(after?.reason).toMatch(/Not holding clean dishes/);
  });

  it("refuses commands it can never do", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["g1"], autonomy: false });
    const bin = sim.objectsOfType("trashbin")[0];
    const r = sim.robots[0];
    if (!bin || !r) throw new Error("setup");
    expect(typeof sim.command(r.id, "takeOutTrash", bin.id)).toBe("string");
  });
});

describe("older saves and share links", () => {
  it("the archetype humanoid becomes the G1; the rover and sweeper are dropped", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["humanoid", "rover", "sweeper"] });
    expect(sim.robots.map((r) => r.spec.id)).toEqual(["g1"]);
  });

  it("removes retired robots and laundry furniture and says so", () => {
    const old = {
      ...layout,
      objects: [
        ...layout.objects,
        { id: "basket-90", type: "basket", x: 8, y: 3, rot: 0, state: {} },
        { id: "washer-91", type: "washer", x: 8, y: 4, rot: 0, state: {} },
      ],
    };
    expect(validateLayout(old)).toMatch(/basket/);
    const up = upgradeHome(old, ["rover", "g1", "sweeper", 7]);
    expect(validateLayout(up.layout)).toBeNull();
    expect(up.fleet).toEqual(["g1"]);
    expect(up.notice).toMatch(
      /the Rover, the Sweeper, the laundry basket and the washing machine were removed/,
    );
    expect(upgradeHome(layout, ["g1", "sweeper"]).notice).toMatch(/the Sweeper was removed/);
    expect(upgradeHome(layout, ["g1"]).notice).toBeNull();
  });
});

describe("simulation", () => {
  it("is deterministic for a given seed", () => {
    const a = runDay(friendly, ["g1", "g1"], 7, { seconds: 4 * 3600 });
    const b = runDay(friendly, ["g1", "g1"], 7, { seconds: 4 * 3600 });
    expect({ ...a, runtimeMs: 0 }).toEqual({ ...b, runtimeMs: 0 });
  });

  it("robots never share a cell during a full day", () => {
    const sim = new Simulation(friendly, { seed: 3, fleet: ["g1", "g1", "g1"] });
    for (let i = 0; i < (16 * 3600) / 0.25; i++) {
      sim.step();
      const seen = new Set(sim.robots.map((r) => `${r.cell.x},${r.cell.y}`));
      expect(seen.size).toBe(sim.robots.length);
    }
  });

  it("a G1 keeps a robot-friendly home more comfortable than no robots", () => {
    const none = runDay(friendly, [], 1);
    const g1 = runDay(friendly, ["g1"], 1);
    expect(g1.avgComfort).toBeGreaterThan(none.avgComfort + 10);
    expect(g1.tasksDone).toBeGreaterThan(20);
  });

  it("does not loop on jobs it cannot finish", () => {
    // as furnished the G1 cannot reach the cabinet: clean dishes stay in the dishwasher all day
    expect(runDay(layout, ["g1"], 1).tasksFailed).toBeLessThan(10);
  });

  it("serves a drink request end to end", () => {
    const sim = tester();
    const sofa = sim.objectsOfType("sofa")[0];
    if (!sofa) throw new Error("no sofa");
    sofa.state.request = true;
    sofa.state.deadline = sim.time + 600;
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    const t = sim.command(r.id, "serveDrink", sofa.id);
    expect(typeof t).not.toBe("string");
    sim.runFor(400);
    expect(sofa.state.request).toBe(false);
    expect(sim.metrics.requestsServed).toBe(1);
    expect(sim.objectsOfType("fridge")[0]?.state.open).toBe(false);
  });

  it("interrupting replaces the queue and the robot goes to the new goal", () => {
    const sim = tester();
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    sim.command(r.id, "goto", "3,10");
    sim.runFor(3);
    sim.command(r.id, "goto", "8,1", "replace");
    expect(r.queue).toHaveLength(1);
    sim.runFor(90);
    expect(r.cell).toEqual({ x: 8, y: 1 });
    expect(sim.events.some((e) => e.kind === "task_cancel")).toBe(true);
  });

  it("a robot sent somewhere stays there when idle; sent to its dock it docks again", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["tester"], specs: TEST_SPECS });
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    sim.command(r.id, "goto", "8,3");
    sim.runFor(120);
    expect(r.cell).toEqual({ x: 8, y: 3 });
    sim.runFor(60);
    expect(r.cell).toEqual({ x: 8, y: 3 });
    // after a job it walks back to its spot, not to the dock
    const fridge = sim.objectsOfType("fridge")[0];
    if (!fridge) throw new Error("no fridge");
    fridge.state.open = true;
    sim.runFor(400);
    expect(fridge.state.open).toBe(false);
    expect(r.cell).toEqual({ x: 8, y: 3 });
    const dock = sim.objectsOfType("dock")[0];
    if (!dock) throw new Error("no dock");
    sim.command(r.id, "dock", dock.id);
    sim.runFor(300);
    expect(sim.atDock(r)).toBe(true);
    expect(r.parkAt).toBeNull();
  });

  it("idle robots step aside for a robot that needs to pass", () => {
    const sim = tester(layout, ["tester", "tester"]);
    const [a, b] = sim.robots;
    if (!a || !b) throw new Error("setup");
    // park b in the bedroom doorway, then send a into the bedroom
    sim.command(b.id, "goto", "6,9");
    sim.runFor(60);
    expect(b.cell).toEqual({ x: 6, y: 9 });
    sim.command(a.id, "goto", "6,9");
    sim.runFor(90);
    expect(a.cell).toEqual({ x: 6, y: 9 });
  });
});

describe("build mode", () => {
  it("rejects overlaps and walls, accepts free floor", () => {
    const sim = new Simulation(layout, { seed: 1 });
    expect(sim.canPlace("plant", 0, 0, 0)).toMatch(/Overlaps/);
    expect(sim.canPlace("counter", 1, 4, 1)).toMatch(/wall/);
    expect(sim.canPlace("plant", 8, 3, 0)).toBeNull();
  });

  it("placed objects block paths and robots route around them", () => {
    const sim = tester();
    const placed = sim.placeObject("plant", 8, 3, 0);
    expect(typeof placed).not.toBe("string");
    expect(sim.grid.walkable({ x: 8, y: 3 })).toBe(false);
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    sim.command(r.id, "goto", "8,2");
    sim.runFor(90);
    expect(r.cell).toEqual({ x: 8, y: 2 });
  });

  it("validates imported layouts", () => {
    expect(validateLayout(layout)).toBeNull();
    expect(validateLayout({ version: 2 })).not.toBeNull();
    expect(validateLayout({ ...layout, objects: [{ id: "x", type: "rocket" }] })).toMatch(/rocket/);
  });
});

describe("layout export", () => {
  it("exports the design with fresh object state", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["g1"] });
    const fridge = sim.objectsOfType("fridge")[0];
    if (!fridge) throw new Error("no fridge");
    fridge.state.open = true;
    fridge.state.drinks = 0;
    const out = sim.exportLayout().objects.find((o) => o.id === fridge.id);
    expect(out?.state).toEqual({ open: false, drinks: 12, food: 6 });
  });

  it("an autonomous G1 closes a robot-friendly fridge left open", () => {
    const sim = new Simulation(friendly, { seed: 1, fleet: ["g1"] });
    const fridge = sim.objectsOfType("fridge")[0];
    if (!fridge) throw new Error("no fridge");
    fridge.state.open = true;
    sim.runFor(180);
    expect(fridge.state.open).toBe(false);
  });
});

describe("one dock per robot (the app)", () => {
  it("one G1 keeps one dock; a second G1 gets its own beside it", () => {
    const sim = new Simulation(defaultHome(), { seed: 1, fleet: ["g1"] });
    expect(sim.objectsOfType("dock").length).toBe(3); // the home as built
    sim.fitDocks();
    const [d1] = sim.objectsOfType("dock");
    expect(sim.objectsOfType("dock").length).toBe(1);
    expect(sim.robots[0]?.dockId).toBe(d1?.id);
    const r = sim.addRobot("g1");
    if (typeof r === "string") throw new Error(r);
    sim.fitDocks();
    const docks = sim.objectsOfType("dock");
    expect(docks.length).toBe(2);
    expect(r.dockId).not.toBe(d1?.id);
    const d2 = docks.find((d) => d.id === r.dockId);
    expect(Math.abs((d2?.x ?? 99) - (d1?.x ?? 0)) + Math.abs((d2?.y ?? 99) - (d1?.y ?? 0))).toBe(1);
  });
});

describe("the player drives a G1", () => {
  it("walks it cell by cell where pushed, not through walls, and gives it back", () => {
    const sim = new Simulation(defaultHome(), { seed: 1, fleet: ["g1"], autonomy: true });
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    expect(r.label).toBe("Simi");
    expect(sim.startDrive(r.id)).toBe(true);
    const start = { ...r.cell };
    // push "left" (-x) for a few seconds: it moves left until something is in the way
    sim.setDrive(r.id, -1, 0.1);
    for (let i = 0; i < 40; i++) sim.step();
    expect(r.cell.y).toBe(start.y);
    expect(r.cell.x).toBeLessThan(start.x);
    expect(r.queue.length).toBe(0); // no jobs while driven
    // let go: it stops on a cell
    sim.setDrive(r.id, 0, 0);
    for (let i = 0; i < 20; i++) sim.step();
    expect(r.path).toBeNull();
    const here = { ...r.cell };
    for (let i = 0; i < 40; i++) sim.step();
    expect(r.cell).toEqual(here);
    sim.stopDrive(r.id);
    expect(r.drive).toBeNull();
  });
});
