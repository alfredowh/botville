import { useEffect, useRef, useState } from "react";
import { lowNeeds, moodWord, type ResidentState } from "../../core/resident";
import { isPhone } from "../screen";
import { settings, useSettings } from "../settings";
import { sfx } from "../sfx";
import { store, useStore } from "../store";
import { InfoButton } from "./BottomBar";
import { hhmm, NEED_LABEL } from "./describe";
import { IconBag, IconHouse, IconList, IconSound, Logo } from "./icons";

/** Mute or unmute all sound (music and effects); the same switch as in Settings > Sound. */
export function toggleMute(): void {
  const muted = !settings.get().muted;
  settings.set({ muted });
  if (!muted) sfx.play("takeOver"); // a soft blip: sound is back
}

function MuteButton() {
  const { muted } = useSettings();
  const label = muted ? "Unmute sound" : "Mute sound";
  return (
    <button
      type="button"
      className={`btn icon small mute${muted ? " on" : ""}`}
      onClick={toggleMute}
      aria-label={label}
      aria-pressed={muted}
      title={`${label} (M)`}
    >
      <IconSound muted={muted} />
    </button>
  );
}

export function mood(score: number): { word: string; cls: string } {
  if (score >= 90) return { word: "Spotless", cls: "good" };
  if (score >= 80) return { word: "Tidy", cls: "good" };
  if (score >= 60) return { word: "Getting messy", cls: "ok" };
  return { word: "Chaotic", cls: "bad" };
}

const TOOLS_KEY = "botville.tools.open";

/** Is the toolbar open? The player's last choice; at first open on wide screens, tucked away on
 * phones (where the Home card needs the room). */
function toolsOpenAtStart(): boolean {
  try {
    const v = localStorage.getItem(TOOLS_KEY);
    if (v !== null) return v === "1";
  } catch {
    // no storage: the default
  }
  return !isPhone();
}

function Brand() {
  const { ui, sim } = useStore();
  const [open, setOpen] = useState(toolsOpenAtStart);
  const carried = sim.robots.reduce((a, r) => a + r.holding.length, 0);
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(TOOLS_KEY, open ? "0" : "1");
    } catch {
      // not kept
    }
  };
  return (
    <div className={`hud-brand panel${open ? "" : " tucked"}`}>
      {/* the logo opens and tucks away the toolbar (help, settings, sound, what they carry) */}
      <button
        type="button"
        className="logo-btn"
        aria-expanded={open}
        aria-label={open ? "Tuck the toolbar away" : "Show the toolbar"}
        title={open ? "Tuck the toolbar away" : "Help, settings, sound"}
        onClick={toggle}
      >
        <Logo size={28} />
      </button>
      <b>Botville</b>
      {open && <Tools carried={carried} live={ui.mode === "live"} />}
      {ui.mode === "live" && ui.camera !== "overview" && (
        <button
          type="button"
          className="btn icon small home-view"
          onClick={() => store.goHome()}
          aria-label="Back to the whole home"
          title="Back to the whole home"
        >
          <IconHouse />
        </button>
      )}
    </div>
  );
}

function Tools({ carried, live }: { carried: number; live: boolean }) {
  return (
    <>
      <button
        type="button"
        className="btn icon small"
        onClick={() => store.set({ help: true })}
        aria-label="Help"
        title="Help"
      >
        ?
      </button>
      <button
        type="button"
        className="btn icon small"
        onClick={() => store.set({ settings: !store.ui.settings })}
        aria-label="Settings"
        title="Settings: sound, vibration"
      >
        ⚙
      </button>
      <MuteButton />
      {live && (
        <button
          type="button"
          className="btn icon small inv-btn"
          onClick={() => store.set({ info: { kind: "inventory" } })}
          aria-label="What the robots carry"
          title="What the robots carry"
        >
          <IconBag />
          {carried > 0 && <span className="badge">{carried}</span>}
        </button>
      )}
    </>
  );
}

/** The household's mood at a glance (the main score: the residents' mean), each resident's
 * mood as a chip that opens their details, and low needs as chips. */
function MoodWidget({ ps }: { ps: ResidentState[] }) {
  const avg = ps.reduce((a, p) => a + p.mood, 0) / ps.length;
  const m = moodWord(avg);
  const one = ps.length === 1 ? ps[0] : null;
  const low = ps
    .flatMap((p) => lowNeeds(p).map((w) => (one ? w : `${p.name}: ${w.toLowerCase()}`)))
    .slice(0, 3);
  const out = store.awayBoost();
  return (
    <div className="hud-home panel">
      <div className="row">
        <span className={`score-ring ${m.cls}`} title="Mood, 0 to 100">
          {Math.round(avg)}
        </span>
        <div className="home-text">
          <b>{one ? one.name : "Home"}</b>
          <span className={`mood ${m.cls}`}>{m.word}</span>
        </div>
        <span className="spacer" />
        <InfoButton
          label={one ? `${one.name}'s mood and needs` : "The household's mood"}
          onClick={() =>
            store.set({ info: one ? { kind: "resident", id: one.id } : { kind: "home" } })
          }
        />
        <button
          type="button"
          className="info-btn"
          aria-label="Activity log"
          title="Activity log"
          onClick={() => store.set({ info: { kind: "log" } })}
        >
          <IconList />
        </button>
      </div>
      {!one && (
        <div className="people-chips">
          {ps.map((p) => (
            <button
              type="button"
              key={p.id}
              className={`person-chip ${moodWord(p.mood).cls}`}
              onClick={() => store.set({ info: { kind: "resident", id: p.id } })}
              title={`${p.name}: ${moodWord(p.mood).word}`}
            >
              {p.name} <b>{Math.round(p.mood)}</b>
            </button>
          ))}
        </div>
      )}
      {(low.length > 0 || out) && (
        <div className="need-chips">
          {out && (
            <span
              className="need-chip ff"
              title="Sped up while they are out (Settings, Time); Normal slows it down"
            >
              ⏩ {out}
            </span>
          )}
          {low.map((w) => (
            <span key={w} className="need-chip bad">
              {w}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Home comfort at a glance; the needs that need attention show as chips. */
function HomeWidget() {
  const { sim } = useStore();
  if (sim.residents.length) return <MoodWidget ps={sim.residents} />;
  const c = sim.comfort();
  const m = mood(c.score);
  const worst = Object.entries(c.parts)
    .filter(([, v]) => v > 0.25)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  return (
    <div className="hud-home panel">
      <div className="row">
        <span className={`score-ring ${m.cls}`}>{Math.round(c.score)}</span>
        <div className="home-text">
          <b>Home</b>
          <span className={`mood ${m.cls}`}>{m.word}</span>
        </div>
        <span className="spacer" />
        <InfoButton label="Home details" onClick={() => store.set({ info: { kind: "home" } })} />
        <button
          type="button"
          className="info-btn"
          aria-label="Activity log"
          title="Activity log"
          onClick={() => store.set({ info: { kind: "log" } })}
        >
          <IconList />
        </button>
      </div>
      {worst.length > 0 && (
        <div className="need-chips">
          {worst.map(([k, v]) => (
            <span key={k} className={`need-chip ${v > 0.5 ? "bad" : "ok"}`}>
              {NEED_LABEL[k] ?? k}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The last few things that happened, newest on top. */
function EventFeed() {
  const { sim } = useStore();
  const color = new Map(sim.robots.map((r) => [r.id, r.spec.color]));
  const events = sim.events
    .filter((e) => e.kind !== "build")
    .slice(-3)
    .reverse();
  return (
    <ul className="hud-feed">
      {events.map((e, i) => (
        <li key={`${e.t}-${i}-${e.msg}`} className={e.kind}>
          <span className="t">{hhmm(e.t)}</span>
          {e.robot ? (
            <span className="dot" style={{ background: color.get(e.robot) ?? "#999" }} />
          ) : (
            <span className="dot hollow" />
          )}
          <span>{e.msg}</span>
        </li>
      ))}
    </ul>
  );
}

export function TopHud() {
  const { ui } = useStore();
  // where the top widgets end: on phones the live-physics panel goes under them
  const right = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = right.current;
    if (!el) return;
    const set = () => {
      const brand = document.querySelector(".hud-brand")?.getBoundingClientRect().bottom ?? 0;
      const home = el.querySelector(".hud-home")?.getBoundingClientRect().bottom ?? 0;
      const root = document.documentElement.style;
      root.setProperty("--hud-bottom", `${Math.ceil(Math.max(brand, home))}px`);
      root.setProperty("--brand-bottom", `${Math.ceil(brand)}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    const brandEl = document.querySelector(".hud-brand");
    if (brandEl) ro.observe(brandEl);
    window.addEventListener("resize", set);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", set);
    };
  }, []);
  return (
    // one row: the toolbar left, the Home card right, a gap between them whatever the screen; where
    // both do not fit side by side the card wraps under the toolbar
    <div className="hud-top">
      <Brand />
      <div className="hud-right" ref={right}>
        <HomeWidget />
        {ui.mode === "live" && <EventFeed />}
      </div>
    </div>
  );
}
