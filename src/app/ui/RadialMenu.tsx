import { useState } from "react";
import type { MenuOption } from "../../core/sim";
import { store, useStore } from "../store";
import { InfoButton } from "./BottomBar";
import { objectStatus, objLabel } from "./describe";

const GAP = 100; // centre to the inner edge of an option
const ROW = 44; // vertical distance between options
const NARROW = 560; // below this width, options stack under the centre

/** Where option i of n goes: alternating right and left of the centre on a gentle arc, or
 * stacked under the centre on narrow screens. `side` sets which edge the label grows from. */
function place(i: number, n: number, narrow: boolean) {
  if (narrow) return { x: 0, y: 70 + i * ROW, side: "mid" as const };
  const right = i % 2 === 0;
  const m = right ? Math.ceil(n / 2) : Math.floor(n / 2);
  const j = Math.floor(i / 2);
  const k = j - (m - 1) / 2;
  return {
    x: (right ? 1 : -1) * (GAP + 10 * Math.abs(k)),
    y: k * ROW,
    side: right ? ("right" as const) : ("left" as const),
  };
}

/** The action ring: what the selected robot can do with the clicked thing, around the click.
 * Greyed options say why not. Click = do now (interrupts), Shift+click = add to the queue. */
export function RadialMenu() {
  const { sim, ui } = useStore();
  const [hint, setHint] = useState<{ text: string; bad: boolean } | null>(null);
  const menu = ui.menu;
  if (!menu || !ui.selectedRobot) return null;
  const robot = sim.robot(ui.selectedRobot);
  if (!robot) return null;

  let title: string;
  let status: string[] = [];
  let options: MenuOption[];
  let target: string;
  let objectId: string | null = null;
  if (menu.kind === "object") {
    const o = sim.obj(menu.id);
    if (!o) return null;
    title = objLabel(o);
    status = objectStatus(sim, o);
    options = sim.menuFor(robot.id, o.id);
    target = o.id;
    objectId = o.id;
  } else {
    const room = sim.grid.room(menu.cell);
    title = room ? room.name : "Floor";
    options = sim.floorMenu(robot.id, menu.cell);
    target = `${menu.cell.x},${menu.cell.y}`;
  }
  const close = () => {
    setHint(null);
    store.set({ menu: null });
  };

  const run = (opt: MenuOption, queue: boolean) => {
    if (!opt.enabled) {
      setHint({ text: opt.reason ?? "Not possible", bad: true });
      return;
    }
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
    close();
  };

  const n = options.length;
  const narrow = window.innerWidth < NARROW;
  const halfW = narrow ? window.innerWidth / 2 : 330;
  const cx = Math.max(halfW, Math.min(menu.sx, window.innerWidth - halfW));
  const below = narrow ? 70 + n * ROW : (Math.ceil(n / 2) * ROW) / 2 + 40;
  // keep the options above the bottom bar (taller on narrow screens)
  const bar = narrow ? 300 : 140;
  const cy = Math.max(110, Math.min(menu.sy, window.innerHeight - below - bar));
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside the ring closes it; Esc also works
    <div className="radial-bg" onClick={close} onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="radial" style={{ left: cx, top: cy }}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the centre shows information only */}
        <div
          className="radial-center panel"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={() => {}}
        >
          <div className="row">
            <b>{title}</b>
            {objectId && (
              <InfoButton
                label={`About ${title}`}
                onClick={() => store.set({ info: { kind: "object", id: objectId }, menu: null })}
              />
            )}
          </div>
          <div className="small muted">
            <span className="dot" style={{ background: robot.spec.color }} /> {robot.label}
          </div>
          {status.length > 0 && <div className="small muted">{status.join(" · ")}</div>}
          {hint && <div className={`hint-line small ${hint.bad ? "bad" : ""}`}>{hint.text}</div>}
          {n === 0 && <div className="small muted">Nothing to do here</div>}
        </div>
        {options.map((o, i) => {
          const pos = place(i, n, narrow);
          return (
            <button
              type="button"
              key={`${o.kind}-${o.id}`}
              className={`radial-opt ${o.kind} ${o.enabled ? "" : "off"} ${pos.side}`}
              style={{ left: pos.x, top: pos.y, animationDelay: `${i * 25}ms` }}
              onClick={(e) => {
                e.stopPropagation();
                run(o, e.shiftKey);
              }}
              onMouseEnter={() =>
                setHint(
                  o.enabled
                    ? { text: "Click: do it now · Shift+click: add to queue", bad: false }
                    : { text: o.reason ?? "Not possible", bad: true },
                )
              }
              onMouseLeave={() => setHint(null)}
              aria-disabled={!o.enabled}
              title={o.enabled ? undefined : o.reason}
            >
              {!o.enabled && <span className="no">!</span>}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
