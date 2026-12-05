import type { ReactNode } from "react";
import { CATALOG, FRIENDLY, isFriendly, reachHeight } from "../../core/catalog";
import { findBin, modelFor, situationFor, situationWords } from "../../core/measured";
import {
  moodReasons,
  moodWord,
  NEEDS,
  NEED_LABEL as RES_NEED_LABEL,
  type ResidentState,
  residentStatus,
} from "../../core/resident";
import type { RobotState } from "../../core/sim";
import { SKILLS, skillsFor } from "../../core/skills";
import { compositeTasksFor, type TaskInstance } from "../../core/tasks";
import type { ItemKind, RobotSpec } from "../../core/types";
import { type InfoTarget, store, useStore } from "../store";
import {
  hhmm,
  ITEM_ICON,
  ITEM_LABEL,
  NEED_LABEL,
  objectStatus,
  objLabel,
  robotStatus,
} from "./describe";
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

/** What was measured for this robot, per skill: how it does in Botville's homes, and the
 * program it runs (code as policy), with the method stated. */
function MeasuredSkills({ spec }: { spec: RobotSpec }) {
  const model = modelFor(spec);
  if (!model) return null;
  return (
    <div className="measured">
      <h3>Measured in simulation</h3>
      <p className="small muted">{model.generatedBy.method}</p>
      <ul className="measured-list">
        {Object.entries(model.skills).map(([id, ms]) => {
          const at = Object.values(SKILLS).find((k) => k.id === id)?.objectType ?? "";
          const ctx = situationFor(id, at);
          const b = id === "pickDishes" ? null : findBin(ms, ctx);
          const reach = Math.max(0, ...ms.bins.filter((x) => x.ok > 0).map((x) => x.forwardM ?? 0));
          return (
            <li key={id} className="small">
              <b>{SKILLS[id]?.label ?? id}</b>:{" "}
              {id === "pickDishes"
                ? `bowls up to ${reach.toFixed(2)} m in front of it`
                : b
                  ? `${situationWords(id, ctx).toLowerCase()}: ${b.ok}/${b.n} rollouts ok`
                  : `${situationWords(id, ctx).toLowerCase()}: not measured`}
              {ms.source && (
                <details>
                  <summary>Program ({ms.program}.py)</summary>
                  <pre className="program">{ms.source}</pre>
                </details>
              )}
            </li>
          );
        })}
      </ul>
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
      <div className="person-edit">
        <label className="setting select">
          <span className="small">Name</span>
          <input
            type="text"
            defaultValue={r.label}
            maxLength={24}
            onChange={(e) => store.renameRobot(r.id, e.target.value)}
          />
        </label>
      </div>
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

/** The resident's mood with its reasons, and their needs. */
/** One resident: who they are (name and occupation, editable), their mood and its reasons,
 * their needs; they can move out (one person keeps living here). */
function MoodInfo({ r }: { r: ResidentState }) {
  const { sim } = useStore();
  const m = sim.metrics;
  const w = moodWord(r.mood);
  const cfg = store.household.find((p) => p.id === r.id);
  return (
    <>
      <div className="row">
        <span className={`score-ring big ${w.cls}`}>{Math.round(r.mood)}</span>
        <div className="grow">
          <div className="small">
            <b>{w.word}</b> ·{" "}
            {r.away ? (r.activity === "shop" ? "Shopping" : "At work") : residentStatus(r)}
          </div>
          <div className="small muted">{r.occupation}</div>
        </div>
      </div>
      <div className="mood-reasons">
        {moodReasons(r).map((x) => (
          <div key={x.key} className={`reason ${x.value >= 0 ? "good" : "bad"}`}>
            <span>{x.label}</span>
            <b>
              {x.value >= 0 ? "+" : ""}
              {Math.round(x.value)}
            </b>
          </div>
        ))}
      </div>
      <div className="needs">
        {NEEDS.map((k) => {
          const v = r.needs[k];
          return (
            <div className="need" key={k}>
              <span>{RES_NEED_LABEL[k]}</span>
              <span className="meter">
                <span
                  style={{
                    width: `${Math.round(v)}%`,
                    background: v < 15 ? "var(--bad)" : v < 35 ? "var(--ok)" : "var(--good)",
                  }}
                />
              </span>
            </div>
          );
        })}
      </div>
      <div className="person-edit">
        <label className="setting select">
          <span className="small">Name</span>
          <input
            type="text"
            value={cfg?.name ?? r.name}
            maxLength={24}
            onChange={(e) => store.editResident(r.id, { name: e.target.value })}
          />
        </label>
        <label className="setting select">
          <span className="small">Occupation</span>
          <input
            type="text"
            value={cfg?.occupation ?? r.occupation}
            maxLength={60}
            onChange={(e) => store.editResident(r.id, { occupation: e.target.value })}
          />
        </label>
      </div>
      <div className="row">
        <span className="small muted">
          Drinks brought {m.requestsServed}/{m.requests} · jobs done {m.tasksDone}
        </span>
        <span className="spacer" />
        <button
          type="button"
          className="btn small"
          disabled={sim.residents.length <= 1}
          title={sim.residents.length <= 1 ? "Someone has to live here" : `${r.name} moves out`}
          onClick={() => store.setLivesHere(r.id, false)}
        >
          Move out
        </button>
      </div>
      <p className="small muted">
        Needs run down over the day; what {r.name} does restores them and leaves jobs for the
        robots. Mood is 50 plus the reasons above. Rates are illustrative assumptions. Someone who
        moved out comes back in Settings, People.
      </p>
    </>
  );
}

function ResidentInfo({ id }: { id: string }) {
  const { sim } = useStore();
  const r = sim.residents.find((p) => p.id === id);
  return r ? <MoodInfo r={r} /> : <p className="small muted">They moved out.</p>;
}

/** The household: its mood (the residents' mean) over the day, and each resident. */
function HouseholdInfo() {
  const { sim } = useStore();
  const m = sim.metrics;
  const avg = sim.householdMood() ?? 0;
  const w = moodWord(avg);
  return (
    <>
      <div className="row">
        <span className={`score-ring big ${w.cls}`}>{Math.round(avg)}</span>
        <div className="grow">
          <div className="small">
            <b>{w.word}</b> · the mean of everyone's mood
          </div>
          <Sparkline values={m.series.map((s) => s.mood ?? s.comfort)} />
        </div>
      </div>
      <div className="inv-items">
        {sim.residents.map((p) => (
          <button
            type="button"
            key={p.id}
            className="person-row"
            onClick={() => store.set({ info: { kind: "resident", id: p.id } })}
          >
            <span className={`score-ring ${moodWord(p.mood).cls}`}>{Math.round(p.mood)}</span>
            <span className="grow">
              <b>{p.name}</b> · {moodWord(p.mood).word}
              <br />
              <span className="small muted">
                {p.away ? (p.activity === "shop" ? "Shopping" : "At work") : residentStatus(p)}
              </span>
            </span>
          </button>
        ))}
      </div>
      <p className="small muted">
        Drinks brought {m.requestsServed}/{m.requests} · jobs done {m.tasksDone}
        {m.tasksFailed > 0 && ` · failed ${m.tasksFailed}`}. Rates are illustrative assumptions.
      </p>
    </>
  );
}

function HomeInfo() {
  const { sim } = useStore();
  if (sim.residents.length) return <HouseholdInfo />;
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
        Comfort is 100 minus a weighted mess index: dishes, plants, trash, bathroom and unanswered
        drink requests. Needs grow over the day; the G1 is there to keep them low.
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
  const reach = reachHeight(o.type, o);
  const variant = FRIENDLY[o.type];
  return (
    <>
      {objectStatus(sim, o).length > 0 && <p>{objectStatus(sim, o).join(" · ")}</p>}
      {variant && (
        <label className="friendly">
          <input
            type="checkbox"
            checked={isFriendly(o)}
            onChange={(e) => {
              sim.setFriendly(o.id, e.target.checked);
              store.notify();
            }}
          />
          <span>
            <b>Robot-friendly:</b> {variant.label}
            <span className="small muted"> · lets a shorter robot do this job</span>
          </span>
        </label>
      )}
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

/** What one robot carries: its hands and payload in use, and each item. */
function Inventory({ r }: { r: RobotState }) {
  const kg = r.holding.reduce((a, i) => a + i.weight, 0);
  const groups = new Map<ItemKind, { n: number; kg: number }>();
  for (const it of r.holding) {
    const g = groups.get(it.kind) ?? { n: 0, kg: 0 };
    g.n++;
    g.kg += it.weight;
    groups.set(it.kind, g);
  }
  return (
    <div className="inventory">
      <div className="row small muted">
        <span>
          Hands {r.holding.length}/{r.spec.hands}
        </span>
        <span>
          · {kg.toFixed(1)} of {r.spec.payload} kg
        </span>
        <span className="spacer" />
        <span>{robotStatus(store.sim, r)}</span>
      </div>
      {groups.size === 0 ? (
        <div className="small muted">Nothing: both hands free.</div>
      ) : (
        <ul className="inv-items">
          {[...groups].map(([k, g]) => (
            <li key={k}>
              <span className="inv-icon" aria-hidden="true">
                {ITEM_ICON[k]}
              </span>
              <span>
                {g.n > 1 ? `${g.n} × ` : ""}
                {ITEM_LABEL[k]}
              </span>
              <span className="spacer" />
              <span className="small muted">{g.kg.toFixed(1)} kg</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InventoryInfo({ id }: { id?: string }) {
  const { sim } = useStore();
  const robots = id ? sim.robots.filter((r) => r.id === id) : sim.robots;
  if (robots.length === 0) return <p className="small muted">No robots yet.</p>;
  return (
    <>
      {robots.map((r) => (
        <section key={r.id} className="inv-robot">
          {!id && (
            <b className="with-icon">
              <span className="dot" style={{ background: r.spec.color }} /> {r.label}
            </b>
          )}
          <Inventory r={r} />
        </section>
      ))}
      <p className="small muted">
        Item weights and the payload are assumptions (docs/assumptions.md).
      </p>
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
      return store.sim.residents.length ? "The household's mood" : "Home";
    case "resident":
      return store.sim.residents.find((p) => p.id === info.id)?.name ?? "Resident";
    case "log":
      return "Activity";
    case "inventory": {
      const r = info.id ? sim.robot(info.id) : undefined;
      return r ? `${r.label} carries` : "What the robots carry";
    }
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
        {info.kind === "inventory" && <InventoryInfo id={info.id} />}
        {info.kind === "resident" && <ResidentInfo id={info.id} />}
      </div>
    </div>
  );
}
