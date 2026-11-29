import { clock } from "../../core/needs";
import { LOW_BATTERY, RESUME_BATTERY, type RobotState } from "../../core/sim";
import { SPEEDS, store, useStore } from "../store";
import { hhmm, ITEM_LABEL, NEED_LABEL, robotStatus } from "./describe";

export function TopBar() {
  const { sim, ui } = useStore();
  const allAuto = sim.robots.length > 0 && sim.robots.every((r) => r.autonomy);
  return (
    <header className="topbar panel">
      <div className="brand">
        <span className="logo">◆</span> Botville
        <span className="sub">deploy robots into a home you design</span>
      </div>
      <div className="clock">{clock(sim.time)}</div>
      <fieldset className="seg" aria-label="Simulation speed">
        {SPEEDS.map((s) => (
          <button
            type="button"
            key={s}
            className={ui.speed === s ? "on" : ""}
            onClick={() => store.set({ speed: s })}
            title={s === 0 ? "Pause (Space)" : `${s}x real time`}
          >
            {s === 0 ? "❚❚" : `${s}×`}
          </button>
        ))}
      </fieldset>
      <fieldset className="seg" aria-label="Mode">
        <button
          type="button"
          className={ui.mode === "live" ? "on" : ""}
          onClick={() => store.set({ mode: "live", placing: null, buildSelected: null })}
        >
          Live
        </button>
        <button
          type="button"
          className={ui.mode === "build" ? "on" : ""}
          onClick={() => store.set({ mode: "build", menu: null })}
          title="Build mode (B)"
        >
          Build
        </button>
      </fieldset>
      <button
        type="button"
        className={`btn ${allAuto ? "on" : ""}`}
        onClick={() => {
          sim.setAutonomy("all", !allAuto);
          store.notify();
        }}
        title="Let robots pick household jobs on their own"
      >
        Autonomy {allAuto ? "on" : "off"}
      </button>
      <button type="button" className="btn primary" onClick={() => store.set({ planner: true })}>
        Fleet planner
      </button>
      <button
        type="button"
        className="btn icon"
        onClick={() => store.set({ help: true })}
        aria-label="Help"
      >
        ?
      </button>
    </header>
  );
}

function BatteryRow({ r }: { r: RobotState }) {
  const level = r.battery < LOW_BATTERY ? "low" : r.battery < RESUME_BATTERY ? "mid" : "high";
  return (
    <div className="battery-row small">
      <span
        className={`battery ${level}`}
        title={`Battery: ${Math.round(r.spec.batteryMin)} min of work when full, ${Math.round(r.spec.chargeMin)} min to charge (assumed)`}
      >
        <span style={{ width: `${Math.round(r.battery)}%` }} />
      </span>
      <span>{Math.floor(r.battery)}%</span>
      {r.charging && r.battery < 99.5 && <span className="muted">charging</span>}
      {!r.dockId && <span className="warn">No dock: add one in Build mode</span>}
    </div>
  );
}

function RobotCard({ r, selected }: { r: RobotState; selected: boolean }) {
  const { sim, ui } = useStore();
  const progress =
    r.phase === "working" && r.workEnd >= 0
      ? 1 - (r.workEnd - sim.tick) / Math.max(1, r.workTotal)
      : null;
  return (
    // biome-ignore lint/a11y/useSemanticElements: card contains buttons, so it cannot itself be a button
    <div
      className={`card robot ${selected ? "sel" : ""}`}
      onClick={() => store.set({ selectedRobot: r.id })}
      onKeyDown={(e) => e.key === "Enter" && store.set({ selectedRobot: r.id })}
      role="button"
      tabIndex={0}
    >
      <div className="row">
        <span className="dot" style={{ background: r.spec.color }} />
        <b>{r.label}</b>
        <span className="muted small">{r.spec.tagline.split(".")[0]}</span>
        <label
          className="switch"
          title="Autonomy: pick household jobs automatically when idle"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={r.autonomy}
            onChange={(e) => {
              sim.setAutonomy(r.id, e.target.checked);
              store.notify();
            }}
          />
          <span>Auto</span>
        </label>
      </div>
      <div className={`status ${r.flat ? "blocked" : r.phase}`}>{robotStatus(sim, r)}</div>
      <BatteryRow r={r} />
      {progress !== null && (
        <div className="progress">
          <span style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }} />
        </div>
      )}
      {r.holding.length > 0 && (
        <div className="chips">
          {r.holding.map((h, i) => (
            <span className="chip" key={`${h.kind}${i}`}>
              {ITEM_LABEL[h.kind]}
            </span>
          ))}
        </div>
      )}
      {r.queue.filter((t) => t.def !== "dock").length > 0 && (
        <ol className="queue">
          {r.queue.map((t, i) =>
            t.def === "dock" ? null : (
              <li key={t.uid} className={i === 0 ? "current" : ""}>
                <span className={`src ${t.source}`}>{t.source === "user" ? "you" : "auto"}</span>
                {t.label}
                <button
                  type="button"
                  className="x"
                  title="Cancel"
                  onClick={(e) => {
                    e.stopPropagation();
                    sim.cancelTask(r.id, i);
                    store.notify();
                  }}
                >
                  ×
                </button>
              </li>
            ),
          )}
        </ol>
      )}
      <div className="row small muted stats">
        <span>{r.stats.tasksDone} done</span>
        {r.stats.tasksFailed > 0 && <span>{r.stats.tasksFailed} failed</span>}
        {r.stats.retries > 0 && <span>{r.stats.retries} retries</span>}
        {r.stats.lowBattery > 0 && <span>{r.stats.lowBattery} low-battery stops</span>}
        {ui.mode === "build" && (
          <button
            type="button"
            className="link danger"
            onClick={(e) => {
              e.stopPropagation();
              sim.removeRobot(r.id);
              store.set({ selectedRobot: sim.robots[0]?.id ?? null });
            }}
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

export function RobotPanel() {
  const { sim, ui } = useStore();
  return (
    <aside className="left panel">
      <h3>
        Fleet <span className="muted small">{sim.robots.length} robots</span>
      </h3>
      {sim.robots.length === 0 && <p className="muted small">No robots. Add some in Build mode.</p>}
      {sim.robots.map((r) => (
        <RobotCard key={r.id} r={r} selected={ui.selectedRobot === r.id} />
      ))}
      <p className="hint">
        Select a robot, then click furniture or floor to give it a job. <kbd>Shift</kbd>+click an
        option to queue it.
      </p>
    </aside>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const w = 220;
  const h = 44;
  const vs = values.slice(-240);
  if (vs.length < 2) return <svg viewBox={`0 0 ${w} ${h}`} className="spark" aria-hidden="true" />;
  const pts = vs
    .map((v, i) => `${(i / (vs.length - 1)) * w},${h - (Math.max(0, Math.min(100, v)) / 100) * h}`)
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="spark"
      role="img"
      aria-label="Comfort over the last hours"
    >
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function HomePanel() {
  const { sim } = useStore();
  const c = sim.comfort();
  const m = sim.metrics;
  const robotColor = new Map(sim.robots.map((r) => [r.id, r.spec.color]));
  const events = sim.events.slice(-60).reverse();
  return (
    <aside className="right panel">
      <h3>Home</h3>
      <div className="comfort">
        <div className={`score ${c.score > 80 ? "good" : c.score > 60 ? "ok" : "bad"}`}>
          {Math.round(c.score)}
        </div>
        <div>
          <div className="small muted">Comfort (last 4 h)</div>
          <Sparkline values={m.series.map((s) => s.comfort)} />
        </div>
      </div>
      <div className="needs">
        {Object.entries(c.parts).map(([k, v]) => (
          <div className="need" key={k}>
            <span>{NEED_LABEL[k] ?? k}</span>
            <span className="meter">
              <span
                style={{
                  width: `${Math.round((1 - v) * 100)}%`,
                  background: v > 0.5 ? "var(--bad)" : v > 0.25 ? "var(--ok)" : "var(--good)",
                }}
              />
            </span>
          </div>
        ))}
      </div>
      <div className="row small muted kpis">
        <span>
          Drinks on time {m.requestsServed}/{m.requests}
        </span>
        <span>Jobs done {m.tasksDone}</span>
        {m.tasksFailed > 0 && <span>Failed {m.tasksFailed}</span>}
        {m.preemptions > 0 && <span>Interrupted {m.preemptions}</span>}
      </div>
      <label
        className="switch small"
        title="When a resident asks for a drink and no robot is free, a robot may drop a lower-priority job (it is picked up again later)"
      >
        <input
          type="checkbox"
          checked={sim.preempt}
          onChange={(e) => {
            sim.preempt = e.target.checked;
            store.notify();
          }}
        />
        <span>Urgent requests can interrupt other jobs</span>
      </label>
      <h4>Activity</h4>
      <ul className="log">
        {events.map((e, i) => (
          <li key={`${e.t}-${i}`} className={e.kind}>
            <span className="t">{hhmm(e.t)}</span>
            {e.robot ? (
              <span className="dot" style={{ background: robotColor.get(e.robot) ?? "#999" }} />
            ) : (
              <span className="dot hollow" />
            )}
            <span>{e.msg}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
