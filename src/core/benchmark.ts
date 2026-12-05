import { DAY_LENGTH } from "./needs";
import { DEFAULT_RESIDENTS, type ResidentConfig } from "./resident";
import { REFERENCE_PERSON, ROBOT_SPECS } from "./robots";
import { GAME_CLOCK, Simulation } from "./sim";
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
  "cleanToilet",
];

/** Names of the household jobs, for reports. */
export const TASK_TITLES: Record<string, string> = {
  clearTable: "clear table",
  runDishwasher: "run dishwasher",
  putAwayDishes: "put dishes away",
  waterPlant: "water plants",
  serveDrink: "serve drinks",
  takeOutTrash: "take out trash",
  cleanToilet: "clean toilet",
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
    uncovered: first.uncovered,
  };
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

/** The robot counts the benchmark compares in each home. */
export const BENCH_FLEETS: string[][] = [[], ["g1"], ["g1", "g1"], ["g1", "g1", "g1"]];

// ---------------------------------------------------------------------- Miko and Mika's household

/** One household day with the residents, as played in the app (the 30-minute day). */
export interface MoodDayResult {
  fleet: string[];
  seed: number;
  /** the household's mood (the residents' mean), mean and lowest over the waking day (07:00 to
   * 22:30) */
  avgMood: number;
  minMood: number;
  /** drinks asked for, brought, and fetched by a resident after waiting too long */
  requests: number;
  served: number;
  fetched: number;
  tasksDone: number;
  tasksFailed: number;
  helpRequests: number;
  /** fraction of physical time the busiest robot spent on jobs */
  maxUtilization: number;
}

const WAKING_DAY = 15.5 * 3600;

export function runMoodDay(
  layout: Layout,
  fleet: string[],
  seed: number,
  residents: ResidentConfig[] = DEFAULT_RESIDENTS,
): MoodDayResult {
  const sim = new Simulation(layout, {
    seed,
    fleet,
    autonomy: true,
    resident: residents,
    clock: GAME_CLOCK,
  });
  const moods: number[] = [];
  while (sim.houseTime < WAKING_DAY) {
    sim.step();
    if (sim.tick % 40 === 0) moods.push(sim.householdMood() ?? 0);
  }
  const m = sim.metrics;
  return {
    fleet,
    seed,
    avgMood: moods.reduce((a, b) => a + b, 0) / Math.max(1, moods.length),
    minMood: Math.min(...moods),
    requests: m.requests,
    served: m.requestsServed,
    fetched: m.requestsExpired,
    tasksDone: m.tasksDone,
    tasksFailed: m.tasksFailed,
    helpRequests: m.helpRequests,
    maxUtilization: Math.max(0, ...sim.robots.map((r) => r.stats.busy / Math.max(1, sim.time))),
  };
}

export interface MoodSummary {
  fleet: string[];
  label: string;
  runs: number;
  avgMood: { mean: number; std: number };
  minMood: { mean: number; std: number };
  servedPct: { mean: number; std: number };
  tasksDone: { mean: number; std: number };
  maxUtilization: { mean: number; std: number };
}

export function summarizeMood(results: MoodDayResult[]): MoodSummary {
  const fleet = results[0]?.fleet ?? [];
  return {
    fleet,
    label: fleetLabel(fleet),
    runs: results.length,
    avgMood: stat(results.map((r) => r.avgMood)),
    minMood: stat(results.map((r) => r.minMood)),
    servedPct: stat(results.map((r) => (r.requests ? (100 * r.served) / r.requests : 0))),
    tasksDone: stat(results.map((r) => r.tasksDone)),
    maxUtilization: stat(results.map((r) => r.maxUtilization)),
  };
}
