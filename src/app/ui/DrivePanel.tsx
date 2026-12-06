// Drive a G1 yourself (src/app/drive.ts): the panel to pick the input and start or stop, its
// controls behind an ⓘ; while you drive with the panel closed, one line to stop or open it again;
// and the touch joysticks.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { DRIVE_KEYS, type DriveInput, type DriveMode, drive, type Side, useDrive } from "../drive";
import { useStore } from "../store";
import { InfoButton } from "./BottomBar";
import { IconGamepad, IconHand, IconKeyboard, IconTouch, IconWalk } from "./icons";
import { SideHead, SidePill } from "./SidePill";

const INPUTS: { kind: DriveInput; label: string; icon: ReactNode }[] = [
  { kind: "keyboard", label: "Keys", icon: <IconKeyboard /> },
  { kind: "gamepad", label: "Gamepad", icon: <IconGamepad size={18} /> },
  { kind: "touch", label: "Touch", icon: <IconTouch /> },
];

const MODES: { kind: DriveMode; label: string; title: string; icon: ReactNode }[] = [
  {
    kind: "walk",
    label: "Walk",
    title: "Walk: walk it around and hold its arms up or out",
    icon: <IconWalk />,
  },
  {
    kind: "hands",
    label: "Hands",
    title: "Hands: it stands; steer one hand in 3D",
    icon: <IconHand />,
  },
];

function ModeSwitch({ small }: { small?: boolean }) {
  const d = useDrive();
  return (
    <fieldset className={`modes${small ? " drive-modes" : ""}`} aria-label="Drive mode">
      {MODES.map((m) => (
        <button
          key={m.kind}
          type="button"
          title={m.title}
          aria-label={m.label}
          aria-pressed={d.mode === m.kind}
          className={d.mode === m.kind ? "on" : ""}
          onClick={() => drive.setMode(m.kind)}
        >
          {m.icon}
        </button>
      ))}
    </fieldset>
  );
}

export function DrivePanel() {
  const d = useDrive();
  const { sim, ui } = useStore();
  const [info, setInfo] = useState(false);
  const r = sim.robot(d.robotId ?? ui.selectedRobot ?? "");
  if (!r || ui.mode !== "live") return null;
  const driving = d.robotId === r.id;
  const head = {
    dot: driving ? "drive" : "idle",
    title: driving ? r.label : `Drive ${r.label}`,
    what: "the drive settings",
    onToggle: () => drive.setPanel(!d.panel),
  };
  const stop = driving && (
    <button
      type="button"
      className="icon-btn"
      aria-label={`Stop driving ${r.label}`}
      title="Stop driving"
      onClick={() => drive.stop()}
    >
      ■
    </button>
  );
  if (!d.panel) {
    if (!driving) return null;
    // while you drive: a small pill at the side, out of the way
    return (
      <SidePill {...head}>
        <ModeSwitch small />
        {stop}
      </SidePill>
    );
  }
  return (
    <div className="live-panel panel drive-panel">
      <SideHead {...head}>
        <InfoButton
          label={info ? "Hide the controls" : "The controls"}
          onClick={() => setInfo(!info)}
        />
        {stop}
      </SideHead>
      {/* one row (wrapping on narrow screens): the mode and the input */}
      <div className="row drive-row">
        <ModeSwitch small />
        <fieldset className="modes drive-modes" aria-label="Drive with">
          {INPUTS.map((i) => (
            <button
              key={i.kind}
              type="button"
              title={i.label}
              aria-label={i.label}
              aria-pressed={d.input === i.kind}
              className={d.input === i.kind ? "on" : ""}
              onClick={() => drive.setInput(i.kind)}
            >
              {i.icon}
            </button>
          ))}
        </fieldset>
      </div>
      {info && (
        <div className="setting-pop small" role="note">
          {DRIVE_KEYS[d.mode][d.input]}.{" "}
          {d.mode === "walk"
            ? `${r.label} walks one floor tile at a time, around furniture and people.`
            : `${r.label} stands; the hand moves in its own frame (forward is where it faces) and turns at the wrist, and the arm bends to keep the hand's centre on the point.`}{" "}
          It takes no jobs while you drive. A pose on the model, not physics.
        </div>
      )}
      {/* while driving, the stop button is in the first line */}
      {!driving && (
        <div className="row">
          <button
            type="button"
            className="btn small primary"
            disabled={r.flat || !!r.attempt?.live}
            onClick={() => {
              drive.start(r.id);
              drive.setPanel(false);
            }}
          >
            Drive {r.label}
          </button>
        </div>
      )}
    </div>
  );
}

/** A joystick: drag the knob; it reports -1..1 on both axes (y up) and springs back. */
function Stick({ label, onMove }: { label: string; onMove: (x: number, y: number) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const b = base.current?.getBoundingClientRect();
    if (!b) return;
    const R = b.width / 2;
    let x = e.clientX - (b.left + R);
    let y = e.clientY - (b.top + R);
    const len = Math.hypot(x, y);
    if (len > R) {
      x = (x / len) * R;
      y = (y / len) * R;
    }
    if (knob.current) knob.current.style.transform = `translate(${x}px, ${y}px)`;
    onMove(x / R, -y / R);
  };
  const end = () => {
    if (knob.current) knob.current.style.transform = "";
    onMove(0, 0);
  };
  return (
    <div
      ref={base}
      className="stick"
      role="slider"
      aria-label={label}
      aria-valuenow={0}
      tabIndex={-1}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // no capture for this pointer: the drag still works while it stays on the stick
        }
        move(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons || e.pointerType === "touch") move(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div ref={knob} className="stick-knob" />
      <span className="stick-label">{label}</span>
    </div>
  );
}

/** Hold to grip with one hand. */
function GripButton({ side }: { side: Side }) {
  const d = useDrive();
  const set = (on: boolean) => {
    drive.touchGrip = { ...drive.touchGrip, [side]: on };
  };
  return (
    <button
      type="button"
      className={`btn grip-btn${d.grip[side] > 0.5 ? " on" : ""}`}
      aria-label={`Grip with the ${side} hand (hold)`}
      onPointerDown={() => set(true)}
      onPointerUp={() => set(false)}
      onPointerLeave={() => set(false)}
      onPointerCancel={() => set(false)}
    >
      {side === "left" ? "GL" : "GR"}
    </button>
  );
}

/** While you drive with touch: two joysticks (walk mode: walk, arms; hands mode: the hand on the
 * floor plane, the hand up and down), a grip for each hand, and in hands mode which hand. */
export function DriveSticks() {
  const d = useDrive();
  const { ui } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const shown = !!d.robotId && d.input === "touch" && ui.mode === "live";
  // how high the joysticks reach from the bottom: the panels at the side stop above them
  useEffect(() => {
    const root = document.documentElement.style;
    const el = box.current;
    if (!shown || !el) {
      root.setProperty("--sticks-h", "0px");
      return;
    }
    const set = () => {
      // hidden (short screens with the settings open): no room taken
      const hidden = el.getClientRects().length === 0;
      const top = el.getBoundingClientRect().top;
      const h = hidden ? 0 : Math.max(0, window.innerHeight - top);
      root.setProperty("--sticks-h", `${Math.ceil(h)}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener("resize", set);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", set);
      root.setProperty("--sticks-h", "0px");
    };
  }, [shown]);
  if (!shown) return null;
  const hands = d.mode === "hands";
  return (
    <div
      ref={box}
      className={`drive-sticks${ui.barCollapsed ? " low" : ""}${d.panel ? " settings-open" : ""}`}
    >
      <div className="drive-side">
        {hands && (
          <div className="drive-grips">
            <fieldset className="modes drive-hand" aria-label="Which hand">
              {(["left", "right"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={d.hand === s ? "on" : ""}
                  onClick={() => drive.setHand(s)}
                >
                  {s === "left" ? "L" : "R"}
                </button>
              ))}
            </fieldset>
            <button
              type="button"
              className={`btn grip-btn${d.turn ? " on" : ""}`}
              aria-pressed={d.turn}
              title="The left joystick turns the hand (tilt, turn) instead of moving it"
              onClick={() => drive.setTurn(!d.turn)}
            >
              Turn
            </button>
          </div>
        )}
        <Stick
          label={hands ? (d.turn ? "Tilt / turn" : "Hand") : "Walk"}
          onMove={(x, y) => {
            drive.touchMove = { x, y };
          }}
        />
      </div>
      <div className="drive-side">
        <div className="drive-grips">
          <GripButton side="left" />
          <GripButton side="right" />
        </div>
        <Stick
          label={hands ? "Up / down · twist" : "Arms"}
          onMove={(x, y) => {
            drive.touchArm = { x, y };
          }}
        />
      </div>
    </div>
  );
}
