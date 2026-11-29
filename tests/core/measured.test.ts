import { describe, expect, it } from "vitest";
import { runDay } from "../../src/core/benchmark";
import {
  drawOutcome,
  findBin,
  MODELS,
  maxReachM,
  reachableSlots,
  slotContext,
} from "../../src/core/measured";
import { Rng } from "../../src/core/rng";
import { ROBOT_SPECS } from "../../src/core/robots";
import { starterApartment } from "../../src/core/scenario";
import { HELP_TIMEOUT, Simulation } from "../../src/core/sim";
import { SKILLS, staticBlocker } from "../../src/core/skills";
import { slotCounts } from "../../src/core/slots";

const layout = starterApartment();
const model = MODELS.g1;
if (!model) throw new Error("no G1 model");
const g1 = ROBOT_SPECS.g1;
if (!g1) throw new Error("no G1 spec");

describe("measured G1 data", () => {
  it("has both measured skills with consistent counts", () => {
    for (const id of ["pickDishes", "putAwayDishes"]) {
      const ms = model.skills[id];
      expect(ms?.bins.length, id).toBeGreaterThan(0);
      for (const b of ms?.bins ?? [])
        expect(b.ok + b.miss + b.collision + b.unreachable, `${id} bin`).toBe(b.n);
    }
  });

  it("finds the bin for a measured situation and nothing far outside the grid", () => {
    const b = model.skills.pickDishes?.bins[0];
    if (!b) throw new Error("no bin");
    expect(
      findBin(model.skills.pickDishes as never, {
        forwardM: b.forwardM,
        lateralM: b.lateralM,
        surfaceH: b.surfaceH,
      }),
    ).toBe(b);
    expect(
      findBin(model.skills.pickDishes as never, { forwardM: 5, lateralM: 0, surfaceH: 0.75 }),
    ).toBeNull();
  });

  it("draws outcomes in proportion to the rollouts", () => {
    const b = [...(model.skills.pickDishes?.bins ?? [])].sort(
      (x, y) => y.n - y.ok - (x.n - x.ok),
    )[0];
    if (!b) throw new Error("no bin");
    const rng = new Rng(5);
    let ok = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) if (drawOutcome(b, rng) === "ok") ok++;
    expect(Math.abs(ok / N - b.ok / b.n)).toBeLessThan(0.04);
  });
});

describe("G1 in the home", () => {
  it("reach for the tall cabinet follows the measured shelf height", () => {
    const why = staticBlocker(g1, SKILLS.putAwayDishes as never);
    if (model.spec.maxShelfH < 1.6) expect(why).toMatch(/measured/);
    else expect(why).toBeNull();
  });

  it("reaches the near place from the near side, not the far one", () => {
    const sim = new Simulation(layout, { seed: 1 });
    const table = sim.objectsOfType("table")[0];
    if (!table) throw new Error("no table");
    table.state = { ...table.state, s0: 1, s1: 1, s2: 0, s3: 0, dirty: 2 };
    // an access cell on the south side (+y), in line with the table
    const south = sim.grid.accessCells(table).find((c) => c.y === table.y + 2);
    if (!south) throw new Error("no south access cell");
    const near = slotContext(table, south, 0, model.spec.standoffM);
    const far = slotContext(table, south, 1, model.spec.standoffM);
    expect(near.forwardM).toBeLessThan(far.forwardM);
    const slots = reachableSlots(model, table, south).map((s) => s.k);
    expect(slots).not.toContain(1);
    if (near.forwardM <= maxReachM(model)) expect(slots).toContain(0);
  });

  it("clears dishes over a day and never runs flat", () => {
    const r = runDay(layout, ["g1", "sweeper"], 1);
    expect(r.tasksDone).toBeGreaterThan(10);
    expect(r.ranFlat).toBe(0);
  });

  it("a help request nobody answers is skipped after the timeout", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["g1"], autonomy: false });
    const r = sim.robots[0];
    const table = sim.objectsOfType("table")[0];
    if (!r || !table) throw new Error("setup");
    table.state = { ...table.state, s0: 1, dirty: 1 };
    sim.command(r.id, "clearTable", table.id);
    r.help = { reason: "test", since: sim.time };
    sim.runFor(HELP_TIMEOUT + 2);
    expect(r.help).toBeNull();
    expect(sim.metrics.helpTimeouts).toBe(1);
    expect(sim.events.some((e) => e.msg.includes("No answer"))).toBe(true);
  });

  it("answering 'try again' clears the request and keeps the job", () => {
    const sim = new Simulation(layout, { seed: 1, fleet: ["g1"], autonomy: false });
    const r = sim.robots[0];
    const table = sim.objectsOfType("table")[0];
    if (!r || !table) throw new Error("setup");
    table.state = { ...table.state, s0: 1, dirty: 1 };
    sim.command(r.id, "clearTable", table.id);
    r.help = { reason: "test", since: sim.time };
    sim.answerHelp(r.id, "retry");
    expect(r.help).toBeNull();
    expect(r.queue[0]?.def).toBe("clearTable");
    expect(slotCounts(table)[0]).toBe(1);
  });
});
