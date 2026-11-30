// Fleet benchmark on the starter apartment. Writes the raw runs (JSON), a markdown report and
// two SVG charts. Every number in the README comes from these files.
//   npm run bench               (10 seeds; the speed sweep uses 5)
//   npm run bench -- --seeds 3
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BENCH_FLEETS,
  COMFORT_TARGET,
  type DayOptions,
  type DayResult,
  type FleetSummary,
  fleetLabel,
  formatUsd,
  meetsTarget,
  ON_TIME_TARGET,
  rankFleets,
  referenceWorkloadMin,
  runDay,
  scaledSpecs,
  summarize,
  TASK_TITLES,
} from "../src/core/benchmark";
import { FRIENDLY } from "../src/core/catalog";
import { findBin, MODELS, outcomeReason, situationFor, situationWords } from "../src/core/measured";
import { ROBOT_SPECS } from "../src/core/robots";
import { PRESETS, robotFriendly, starterApartment } from "../src/core/scenario";
import { SKILLS } from "../src/core/skills";

const g1 = MODELS.g1 as NonNullable<typeof MODELS.g1> & {
  spec: { payloadBinH?: number };
};

const args = process.argv.slice(2);
const seedsArg = args.indexOf("--seeds");
const nSeeds = seedsArg >= 0 ? Number(args[seedsArg + 1]) : 10;
const seeds = Array.from({ length: nSeeds }, (_, i) => i + 1);
const sweepSeeds = seeds.slice(0, 5);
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
const t0 = performance.now();

function bench(fleets: string[][], ss: number[], opts: DayOptions = {}, home = layout) {
  const runs: DayResult[] = [];
  const summaries: FleetSummary[] = [];
  for (const fleet of fleets) {
    const rs = ss.map((s) => runDay(home, fleet, s, opts));
    runs.push(...rs);
    summaries.push(summarize(rs));
  }
  return { runs, summaries };
}

// 1. calibration: person-minutes of chores per day
const workload = seeds.map((s) => referenceWorkloadMin(layout, s));
const workloadMean = workload.reduce((a, b) => a + b, 0) / workload.length;
console.log(`reference workload ${workloadMean.toFixed(0)} person-min/day`);

// 2. main table at the default specs
const main = bench(BENCH_FLEETS, seeds);
const ranked = rankFleets(main.summaries);
const meets = (s: FleetSummary) => meetsTarget(s);
const cheapest = ranked.find(meets);
for (const s of ranked)
  console.log(
    `${s.label.padEnd(34)} ${formatUsd(s.cost).padStart(6)} comfort ${s.avgComfort.mean.toFixed(1)} on-time ${s.servedPct.mean.toFixed(0)}%`,
  );

// 2b. the same fleets with the robot-friendly variants of cabinet, fridge, wardrobe and bin
const friendlyHome = robotFriendly(layout);
const friendly = rankFleets(bench(BENCH_FLEETS, seeds, {}, friendlyHome).summaries);
const friendlyCheapest = friendly.find(meets);
console.log(`robot-friendly: cheapest fleet meeting targets: ${friendlyCheapest?.label ?? "none"}`);

// 3. how fast must robots be? every work factor scaled
const g1Factor = ROBOT_SPECS.g1?.workFactor ?? 1;
const SPEED_SCALES = [0.5, 1, 1.5, 2];
const sweep = SPEED_SCALES.map((k) => {
  const { summaries } = bench(BENCH_FLEETS, sweepSeeds, { specs: scaledSpecs(k) });
  const best = rankFleets(summaries).find(meets);
  console.log(`speed x${k}: cheapest fleet meeting targets: ${best?.label ?? "none"}`);
  return { scale: k, slower: g1Factor * k, summaries, cheapest: best?.label ?? null };
});

// 5. the same fleets in every preset home
const HOME_FLEETS = [
  ["rover", "sweeper"],
  ["g1", "sweeper"],
  ["rover", "g1", "sweeper"],
  ["g1", "g1", "sweeper"],
  ["rover", "rover", "sweeper"],
  ["rover", "rover", "g1", "sweeper"],
];
const homeSeeds = seeds.slice(0, 5);
// robot-friendly in every home: as furnished, no fleet meets the targets (section 2)
const homes = PRESETS.map((h) => {
  const l = robotFriendly(h.make());
  const summaries = HOME_FLEETS.map((f) => summarize(homeSeeds.map((sd) => runDay(l, f, sd))));
  const best = rankFleets(summaries).find(meets);
  console.log(`${l.name}: cheapest fleet meeting targets: ${best?.label ?? "none"}`);
  return {
    id: h.id,
    name: h.make().name,
    size: `${l.width}x${l.height}`,
    summaries,
    cheapest: best?.label ?? null,
  };
});

// 4. preemption ablation
const ABLATION_FLEETS = [
  ["rover", "sweeper"],
  ["rover", "g1", "sweeper"],
  ["rover", "rover", "sweeper"],
];
const ablation = ABLATION_FLEETS.map((fleet) => ({
  fleet,
  label: fleetLabel(fleet),
  on: summarize(seeds.map((s) => runDay(layout, fleet, s, { preempt: true }))),
  off: summarize(seeds.map((s) => runDay(layout, fleet, s, { preempt: false }))),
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
  sweepSeeds,
  comfortTarget: COMFORT_TARGET,
  onTimeTarget: ON_TIME_TARGET,
  day: "07:00-23:00, autonomous, preemption on unless stated",
};
writeFileSync(
  join(outDir, `${name}.json`),
  `${JSON.stringify({ meta, workload: { perSeed: workload, mean: workloadMean }, summaries: ranked, friendly, sweep, ablation, homes, runs: main.runs }, null, 1)}\n`,
  "utf-8",
);

const pm = (x: { mean: number; std: number }, d = 1) =>
  `${x.mean.toFixed(d)} ± ${x.std.toFixed(d)}`;
const pct = (x: number) => `${x.toFixed(0)}%`;
const sweepFleets = BENCH_FLEETS.filter((f) => f.length > 0);
const h0cost = (f: string[]) =>
  homes[0]?.summaries.find((x) => x.label === fleetLabel(f))?.cost ?? 0;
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

const md = [
  `# Fleet benchmark, v${pkg.version}`,
  "",
  `Starter apartment, one simulated day (07:00 to 23:00) per run, robots fully autonomous. Commit \`${commit}\`, ${meta.date.slice(0, 10)}. Raw runs: [\`${name}.json\`](${name}.json). Reproduce: \`npm run bench\`. Robot specs, prices and the household workload are assumptions, see [assumptions](../assumptions.md).`,
  "",
  "## Workload calibration",
  "",
  `A person doing every chore in this home needs **${workloadMean.toFixed(0)} minutes a day** (mean of ${seeds.length} seeds, min ${Math.min(...workload).toFixed(0)}, max ${Math.max(...workload).toFixed(0)}). Reference: the American Time Use Survey 2024 reports 0.62 h of housework plus 0.13 h of kitchen cleanup per person per day, about 90 minutes for a two-adult home.`,
  "",
  `## Fleets at the default specs (${seeds.length} seeds)`,
  "",
  `Ranked by the cheapest fleet that keeps average comfort at or above ${COMFORT_TARGET} and serves at least ${ON_TIME_TARGET}% of drink requests on time (bold), then by comfort.`,
  "",
  "| Fleet | Cost | Avg comfort | Worst comfort | Drinks on time | Busiest robot | Charging, unavailable | Low-battery aborts | Failed jobs | Jobs no robot can do |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...ranked.map(
    (s) =>
      `| ${s === cheapest ? `**${s.label}**` : s.label} | ${formatUsd(s.cost)} | ${pm(s.avgComfort)} | ${pm(s.minComfort, 0)} | ${s.fleet.length ? pct(s.servedPct.mean) : "–"} | ${s.fleet.length ? pct(s.maxUtilization.mean * 100) : "–"} | ${s.fleet.length ? `${s.unavailableMin.mean.toFixed(0)} min` : "–"} | ${s.lowBatteryAborts.mean.toFixed(1)} | ${pm(s.tasksFailed)} | ${s.uncovered.map((u) => TASK_TITLES[u] ?? u).join(", ") || "none"} |`,
  ),
  "",
  "_Busiest robot_: share of the day the busiest robot spent on jobs. _Charging, unavailable_: minutes robots charged below the resume level (60%), fleet total. Comfort = 100 minus a weighted mess index (dishes, floors, plants, trash, laundry, bathroom, open requests), sampled every simulated minute.",
  "",
  `## Robot-friendly apartment (${seeds.length} seeds)`,
  "",
  `The same fleets with the robot-friendly variant of every piece that has one: ${Object.values(
    FRIENDLY,
  )
    .map((f) => f.label.toLowerCase())
    .join("; ")}. Bold: the cheapest fleet meeting both targets.`,
  "",
  "| Fleet | Cost | Avg comfort | Drinks on time | Help requests per day | Jobs no robot can do |",
  "| --- | --- | --- | --- | --- | --- |",
  ...friendly.map(
    (f) =>
      `| ${f === friendlyCheapest ? `**${f.label}**` : f.label} | ${formatUsd(f.cost)} | ${pm(f.avgComfort)} | ${f.fleet.length ? pct(f.servedPct.mean) : "–"} | ${f.helpRequests.mean.toFixed(1)} | ${f.uncovered.map((u) => TASK_TITLES[u] ?? u).join(", ") || "none"} |`,
  ),
  "",
  `## How fast must robots be? (${sweepSeeds.length} seeds)`,
  "",
  "Every robot's work factor scaled together; the column names the G1's and rover's time for an assumed skill relative to a person (measured G1 skills keep their measured time).",
  "",
  `| Fleet | Cost | ${sweep.map((w) => `${w.slower}× slower`).join(" | ")} |`,
  `| --- | --- | ${sweep.map(() => "---").join(" | ")} |`,
  ...sweepFleets.map((f) => {
    const l = fleetLabel(f);
    const cells = sweep.map((w) => {
      const s = w.summaries.find((x) => x.label === l);
      const v = s ? s.avgComfort.mean.toFixed(1) : "–";
      return w.cheapest === l ? `**${v}**` : v;
    });
    return `| ${l} | ${formatUsd(sweep[0]?.summaries.find((x) => x.label === l)?.cost ?? 0)} | ${cells.join(" | ")} |`;
  }),
  `| _Cheapest fleet meeting both targets_ | | ${sweep.map((w) => w.cheapest ?? "none").join(" | ")} |`,
  "",
  `Average comfort; bold = cheapest fleet meeting both targets (comfort ≥ ${COMFORT_TARGET}, drinks on time ≥ ${ON_TIME_TARGET}%) at that speed.`,
  "",
  `## The same fleets in three robot-friendly homes (${homeSeeds.length} seeds)`,
  "",
  `Average comfort (drinks on time). Bold: the cheapest fleet meeting both targets in that home.`,
  "",
  `| Fleet | Cost | ${homes.map((h) => `${h.name} (${h.size})`).join(" | ")} |`,
  `| --- | --- | ${homes.map(() => "---").join(" | ")} |`,
  ...HOME_FLEETS.map((f) => {
    const l = fleetLabel(f);
    const cells = homes.map((h) => {
      const s = h.summaries.find((x) => x.label === l);
      const v = s ? `${s.avgComfort.mean.toFixed(1)} (${pct(s.servedPct.mean)})` : "–";
      return h.cheapest === l ? `**${v}**` : v;
    });
    return `| ${l} | ${formatUsd(h0cost(f))} | ${cells.join(" | ")} |`;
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
  `## Urgent requests may interrupt other jobs: on vs off (${seeds.length} seeds)`,
  "",
  "| Fleet | Drinks on time (on / off) | Avg comfort (on / off) | Jobs done (on / off) | Interruptions per day |",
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
const BLUE = "#2a78d6";
const GRAY = "#9aa3ab";
const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100"];
const font = `font-family="Inter, system-ui, sans-serif"`;

// comfort vs fleet cost, log x axis
function costChart(): string {
  const W = 760;
  const H = 440;
  const L = 64;
  const R = 24;
  const T = 56;
  const B = 64;
  const pts = ranked.filter((s) => s.fleet.length > 0);
  const none = ranked.find((s) => s.fleet.length === 0);
  const xs = [300, 1000, 3000, 10000, 30000, 100000, 300000];
  const lx = (v: number) => Math.log10(v);
  const x = (v: number) =>
    L +
    ((lx(v) - lx(xs[0] as number)) / (lx(xs[xs.length - 1] as number) - lx(xs[0] as number))) *
      (W - L - R);
  const y0 = 50;
  const y1 = 100;
  const y = (v: number) => T + ((y1 - v) / (y1 - y0)) * (H - T - B);
  // Pareto frontier: cheapest-so-far with higher comfort
  const byCost = [...pts].sort((a, b) => a.cost - b.cost || b.avgComfort.mean - a.avgComfort.mean);
  const frontier = new Set<string>();
  let bestC = -1;
  for (const p of byCost)
    if (p.avgComfort.mean > bestC + 0.05) {
      frontier.add(p.label);
      bestC = p.avgComfort.mean;
    }
  const parts: string[] = [];
  for (const v of [50, 60, 70, 80, 90, 100])
    parts.push(
      `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="${MUTED}">${v}</text>`,
    );
  for (const v of xs)
    parts.push(
      `<text x="${x(v)}" y="${H - B + 20}" text-anchor="middle" font-size="12" fill="${MUTED}">${formatUsd(v)}</text>`,
    );
  parts.push(
    `<line x1="${L}" x2="${W - R}" y1="${y(COMFORT_TARGET)}" y2="${y(COMFORT_TARGET)}" stroke="${INK}" stroke-dasharray="4 4"/>`,
    `<text x="${L + 6}" y="${y(COMFORT_TARGET) - 6}" font-size="12" fill="${INK}">target ${COMFORT_TARGET}</text>`,
  );
  if (none)
    parts.push(
      `<line x1="${L}" x2="${W - R}" y1="${y(none.avgComfort.mean)}" y2="${y(none.avgComfort.mean)}" stroke="${GRAY}" stroke-dasharray="2 4"/>`,
      `<text x="${W - R}" y="${y(none.avgComfort.mean) - 6}" text-anchor="end" font-size="12" fill="${MUTED}">no robots ${none.avgComfort.mean.toFixed(1)}</text>`,
    );
  // frontier line
  const fl = byCost.filter((p) => frontier.has(p.label));
  parts.push(
    `<polyline fill="none" stroke="${BLUE}" stroke-width="2" points="${fl.map((p) => `${x(p.cost)},${y(p.avgComfort.mean)}`).join(" ")}"/>`,
  );
  for (const p of pts) {
    const on = frontier.has(p.label);
    parts.push(
      `<circle cx="${x(p.cost)}" cy="${y(p.avgComfort.mean)}" r="${p === cheapest ? 7 : 5}" fill="${on ? BLUE : GRAY}" stroke="#fff" stroke-width="2"><title>${p.label}: ${formatUsd(p.cost)}, comfort ${p.avgComfort.mean.toFixed(1)}</title></circle>`,
    );
  }
  // direct labels on the frontier: right of the point on the left half, left of it on the
  // right half; labels on the same side are nudged apart vertically
  const labels = fl.map((p) => {
    const right = x(p.cost) < (L + W - R) * 0.6;
    return { p, right, x: x(p.cost) + (right ? 9 : -9), y: y(p.avgComfort.mean) + 4 };
  });
  for (const side of [true, false]) {
    const group = labels.filter((l) => l.right === side).sort((a, b) => b.y - a.y);
    for (let i = 1; i < group.length; i++) {
      const prev = group[i - 1] as (typeof group)[number];
      const cur = group[i] as (typeof group)[number];
      if (prev.y - cur.y < 15) cur.y = prev.y - 15;
    }
  }
  for (const l of labels)
    parts.push(
      `<text x="${l.x}" y="${l.y}" text-anchor="${l.right ? "start" : "end"}" font-size="12" fill="${INK}"${l.p === cheapest ? ' font-weight="700"' : ""}>${l.p.label} (${l.p.avgComfort.mean.toFixed(1)})</text>`,
    );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${font}>
<title>Botville v${pkg.version}: average comfort vs fleet cost</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="26" font-size="16" font-weight="700" fill="${INK}">Home comfort vs fleet cost (starter apartment, ${seeds.length} seeds)</text>
<text x="20" y="44" font-size="12" fill="${MUTED}">blue: best comfort for the price · bold: cheapest fleet with comfort ≥ ${COMFORT_TARGET} and ≥ ${ON_TIME_TARGET}% drinks on time</text>
${parts.join("\n")}
<text x="${(L + W - R) / 2}" y="${H - 22}" text-anchor="middle" font-size="12" fill="${MUTED}">assumed fleet price (log scale) · v${pkg.version} (${commit}) · all specs and prices are assumptions</text>
</svg>
`;
}

// comfort vs robot slowness for a few fleets
function speedChart(): string {
  const W = 820;
  const H = 420;
  const L = 64;
  const R = 250;
  const T = 56;
  const B = 56;
  const show = [
    ["rover", "sweeper"],
    ["rover", "g1", "sweeper"],
    ["rover", "rover", "sweeper"],
    ["rover", "rover", "g1", "sweeper"],
  ].map(fleetLabel);
  const sl = sweep.map((w) => w.slower);
  const xmin = Math.min(...sl);
  const xmax = Math.max(...sl);
  const x = (v: number) => L + ((v - xmin) / (xmax - xmin)) * (W - L - R);
  const y0 = 60;
  const y1 = 100;
  const y = (v: number) => T + ((y1 - Math.max(y0, v)) / (y1 - y0)) * (H - T - B);
  const parts: string[] = [];
  for (const v of [60, 70, 80, 90, 100])
    parts.push(
      `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="${MUTED}">${v}</text>`,
    );
  for (const v of sl)
    parts.push(
      `<text x="${x(v)}" y="${H - B + 20}" text-anchor="middle" font-size="12" fill="${MUTED}">${v}×</text>`,
    );
  parts.push(
    `<line x1="${L}" x2="${W - R}" y1="${y(COMFORT_TARGET)}" y2="${y(COMFORT_TARGET)}" stroke="${INK}" stroke-dasharray="4 4"/>`,
    `<text x="${L + 4}" y="${y(COMFORT_TARGET) - 6}" font-size="12" fill="${INK}">target ${COMFORT_TARGET}</text>`,
  );
  const ends: { y: number; label: string; color: string }[] = [];
  show.forEach((label, i) => {
    const color = SERIES[i] as string;
    const vals = sweep.map((w) => w.summaries.find((s) => s.label === label)?.avgComfort.mean ?? 0);
    parts.push(
      `<polyline fill="none" stroke="${color}" stroke-width="2" points="${vals.map((v, j) => `${x(sl[j] as number)},${y(v)}`).join(" ")}"/>`,
      ...vals.map(
        (v, j) =>
          `<circle cx="${x(sl[j] as number)}" cy="${y(v)}" r="4.5" fill="${color}" stroke="#fff" stroke-width="2"><title>${label}, ${sl[j]}× slower: ${v.toFixed(1)}</title></circle>`,
      ),
    );
    ends.push({ y: y(vals[vals.length - 1] as number), label, color });
  });
  // end labels, nudged apart
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) {
    const prev = ends[i - 1] as (typeof ends)[number];
    const cur = ends[i] as (typeof ends)[number];
    if (cur.y - prev.y < 16) cur.y = prev.y + 16;
  }
  for (const e of ends)
    parts.push(
      `<circle cx="${W - R + 14}" cy="${e.y}" r="4" fill="${e.color}"/><text x="${W - R + 24}" y="${e.y + 4}" font-size="12" fill="${INK}">${e.label}</text>`,
    );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${font}>
<title>Botville v${pkg.version}: comfort vs robot speed</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="26" font-size="16" font-weight="700" fill="${INK}">How fast must robots be? Average comfort by robot slowness</text>
<text x="20" y="44" font-size="12" fill="${MUTED}">time a robot needs for a chore, relative to a person (default ${g1Factor}×) · ${sweepSeeds.length} seeds per point</text>
${parts.join("\n")}
<text x="${(L + W - R) / 2}" y="${H - 18}" text-anchor="middle" font-size="12" fill="${MUTED}">robot work time vs a person · v${pkg.version} (${commit}) · specs are assumptions</text>
</svg>
`;
}

// comfort per home for each fleet: one row per fleet, one dot per home
function homesChart(): string {
  const W = 760;
  const L = 260;
  const R = 30;
  const T = 70;
  const rowH = 34;
  const H = T + HOME_FLEETS.length * rowH + 50;
  const x0 = 60;
  const x1 = 100;
  const x = (v: number) => L + ((Math.max(x0, v) - x0) / (x1 - x0)) * (W - L - R);
  const colors = ["#2a78d6", "#eb6834", "#1baf7a"];
  const parts: string[] = [];
  for (const v of [60, 70, 80, 90, 100])
    parts.push(
      `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 10}" y2="${H - 40}" stroke="${GRID}"/><text x="${x(v)}" y="${H - 22}" text-anchor="middle" font-size="12" fill="${MUTED}">${v}</text>`,
    );
  parts.push(
    `<line x1="${x(COMFORT_TARGET)}" x2="${x(COMFORT_TARGET)}" y1="${T - 10}" y2="${H - 40}" stroke="${INK}" stroke-dasharray="4 4"/>`,
  );
  homes.forEach((h, i) => {
    parts.push(
      `<circle cx="${L + i * 170 + 6}" cy="50" r="5" fill="${colors[i]}"/><text x="${L + i * 170 + 16}" y="54" font-size="12" fill="${INK}">${h.name}</text>`,
    );
  });
  HOME_FLEETS.forEach((f, r) => {
    const y = T + r * rowH + rowH / 2;
    const label = fleetLabel(f);
    parts.push(
      `<text x="${L - 12}" y="${y + 4}" text-anchor="end" font-size="13" fill="${INK}">${label}</text>`,
    );
    const vals = homes.map((h) => h.summaries.find((s) => s.label === label)?.avgComfort.mean ?? 0);
    parts.push(
      `<line x1="${x(Math.min(...vals))}" x2="${x(Math.max(...vals))}" y1="${y}" y2="${y}" stroke="${GRID}" stroke-width="3"/>`,
    );
    vals.forEach((v, i) => {
      parts.push(
        `<circle cx="${x(v)}" cy="${y}" r="6" fill="${colors[i]}" stroke="#fff" stroke-width="2"><title>${label}, ${homes[i]?.name}: ${v.toFixed(1)}</title></circle>`,
      );
    });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${font}>
<title>Botville v${pkg.version}: comfort per home</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="26" font-size="16" font-weight="700" fill="${INK}">Same fleets, three homes: average comfort</text>
${parts.join("\n")}
<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="${MUTED}">dots overlap where homes score the same · dashed: target ${COMFORT_TARGET} · ${homeSeeds.length} seeds · v${pkg.version} (${commit})</text>
</svg>
`;
}

mkdirSync(join(root, "docs", "images"), { recursive: true });
writeFileSync(join(root, "docs", "images", "homes.svg"), homesChart(), "utf-8");
writeFileSync(join(root, "docs", "images", "fleet-benchmark.svg"), costChart(), "utf-8");
writeFileSync(join(root, "docs", "images", "speed-sensitivity.svg"), speedChart(), "utf-8");
console.log(
  `wrote docs/results/${name}.{json,md}, docs/images/fleet-benchmark.svg, docs/images/speed-sensitivity.svg`,
);
