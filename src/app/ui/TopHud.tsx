import { lowNeeds, moodWord, type ResidentState } from "../../core/resident";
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

function Brand() {
  const { ui, sim } = useStore();
  const carried = sim.robots.reduce((a, r) => a + r.holding.length, 0);
  return (
    <div className="hud-brand panel">
      <Logo />
      <b>Botville</b>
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
      {ui.mode === "live" && (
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

/** The resident's mood at a glance (the main score); their low needs show as chips. */
function MoodWidget({ r }: { r: ResidentState }) {
  const m = moodWord(r.mood);
  const low = lowNeeds(r).slice(0, 3);
  const ff = store.fastForward();
  return (
    <div className="hud-home panel">
      <div className="row">
        <span className={`score-ring ${m.cls}`} title="Mood, 0 to 100">
          {Math.round(r.mood)}
        </span>
        <div className="home-text">
          <b>{r.name}</b>
          <span className={`mood ${m.cls}`}>{m.word}</span>
        </div>
        <span className="spacer" />
        <InfoButton
          label={`${r.name}'s mood and needs`}
          onClick={() => store.set({ info: { kind: "home" } })}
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
      {(low.length > 0 || ff) && (
        <div className="need-chips">
          {ff && (
            <span className="need-chip ff" title="Settings: fast forward while they are out">
              ⏩ ×{ff.speed} · {ff.why}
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
  if (sim.resident) return <MoodWidget r={sim.resident} />;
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
  return (
    <>
      <Brand />
      <div className="hud-right">
        <HomeWidget />
        {ui.mode === "live" && <EventFeed />}
      </div>
    </>
  );
}
