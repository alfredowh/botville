import { DAY_LENGTH } from "./needs";
import { REFERENCE_PERSON, ROBOT_SPECS } from "./robots";
import { Simulation } from "./sim";
import { TASKS, taskBlocker } from "./tasks";
import type { Layout, RobotSpec } from "./types";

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
  /** fraction of time the busiest robot spent on tasks */
  maxUtilization: number;
  /** minutes robots were charging below the resume level (not available), fleet total */
  unavailableMin: number;
  /** jobs dropped because a battery ran low */
  lowBatteryAborts: number;
  /** robots whose battery ran empty away from a dock */
  ranFlat: number;
  /** jobs interrupted for urgent requests */
  preemptions: number;
  /** times a robot asked for help after repeated measured failures */
  helpRequests: number;
  /** assumed purchase price of the fleet, USD */
  cost: number;
  /** seconds robots spent waiting for a clear path, fleet total */
  blockedSec: number;
  /** household jobs no robot in the fleet can ever do */
  uncovered: string[];
  /** wall-clock ms the run took */
  runtimeMs: number;
}

/** Household jobs no robot of the fleet can do: in this home's furniture when `layout` is
 * given, else at the furniture types as furnished. */
export function uncoveredTasks(
  fleet: string[],
  specs: Record<string, RobotSpec> = {},
  layout?: Layout,
): string[] {
  const objects = layout && ((t: string) => layout.objects.filter((o) => o.type === t));
  return HOUSEHOLD_TASKS.filter((id) => {
    const def = TASKS[id];
    return (
      !!def &&
      fleet.every((f) => {
        const spec = specs[f] ?? ROBOT_SPECS[f];
        return !spec || taskBlocker(spec, def, objects) !== null;
      })
    );
  });
}

export function fleetCost(fleet: string[]): number {
  return fleet.reduce((s, f) => s + (ROBOT_SPECS[f]?.price ?? 0), 0);
}

export interface DayOptions {
  seconds?: number;
  /** urgent requests may interrupt other jobs (default true) */
  preempt?: boolean;
  /** spec overrides by id, e.g. a slower or faster variant for sensitivity runs */
  specs?: Record<string, RobotSpec>;
}

/** Specs with every robot's work factor scaled, for "how fast must robots be?" runs. */
export function scaledSpecs(factor: number): Record<string, RobotSpec> {
  return Object.fromEntries(
    Object.values(ROBOT_SPECS).map((s) => [s.id, { ...s, workFactor: s.workFactor * factor }]),
  );
}

/** Simulate one full day (07:00-23:00) with the fleet running autonomously. */
export function runDay(
  layout: Layout,
  fleet: string[],
  seed: number,
  opts: DayOptions = {},
): DayResult {
  const t0 = performance.now();
  const sim = new Simulation(layout, {
    seed,
    fleet,
    autonomy: true,
    preempt: opts.preempt ?? true,
    specs: opts.specs,
  });
  sim.runFor(opts.seconds ?? DAY_LENGTH);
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
    maxUtilization: Math.max(0, ...sim.robots.map((r) => r.stats.busy / Math.max(1, sim.time))),
    unavailableMin: sim.robots.reduce((s, r) => s + r.stats.unavailable, 0) / 60,
    lowBatteryAborts: m.lowBatteryAborts,
    ranFlat: m.ranFlat,
    preemptions: m.preemptions,
    helpRequests: m.helpRequests,
    cost: fleetCost(fleet),
    blockedSec: sim.robots.reduce((s, r) => s + r.stats.blocked, 0),
    uncovered: uncoveredTasks(fleet, opts.specs, layout),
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
  maxUtilization: { mean: number; std: number };
  unavailableMin: { mean: number; std: number };
  lowBatteryAborts: { mean: number; std: number };
  ranFlat: { mean: number; std: number };
  preemptions: { mean: number; std: number };
  helpRequests: { mean: number; std: number };
  blockedSec: { mean: number; std: number };
  cost: number;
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
    maxUtilization: stat(results.map((r) => r.maxUtilization)),
    unavailableMin: stat(results.map((r) => r.unavailableMin)),
    lowBatteryAborts: stat(results.map((r) => r.lowBatteryAborts)),
    ranFlat: stat(results.map((r) => r.ranFlat)),
    preemptions: stat(results.map((r) => r.preemptions)),
    helpRequests: stat(results.map((r) => r.helpRequests)),
    blockedSec: stat(results.map((r) => r.blockedSec)),
    cost: first.cost,
    uncovered: first.uncovered,
  };
}

/** Default targets for "the cheapest fleet that keeps the home tidy and serves people":
 * average comfort and the share of drink requests served before their deadline. */
export const COMFORT_TARGET = 90;
export const ON_TIME_TARGET = 95;

export function meetsTarget(r: FleetSummary, target = COMFORT_TARGET): boolean {
  return r.fleet.length > 0 && r.avgComfort.mean >= target && r.servedPct.mean >= ON_TIME_TARGET;
}

/** Fleets that meet the targets first, cheapest first; then the rest by comfort. */
export function rankFleets(rows: FleetSummary[], target = COMFORT_TARGET): FleetSummary[] {
  const ok = (r: FleetSummary) => meetsTarget(r, target);
  return [...rows].sort((a, b) => {
    if (ok(a) !== ok(b)) return ok(a) ? -1 : 1;
    if (ok(a)) return a.cost - b.cost || b.avgComfort.mean - a.avgComfort.mean;
    return b.avgComfort.mean - a.avgComfort.mean;
  });
}

/** Person-minutes of chores the household generates in a day: the reference person does
 * everything. Used to check the workload against time-use data (docs/assumptions.md). */
export function referenceWorkloadMin(layout: Layout, seed: number): number {
  const sim = new Simulation(layout, {
    seed,
    fleet: [REFERENCE_PERSON.id],
    specs: { [REFERENCE_PERSON.id]: REFERENCE_PERSON },
  });
  sim.runFor(DAY_LENGTH);
  return (sim.robots[0]?.stats.busy ?? 0) / 60;
}

export function formatUsd(x: number): string {
  if (x === 0) return "$0";
  return x >= 1000 ? `$${Math.round(x / 1000)}k` : `$${x}`;
}

export const BENCH_FLEETS: string[][] = [
  [],
  ["sweeper"],
  ["rover"],
  ["g1"],
  ["rover", "sweeper"],
  ["g1", "sweeper"],
  ["rover", "g1"],
  ["g1", "g1"],
  ["rover", "rover", "sweeper"],
  ["rover", "g1", "sweeper"],
  ["g1", "g1", "sweeper"],
  ["rover", "rover", "g1", "sweeper"],
  ["rover", "rover", "rover", "sweeper"],
];
