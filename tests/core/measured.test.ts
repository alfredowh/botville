import { describe, expect, it } from "vitest";
import { runDay } from "../../src/core/benchmark";
import { potOf } from "../../src/core/catalog";
import {
  drawOutcome,
  findBin,
  MODELS,
  maxReachM,
  reachableSlots,
  situationFor,
  slotContext,
} from "../../src/core/measured";
import { Rng } from "../../src/core/rng";
import { ROBOT_SPECS } from "../../src/core/robots";
import { robotFriendly, starterApartment } from "../../src/core/scenario";
import { HELP_TIMEOUT, Simulation } from "../../src/core/sim";
import { SKILLS, staticBlocker } from "../../src/core/skills";
import { slotCounts } from "../../src/core/slots";
import { TASKS } from "../../src/core/tasks";

const layout = starterApartment();
const MEASURED = [
  "pickDishes",
  "putAwayDishes",
  "takeDrink",
  "serveDrink",
  "loadDishes",
  "unloadDishes",
  "takeTrash",
  "pickKnife",
  "pickBoard",
];
const model = MODELS.g1;
if (!model) throw new Error("no G1 model");
const g1 = ROBOT_SPECS.g1;
if (!g1) throw new Error("no G1 spec");

describe("measured G1 data", () => {
  it("has every measured skill with its program and consistent counts", () => {
    for (const id of MEASURED) {
      const ms = model.skills[id];
      expect(ms?.bins.length, id).toBeGreaterThan(0);
      expect(ms?.source?.length ?? 0, `${id} program`).toBeGreaterThan(50);
      for (const b of ms?.bins ?? [])
        expect(b.ok + b.miss + b.collision + b.unreachable, `${id} bin`).toBe(b.n);
    }
  });

  it("tidies the kitchen with the measured knife and board: the house's 0.9 m counter", () => {
    for (const id of ["pickKnife", "pickBoard"]) {
      const ms = model.skills[id];
      if (!ms) throw new Error(id);
      const b = findBin(ms, situationFor(id, "counter"));
      expect(b?.counterH, id).toBe(0.9);
      expect(b?.ok ?? 0, id).toBeGreaterThan(0);
    }
    expect(TASKS.tidyKitchen?.skills).toEqual(["pickKnife", "pickBoard", "pickPot", "washUp"]);
  });

  it("looks a situation up over all of its keys", () => {
    const ms = model.skills.takeTrash;
    if (!ms) throw new Error("no takeTrash");
    const b = findBin(ms, { binH: 0.45, massKg: 2 });
    expect(b?.binH).toBe(0.45);
    expect(b?.massKg).toBe(2);
    expect(findBin(ms, { binH: 0.45, massKg: 9 })).toBeNull();
    expect(findBin(ms, { rackH: 0.45 })).toBeNull(); // a key the skill was not measured over
  });

  it("decides reach and load of measured skills from the rollouts", () => {
    for (const id of MEASURED.filter((x) => x !== "pickDishes")) {
      const skill = SKILLS[id];
      if (!skill) throw new Error(id);
      const ms = model.skills[id];
      if (!ms) throw new Error(id);
      const b = findBin(ms, situationFor(id, skill.objectType));
      const blocked = staticBlocker(g1, skill);
      expect(blocked === null, `${id}: ${blocked}`).toBe(!!b && b.ok > 0);
      if (blocked) expect(blocked).toContain("measured");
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
    expect(near.forwardM ?? 0).toBeLessThan(far.forwardM ?? 0);
    const slots = reachableSlots(model, table, south).map((s) => s.k);
    expect(slots).not.toContain(1);
    if ((near.forwardM ?? 0) <= maxReachM(model)) expect(slots).toContain(0);
  });

  it("keeps up with a robot-friendly home over a day and never runs flat", () => {
    const r = runDay(robotFriendly(layout), ["g1"], 1);
    expect(r.tasksDone).toBeGreaterThan(20);
    expect(r.ranFlat).toBe(0);
  });

  it("as furnished it stalls: clean dishes it cannot shelve block the dishwasher", () => {
    const furnished = runDay(layout, ["g1"], 1);
    const friendly = runDay(robotFriendly(layout), ["g1"], 1);
    expect(furnished.tasksDone).toBeLessThan(friendly.tasksDone / 2);
    expect(furnished.uncovered).toContain("putAwayDishes");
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

describe("live attempts", () => {
  /** step a robust G1 day until a measured attempt starts */
  function untilAttempt(sim: Simulation) {
    for (let i = 0; i < 200000; i++) {
      sim.step();
      const r = sim.robots.find((x) => x.attempt && x.phase === "working");
      if (r) return r;
    }
    throw new Error("no measured attempt started");
  }

  it("holds a measured attempt until live physics reports, then applies that outcome", () => {
    const sim = new Simulation(robotFriendly(starterApartment()), {
      seed: 3,
      fleet: ["g1"],
      autonomy: true,
    });
    const r = untilAttempt(sim);
    const att = sim.goLive(r.id);
    expect(att?.live).toBeTruthy();
    expect(att?.clip).toBeUndefined();
    expect(sim.goLive(r.id)).toBeNull(); // only once
    const before = r.stats.retries;
    for (let i = 0; i < 2000; i++) sim.step();
    expect(r.attempt).toBe(att); // still waiting for the physics, however long it takes
    sim.finishLive(r.id, "miss", true);
    sim.step();
    expect(r.attempt).toBeNull();
    expect(r.stats.retries).toBe(before + 1);
    expect(sim.metrics.teleopAttempts).toBe(1);
    expect(sim.metrics.teleopOk).toBe(0);
  });

  it("keeps the seeded day: going live does not consume random numbers", () => {
    const a = new Simulation(robotFriendly(starterApartment()), {
      seed: 5,
      fleet: ["g1"],
      autonomy: true,
    });
    const b = new Simulation(robotFriendly(starterApartment()), {
      seed: 5,
      fleet: ["g1"],
      autonomy: true,
    });
    const ra = untilAttempt(a);
    untilAttempt(b);
    const att = a.goLive(ra.id);
    a.finishLive(ra.id, att?.outcome ?? "ok", false);
    // same outcome as drawn, reported at once: the two days stay identical
    for (let i = 0; i < 20000; i++) {
      a.step();
      b.step();
    }
    expect(a.comfort().score).toBeCloseTo(b.comfort().score, 9);
    expect(a.metrics.tasksDone).toBe(b.metrics.tasksDone);
  });
});

describe("watering a plant", () => {
  it("robot-friendly plants stand on a stand (pot rim 0.5 m), where the G1 waters 20 of 20", () => {
    const home = robotFriendly(starterApartment());
    const plant = home.objects.find((o) => o.type === "plant");
    expect(potOf(plant)).toBe(0.5);
    expect(potOf(starterApartment().objects.find((o) => o.type === "plant"))).toBe(0.3);
    const ms = model.skills.waterPlant;
    if (!ms) throw new Error("no waterPlant");
    expect(findBin(ms, situationFor("waterPlant", "plant", plant))?.ok).toBe(20);
  });

  it("a commanded watering refills the plant (it kept drying when the floor pot made it fail)", () => {
    const sim = new Simulation(robotFriendly(starterApartment()), {
      seed: 3,
      fleet: ["g1"],
      autonomy: false,
    });
    const plant = sim.objectsOfType("plant")[0];
    const r = sim.robots[0];
    if (!plant || !r) throw new Error("no plant or robot");
    plant.state.water = 30;
    sim.command(r.id, "waterPlant", plant.id);
    for (let i = 0; i < 60_000 && r.queue.length; i++) sim.step();
    expect(Number(plant.state.water)).toBeGreaterThan(90);
  });
});
