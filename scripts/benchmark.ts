// G1 benchmark: how one, two or three G1s keep Botville's homes, as furnished and robot-friendly.
// Two households: the comfort benchmark (fixed meal times, random drink requests, real time, the
// numbers comparable since v0.6) and Miko and Mika's household as played in the app (needs and mood on the
// 30-minute day). Writes the raw runs (JSON), a markdown report and two SVG charts. Every number
// in the README comes from these files.
//   npm run bench               (10 seeds; the homes and speed sections use 5)
//   npm run bench -- --seeds 3
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BENCH_FLEETS,
  type DayOptions,
  type FleetSummary,
  fleetLabel,
  type MoodSummary,
  referenceWorkloadMin,
  runDay,
  runMoodDay,
  scaledSpecs,
  summarize,
  summarizeMood,
  TASK_TITLES,
} from "../src/core/benchmark";
import { FRIENDLY } from "../src/core/catalog";
import { findBin, MODELS, outcomeReason, situationFor, situationWords } from "../src/core/measured";
import { ROBOT_SPECS } from "../src/core/robots";
import { PRESETS, robotFriendly, starterApartment } from "../src/core/scenario";
import { SKILLS } from "../src/core/skills";
import type { Layout } from "../src/core/types";

const g1 = MODELS.g1 as NonNullable<typeof MODELS.g1> & {
  spec: { payloadBinH?: number };
};

const args = process.argv.slice(2);
const seedsArg = args.indexOf("--seeds");
const nSeeds = seedsArg >= 0 ? Number(args[seedsArg + 1]) : 10;
const seeds = Array.from({ length: nSeeds }, (_, i) => i + 1);
const fewSeeds = seeds.slice(0, 5);
const root = join(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf-8")) as { version: string };

let commit = "uncommitted";
try {
  commit = execSync("git rev-parse --short HEAD", {
    cwd: root,
    stdio: ["ignore", "pipe", "ignore"],
  })
    .toString()
    .trim();
} catch {
  // not a git checkout
}

const layout = starterApartment();
const friendlyLayout = robotFriendly(layout);
const t0 = performance.now();

function bench(home: Layout, fleets: string[][], ss: number[], opts: DayOptions = {}) {
  return fleets.map((f) => summarize(ss.map((s) => runDay(home, f, s, opts))));
}

// 1. calibration: person-minutes of chores per day
const workload = seeds.map((s) => referenceWorkloadMin(layout, s));
const workloadMean = workload.reduce((a, b) => a + b, 0) / workload.length;
console.log(`reference workload ${workloadMean.toFixed(0)} person-min/day`);

// 2. starter apartment: 0..3 G1s, as furnished and robot-friendly
const furnished = bench(layout, BENCH_FLEETS, seeds);
const friendly = bench(friendlyLayout, BENCH_FLEETS, seeds);
for (const [name, rows] of [
  ["as furnished", furnished],
  ["robot-friendly", friendly],
] as const)
  for (const s of rows)
    console.log(
      `${name.padEnd(15)} ${s.label.padEnd(10)} comfort ${s.avgComfort.mean.toFixed(1)} on-time ${s.servedPct.mean.toFixed(0)}%`,
    );

// 3. every preset home, as furnished and robot-friendly, one and two G1s
const HOME_FLEETS = [["g1"], ["g1", "g1"]];
const homes = PRESETS.map((h) => {
  const l = h.make();
  const r = {
    id: h.id,
    name: l.name,
    size: `${l.width}x${l.height}`,
    furnished: bench(l, HOME_FLEETS, fewSeeds),
    friendly: bench(robotFriendly(l), HOME_FLEETS, fewSeeds),
  };
  console.log(
    `${r.name}: 1 G1 ${r.furnished[0]?.avgComfort.mean.toFixed(1)} -> ${r.friendly[0]?.avgComfort.mean.toFixed(1)} robot-friendly`,
  );
  return r;
});

// 3b. Miko and Mika's household: mood per home, as furnished and robot-friendly, no robot to two G1s
const MOOD_FLEETS = [[], ["g1"], ["g1", "g1"]];
const moodBench = (l: Layout) =>
  MOOD_FLEETS.map((f) => summarizeMood(fewSeeds.map((s) => runMoodDay(l, f, s))));
const moods = PRESETS.map((h) => {
  const l = h.make();
  const r = {
    id: h.id,
    name: l.name,
    furnished: moodBench(l),
    friendly: moodBench(robotFriendly(l)),
  };
  console.log(
    `${r.name} mood: none ${r.friendly[0]?.avgMood.mean.toFixed(1)}, 1 G1 ${r.furnished[1]?.avgMood.mean.toFixed(1)} -> ${r.friendly[1]?.avgMood.mean.toFixed(1)} robot-friendly`,
  );
  return r;
});

// 4. how fast must the G1 be? its work factor scaled, robot-friendly apartment
const g1Factor = ROBOT_SPECS.g1?.workFactor ?? 1;
const SPEED_SCALES = [0.5, 1, 1.5, 2];
const sweep = SPEED_SCALES.map((k) => ({
  scale: k,
  slower: g1Factor * k,
  summaries: bench(friendlyLayout, HOME_FLEETS, fewSeeds, { specs: scaledSpecs(k) }),
}));

// 5. preemption ablation, robot-friendly apartment
const ablation = HOME_FLEETS.map((fleet) => ({
  fleet,
  label: fleetLabel(fleet),
  on: summarize(seeds.map((s) => runDay(friendlyLayout, fleet, s, { preempt: true }))),
  off: summarize(seeds.map((s) => runDay(friendlyLayout, fleet, s, { preempt: false }))),
}));
console.log(`benchmark took ${((performance.now() - t0) / 1000).toFixed(0)} s`);

// ---------------------------------------------------------------- files
const outDir = join(root, "docs", "results");
mkdirSync(outDir, { recursive: true });
const name = `benchmark-v${pkg.version}`;
const meta = {
  version: pkg.version,
  commit,
  date: new Date().toISOString(),
  node: process.version,
  layout: layout.name,
  seeds,
  fewSeeds,
  day: "07:00-23:00, autonomous, preemption on unless stated",
};
writeFileSync(
  join(outDir, `${name}.json`),
  `${JSON.stringify({ meta, workload: { perSeed: workload, mean: workloadMean }, furnished, friendly, homes, moods, sweep, ablation }, null, 1)}\n`,
  "utf-8",
);

const pm = (x: { mean: number; std: number }, d = 1) =>
  `${x.mean.toFixed(d)} ± ${x.std.toFixed(d)}`;
const pct = (x: number) => `${x.toFixed(0)}%`;
const cant = (s: FleetSummary) => s.uncovered.map((u) => TASK_TITLES[u] ?? u).join(", ") || "none";

function measuredRows(): string[] {
  return Object.entries(g1.skills).map(([id, ms]) => {
    const skill = SKILLS[id];
    if (id === "pickDishes") {
      const reach = Math.max(0, ...ms.bins.filter((b) => b.ok > 0).map((b) => b.forwardM ?? 0));
      const n = ms.bins.reduce((a, b) => a + b.n, 0);
      const ok = ms.bins.reduce((a, b) => a + b.ok, 0);
      return `| ${skill?.label ?? id} | bowls on the 0.75 m table, any reachable place | ${ok}/${n} over ${ms.bins.length} places | – | reaches ${reach.toFixed(2)} m in front |`;
    }
    const ctx = situationFor(id, skill?.objectType ?? "");
    const b = findBin(ms, ctx);
    if (!b) return `| ${skill?.label ?? id} | ${situationWords(id, ctx)} | not measured | – | – |`;
    const fails = (["unreachable", "collision", "miss"] as const).filter((o) => b[o] > 0);
    const worst = fails.sort((x, y) => b[y] - b[x])[0];
    return `| ${skill?.label ?? id} | ${situationWords(id, ctx)} | ${b.ok}/${b.n} | ${b.seconds ? `${b.seconds.p50.toFixed(1)} s` : "–"} | ${worst ? `${outcomeReason(id, worst, b)} (${b[worst]})` : "none"} |`;
  });
}

function apartmentRows(setup: string, rows: FleetSummary[]): string[] {
  return rows.map(
    (s) =>
      `| ${setup} | ${s.label} | ${pm(s.avgComfort)} | ${pm(s.minComfort, 0)} | ${s.fleet.length ? pct(s.servedPct.mean) : "–"} | ${s.fleet.length ? pct(s.maxUtilization.mean * 100) : "–"} | ${s.fleet.length ? `${s.unavailableMin.mean.toFixed(0)} min` : "–"} | ${s.helpRequests.mean.toFixed(1)} | ${pm(s.tasksFailed)} | ${cant(s)} |`,
  );
}

const md = [
  `# G1 benchmark, v${pkg.version}`,
  "",
  `One simulated day (07:00 to 23:00) per run, the G1s fully autonomous. Commit \`${commit}\`, ${meta.date.slice(0, 10)}. Raw runs: [\`${name}.json\`](${name}.json). Reproduce: \`npm run bench\`. The G1's measured skills come from physics rollouts; its other numbers and the household workload are assumptions, see [assumptions](../assumptions.md).`,
  "",
  "## Workload calibration",
  "",
  `A person doing every chore in the starter apartment needs **${workloadMean.toFixed(0)} minutes a day** (mean of ${seeds.length} seeds, min ${Math.min(...workload).toFixed(0)}, max ${Math.max(...workload).toFixed(0)}). Chores: dishes, plants, trash, toilet, drinks on request; floors and laundry are not part of Botville since v0.6. For scale: the American Time Use Survey 2024 reports 0.62 h of housework plus 0.13 h of kitchen cleanup per person per day, all chores included.`,
  "",
  `## Starter apartment, as furnished vs robot-friendly (${seeds.length} seeds)`,
  "",
  `Robot-friendly: ${Object.values(FRIENDLY)
    .map((f) => f.label.toLowerCase())
    .join("; ")}.`,
  "",
  "| Home | Robots | Avg comfort | Worst comfort | Drinks on time | Busiest robot | Charging, unavailable | Help requests | Failed jobs | Jobs the G1 can't do |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...apartmentRows("as furnished", furnished),
  ...apartmentRows("robot-friendly", friendly),
  "",
  "_Busiest robot_: share of the day the busiest G1 spent on jobs. _Charging, unavailable_: minutes G1s charged below the resume level (60%), total. _Help requests_: times a G1 asked you after three failed measured attempts. Comfort = 100 minus a weighted mess index (dishes, plants, trash, bathroom, open drink requests), sampled every simulated minute.",
  "",
  `## Three homes (${fewSeeds.length} seeds)`,
  "",
  "Average comfort (drinks on time), as furnished → robot-friendly.",
  "",
  `| Robots | ${homes.map((h) => `${h.name} (${h.size})`).join(" | ")} |`,
  `| --- | ${homes.map(() => "---").join(" | ")} |`,
  ...HOME_FLEETS.map((f, i) => {
    const cells = homes.map((h) => {
      const a = h.furnished[i] as FleetSummary;
      const b = h.friendly[i] as FleetSummary;
      return `${a.avgComfort.mean.toFixed(1)} (${pct(a.servedPct.mean)}) → ${b.avgComfort.mean.toFixed(1)} (${pct(b.servedPct.mean)})`;
    });
    return `| ${fleetLabel(f)} | ${cells.join(" | ")} |`;
  }),
  "",
  `## Miko and Mika's household: mood (${fewSeeds.length} seeds)`,
  "",
  "The household as played in the app: the resident's needs and activities make the jobs, on the 30-minute day (a 16-hour day in 30 real minutes; the G1 moves and its measured skills run at real speed). Mood 0 to 100 (50 plus its reasons: tidiness, prompt drinks, meals, sleep, low needs), mean over the waking day, as furnished → robot-friendly; drinks brought in brackets. The resident's rates are assumptions (docs/assumptions.md).",
  "",
  `| Robots | ${moods.map((h) => h.name).join(" | ")} |`,
  `| --- | ${moods.map(() => "---").join(" | ")} |`,
  ...MOOD_FLEETS.map((f, i) => {
    const cells = moods.map((h) => {
      const a = h.furnished[i] as MoodSummary;
      const b = h.friendly[i] as MoodSummary;
      return f.length === 0
        ? `${b.avgMood.mean.toFixed(1)} ± ${b.avgMood.std.toFixed(1)}`
        : `${a.avgMood.mean.toFixed(1)} (${pct(a.servedPct.mean)}) → ${b.avgMood.mean.toFixed(1)} (${pct(b.servedPct.mean)})`;
    });
    return `| ${fleetLabel(f)} | ${cells.join(" | ")} |`;
  }),
  "",
  `Lowest mood of the day with one robot-friendly G1: ${moods.map((h) => `${h.name} ${(h.friendly[1] as MoodSummary).minMood.mean.toFixed(0)}`).join(", ")}. Busiest G1's share of the day on jobs: ${moods.map((h) => `${h.name} ${pct((h.friendly[1] as MoodSummary).maxUtilization.mean * 100)}`).join(", ")}.`,
  "",
  `## How fast must the G1 be? (robot-friendly apartment, ${fewSeeds.length} seeds)`,
  "",
  "The G1's time for an assumed skill relative to a person, scaled (measured skills keep their measured time). Average comfort (drinks on time).",
  "",
  `| Robots | ${sweep.map((w) => `${w.slower}× slower`).join(" | ")} |`,
  `| --- | ${sweep.map(() => "---").join(" | ")} |`,
  ...HOME_FLEETS.map((f, i) => {
    const cells = sweep.map((w) => {
      const s = w.summaries[i] as FleetSummary;
      return `${s.avgComfort.mean.toFixed(1)} (${pct(s.servedPct.mean)})`;
    });
    return `| ${fleetLabel(f)} | ${cells.join(" | ")} |`;
  }),
  "",
  "## The G1's measured skills in Botville's homes",
  "",
  `Each skill is a program run in MuJoCo physics (\`measure/g1/programs\`, ${g1.generatedBy.seedsPerBin} rollouts per situation, palm-down top pinch); Botville looks up the situation its homes present. Skills not listed use the assumed success rate and 4× a person's time.`,
  "",
  "| Skill | Situation in Botville | Rollouts ok | Motion time (median) | Main failure |",
  "| --- | --- | --- | --- | --- |",
  ...measuredRows(),
  "",
  `G1 spec from the rollouts: highest shelf ${g1.spec.maxShelfH ?? "–"} m, payload ${g1.spec.payloadKg ?? "–"} kg (trash bag lifted clear of a ${g1.spec.payloadBinH ?? "–"} m bin in at least half the rollouts).`,
  "",
  `## Urgent requests may interrupt other jobs: on vs off (robot-friendly apartment, ${seeds.length} seeds)`,
  "",
  "| Robots | Drinks on time (on / off) | Avg comfort (on / off) | Jobs done (on / off) | Interruptions per day |",
  "| --- | --- | --- | --- | --- |",
  ...ablation.map(
    (a) =>
      `| ${a.label} | ${pct(a.on.servedPct.mean)} / ${pct(a.off.servedPct.mean)} | ${a.on.avgComfort.mean.toFixed(1)} / ${a.off.avgComfort.mean.toFixed(1)} | ${a.on.tasksDone.mean.toFixed(1)} / ${a.off.tasksDone.mean.toFixed(1)} | ${a.on.preemptions.mean.toFixed(1)} |`,
  ),
  "",
].join("\n");
writeFileSync(join(outDir, `${name}.md`), md, "utf-8");

// ---------------------------------------------------------------- charts (no dependencies)
const INK = "#1d2730";
const MUTED = "#6a7682";
const GRID = "#e3e7ea";
const GRAY = "#9aa3ab";
const GREEN = "#1baf7a";
const font = `font-family="Inter, system-ui, sans-serif"`;

// comfort per home and robot count: as furnished (gray) → robot-friendly (green)
function homesChart(): string {
  const W = 760;
  const L = 250;
  const R = 30;
  const T = 70;
  const rowH = 34;
  const rows = homes.flatMap((h) =>
    HOME_FLEETS.map((f, i) => ({
      label: `${h.name}, ${fleetLabel(f)}`,
      a: (h.furnished[i] as FleetSummary).avgComfort.mean,
      b: (h.friendly[i] as FleetSummary).avgComfort.mean,
    })),
  );
  const H = T + rows.length * rowH + 50;
  const lo = Math.floor(Math.min(...rows.map((r) => Math.min(r.a, r.b))) / 10) * 10;
  const x0 = Math.min(70, lo);
  const x1 = 100;
  const x = (v: number) => L + ((Math.max(x0, v) - x0) / (x1 - x0)) * (W - L - R);
  const parts: string[] = [];
  for (let v = x0; v <= x1; v += 10)
    parts.push(
      `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 10}" y2="${H - 40}" stroke="${GRID}"/><text x="${x(v)}" y="${H - 22}" text-anchor="middle" font-size="12" fill="${MUTED}">${v}</text>`,
    );
  parts.push(
    `<circle cx="${L + 6}" cy="50" r="5" fill="${GRAY}"/><text x="${L + 16}" y="54" font-size="12" fill="${INK}">as furnished</text>`,
    `<circle cx="${L + 136}" cy="50" r="5" fill="${GREEN}"/><text x="${L + 146}" y="54" font-size="12" fill="${INK}">robot-friendly</text>`,
  );
  rows.forEach((r, i) => {
    const y = T + i * rowH + rowH / 2;
    parts.push(
      `<text x="${L - 12}" y="${y + 4}" text-anchor="end" font-size="13" fill="${INK}">${r.label}</text>`,
      `<line x1="${x(r.a)}" x2="${x(r.b)}" y1="${y}" y2="${y}" stroke="${GRID}" stroke-width="3"/>`,
      `<circle cx="${x(r.a)}" cy="${y}" r="6" fill="${GRAY}" stroke="#fff" stroke-width="2"><title>${r.label}, as furnished: ${r.a.toFixed(1)}</title></circle>`,
      `<circle cx="${x(r.b)}" cy="${y}" r="6" fill="${GREEN}" stroke="#fff" stroke-width="2"><title>${r.label}, robot-friendly: ${r.b.toFixed(1)}</title></circle>`,
    );
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${font}>
<title>Botville v${pkg.version}: G1 comfort per home</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="26" font-size="16" font-weight="700" fill="${INK}">The G1 in three homes: average comfort, as furnished vs robot-friendly</text>
${parts.join("\n")}
<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="${MUTED}">${fewSeeds.length} seeds per dot · v${pkg.version} (${commit}) · G1 skills measured in physics, the rest assumed</text>
</svg>
`;
}

// comfort vs the G1's slowness, one and two G1s
function speedChart(): string {
  const W = 760;
  const H = 400;
  const L = 64;
  const R = 130;
  const T = 56;
  const B = 56;
  const sl = sweep.map((w) => w.slower);
  const xmin = Math.min(...sl);
  const xmax = Math.max(...sl);
  const x = (v: number) => L + ((v - xmin) / (xmax - xmin)) * (W - L - R);
  const all = sweep.flatMap((w) => w.summaries.map((s) => s.avgComfort.mean));
  const y0 = Math.min(60, Math.floor(Math.min(...all) / 10) * 10);
  const y1 = 100;
  const y = (v: number) => T + ((y1 - Math.max(y0, v)) / (y1 - y0)) * (H - T - B);
  const parts: string[] = [];
  for (let v = y0; v <= y1; v += 10)
    parts.push(
      `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="${MUTED}">${v}</text>`,
    );
  for (const v of sl)
    parts.push(
      `<text x="${x(v)}" y="${H - B + 20}" text-anchor="middle" font-size="12" fill="${MUTED}">${v}×</text>`,
    );
  const colors = ["#2a78d6", "#eb6834"];
  HOME_FLEETS.forEach((f, i) => {
    const color = colors[i] as string;
    const label = fleetLabel(f);
    const vals = sweep.map((w) => (w.summaries[i] as FleetSummary).avgComfort.mean);
    parts.push(
      `<polyline fill="none" stroke="${color}" stroke-width="2" points="${vals.map((v, j) => `${x(sl[j] as number)},${y(v)}`).join(" ")}"/>`,
      ...vals.map(
        (v, j) =>
          `<circle cx="${x(sl[j] as number)}" cy="${y(v)}" r="4.5" fill="${color}" stroke="#fff" stroke-width="2"><title>${label}, ${sl[j]}× slower: ${v.toFixed(1)}</title></circle>`,
      ),
      `<text x="${W - R + 12}" y="${y(vals[vals.length - 1] as number) + 4}" font-size="12" fill="${INK}">${label}</text>`,
    );
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${font}>
<title>Botville v${pkg.version}: comfort vs G1 speed</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="26" font-size="16" font-weight="700" fill="${INK}">How fast must the G1 be? Average comfort by slowness</text>
<text x="20" y="44" font-size="12" fill="${MUTED}">time for an assumed chore relative to a person (default ${g1Factor}×) · robot-friendly apartment · ${fewSeeds.length} seeds per point</text>
${parts.join("\n")}
<text x="${(L + W - R) / 2}" y="${H - 18}" text-anchor="middle" font-size="12" fill="${MUTED}">G1 work time vs a person · v${pkg.version} (${commit}) · specs are assumptions</text>
</svg>
`;
}

mkdirSync(join(root, "docs", "images"), { recursive: true });
writeFileSync(join(root, "docs", "images", "homes.svg"), homesChart(), "utf-8");
writeFileSync(join(root, "docs", "images", "speed-sensitivity.svg"), speedChart(), "utf-8");
console.log(
  `wrote docs/results/${name}.{json,md}, docs/images/homes.svg, docs/images/speed-sensitivity.svg`,
);
