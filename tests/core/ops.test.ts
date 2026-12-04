import { describe, expect, it } from "vitest";
import { referenceWorkloadMin, runDay } from "../../src/core/benchmark";
import { robotFriendly, starterApartment } from "../../src/core/scenario";
import { CRITICAL_BATTERY, LOW_BATTERY, Simulation } from "../../src/core/sim";
import { CHARGE_TO } from "../../src/core/tasks";
import { TEST_SPECS } from "./helpers";

const layout = starterApartment();

function setup(fleet: string[], opts: { autonomy?: boolean; preempt?: boolean } = {}) {
  const sim = new Simulation(layout, { seed: 1, fleet, specs: TEST_SPECS, ...opts });
  const r = sim.robots[0];
  if (!r) throw new Error("no robot");
  return { sim, r };
}

describe("batteries", () => {
  it("drain while moving and charge at the dock", () => {
    const { sim, r } = setup(["g1"], { autonomy: false });
    sim.command(r.id, "goto", "3,10");
    sim.runFor(30);
    expect(r.battery).toBeLessThan(100);
    r.battery = 50;
    // sent somewhere, it would wait there; sent to its dock, it charges
    sim.command(r.id, "dock", r.dockId ?? "");
    sim.setAutonomy(r.id, true);
    sim.runFor(600);
    expect(r.charging).toBe(true);
    expect(r.battery).toBeGreaterThan(55);
  });

  it("an idle robot with a low battery charges before taking jobs", () => {
    const { sim, r } = setup(["g1"]);
    r.battery = LOW_BATTERY - 10;
    sim.runFor(2);
    expect(r.queue[0]?.def).toBe("charge");
    const table = sim.objectsOfType("table")[0];
    if (!table) throw new Error("no table");
    table.state.dirty = 4;
    sim.runFor(60);
    expect(r.queue[0]?.def).toBe("charge");
    sim.runFor(2 * 3600);
    expect(r.battery).toBeGreaterThanOrEqual(CHARGE_TO - 1);
  });

  it("a robot at a critical battery drops its job and goes to charge", () => {
    const { sim, r } = setup(["tester"]);
    const table = sim.objectsOfType("table")[0];
    if (!table) throw new Error("no table");
    table.state.dirty = 4;
    sim.runFor(5);
    expect(r.queue[0]?.def).toBe("clearTable");
    r.battery = CRITICAL_BATTERY - 1;
    sim.runFor(2);
    expect(r.queue[0]?.def).toBe("charge");
    expect(sim.metrics.lowBatteryAborts).toBe(1);
  });

  it("without a dock the battery runs flat and the robot stops", () => {
    const noDocks = { ...layout, objects: layout.objects.filter((o) => o.type !== "dock") };
    const sim = new Simulation(noDocks, { seed: 1, fleet: ["g1"], autonomy: false });
    const r = sim.robots[0];
    if (!r) throw new Error("no robot");
    r.battery = 0.05;
    sim.command(r.id, "goto", "3,10");
    sim.runFor(60);
    expect(r.flat).toBe(true);
    expect(sim.metrics.ranFlat).toBe(1);
    expect(sim.command(r.id, "goto", "8,1")).toBe("Battery empty");
  });

  it("one or two G1s never run flat over a full day", () => {
    for (const home of [layout, robotFriendly(layout)])
      for (const fleet of [["g1"], ["g1", "g1"]]) expect(runDay(home, fleet, 1).ranFlat).toBe(0);
  });
});

describe("preemption", () => {
  function busyWithTable(preempt: boolean) {
    const { sim, r } = setup(["tester"], { preempt });
    const table = sim.objectsOfType("table")[0];
    const sofa = sim.objectsOfType("sofa")[0];
    if (!table || !sofa) throw new Error("setup");
    table.state.dirty = 4;
    sim.runFor(5);
    expect(r.queue[0]?.def).toBe("clearTable");
    sofa.state.request = true;
    sofa.state.deadline = sim.time + 480;
    sim.runFor(2);
    return { sim, r };
  }

  it("an urgent request interrupts a lower-priority job", () => {
    const { sim, r } = busyWithTable(true);
    expect(r.queue[0]?.def).toBe("serveDrink");
    expect(sim.metrics.preemptions).toBe(1);
    expect(sim.events.some((e) => e.msg.startsWith("Interrupted"))).toBe(true);
  });

  it("with preemption off the robot finishes its job first", () => {
    const { sim, r } = busyWithTable(false);
    expect(r.queue[0]?.def).toBe("clearTable");
    expect(sim.metrics.preemptions).toBe(0);
  });
});

describe("workload calibration", () => {
  it("a person needs 20 to 60 minutes a day for the chores Botville models", () => {
    // dishes, plants, trash, toilet and drinks; floors and laundry are not modelled (since v0.6).
    // For scale, ATUS 2024: housework 0.62 h + kitchen cleanup 0.13 h per person per day, all chores
    const min = referenceWorkloadMin(layout, 1);
    expect(min).toBeGreaterThan(20);
    expect(min).toBeLessThan(60);
  });
});
