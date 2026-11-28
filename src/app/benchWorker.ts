/// <reference lib="webworker" />
import { type DayResult, runDay, summarize } from "../core/benchmark";
import type { Layout } from "../core/types";

export interface BenchRequest {
  layout: Layout;
  fleets: string[][];
  seeds: number[];
}

// Runs full simulated days off the main thread so the UI stays responsive.
self.onmessage = (e: MessageEvent<BenchRequest>) => {
  const { layout, fleets, seeds } = e.data;
  const total = fleets.length * seeds.length;
  let done = 0;
  const summaries = [];
  for (const fleet of fleets) {
    const runs: DayResult[] = [];
    for (const seed of seeds) {
      runs.push(runDay(layout, fleet, seed));
      done++;
      self.postMessage({ type: "progress", done, total });
    }
    summaries.push(summarize(runs));
  }
  self.postMessage({ type: "done", summaries });
};
