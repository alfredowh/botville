import type { ReactNode } from "react";
import { CATALOG, REACH_HEIGHT } from "../../core/catalog";
import { modelFor } from "../../core/measured";
import { SKILLS, skillsFor } from "../../core/skills";
import { compositeTasksFor, type TaskInstance } from "../../core/tasks";
import type { RobotSpec } from "../../core/types";
import { type InfoTarget, store, useStore } from "../store";
import { hhmm, NEED_LABEL, objectStatus, objLabel, robotStatus } from "./describe";
import { IconClose } from "./icons";
import { SPEC_FOOTNOTE, SpecTable } from "./SpecTable";
import { mood } from "./TopHud";

function Sparkline({ values }: { values: number[] }) {
  const w = 300;
  const h = 48;
  const vs = values.slice(-240);
  if (vs.length < 2) return null;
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

/** What was measured for this robot, per skill, with the method stated. */
function MeasuredSkills({ spec }: { spec: RobotSpec }) {
  const model = modelFor(spec);
  if (!model) return null;
  return (
    <div className="measured">
      <h3>Measured in simulation</h3>
      <p className="small muted">{model.generatedBy.method}</p>
      {Object.entries(model.skills).map(([id, ms]) => {
        const reached = ms.bins.filter((b) => b.ok > 0);
        const n = ms.bins.reduce((a, b) => a + b.n, 0);
        const ok = ms.bins.reduce((a, b) => a + b.ok, 0);
        return (
          <p key={id} className="small">
            <b>{SKILLS[id]?.label ?? id}</b> ({ms.item}): {ok}/{n} rollouts succeeded over{" "}
            {ms.bins.length} situations;{" "}
            {id === "putAwayDishes"
              ? `highest shelf reached ${Math.max(0, ...reached.map((b) => b.shelfH ?? 0)).toFixed(2)} m`
              : `reaches up to ${Math.max(0, ...reached.map((b) => b.forwardM)).toFixed(2)} m in front`}
            .
          </p>
        );
      })}
      <p className="small muted">
        Robot model: Unitree G1 (BSD-3, unitree_rl_gym). Skills not listed use the assumed success
        rate.
      </p>
    </div>
  );
}

function RobotInfo({ id }: { id: string }) {
  const { sim } = useStore();
  const r = sim.robot(id);
  if (!r) return <p className="muted">This robot is gone.</p>;
  const st = r.stats;
  return (
    <>
      <p className="muted">{r.spec.tagline}</p>
      <p>
        <b>Now:</b> {robotStatus(sim, r)} · battery {Math.floor(r.battery)}%
        {!r.dockId && <span className="warn"> · no dock: it can't charge</span>}
      </p>
      <SpecTable s={r.spec} />
      <MeasuredSkills spec={r.spec} />
      <p className="small">
        Today: {st.tasksDone} jobs done
        {st.tasksFailed > 0 && `, ${st.tasksFailed} failed`}
        {st.retries > 0 && `, ${st.retries} retries`}
        {st.lowBattery > 0 && `, ${st.lowBattery} low-battery stops`} · busy{" "}
        {Math.round(st.busy / 60)} min · charging {Math.round(st.charging / 60)} min
      </p>
      <p className="small muted">{SPEC_FOOTNOTE}</p>
    </>
  );
}

function HomeInfo() {
  const { sim } = useStore();
  const c = sim.comfort();
  const m = sim.metrics;
  const allAuto = sim.robots.length > 0 && sim.robots.every((r) => r.autonomy);
  return (
    <>
      <div className="row">
        <span className={`score-ring big ${mood(c.score).cls}`}>{Math.round(c.score)}</span>
        <div className="grow">
          <div className="small muted">Comfort over the last hours</div>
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
      <p className="small">
        Drinks on time {m.requestsServed}/{m.requests} · jobs done {m.tasksDone}
        {m.tasksFailed > 0 && ` · failed ${m.tasksFailed}`}
        {m.preemptions > 0 && ` · interrupted ${m.preemptions}`}
      </p>
      <label className="switch small">
        <input
          type="checkbox"
          checked={allAuto}
          onChange={() => {
            sim.setAutonomy("all", !allAuto);
            store.notify();
          }}
        />
        <span>All robots pick jobs on their own</span>
      </label>
      <label
        className="switch small"
        title="A robot may drop a lower-priority job for a drink request; the job is picked up again later"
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
      <p className="small muted">
        Comfort is 100 minus a weighted mess index: dishes, floors, plants, trash, laundry, bathroom
        and unanswered requests. Needs grow over the day; robots exist to keep them low.
      </p>
    </>
  );
}

function LogInfo() {
  const { sim } = useStore();
  const color = new Map(sim.robots.map((r) => [r.id, r.spec.color]));
  const events = sim.events.slice(-120).reverse();
  return (
    <ul className="log">
      {events.map((e, i) => (
        <li key={`${e.t}-${i}`} className={e.kind}>
          <span className="t">{hhmm(e.t)}</span>
          {e.robot ? (
            <span className="dot" style={{ background: color.get(e.robot) ?? "#999" }} />
          ) : (
            <span className="dot hollow" />
          )}
          <span>{e.msg}</span>
        </li>
      ))}
      {events.length === 0 && <li className="muted">Nothing has happened yet.</li>}
    </ul>
  );
}

function ObjectInfo({ id }: { id: string }) {
  const { sim } = useStore();
  const o = sim.obj(id);
  if (!o) return <p className="muted">This object is gone.</p>;
  const t = CATALOG[o.type];
  const jobs = compositeTasksFor(o.type).map((d) => d.label(sim, { target: o.id } as TaskInstance));
  const acts = skillsFor(o.type).map((s) => s.label);
  const reach = REACH_HEIGHT[o.type];
  return (
    <>
      {objectStatus(sim, o).length > 0 && <p>{objectStatus(sim, o).join(" · ")}</p>}
      <p className="small">
        Size {((t?.w ?? 1) * 0.6).toFixed(1)} × {((t?.d ?? 1) * 0.6).toFixed(1)} m, height{" "}
        {t?.h ?? "?"} m{reach ? `; robots must reach ${reach} m to use it` : ""}.
      </p>
      {jobs.length > 0 && (
        <p className="small">
          <b>Jobs:</b> {jobs.join(", ")}
        </p>
      )}
      {acts.length > 0 && (
        <p className="small">
          <b>Single actions:</b> {acts.join(", ")}
        </p>
      )}
      {jobs.length + acts.length === 0 && (
        <p className="small muted">Robots have nothing to do with it; it is in the way.</p>
      )}
    </>
  );
}

function titleOf(info: InfoTarget): ReactNode {
  const { sim } = store;
  switch (info.kind) {
    case "robot": {
      const r = sim.robot(info.id);
      return (
        <>
          {r && <span className="dot" style={{ background: r.spec.color }} />} {r?.label ?? "Robot"}
        </>
      );
    }
    case "object":
      return objLabel(sim.obj(info.id));
    case "home":
      return "Home";
    case "log":
      return "Activity";
  }
}

/** One popup for every ⓘ button: robot, object, home or the activity log. */
export function InfoPopup() {
  const { ui } = useStore();
  const info = ui.info;
  if (!info) return null;
  const close = () => store.set({ info: null });
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click closes the popup; Esc and the close button also work
    <div
      className="modal-bg light"
      onClick={close}
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: stops backdrop clicks */}
      <div
        className="modal panel info-pop"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={() => {}}
      >
        <div className="row">
          <h2>{titleOf(info)}</h2>
          <span className="spacer" />
          <button type="button" className="btn icon small" onClick={close} aria-label="Close">
            <IconClose />
          </button>
        </div>
        {info.kind === "robot" && <RobotInfo id={info.id} />}
        {info.kind === "home" && <HomeInfo />}
        {info.kind === "log" && <LogInfo />}
        {info.kind === "object" && <ObjectInfo id={info.id} />}
      </div>
    </div>
  );
}
