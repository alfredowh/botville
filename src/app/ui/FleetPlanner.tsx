import { useEffect, useRef, useState } from "react";
import {
  BENCH_FLEETS,
  COMFORT_TARGET,
  type FleetSummary,
  fleetLabel,
  formatUsd,
  meetsTarget,
  ON_TIME_TARGET,
  rankFleets,
  TASK_TITLES,
} from "../../core/benchmark";
import { store, useStore } from "../store";

const SEEDS = [1, 2, 3];

/** "Which robots should this home get?" Simulates a full day for each candidate fleet. */
export function FleetPlanner() {
  const { sim } = useStore();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [rows, setRows] = useState<FleetSummary[] | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const current = sim.robots.map((r) => r.spec.id);
  const run = () => {
    worker.current?.terminate();
    const w = new Worker(new URL("../benchWorker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    const fleets = [...BENCH_FLEETS];
    if (current.length && !fleets.some((f) => fleetLabel(f) === fleetLabel(current)))
      fleets.push(current);
    setRows(null);
    setProgress({ done: 0, total: fleets.length * SEEDS.length });
    w.onmessage = (e) => {
      if (e.data.type === "progress") setProgress({ done: e.data.done, total: e.data.total });
      else {
        setRows(rankFleets(e.data.summaries as FleetSummary[]));
        setProgress(null);
        w.terminate();
      }
    };
    w.postMessage({ layout: sim.exportLayout(), fleets, seeds: SEEDS });
  };

  const close = () => {
    worker.current?.terminate();
    store.set({ planner: false });
  };

  const best = Math.max(1, ...(rows ?? []).map((r) => r.avgComfort.mean));
  const pick = rows?.find((r) => meetsTarget(r));
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click closes the dialog; Esc and the close button also work
    <div className="modal-bg" onClick={close} onKeyDown={(e) => e.key === "Escape" && close()}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: stops backdrop clicks */}
      <div className="modal panel wide" onClick={(e) => e.stopPropagation()} onKeyDown={() => {}}>
        <div className="row">
          <h2>Fleet planner</h2>
          <span className="spacer" />
          <button type="button" className="btn icon" onClick={close} aria-label="Close">
            ×
          </button>
        </div>
        <p>
          Which robots should <b>this home</b> get? Each fleet runs one full simulated day (07:00 to
          23:00) on your current floor plan, {SEEDS.length} times with different random seeds.
          Robots work autonomously, charge at their docks, and may interrupt a job for an urgent
          request. Fleets are ranked by the <b>cheapest fleet</b> that keeps comfort at{" "}
          {COMFORT_TARGET}+ and serves {ON_TIME_TARGET}% of drink requests on time.
        </p>
        {!rows && !progress && (
          <button type="button" className="btn primary" onClick={run}>
            Run {BENCH_FLEETS.length} fleets × {SEEDS.length} days
          </button>
        )}
        {progress && (
          <div className="progress big">
            <span style={{ width: `${(100 * progress.done) / progress.total}%` }} />
            <em>
              Simulating day {progress.done}/{progress.total}
            </em>
          </div>
        )}
        {rows && (
          <>
            <p className="pick">
              {pick ? (
                <>
                  Recommended: <b>{pick.label}</b> ({formatUsd(pick.cost)}, comfort{" "}
                  {pick.avgComfort.mean.toFixed(1)}, {pick.servedPct.mean.toFixed(0)}% drinks on
                  time)
                </>
              ) : (
                <>No fleet in this list meets both targets on this home.</>
              )}
            </p>
            <table className="results">
              <thead>
                <tr>
                  <th>Fleet</th>
                  <th>Cost*</th>
                  <th>Avg comfort</th>
                  <th>Worst moment</th>
                  <th>Drinks on time</th>
                  <th>Busiest robot</th>
                  <th>Charging</th>
                  <th>Jobs it can't do</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className={fleetLabel(current) === r.label ? "current" : ""}>
                    <td>
                      <b>{r.label}</b>
                      {r === pick && <span className="tag good">best value</span>}
                      {fleetLabel(current) === r.label && <span className="tag">current</span>}
                    </td>
                    <td>{formatUsd(r.cost)}</td>
                    <td>
                      <span className="bar-cell">
                        <span
                          style={{ width: `${(r.avgComfort.mean / Math.max(best, 1)) * 100}%` }}
                        />
                      </span>
                      {r.avgComfort.mean.toFixed(1)} <small>±{r.avgComfort.std.toFixed(1)}</small>
                    </td>
                    <td>{r.minComfort.mean.toFixed(0)}</td>
                    <td>{r.fleet.length ? `${r.servedPct.mean.toFixed(0)}%` : "–"}</td>
                    <td>{r.fleet.length ? `${(r.maxUtilization.mean * 100).toFixed(0)}%` : "–"}</td>
                    <td title="Minutes charging below 60%, when the robot can't take jobs">
                      {r.fleet.length ? `${r.unavailableMin.mean.toFixed(0)} min` : "–"}
                    </td>
                    <td className="small">
                      {r.uncovered.length === 0 ? (
                        <span className="good">none</span>
                      ) : (
                        r.uncovered.map((u) => TASK_TITLES[u] ?? u).join(", ")
                      )}
                    </td>
                    <td>
                      {r.fleet.length > 0 && fleetLabel(current) !== r.label && (
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => {
                            store.reset(sim.exportLayout(), r.fleet);
                            store.set({ planner: false });
                            store.toast(`Deployed: ${r.label}`);
                          }}
                        >
                          Deploy
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" className="btn" onClick={run}>
              Run again
            </button>
          </>
        )}
        <p className="small muted">
          Comfort is 100 minus a weighted mess index (dishes, floors, plants, trash, laundry,
          bathroom, unanswered requests). *Robot prices, speeds, battery runtimes, payloads and
          success rates are illustrative assumptions; the low-level skills are assumed to work as
          modelled. Use this to compare fleets on <i>your</i> layout, not to predict a real product.
        </p>
      </div>
    </div>
  );
}
