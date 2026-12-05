/// <reference types="node" />
// Live physics in Node: the measured skill programs run in the exported scenes of their measured
// situations, as the browser runs them, and an operator can take over and give back.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import loadMujoco from "@mujoco/mujoco";
import { beforeAll, describe, expect, it } from "vitest";
import { LiveSim, type SceneMeta } from "../../src/app/live/physics";
import type { Command, Vec3 } from "../../src/app/teleop/command";
import g1 from "../../src/data/g1/skills.json";

const dir = join(import.meta.dirname, "..", "..", "public", "live");
let mj: Awaited<ReturnType<typeof loadMujoco>>;
const meshes: Record<string, Uint8Array> = {};
const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf-8")) as Record<
  string,
  ({ scene: string } & Record<string, number>)[]
>;

beforeAll(async () => {
  mj = await loadMujoco();
  for (const f of readdirSync(join(dir, "meshes")))
    meshes[`meshes/${f}`] = new Uint8Array(readFileSync(join(dir, "meshes", f)));
}, 60_000);

function load(scene: string, seed = 1): LiveSim {
  const meta = JSON.parse(readFileSync(join(dir, `${scene}.json`), "utf-8")) as SceneMeta;
  const xml = readFileSync(join(dir, `${scene}.xml`), "utf-8");
  const source = (g1.skills as Record<string, { source: string }>)[meta.skill]?.source ?? "";
  return new LiveSim(mj, xml, meshes, meta, source, seed);
}

const IDLE: Command = { right: { pinch: 0 } };

/** Run until the verdict (or `s` seconds); records the program lines seen. */
function runOut(sim: LiveSim, s = 40, cmd: Command = IDLE) {
  const lines = new Set<number>();
  let v = null;
  for (let i = 0; i < s * 20 && !v; i++) {
    v = sim.advance(cmd, 0.05);
    const l = sim.state().line;
    if (l) lines.add(l);
  }
  return { v, lines };
}

function scene(skill: string, keys: Record<string, number>): string {
  const e = index[skill]?.find((b) => Object.entries(keys).every(([k, v]) => b[k] === v));
  if (!e) throw new Error(`no scene for ${skill} ${JSON.stringify(keys)}`);
  return e.scene;
}

describe("live scenes", () => {
  it("has a scene for every measured bin of the live skills", () => {
    for (const [skill, bins] of Object.entries(index)) {
      const measured = (g1.skills as Record<string, { bins: unknown[] }>)[skill]?.bins ?? [];
      expect(bins.length, skill).toBe(measured.length);
    }
    expect(Object.keys(index).sort()).toEqual(
      [
        "fillWater",
        "loadDishes",
        "pickBoard",
        "pickDishes",
        "pickKnife",
        "putAwayDishes",
        "serveDrink",
        "takeDrink",
        "unloadDishes",
        "waterPlant",
      ].sort(),
    );
  });
});

describe("the program drives", () => {
  it("picks a bowl where the measured program succeeds 20 of 20, line by line", () => {
    const sim = load(scene("pickDishes", { forwardM: 0.45, lateralM: 0.15 }));
    const { v, lines } = runOut(sim);
    expect(v?.outcome, v?.why).toBe("ok");
    expect(sim.state().grasped).toBe(true);
    expect(lines.size).toBeGreaterThan(5);
    expect(sim.teleop).toBe(false);
  }, 120_000);

  it("picks the knife off the board, the pinch turned across its handle", () => {
    const sim = load(scene("pickKnife", { counterH: 0.9 }));
    const { v } = runOut(sim);
    expect(v?.outcome, v?.why).toBe("ok");
    expect(sim.state().grasped).toBe(true);
  }, 120_000);

  it("hands a held can into the resident's palm", () => {
    const sim = load(scene("serveDrink", { handH: 0.7 }));
    expect(sim.state().grasped).toBe(true); // starts with the can in the hand
    const { v } = runOut(sim);
    expect(v?.outcome, v?.why).toBe("ok");
  }, 120_000);

  it("stops at an unreachable move on a shelf the measurement never reached", () => {
    const sim = load(scene("putAwayDishes", { shelfH: 1.8 }));
    const { v } = runOut(sim);
    expect(["unreachable", "collision", "miss"]).toContain(v?.outcome);
    expect(v?.outcome).not.toBe("ok");
  }, 120_000);

  it("ends every live skill's program with a measured outcome class", () => {
    for (const skill of Object.keys(index)) {
      const first = index[skill]?.[0];
      if (!first) continue;
      const { v } = runOut(load(first.scene, 7));
      expect(["ok", "miss", "collision", "unreachable"], skill).toContain(v?.outcome);
    }
  }, 240_000);
});

describe("an operator takes over", () => {
  it("drives the hand, and handing back lets the re-entrant program finish the pick", () => {
    const sim = load(scene("pickDishes", { forwardM: 0.45, lateralM: 0.15 }));
    // let the program reach the rim and grasp (about half the program), then take over
    for (let i = 0; i < 400 && !sim.state().grasped; i++) sim.advance(IDLE, 0.05);
    expect(sim.state().grasped).toBe(true);
    sim.takeOver();
    expect(sim.state().driver).toBe("operator");
    const up: Command = { right: { vel: [0, 0, 0.05] as Vec3, pinch: 1 } };
    sim.advance(up, 0.3); // a little up, still holding
    expect(sim.state().grasped).toBe(true);
    sim.giveBack();
    expect(sim.state().driver).toBe("program");
    const { v } = runOut(sim);
    expect(v?.outcome, v?.why).toBe("ok");
    expect(sim.teleop).toBe(true);
  }, 120_000);

  it("an operator who opens the hand in the air drops the bowl: a miss with the cause", () => {
    const sim = load(scene("putAwayDishes", { shelfH: 0.9 }));
    sim.takeOver();
    sim.advance({ right: { vel: [0, 0, 0.1], pinch: 1 } }, 0.5);
    const { v } = runOut(sim, 10, { right: { pinch: 0 } });
    expect(v?.outcome).toBe("miss");
    expect(v?.why).toMatch(/let go in the air|tipped/);
    expect(sim.trajectory.length).toBeGreaterThan(3);
  }, 120_000);
});

describe("the live gate", () => {
  it("names every scene, with the live program's own count", () => {
    const gate = JSON.parse(readFileSync(join(dir, "parity.json"), "utf-8")) as {
      scenes: Record<string, { enabled: boolean; liveOk: number; liveN: number }>;
    };
    for (const entries of Object.values(index))
      for (const e of entries) expect(gate.scenes[e.scene], e.scene).toBeDefined();
    // the house's main live situations: a bowl at the table, the robot-friendly fridge shelf
    expect(gate.scenes[scene("pickDishes", { forwardM: 0.45, lateralM: 0.15 })]?.enabled).toBe(
      true,
    );
    expect(gate.scenes[scene("takeDrink", { shelfH: 1.05 })]?.enabled).toBe(true);
  });
});

describe("taking over keeps the grip", () => {
  it("a held can stays held until the operator's pinch input changes", () => {
    const sim = load(scene("serveDrink", { handH: 0.7 }));
    expect(sim.state().grasped).toBe(true);
    sim.takeOver();
    sim.advance({ right: { pinch: 0 } }, 1); // touch / keys send 0 until a button is pressed
    expect(sim.state().grasped).toBe(true);
    sim.advance({ right: { pinch: 0.9 } }, 0.5); // Grip: the input changed, the hand follows it
    sim.advance({ right: { pinch: 0 } }, 1); // Open: lets go
    expect(sim.state().grasped).toBe(false);
  }, 120_000);
});

describe("watering, two-handed", () => {
  it("fills the can: the right hand holds it under the tap, the left pushes the lever", () => {
    const sim = load(scene("fillWater", { sinkH: 0.9 }));
    expect(sim.meta.two_arm).toBe(true);
    let flowed = false;
    let left = 0;
    let v = null;
    for (let i = 0; i < 60 * 20 && !v; i++) {
      v = sim.advance(IDLE, 0.05);
      const st = sim.state();
      if (st.water?.into) flowed = true;
      if (st.left) left = Math.max(left, st.left.target[0]);
    }
    expect(v?.outcome, v?.why).toBe("ok");
    expect(flowed).toBe(true);
    expect(left).toBeGreaterThan(0.2); // the left hand went forward to the lever
    const w = sim.state().water;
    expect(w?.can).toBeGreaterThan(0.8);
    expect(w?.flow).toBe(0); // the lever sprang back: the tap is off
  }, 180_000);

  it("waters the plant: tips the can over the pot, upright again", () => {
    const sim = load(scene("waterPlant", { potH: 0.3 }));
    const { v } = runOut(sim, 40);
    expect(v?.outcome, v?.why).toBe("ok");
    const w = sim.state().water;
    expect(w?.poured).toBeGreaterThan(0.5);
    expect(w?.spilled).toBeLessThanOrEqual(0.15);
  }, 120_000);

  it("an operator's left hand pushes the lever down and the tap runs", () => {
    const sim = load(scene("fillWater", { sinkH: 0.9 }));
    sim.takeOver();
    const lever = sim.meta.task.lever as Vec3;
    const rest = sim.state().left?.target as Vec3;
    const hold = (left: Vec3, s: number) => {
      for (let i = 0; i < s * 20; i++)
        sim.advance({ right: { pinch: 1 }, left: { target: left, pinch: 1 } }, 0.05);
    };
    hold([rest[0], lever[1], lever[2] + 0.1], 2); // up beside the counter
    hold([lever[0], lever[1], lever[2] + 0.04], 1.5); // over the lever
    expect(sim.state().water?.flow).toBe(0);
    hold([lever[0], lever[1], lever[2] - 0.05], 1.5); // push it down
    expect(sim.state().verdict, sim.state().verdict?.why).toBeNull();
    expect(sim.state().lever ?? 1).toBeLessThan(0);
    expect(sim.state().water?.flow).toBeGreaterThan(0);
  }, 120_000);

  it("tilting the held can pours: away from the pot it spills", () => {
    const sim = load(scene("waterPlant", { potH: 0.3 }));
    sim.takeOver();
    for (let i = 0; i < 40; i++) sim.advance({ right: { pinch: 1 }, tilt: 0.8 }, 0.05);
    const w = sim.state().water;
    expect(w?.can).toBeLessThan(1);
    expect(w?.spilled).toBeGreaterThan(0);
    expect(w?.poured).toBe(0);
  }, 120_000);
});
