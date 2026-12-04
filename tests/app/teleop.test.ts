/// <reference types="node" />
// Scripted teleop in Node: the same physics and monitor the browser runs, driven by a script.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import loadMujoco from "@mujoco/mujoco";
import { beforeAll, describe, expect, it } from "vitest";
import { type Meta, TeleopSim } from "../../src/app/teleop/sim";
import { PICK_BOWL } from "../../src/core/teleop";

const dir = join(import.meta.dirname, "..", "..", "public", "teleop", "scene");
let sim: TeleopSim;

beforeAll(async () => {
  const mj = await loadMujoco();
  const meshes: Record<string, Uint8Array> = {};
  for (const f of readdirSync(join(dir, "meshes")))
    meshes[`meshes/${f}`] = new Uint8Array(readFileSync(join(dir, "meshes", f)));
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf-8")) as Meta;
  sim = new TeleopSim(
    mj,
    readFileSync(join(dir, "table_bowl.xml"), "utf-8"),
    meshes,
    meta,
    PICK_BOWL,
  );
}, 60_000);

/** Hold a target for `s` seconds; returns the verdict if one came. */
function hold(target: [number, number, number], pinch: number, s: number) {
  let v = null;
  for (let i = 0; i < s * 20 && !v; i++) v = sim.advance({ target, pinch }, 0.05);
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
