import { useEffect, useRef, useState } from "react";
import { BENCH_FLEETS, type FleetSummary, fleetLabel, TASK_TITLES } from "../../core/benchmark";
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
        setRows(
          (e.data.summaries as FleetSummary[]).sort(
            (a, b) => b.avgComfort.mean - a.avgComfort.mean,
          ),
        );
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

  const best = rows?.[0]?.avgComfort.mean ?? 100;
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
          Robots work autonomously.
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
            <table className="results">
              <thead>
                <tr>
                  <th>Fleet</th>
                  <th>Avg comfort</th>
                  <th>Worst moment</th>
                  <th>Drinks on time</th>
                  <th>Robot busy</th>
                  <th>Jobs it can't do</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className={fleetLabel(current) === r.label ? "current" : ""}>
                    <td>
                      <b>{r.label}</b>
                      {fleetLabel(current) === r.label && <span className="tag">current</span>}
                    </td>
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
                    <td>{r.fleet.length ? `${(r.utilization.mean * 100).toFixed(0)}%` : "–"}</td>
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
          bathroom, unanswered requests). Robot speeds, payloads and success rates are illustrative
          assumptions; the low-level skills are assumed to work as modelled. Use this to compare
          fleets on <i>your</i> layout, not to predict a real product.
        </p>
      </div>
    </div>
  );
}
