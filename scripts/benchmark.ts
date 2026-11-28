// Fleet benchmark on the starter apartment. Writes the raw runs (JSON), a markdown table and an
// SVG chart. Every number in the README comes from these files.
//   npm run bench               (10 seeds)
//   npm run bench -- --seeds 3
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BENCH_FLEETS,
  type DayResult,
  type FleetSummary,
  runDay,
  summarize,
  TASK_TITLES,
} from "../src/core/benchmark";
import { starterApartment } from "../src/core/scenario";

const args = process.argv.slice(2);
const seedsArg = args.indexOf("--seeds");
const nSeeds = seedsArg >= 0 ? Number(args[seedsArg + 1]) : 10;
const seeds = Array.from({ length: nSeeds }, (_, i) => i + 1);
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
const runs: DayResult[] = [];
const summaries: FleetSummary[] = [];
for (const fleet of BENCH_FLEETS) {
  const rs = seeds.map((s) => runDay(layout, fleet, s));
  runs.push(...rs);
  const sum = summarize(rs);
  summaries.push(sum);
  console.log(
    `${sum.label.padEnd(28)} comfort ${sum.avgComfort.mean.toFixed(1)} ± ${sum.avgComfort.std.toFixed(1)}`,
  );
}
summaries.sort((a, b) => b.avgComfort.mean - a.avgComfort.mean);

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
  day: "07:00-23:00, autonomous",
};
writeFileSync(
  join(outDir, `${name}.json`),
  `${JSON.stringify({ meta, summaries, runs }, null, 1)}\n`,
  "utf-8",
);

const pm = (x: { mean: number; std: number }, d = 1) =>
  `${x.mean.toFixed(d)} ± ${x.std.toFixed(d)}`;
const md = [
  `# Fleet benchmark, v${pkg.version}`,
  "",
  `Starter apartment, one simulated day (07:00 to 23:00) per run, robots fully autonomous, ${seeds.length} seeds per fleet. Commit \`${commit}\`, ${meta.date.slice(0, 10)}. Raw runs: [\`${name}.json\`](${name}.json). Reproduce: \`npm run bench\`.`,
  "",
  "| Fleet | Avg comfort | Worst comfort | Drinks served | Robot busy | Failed jobs | Jobs no robot can do |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...summaries.map(
    (s) =>
      `| ${s.label} | ${pm(s.avgComfort)} | ${pm(s.minComfort, 0)} | ${s.fleet.length ? `${s.servedPct.mean.toFixed(0)}%` : "–"} | ${s.fleet.length ? `${(s.utilization.mean * 100).toFixed(1)}%` : "–"} | ${pm(s.tasksFailed)} | ${s.uncovered.map((u) => TASK_TITLES[u] ?? u).join(", ") || "none"} |`,
  ),
  "",
  "Comfort = 100 minus a weighted mess index (dishes, floors, plants, trash, laundry, bathroom, open requests), sampled every simulated minute. Robot specs and skill success rates are illustrative assumptions (see `src/core/robots.ts`).",
  "",
].join("\n");
writeFileSync(join(outDir, `${name}.md`), md, "utf-8");

// horizontal bar chart, no dependencies
const rowH = 34;
const left = 220;
const width = 760;
const height = 60 + summaries.length * rowH;
const x = (v: number) => left + ((width - left - 70) * v) / 100;
const bars = summaries
  .map((s, i) => {
    const y = 44 + i * rowH;
    const color =
      s.uncovered.length === 0 ? "#2fbf9f" : s.fleet.length === 0 ? "#b9c2ca" : "#f2a541";
    return [
      `<text x="${left - 10}" y="${y + 17}" text-anchor="end" font-size="14" fill="#1d2730">${s.label}</text>`,
      `<rect x="${left}" y="${y + 3}" width="${x(s.avgComfort.mean) - left}" height="20" rx="4" fill="${color}"/>`,
      `<text x="${x(s.avgComfort.mean) + 8}" y="${y + 18}" font-size="13" fill="#1d2730">${s.avgComfort.mean.toFixed(1)}</text>`,
    ].join("");
  })
  .join("\n");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Inter, system-ui, sans-serif">
<title>Botville fleet benchmark v${pkg.version}: average home comfort per fleet</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="26" font-size="16" font-weight="700" fill="#1d2730">Average home comfort over a simulated day (starter apartment, ${seeds.length} seeds)</text>
${bars}
<text x="20" y="${height - 10}" font-size="11" fill="#6a7682">green: fleet covers every household job · orange: some jobs no robot in the fleet can do · v${pkg.version} (${commit})</text>
</svg>
`;
mkdirSync(join(root, "docs", "images"), { recursive: true });
writeFileSync(join(root, "docs", "images", "fleet-benchmark.svg"), svg, "utf-8");
console.log(`wrote docs/results/${name}.{json,md} and docs/images/fleet-benchmark.svg`);
