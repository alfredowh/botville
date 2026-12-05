// Each robot's tag above its head: its name, the job's progress, warnings; on the selected robot a
// button that looks through its eyes (where its measured jobs run in live physics, src/app/live).
// Placed every frame by TagProjector (src/app/scene/tags.ts).
import { LOW_BATTERY, type RobotState } from "../../core/sim";
import { useLive } from "../live/controller";
import { robotTags } from "../scene/tags";
import { store, useStore } from "../store";
import { IconBag } from "./icons";

function Tag({ r, selected }: { r: RobotState; selected: boolean }) {
  const { sim, ui } = useStore();
  const lv = useLive();
  const live = lv.view?.robotId === r.id && !lv.view.verdict;
  const progress =
    r.phase === "working" && r.workEnd >= 0
      ? 1 - (r.workEnd - sim.tick) / Math.max(1, r.workTotal)
      : null;
  const close = ui.camera === "ego" || ui.camera === "side";
  return (
    <div
      className={`robot-tag${selected ? " sel" : ""}`}
      style={{ display: "none" }}
      ref={(el) => {
        if (el) robotTags.set(r.id, el);
        else robotTags.delete(r.id);
      }}
    >
      <span className="dot" style={{ background: r.spec.color }} />
      {r.label}
      {progress !== null && (
        <span className="bar">
          <span style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }} />
        </span>
      )}
      {r.phase === "blocked" && <span className="warn">waiting</span>}
      {r.flat && <span className="warn">battery empty</span>}
      {!r.flat && r.charging && r.battery < 99.5 && (
        <span className="muted">⚡{Math.floor(r.battery)}%</span>
      )}
      {!r.flat && !r.charging && r.battery < LOW_BATTERY && (
        <span className="warn">{Math.floor(r.battery)}%</span>
      )}
      {r.holding.length > 0 && (
        <button
          type="button"
          className="tag-bag"
          title={`What ${r.label} carries`}
          aria-label={`What ${r.label} carries (${r.holding.length})`}
          onClick={(e) => {
            e.stopPropagation();
            store.set({ info: { kind: "inventory", id: r.id }, menu: null });
          }}
        >
          <IconBag />
          {r.holding.length}
        </button>
      )}
      {(selected || live) && !close && (
        <button
          type="button"
          className={`tag-eyes${live ? " live" : ""}`}
          title={live ? "Watch it live, through its eyes" : "Look through its eyes"}
          aria-label={live ? `Watch ${r.label} live` : `Look through ${r.label}'s eyes`}
          onClick={(e) => {
            e.stopPropagation();
            store.set({ selectedRobot: r.id, camera: "ego", liveOpen: true, menu: null });
          }}
        >
          {live ? (
            <>
              <span className="live-dot" /> Live
            </>
          ) : (
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path
                d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
              <circle cx="12" cy="12" r="3" fill="currentColor" />
            </svg>
          )}
        </button>
      )}
    </div>
  );
}

export function RobotTags() {
  const { sim, ui } = useStore();
  if (ui.mode !== "live") return null;
  return (
    <div className="robot-tags">
      {sim.robots.map((r) => (
        <Tag key={r.id} r={r} selected={ui.selectedRobot === r.id} />
      ))}
    </div>
  );
}
