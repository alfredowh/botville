import { useEffect, useRef } from "react";
import { clock } from "../../core/needs";
import { moodWord, type ResidentState } from "../../core/resident";
import { LOW_BATTERY, RESUME_BATTERY, type RobotState } from "../../core/sim";
import { drive, useDrive } from "../drive";
import { useLive } from "../live/controller";
import { moodColor } from "../scene/glow";
import { LOOKS } from "../scene/Person";
import { CAMERA_MODES, type CameraMode, store, useStore } from "../store";
import { ITEM_LABEL, robotStatus } from "./describe";
import {
  IconBag,
  IconBolt,
  IconChevron,
  IconEye,
  IconGamepad,
  IconHammer,
  IconHouse,
  IconInfo,
  IconPause,
  IconPlay,
  PersonGlyph,
  RobotGlyph,
} from "./icons";

const batteryColor = (b: number) =>
  b < LOW_BATTERY ? "var(--bad)" : b < RESUME_BATTERY ? "var(--ok)" : "var(--good)";

export function InfoButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className="info-btn"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <IconInfo />
    </button>
  );
}

/** Round robot portrait; the ring around it is the battery. */
function Portrait({ r, selected }: { r: RobotState; selected: boolean }) {
  const pct = Math.floor(r.battery);
  const alert = r.flat || r.phase === "blocked" || !r.dockId || !!r.help;
  return (
    <button
      type="button"
      className={`portrait ${selected ? "sel" : ""}`}
      style={{
        background: `conic-gradient(${batteryColor(r.battery)} ${pct}%, rgba(20,30,40,0.12) 0)`,
      }}
      onClick={() =>
        selected ? store.focusRobot(r.id) : store.set({ selectedRobot: r.id, menu: null })
      }
      title={`${r.label}: ${robotStatus(store.sim, r)} · battery ${pct}%${selected ? " · click to zoom to it" : ""}`}
      aria-label={r.label}
      aria-pressed={selected}
    >
      <span className="face" style={{ background: r.spec.color }}>
        <RobotGlyph size={selected ? 30 : 24} />
      </span>
      {r.charging && r.battery < 99.5 && (
        <span className="badge charge">
          <IconBolt size={10} />
        </span>
      )}
      {alert && <span className="badge alert">{r.help ? "?" : "!"}</span>}
      {!r.autonomy && <span className="badge manual">M</span>}
    </button>
  );
}

/** A resident's portrait beside the robots': their face in their colours, the ring their mood
 * (the mood orb's colour); a click shows their mood, reasons and needs. */
function ResidentPortrait({ p }: { p: ResidentState }) {
  const look = LOOKS[p.look] ?? LOOKS.miko;
  const ring = `#${moodColor(p.mood).getHexString()}`;
  const w = moodWord(p.mood);
  return (
    <button
      type="button"
      className={`portrait person${p.away ? " away" : ""}`}
      style={{
        background: `conic-gradient(${ring} ${Math.round(p.mood)}%, rgba(20,30,40,0.12) 0)`,
      }}
      onClick={() => store.set({ info: { kind: "resident", id: p.id }, menu: null })}
      title={`${p.name}: ${w.word} (${Math.round(p.mood)})${p.away ? " · out" : ""}`}
      aria-label={`${p.name}, ${w.word}`}
    >
      <span className="face" style={{ background: look.shirt }}>
        <PersonGlyph hair={look.hair} skin={look.skin} bun={look.longHair} />
      </span>
      <span className="portrait-name">{p.name}</span>
    </button>
  );
}

function Queue({ r }: { r: RobotState }) {
  const { sim } = useStore();
  const jobs = r.queue
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.def !== "dock" && t.def !== "park");
  if (jobs.length === 0)
    return (
      <div className="queue-tiles empty small muted">
        {r.autonomy ? "Looking for work" : "Waiting for your command"}
      </div>
    );
  const progress =
    r.phase === "working" && r.workEnd >= 0
      ? Math.max(0, Math.min(1, 1 - (r.workEnd - sim.tick) / Math.max(1, r.workTotal)))
      : null;
  return (
    <ol className="queue-tiles">
      {jobs.map(({ t, i }) => (
        <li key={t.uid} className={i === 0 ? "current" : ""} title={t.label}>
          <span className={`src ${t.source}`}>{t.source === "user" ? "you" : "auto"}</span>
          <span className="lbl">{t.label}</span>
          {i === 0 && progress !== null && (
            <span className="tile-progress">
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
          )}
          <button
            type="button"
            className="x"
            aria-label={`Cancel ${t.label}`}
            onClick={() => {
              sim.cancelTask(r.id, i);
              store.notify();
            }}
          >
            ×
          </button>
        </li>
      ))}
    </ol>
  );
}

const CAMERA_LABEL: Record<CameraMode, { text: string; title: string }> = {
  overview: { text: "Home", title: "See the whole home" },
  follow: { text: "Follow", title: "Keep the selected robot centred" },
  side: {
    text: "Side",
    title:
      "Close beside the robot at its hands: its measured skills run in live physics, and you can take over",
  },
  ego: {
    text: "Eyes",
    title:
      "See through the robot's head camera: its measured skills run in live physics, and you can take over",
  },
};

/** Overview, follow the robot, beside it, or through its eyes (C cycles). */
function CameraSwitch() {
  const { ui } = useStore();
  return (
    <fieldset className="modes camera-modes" aria-label="Camera (C)">
      {CAMERA_MODES.map((m) => (
        <button
          key={m}
          type="button"
          className={ui.camera === m ? "on" : ""}
          onClick={() => (m === "overview" ? store.goHome() : store.set({ camera: m }))}
          title={`${CAMERA_LABEL[m].title} (C)`}
        >
          {CAMERA_LABEL[m].text}
        </button>
      ))}
    </fieldset>
  );
}

function RobotDetail({ r }: { r: RobotState }) {
  const { sim } = useStore();
  return (
    <div className="detail">
      <div className="row">
        <b className="name">{r.label}</b>
        <InfoButton
          label={`About ${r.label}`}
          onClick={() => store.set({ info: { kind: "robot", id: r.id } })}
        />
        <span className="spacer" />
        <CameraSwitch />
        <label className="switch small" title="Pick household jobs automatically when idle">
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
      {r.help && (
        <div className="help-ask" role="alert">
          <span>
            <b>{r.label} needs help.</b> {r.help.reason}
          </span>
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              sim.answerHelp(r.id, "retry");
              store.notify();
            }}
          >
            Try again
          </button>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              sim.answerHelp(r.id, "skip");
              store.notify();
            }}
          >
            Skip job
          </button>
        </div>
      )}
      <div className={`status-line ${r.flat || r.phase === "blocked" || r.help ? "bad" : ""}`}>
        {robotStatus(sim, r)}
        {r.holding.length > 0 && (
          <span className="holding">
            {" · holding "}
            {r.holding.map((h) => ITEM_LABEL[h.kind]).join(", ")}
          </span>
        )}
      </div>
      <Queue r={r} />
    </div>
  );
}

const SPEED_BUTTONS: { speed: number; n: 1 | 2 | 3; covers: number[]; label: string }[] = [
  { speed: 3, n: 1, covers: [1, 3], label: "Normal" },
  { speed: 10, n: 2, covers: [10, 30], label: "Fast" },
  { speed: 100, n: 3, covers: [100], label: "Fastest" },
];

function TimeControls() {
  const { sim, ui } = useStore();
  const live = ui.mode === "live";
  return (
    <div className="time">
      <div className="clock">{clock(sim.houseTime)}</div>
      <div className="speeds">
        <button
          type="button"
          className={ui.speed === 0 ? "on" : ""}
          onClick={() => store.set({ speed: 0 })}
          title="Pause (Space)"
          aria-label="Pause"
        >
          <IconPause />
        </button>
        {SPEED_BUTTONS.map((b) => (
          <button
            type="button"
            key={b.speed}
            className={b.covers.includes(ui.speed) ? "on" : ""}
            onClick={() => store.set({ speed: b.speed })}
            title={`${b.label} (${b.speed}× real time)`}
            aria-label={b.label}
          >
            <IconPlay n={b.n} />
          </button>
        ))}
      </div>
      <div className="speed-note small muted">
        {ui.speed === 0 ? "paused" : `${store.speedNow()}×${store.fastForward() ? " (out)" : ""}`}
      </div>
      <div className="modes">
        <button
          type="button"
          className={live ? "on" : ""}
          onClick={() => store.set({ mode: "live", placing: null, buildSelected: null })}
          title="Live mode"
        >
          <IconHouse /> <span className="btn-text">Live</span>
        </button>
        <button
          type="button"
          className={live ? "" : "on"}
          onClick={() => store.set({ mode: "build", menu: null })}
          title="Build mode (B)"
        >
          <IconHammer /> <span className="btn-text">Build</span>
        </button>
      </div>
    </div>
  );
}

/** On top of the bottom panel, the selected robot's buttons: look through its eyes (a red Live
 * while its job runs in live physics) and what it carries. */
function RobotActions({ r }: { r: RobotState }) {
  const { ui } = useStore();
  const d = useDrive();
  const lv = useLive();
  const live = lv.view?.robotId === r.id && !lv.view.verdict;
  const close = ui.camera === "ego" || ui.camera === "side";
  return (
    <div className="bar-actions">
      {!close && (
        <button
          type="button"
          className={`tag-eyes${live ? " live" : ""}`}
          title={
            live ? `Watch ${r.label} live, through its eyes` : `Look through ${r.label}'s eyes`
          }
          onClick={() => store.set({ camera: "ego", liveOpen: true, menu: null })}
        >
          {live ? <span className="live-dot" /> : <IconEye />} {live ? "Live" : "Eyes"}
        </button>
      )}
      <button
        type="button"
        className={`tag-bag${d.robotId === r.id ? " on" : ""}`}
        title={d.robotId === r.id ? `You drive ${r.label}` : `Drive ${r.label} yourself`}
        onClick={() => drive.setPanel(!d.panel)}
      >
        <IconGamepad /> Drive
      </button>
      {r.holding.length > 0 && (
        <button
          type="button"
          className="tag-bag"
          title={`What ${r.label} carries`}
          onClick={() => store.set({ info: { kind: "inventory", id: r.id }, menu: null })}
        >
          <IconBag /> {r.holding.length}
        </button>
      )}
    </div>
  );
}

/** The control bar at the bottom: who (portraits), what they do (detail, queue), when (time). */
export function BottomBar() {
  const { sim, ui } = useStore();
  const r = (ui.selectedRobot ? sim.robot(ui.selectedRobot) : undefined) ?? sim.robots[0];
  // how high the panel reaches from the bottom of the screen: the drive joysticks go above it
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const set = () => {
      const top = el.getBoundingClientRect().top;
      const h = el.offsetParent ? Math.max(0, window.innerHeight - top) : 0;
      document.documentElement.style.setProperty("--bar-top", `${Math.ceil(h)}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener("resize", set);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", set);
    };
  }, []);
  return (
    <>
      <div ref={bar} className="hud-bottom panel">
        {r && <RobotActions r={r} />}
        {/* phones: tuck the panel away; the corner button brings it back */}
        <button
          type="button"
          className="bar-collapse"
          onClick={() => store.set({ barCollapsed: true })}
          aria-label="Hide the robot panel"
          title="Hide the robot panel"
        >
          <IconChevron dir="down" />
        </button>
        {/* the panel's contents: they scroll when the screen is too short for them */}
        <div className="bar-body">
          <div className="portraits" role="toolbar" aria-label="Robots (Tab to switch)">
            {sim.robots.map((q) => (
              <Portrait key={q.id} r={q} selected={q.id === r?.id} />
            ))}
            {sim.residents.length > 0 && <span className="portrait-sep" aria-hidden="true" />}
            {sim.residents.map((p) => (
              <ResidentPortrait key={p.id} p={p} />
            ))}
          </div>
          {r ? (
            <RobotDetail r={r} />
          ) : (
            <div className="detail small muted">No robots yet. Add some in Build mode.</div>
          )}
          <TimeControls />
        </div>
      </div>
      {r && ui.barCollapsed && (
        <div className="bar-float">
          <RobotActions r={r} />
        </div>
      )}
      <button
        type="button"
        className="bar-open panel"
        onClick={() => store.set({ barCollapsed: false })}
        aria-label="Show the robot panel"
        title="Show the robot panel"
      >
        <IconChevron dir="up" />
      </button>
    </>
  );
}
