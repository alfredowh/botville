// Live physics vs the measurement: run every live scene's skill program (public/live, the same
// program files) with several seeds in MuJoCo WebAssembly, as the browser does, and put the
// outcome counts next to the measured ones of the same bin. Writes docs/results/live-parity.{json,md}
// and the gate public/live/parity.json: a situation runs live in the house only where live physics
// does not fail what the measurement mostly does (the live body is held still, so reaches the
// measured whole-body IK makes by leaning or bending the knees fail live); elsewhere the measured
// rollout plays.
//
//   npm run bench:live            (8 seeds per scene, a few minutes)
//   npm run bench:live -- 3       (3 seeds)
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import loadMujoco from "@mujoco/mujoco";
import { LiveSim, type SceneMeta } from "../src/app/live/physics";
import { OUTCOMES, type Outcome } from "../src/core/measured";
import g1 from "../src/data/g1/skills.json";

const root = join(import.meta.dirname, "..");
const dir = join(root, "public", "live");
const seeds = Number(process.argv[2] ?? 8);
const skills = g1.skills as unknown as Record<
  string,
  { source: string; bins: (Record<string, unknown> & Record<Outcome, number> & { n: number })[] }
>;

const mj = await loadMujoco();
const meshes: Record<string, Uint8Array> = {};
for (const f of readdirSync(join(dir, "meshes")))
  meshes[`meshes/${f}`] = new Uint8Array(readFileSync(join(dir, "meshes", f)));
const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf-8")) as Record<
  string,
  ({ scene: string } & Record<string, number>)[]
>;

interface Row {
  skill: string;
  scene: string;
  bin: Record<string, number>;
  /** runs live in the house */
  enabled: boolean;
  live: Record<Outcome, number> & { n: number };
  measured: Record<Outcome, number> & { n: number };
  why: string[];
}
const rows: Row[] = [];
const t0 = Date.now();
for (const [skill, entries] of Object.entries(index)) {
  for (const e of entries) {
    const meta = JSON.parse(readFileSync(join(dir, `${e.scene}.json`), "utf-8")) as SceneMeta;
    const xml = readFileSync(join(dir, `${e.scene}.xml`), "utf-8");
    const live = { ok: 0, miss: 0, collision: 0, unreachable: 0, n: 0 };
    const why = new Set<string>();
    for (let s = 1; s <= seeds; s++) {
      const sim = new LiveSim(mj, xml, meshes, meta, skills[skill]?.source ?? "", 1000 + s);
      let v = null;
      for (let i = 0; i < 1200 && !v; i++) v = sim.advance({ right: { pinch: 0 } }, 0.05);
      const o: Outcome = v?.outcome ?? "miss";
      live[o]++;
      live.n++;
      if (o !== "ok")
        why.add((v?.why ?? "no verdict in 60 s").replace(/ [\d.]+ (cm|degrees)/g, ""));
      sim.dispose();
    }
    const b = skills[skill]?.bins.find((x) =>
      Object.entries(meta.bin).every(([k, v]) => x[k] === v),
    );
    const measured = { ok: 0, miss: 0, collision: 0, unreachable: 0, n: 0 };
    if (b) for (const o of [...OUTCOMES, "n"] as const) measured[o] = b[o];
    const enabled = !(measured.ok * 2 >= measured.n && live.ok * 2 < live.n);
    rows.push({ skill, scene: e.scene, bin: meta.bin, enabled, live, measured, why: [...why] });
    console.log(
      skill,
      JSON.stringify(meta.bin),
      "live",
      live.ok,
      "/",
      live.n,
      "measured",
      measured.ok,
      "/",
      measured.n,
    );
  }
}

// agreement: a bin agrees when live and measured are both mostly ok (>= 50%) or both mostly not
const agree = rows.filter((r) => r.live.ok * 2 >= r.live.n === r.measured.ok * 2 >= r.measured.n);
const dirty = execSync("git status --porcelain -- src measure public/live", { cwd: root })
  .toString()
  .trim();
const commit = `${execSync("git rev-parse --short HEAD", { cwd: root }).toString().trim()}${dirty ? " + uncommitted changes" : ""}`;
const enabledN = rows.filter((r) => r.enabled).length;
const out = {
  generated: new Date().toISOString(),
  commit,
  seedsPerScene: seeds,
  seconds: Math.round((Date.now() - t0) / 1000),
  note: "Live: the skill programs in MuJoCo WebAssembly with the live simplifications (pelvis and legs rigid, waist on springs, the hand follows a weld target without motor torque limits), judged by the measurement's rule. Measured: 20 rollouts per bin with whole-body IK and motor limits (measure/g1). Simulation results, not a real robot.",
  agreeingBins: agree.length,
  liveInHouse: enabledN,
  bins: rows.length,
  rows,
};
writeFileSync(
  join(root, "docs", "results", "live-parity.json"),
  `${JSON.stringify(out, null, 1)}\n`,
);
const pct = (k: number, n: number) => (n ? `${k}/${n}` : "–");
const md = [
  "# Live physics vs measurement",
  "",
  `Generated ${out.generated.slice(0, 10)} at commit \`${commit}\` by \`npm run bench:live\` (${seeds} seeds per scene, ${out.seconds} s).`,
  "",
  out.note,
  "",
  `**${agree.length} of ${rows.length} bins agree** (live and measured both succeed in at least half the runs, or both do not). **${enabledN} of ${rows.length} run live in the house**: all but those where live physics fails what the measurement mostly does; there the measured rollout plays.`,
  "",
  "| Skill | Situation | Live ok | Measured ok | Live in the house | Live failures |",
  "| --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (r) =>
      `| ${r.skill} | ${Object.entries(r.bin)
        .map(([k, v]) => `${k} ${v}`)
        .join(
          ", ",
        )} | ${pct(r.live.ok, r.live.n)} | ${pct(r.measured.ok, r.measured.n)} | ${r.enabled ? "yes" : "no"} | ${r.why.join("; ") || "–"} |`,
  ),
  "",
].join("\n");
writeFileSync(join(root, "docs", "results", "live-parity.md"), md);
const gate = Object.fromEntries(
  rows.map((r) => [r.scene, { enabled: r.enabled, liveOk: r.live.ok, liveN: r.live.n }]),
);
writeFileSync(
  join(dir, "parity.json"),
  `${JSON.stringify({ commit, seedsPerScene: seeds, scenes: gate }, null, 1)}\n`,
);
console.log(`wrote docs/results/live-parity.{json,md}: ${agree.length}/${rows.length} bins agree`);
