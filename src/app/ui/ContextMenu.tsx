import { useEffect, useRef, useState } from "react";
import type { MenuOption } from "../../core/sim";
import { store, useStore } from "../store";
import { objectStatus, objLabel } from "./describe";

function Option({ o, run }: { o: MenuOption; run: (o: MenuOption, queue: boolean) => void }) {
  return (
    <button
      type="button"
      className={`opt ${o.enabled ? "" : "off"}`}
      disabled={!o.enabled}
      onClick={(e) => run(o, e.shiftKey)}
      title={o.enabled ? "Click: do now (interrupts). Shift+click: add to queue" : o.reason}
    >
      <span>{o.label}</span>
      {!o.enabled && o.reason && <small>{o.reason}</small>}
    </button>
  );
}

/** The click menu: what the selected robot can do with the clicked thing, and why not. */
export function ContextMenu() {
  const { sim, ui } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const menu = ui.menu;

  useEffect(() => {
    if (!menu) {
      setPos(null);
      return;
    }
    const el = ref.current;
    const w = el?.offsetWidth ?? 280;
    const h = el?.offsetHeight ?? 300;
    setPos({
      x: Math.max(8, Math.min(menu.sx + 12, window.innerWidth - w - 8)),
      y: Math.max(8, Math.min(menu.sy - 20, window.innerHeight - h - 8)),
    });
  }, [menu]);

  if (!menu || !ui.selectedRobot) return null;
  const robot = sim.robot(ui.selectedRobot);
  if (!robot) return null;

  let title: string;
  let status: string[] = [];
  let options: MenuOption[];
  let target: string;
  if (menu.kind === "object") {
    const o = sim.obj(menu.id);
    if (!o) return null;
    title = objLabel(o);
    status = objectStatus(sim, o);
    options = sim.menuFor(robot.id, o.id);
    target = o.id;
  } else {
    const room = sim.grid.room(menu.cell);
    title = room ? room.name : "Floor";
    options = sim.floorMenu(robot.id, menu.cell);
    target = `${menu.cell.x},${menu.cell.y}`;
  }

  const run = (opt: MenuOption, queue: boolean) => {
    if (!opt.enabled) return;
    let res: unknown;
    if (opt.kind === "skill")
      res = sim.command(robot.id, "skill", target, queue ? "queue" : "replace", opt.id);
    else if (opt.id === "vacuumRoom") {
      const room = menu.kind === "floor" ? sim.grid.room(menu.cell) : undefined;
      res = room
        ? sim.command(robot.id, "vacuumRoom", room.id, queue ? "queue" : "replace")
        : "No room here";
    } else res = sim.command(robot.id, opt.id, target, queue ? "queue" : "replace");
    if (typeof res === "string") store.toast(res);
    else store.toast(`${robot.label}: ${opt.label}${queue ? " (queued)" : ""}`);
    store.set({ menu: null });
  };

  const jobs = options.filter((o) => o.kind === "task");
  const acts = options.filter((o) => o.kind === "skill");
  return (
    <div
      ref={ref}
      className="ctx panel"
      style={{
        left: pos?.x ?? menu.sx,
        top: pos?.y ?? menu.sy,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="ctx-head">
        <b>{title}</b>
        <span className="muted small">
          for <span className="dot" style={{ background: robot.spec.color }} /> {robot.label}
        </span>
        {status.length > 0 && <div className="small muted">{status.join(" · ")}</div>}
      </div>
      {jobs.length > 0 && (
        <>
          <div className="ctx-sec">Jobs</div>
          {jobs.map((o) => (
            <Option key={o.id} o={o} run={run} />
          ))}
        </>
      )}
      {acts.length > 0 && (
        <>
          <div className="ctx-sec">Single actions</div>
          {acts.map((o) => (
            <Option key={o.id} o={o} run={run} />
          ))}
        </>
      )}
      {options.length === 0 && <div className="muted small pad">Nothing to do here.</div>}
      <div className="ctx-foot small muted">
        <kbd>Shift</kbd>+click to queue · <kbd>Esc</kbd> to close
      </div>
    </div>
  );
}
