import { DAY_LENGTH } from "./needs";
import { ROBOT_SPECS } from "./robots";
import { Simulation } from "./sim";
import { TASKS, taskBlocker } from "./tasks";
import type { Layout } from "./types";

/** Jobs the household generates that the benchmark checks coverage for. */
const HOUSEHOLD_TASKS = [
  "clearTable",
  "runDishwasher",
  "putAwayDishes",
  "waterPlant",
  "serveDrink",
  "takeOutTrash",
  "loadLaundry",
  "foldLaundry",
  "cleanToilet",
  "vacuumRoom",
];

/** Fleet-level names of the household jobs, for reports. */
export const TASK_TITLES: Record<string, string> = {
  clearTable: "clear table",
  runDishwasher: "run dishwasher",
  putAwayDishes: "put dishes away",
  waterPlant: "water plants",
  serveDrink: "serve drinks",
  takeOutTrash: "take out trash",
  loadLaundry: "start laundry",
  foldLaundry: "fold laundry",
  cleanToilet: "clean toilet",
  vacuumRoom: "vacuum floors",
};

export interface DayResult {
  fleet: string[];
  seed: number;
  avgComfort: number;
  minComfort: number;
  endComfort: number;
  tasksDone: number;
  tasksFailed: number;
  requests: number;
  served: number;
  expired: number;
  /** mean minutes from request to drink */
  meanServeMin: number | null;
  /** fraction of time robots spent on tasks, fleet mean */
  utilization: number;
  /** seconds robots spent waiting for a clear path, fleet total */
  blockedSec: number;
  /** household jobs no robot in the fleet can ever do */
  uncovered: string[];
  /** wall-clock ms the run took */
  runtimeMs: number;
}

export function uncoveredTasks(fleet: string[]): string[] {
  return HOUSEHOLD_TASKS.filter((id) => {
    const def = TASKS[id];
    return (
      !!def &&
      fleet.every((f) => {
        const spec = ROBOT_SPECS[f];
        return !spec || taskBlocker(spec, def) !== null;
      })
    );
  });
}

/** Simulate one full day (07:00-23:00) with the fleet running autonomously. */
export function runDay(
  layout: Layout,
  fleet: string[],
  seed: number,
  seconds = DAY_LENGTH,
): DayResult {
  const t0 = performance.now();
  const sim = new Simulation(layout, { seed, fleet, autonomy: true });
  sim.runFor(seconds);
  const series = sim.metrics.series.map((s) => s.comfort);
  const m = sim.metrics;
  const util = sim.robots.length
    ? sim.robots.reduce((s, r) => s + r.stats.busy / Math.max(1, r.stats.busy + r.stats.idle), 0) /
      sim.robots.length
    : 0;
  return {
    fleet,
    seed,
    avgComfort: series.reduce((a, b) => a + b, 0) / series.length,
    minComfort: Math.min(...series),
    endComfort: series[series.length - 1] ?? 0,
    tasksDone: m.tasksDone,
    tasksFailed: m.tasksFailed,
    requests: m.requests,
    served: m.requestsServed,
    expired: m.requestsExpired,
    meanServeMin: m.serveTimes.length
      ? m.serveTimes.reduce((a, b) => a + b, 0) / m.serveTimes.length / 60
      : null,
    utilization: util,
    blockedSec: sim.robots.reduce((s, r) => s + r.stats.blocked, 0),
    uncovered: uncoveredTasks(fleet),
    runtimeMs: performance.now() - t0,
  };
}

export interface FleetSummary {
  fleet: string[];
  label: string;
  runs: number;
  avgComfort: { mean: number; std: number };
  minComfort: { mean: number; std: number };
  servedPct: { mean: number; std: number };
  tasksDone: { mean: number; std: number };
  tasksFailed: { mean: number; std: number };
  utilization: { mean: number; std: number };
  blockedSec: { mean: number; std: number };
  uncovered: string[];
}

const stat = (xs: number[]) => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const std = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, xs.length - 1));
  return { mean, std };
};

export function fleetLabel(fleet: string[]): string {
  if (fleet.length === 0) return "No robots";
  const counts = new Map<string, number>();
  for (const f of fleet) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts]
    .map(([f, n]) => `${n > 1 ? `${n}x ` : ""}${ROBOT_SPECS[f]?.name ?? f}`)
    .join(" + ");
}

export function summarize(results: DayResult[]): FleetSummary {
  const first = results[0] as DayResult;
  return {
    fleet: first.fleet,
    label: fleetLabel(first.fleet),
    runs: results.length,
    avgComfort: stat(results.map((r) => r.avgComfort)),
    minComfort: stat(results.map((r) => r.minComfort)),
    servedPct: stat(results.map((r) => (r.requests ? (100 * r.served) / r.requests : 100))),
    tasksDone: stat(results.map((r) => r.tasksDone)),
    tasksFailed: stat(results.map((r) => r.tasksFailed)),
    utilization: stat(results.map((r) => r.utilization)),
    blockedSec: stat(results.map((r) => r.blockedSec)),
    uncovered: first.uncovered,
  };
}

export const BENCH_FLEETS: string[][] = [
  [],
  ["rover"],
  ["humanoid"],
  ["sweeper"],
  ["rover", "sweeper"],
  ["humanoid", "sweeper"],
  ["rover", "humanoid"],
  ["rover", "humanoid", "sweeper"],
  ["humanoid", "humanoid", "sweeper"],
];
