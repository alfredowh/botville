import { describe, expect, it } from "vitest";
import { runDay, uncoveredTasks } from "../../src/core/benchmark";
import { Grid } from "../../src/core/grid";
import { distanceField } from "../../src/core/pathfinding";
import { ROBOT_SPECS } from "../../src/core/robots";
import { robotFriendly, starterApartment, validateLayout } from "../../src/core/scenario";
import { Simulation } from "../../src/core/sim";
import { SKILLS, staticBlocker } from "../../src/core/skills";
import { TASKS, taskBlocker } from "../../src/core/tasks";

const layout = starterApartment();
const spec = (id: string) => ROBOT_SPECS[id] as (typeof ROBOT_SPECS)[string];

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
    const washer = layout.objects.find((o) => o.type === "washer");
    expect(washer && g.accessCells(washer)).toEqual([{ x: 7, y: 10 }]);
  });
});

describe("embodiment feasibility", () => {
  it("rover cannot carry the trash bag or reach the cabinet", () => {
    expect(staticBlocker(spec("rover"), SKILLS.takeTrash as never)).toMatch(/Too heavy/);
    expect(staticBlocker(spec("rover"), SKILLS.putAwayDishes as never)).toMatch(/reach/);
  });

  it("old saves with the archetype humanoid load the G1 instead", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["humanoid", "rover"] });
    expect(sim.robots.map((r) => r.spec.id)).toEqual(["g1", "rover"]);
  });

  it("robot-friendly furniture lets the measured G1 do the shelves, drinks and trash", () => {
    const friendly = robotFriendly(layout);
    // left: folding needs two arms and 3.5 kg of clean laundry, over the G1's measured 3 kg
    expect(uncoveredTasks(["g1", "sweeper"], {}, friendly)).toEqual(["foldLaundry"]);
    const sim = new Simulation(friendly, { seed: 1 });
    const bin = sim.objectsOfType("trashbin")[0];
    expect(bin?.state.friendly).toBe(true);
    if (bin) sim.setFriendly(bin.id, false);
    expect(
      sim.exportLayout().objects.find((o) => o.id === bin?.id)?.state.friendly,
    ).toBeUndefined();
  });

  it("sweeper only vacuums", () => {
    expect(taskBlocker(spec("sweeper"), TASKS.vacuumRoom as never)).toBeNull();
    expect(taskBlocker(spec("sweeper"), TASKS.clearTable as never)).not.toBeNull();
  });

  it("without the assumed humanoid, three jobs have no robot in the starter apartment", () => {
    // measured G1: shelves up to 1.1 m (cabinet 1.6 m, wardrobe 1.8 m), no full bag out of a
    // 0.7 m bin; the rover cannot reach the cabinet or carry 6 kg
    expect(uncoveredTasks(["rover", "g1", "sweeper"])).toEqual([
      "putAwayDishes",
      "takeOutTrash",
      "foldLaundry",
    ]);
  });
});

describe("simulation", () => {
  it("is deterministic for a given seed", () => {
    const a = runDay(layout, ["rover", "g1", "sweeper"], 7, { seconds: 4 * 3600 });
    const b = runDay(layout, ["rover", "g1", "sweeper"], 7, { seconds: 4 * 3600 });
    expect({ ...a, runtimeMs: 0 }).toEqual({ ...b, runtimeMs: 0 });
  });

  it("robots never share a cell during a full day", () => {
    const sim = new Simulation(layout, {
      seed: 3,
      fleet: ["rover", "g1", "sweeper", "rover"],
    });
    for (let i = 0; i < (16 * 3600) / 0.25; i++) {
      sim.step();
      const seen = new Set(sim.robots.map((r) => `${r.cell.x},${r.cell.y}`));
      expect(seen.size).toBe(sim.robots.length);
    }
  });

  it("robots keep the home more comfortable than no robots", () => {
    const none = runDay(layout, [], 1);
    const fleet = runDay(layout, ["rover", "g1", "sweeper"], 1);
    expect(fleet.avgComfort).toBeGreaterThan(none.avgComfort + 10);
    expect(fleet.tasksDone).toBeGreaterThan(20);
  });

  it("does not loop on jobs a fleet cannot finish", () => {
    // the rover cannot reach the cabinet, so clean dishes stay in the dishwasher all day
    const r = runDay(layout, ["rover"], 1);
    expect(r.tasksFailed).toBeLessThan(5);
  });

  it("serves a drink request end to end", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"], autonomy: false });
    const sofa = sim.objectsOfType("sofa")[0];
    if (!sofa) throw new Error("no sofa");
    sofa.state.request = true;
    sofa.state.deadline = sim.time + 600;
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    const t = sim.command(r.id, "serveDrink", sofa.id);
    expect(typeof t).not.toBe("string");
    sim.runFor(300);
    expect(sofa.state.request).toBe(false);
    expect(sim.metrics.requestsServed).toBe(1);
    expect(sim.objectsOfType("fridge")[0]?.state.open).toBe(false);
  });

  it("refuses commands the embodiment can never do", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"], autonomy: false });
    const bin = sim.objectsOfType("trashbin")[0];
    const r = sim.robots[0];
    if (!bin || !r) throw new Error("setup");
    expect(sim.command(r.id, "takeOutTrash", bin.id)).toMatch(/Too heavy/);
  });

  it("interrupting replaces the queue and the robot goes to the new goal", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"], autonomy: false });
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    sim.command(r.id, "goto", "3,10");
    sim.runFor(3);
    sim.command(r.id, "goto", "8,1", "replace");
    expect(r.queue).toHaveLength(1);
    sim.runFor(60);
    expect(r.cell).toEqual({ x: 8, y: 1 });
    expect(sim.events.some((e) => e.kind === "task_cancel")).toBe(true);
  });

  it("menu explains why an option is disabled", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"], autonomy: false });
    const r = sim.robots[0];
    const wardrobe = sim.objectsOfType("wardrobe")[0];
    if (!r || !wardrobe) throw new Error("setup");
    const opt = sim.menuFor(r.id, wardrobe.id).find((o) => o.id === "putAwayClothes");
    expect(opt?.enabled).toBe(false);
    expect(opt?.reason).toMatch(/reach/);
  });

  it("idle robots step aside for a robot that needs to pass", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover", "rover"], autonomy: false });
    const [a, b] = sim.robots;
    if (!a || !b) throw new Error("setup");
    // park b in the bedroom doorway, then send a into the bedroom
    sim.command(b.id, "goto", "6,9");
    sim.runFor(40);
    expect(b.cell).toEqual({ x: 6, y: 9 });
    sim.command(a.id, "goto", "6,9");
    sim.runFor(60);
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
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"], autonomy: false });
    const placed = sim.placeObject("plant", 8, 3, 0);
    expect(typeof placed).not.toBe("string");
    expect(sim.grid.walkable({ x: 8, y: 3 })).toBe(false);
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    sim.command(r.id, "goto", "8,2");
    sim.runFor(60);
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
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"] });
    const fridge = sim.objectsOfType("fridge")[0];
    if (!fridge) throw new Error("no fridge");
    fridge.state.open = true;
    fridge.state.drinks = 0;
    const out = sim.exportLayout().objects.find((o) => o.id === fridge.id);
    expect(out?.state).toEqual({ open: false, drinks: 12 });
  });

  it("an autonomous robot closes a fridge left open", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["rover"] });
    const fridge = sim.objectsOfType("fridge")[0];
    if (!fridge) throw new Error("no fridge");
    fridge.state.open = true;
    sim.runFor(120);
    expect(fridge.state.open).toBe(false);
  });
});
