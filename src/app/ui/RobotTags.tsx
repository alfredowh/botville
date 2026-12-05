// Above each robot's head, only while it does something: a thin line that fills as the job
// goes, no text (its name, what it carries and the button to look through its eyes are in the
// bottom panel, src/app/ui/BottomBar.tsx). Placed every frame by TagProjector (src/app/scene/tags.ts).
import type { RobotState } from "../../core/sim";
import { robotTags } from "../scene/tags";
import { useStore } from "../store";

function Tag({ r }: { r: RobotState }) {
  const { sim } = useStore();
  const progress =
    r.phase === "working" && r.workEnd >= 0
      ? Math.max(0, Math.min(1, 1 - (r.workEnd - sim.tick) / Math.max(1, r.workTotal)))
      : null;
  return (
    <div
      className="robot-progress"
      style={{ display: "none" }}
      data-on={progress !== null ? "1" : undefined}
      ref={(el) => {
        if (el) robotTags.set(r.id, el);
        else robotTags.delete(r.id);
      }}
    >
      <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
    </div>
  );
}

export function RobotTags() {
  const { sim, ui } = useStore();
  if (ui.mode !== "live") return null;
  return (
    <div className="robot-tags">
      {sim.robots.map((r) => (
        <Tag key={r.id} r={r} />
      ))}
    </div>
  );
}
