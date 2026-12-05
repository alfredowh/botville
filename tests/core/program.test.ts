import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type ApiFn,
  execute,
  ProgramError,
  parseProgram,
  type Run,
  type Value,
} from "../../src/core/program";

const DIR = join(__dirname, "../../measure/g1/programs");
const programs = readdirSync(DIR).filter((f) => f.endsWith(".py"));

/** Run a program to the end with this API; returns the variables and the number of yields. */
function runAll(src: string, api: Record<string, Value>): { run: Run; yields: number } {
  const run: Run = { line: 0, vars: {} };
  const g = execute(parseProgram(src), api, run);
  let yields = 0;
  while (!g.next().done) yields++;
  return { run, yields };
}

/** A fake robot: records calls, every motion yields twice (two physics chunks). */
function fakeRobot(holding: boolean) {
  const calls: string[] = [];
  let held = holding;
  const motion = (name: string, after?: () => void): ApiFn =>
    function* (args) {
      calls.push(`${name}(${JSON.stringify(args[0] ?? null)})`);
      yield;
      yield;
      after?.();
      return null;
    };
  const api: Record<string, Value> = {
    task: {
      ready: [0.2, -0.24, 0.97],
      carry: [0.24, -0.26, 0.95],
      spot: [0.34, 0, 1.1],
      front_x: 0.16,
      wall_top: 0.65,
      bin_top: 0.7,
      bag_h: 0.6,
    },
    look: () => ({ xyz: [0.45, -0.15, 0.75], kind: "bowl", camera: "head" }),
    rim_grip: ([b]) => {
      const p = b as number[];
      return [[p[0] ?? 0, (p[1] ?? 0) + 0.08, (p[2] ?? 0) + 0.06], "R"];
    },
    top_grip: ([it]) => {
      const p = (it as { xyz: number[] }).xyz;
      return [[p[0] ?? 0, p[1] ?? 0, (p[2] ?? 0) + 0.1], "R"];
    },
    top_pinch: () => "R",
    move: motion("move"),
    carry_to: motion("carry_to"),
    close_hand: motion("close", () => {
      held = true;
    }),
    open_hand: motion("open", () => {
      held = false;
    }),
    hold: motion("hold"),
    holding: () => held,
    pad: () => [0.4, -0.1, 0.9],
    offset: ([p], kw) => {
      const q = p as number[];
      return [
        (q[0] ?? 0) + ((kw.dx as number) ?? 0),
        (q[1] ?? 0) + ((kw.dy as number) ?? 0),
        (q[2] ?? 0) + ((kw.dz as number) ?? 0),
      ];
    },
  };
  return { api, calls };
}

describe("skill program interpreter", () => {
  it.each(programs)("parses %s", (f) => {
    expect(() => parseProgram(readFileSync(join(DIR, f), "utf-8"))).not.toThrow();
  });

  it("runs pick_bowl from scratch: grasp, lift, carry", () => {
    const src = readFileSync(join(DIR, "pick_bowl.py"), "utf-8");
    const { api, calls } = fakeRobot(false);
    const { run, yields } = runAll(src, api);
    expect(calls[0]).toBe("move([0.2,-0.24,0.97])");
    expect(calls).toContain("close(null)");
    expect(calls.at(-1)).toBe("move([0.24,-0.26,0.95])");
    expect(run.vars.result).toBe(true);
    expect(yields).toBe(calls.length * 2);
  });

  it("re-entrant: pick_bowl handed back while holding skips the grasp", () => {
    const src = readFileSync(join(DIR, "pick_bowl.py"), "utf-8");
    const { api, calls } = fakeRobot(true);
    runAll(src, api);
    expect(calls).not.toContain("close(null)");
    expect(calls).toEqual(["move([0.4,-0.1,0.9500000000000001])", "move([0.24,-0.26,0.95])"]);
  });

  it("re-entrant: a place program after the item was let go only retreats", () => {
    const src = readFileSync(join(DIR, "put_bowl_on_shelf.py"), "utf-8");
    const { api, calls } = fakeRobot(false);
    const { run } = runAll(src, api);
    expect(calls.some((c) => c.startsWith("carry_to"))).toBe(false);
    expect(run.vars.result).toBe(true);
  });

  it("tracks the executing line", () => {
    const run: Run = { line: 0, vars: {} };
    const lines: number[] = [];
    const api: Record<string, Value> = {
      step: function* () {
        yield;
        return null;
      },
    };
    const g = execute(parseProgram("x = 1\n\n# note\nstep()\nif x > 0:\n    step()\n"), api, run);
    while (!g.next().done) lines.push(run.line);
    expect(lines).toEqual([4, 6]);
  });

  it("evaluates expressions like Python", () => {
    const { run } = runAll(
      "a, b = 1, 2\nc = [a + b * 2, -a, 7 / 2]\nd = not (a > b) and c[0] == 5\ne = math.sqrt(16) + abs(-1)\nf = [1, 2] + [3]\ng = c[-1]\n",
      {},
    );
    expect(run.vars.c).toEqual([5, -1, 3.5]);
    expect(run.vars.d).toBe(true);
    expect(run.vars.e).toBe(5);
    expect(run.vars.f).toEqual([1, 2, 3]);
    expect(run.vars.g).toBe(3.5);
  });

  it("rejects what skill programs may not do, with the line", () => {
    expect(() => parseProgram("x = 1\nimport os\n")).toThrow(/line 2/);
    expect(() => parseProgram("while True:\n    x = 1\n")).toThrow(ProgramError);
    expect(() => runAll("x = task.__class__\n", { task: {} })).toThrow(/not allowed/);
    expect(() => runAll("y = undefined_name\n", {})).toThrow(/not defined/);
  });
});
