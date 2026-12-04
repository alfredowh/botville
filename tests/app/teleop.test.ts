/// <reference types="node" />
// Scripted teleop in Node: the same physics and monitor the browser runs, driven by a script.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import loadMujoco from "@mujoco/mujoco";
import { beforeAll, describe, expect, it } from "vitest";
import { type Meta, TeleopSim } from "../../src/app/teleop/sim";
import { taskFromScene } from "../../src/core/teleop";

const dir = join(import.meta.dirname, "..", "..", "public", "teleop", "scene");
let sim: TeleopSim;
let can: TeleopSim;
let rack: TeleopSim;

beforeAll(async () => {
  const mj = await loadMujoco();
  const meshes: Record<string, Uint8Array> = {};
  for (const f of readdirSync(join(dir, "meshes")))
    meshes[`meshes/${f}`] = new Uint8Array(readFileSync(join(dir, "meshes", f)));
  const load = (task: string) => {
    const meta = JSON.parse(readFileSync(join(dir, `${task}.json`), "utf-8")) as Meta;
    const xml = readFileSync(join(dir, `${task}.xml`), "utf-8");
    return new TeleopSim(mj, xml, meshes, meta, taskFromScene(meta));
  };
  sim = load("table_bowl");
  can = load("fridge_can");
  rack = load("rack_bowl");
}, 60_000);

/** Hold a target for `s` seconds; returns the verdict if one came. */
function hold(target: [number, number, number], pinch: number, s: number, on = sim) {
  let v = null;
  for (let i = 0; i < s * 20 && !v; i++) v = on.advance({ target, pinch }, 0.05);
  return v;
}

// bowl at (0.45, -0.18) on the 0.75 m table; its near rim (towards the robot) at x = 0.375
const RIM: [number, number, number] = [0.375, -0.18, 0.8];
const above = (dz: number): [number, number, number] => [RIM[0], RIM[1], RIM[2] + dz];

describe("teleop: pick up the bowl", () => {
  it("reaching the rim, closing and lifting is done", () => {
    sim.reset();
    expect(hold(above(0.08), 0, 3)).toBeNull();
    expect(hold(above(0.0), 0, 2)).toBeNull();
    expect(sim.featureDistance()).toBeLessThan(0.025);
    expect(hold(above(0.0), 1, 1)).toBeNull();
    expect(sim.state().grasped).toBe(true);
    const v = hold(above(0.12), 1, 4);
    expect(v?.outcome).toBe("done");
    expect(v?.misses).toBe(0);
    // the attempt's trajectory at 10 Hz: from the first input to the verdict, grasped at the end
    const tr = sim.trajectory;
    expect(tr.length).toBeGreaterThan(50);
    expect(tr[0]?.t).toBe(0);
    expect(tr.at(-1)?.grasped).toBe(true);
    expect((tr.at(-1)?.itemPos[2] ?? 0) - 0.75).toBeGreaterThan(0.05);
  }, 60_000);

  it("closing the hand 6 cm from the rim is a miss, and no grasp", () => {
    sim.reset();
    hold(above(0.06), 0, 3);
    hold(above(0.06), 1, 1);
    expect(sim.state().grasped).toBe(false);
    expect(sim.monitor.misses).toBe(1);
    expect(sim.monitor.verdict).toBeNull();
  }, 60_000);

  it("pushing the hand into the table is a collision", () => {
    sim.reset();
    hold([0.42, -0.35, 0.85], 0, 2);
    const v = hold([0.42, -0.35, 0.72], 0, 3);
    expect(sim.pressN).toBeGreaterThan(0);
    expect(v?.outcome).toBe("collision");
  }, 60_000);

  it("letting go in the air is a drop", () => {
    sim.reset();
    hold(above(0.08), 0, 3);
    hold(above(0.0), 0, 2);
    hold(above(0.0), 1, 1);
    hold(above(0.04), 1, 0.5);
    const v = hold(above(0.04), 0, 2);
    expect(v?.outcome).toBe("dropped");
  }, 60_000);
});

// can on the robot-friendly fridge's 1.05 m shelf, fridge front at x = 0.20; grip 10 cm up the can
describe("teleop: take a can from the fridge", () => {
  // the corridor between the can top (1.17 m) and the shelf above (1.33 m) is tight: entering with
  // the pad higher than about 1.18 m scrapes the wrist on the shelf above (a collision)
  const GRIP: [number, number, number] = [0.32, -0.08, 1.051 + 0.102];
  const IN = 1.175;
  function reachAndGrip() {
    can.reset();
    hold([0.1, -0.08, IN], 0, 3, can);
    hold([GRIP[0], GRIP[1], IN], 0, 2, can);
    hold(GRIP, 0, 2, can);
    expect(can.featureDistance()).toBeLessThan(0.025);
    hold(GRIP, 1, 1, can);
    expect(can.state().grasped).toBe(true);
    hold([GRIP[0], GRIP[1], IN], 1, 1, can);
  }

  it("rising in front, entering low, gripping and pulling it out is done", () => {
    reachAndGrip();
    const v = hold([0.1, GRIP[1], IN], 1, 4, can);
    expect(v?.outcome).toBe("done");
  }, 60_000);

  it("lifted but still in the fridge is not done yet", () => {
    reachAndGrip();
    expect(can.monitor.verdict).toBeNull();
    expect(can.monitor.status).toMatch(/bring it out/);
  }, 60_000);

  it("entering too high scrapes the shelf above", () => {
    can.reset();
    hold([0.1, -0.08, 1.205], 0, 3, can);
    expect(hold([GRIP[0], GRIP[1], 1.205], 0, 2, can)?.outcome).toBe("collision");
  }, 60_000);
});

// bowl in the upper dishwasher rack at 0.55 m (near edge 0.20 m ahead, walls 10 cm); grasped at the
// far rim (x = 0.34 + 0.075): at the near rim the open thumb hits the rack's front wall. Done when
// lifted 12 cm, clear of the walls
describe("teleop: unload a bowl from the dishwasher rack", () => {
  const RIM: [number, number, number] = [0.415, -0.1, 0.601];
  it("reaching down to the far rim, closing and lifting clear of the walls is done", () => {
    rack.reset();
    hold([RIM[0], RIM[1], 0.75], 0, 3, rack);
    hold(RIM, 0, 2, rack);
    expect(rack.featureDistance()).toBeLessThan(0.025);
    hold(RIM, 1, 1, rack);
    expect(rack.state().grasped).toBe(true);
    const v = hold([RIM[0], RIM[1], 0.8], 1, 4, rack);
    expect(v?.outcome).toBe("done");
  }, 60_000);

  it("going down at the near rim puts the thumb on the rack's front wall", () => {
    rack.reset();
    hold([0.265, -0.1, 0.75], 0, 3, rack);
    expect(hold([0.265, -0.1, 0.601], 0, 3, rack)?.outcome).toBe("collision");
  }, 60_000);
});
