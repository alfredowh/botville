// Drive a G1 yourself (src/app/drive.ts): the panel to pick the input and start or stop, its
// controls behind an ⓘ; while you drive with the panel closed, one line to stop or open it again;
// and the touch joysticks.
import { useRef, useState } from "react";
import { DRIVE_KEYS, type DriveInput, drive, useDrive } from "../drive";
import { useStore } from "../store";
import { InfoButton } from "./BottomBar";

const INPUTS: { kind: DriveInput; label: string }[] = [
  { kind: "keyboard", label: "Keys" },
  { kind: "gamepad", label: "Gamepad" },
  { kind: "touch", label: "Touch" },
];

export function DrivePanel() {
  const d = useDrive();
  const { sim, ui } = useStore();
  const [info, setInfo] = useState(false);
  const r = sim.robot(d.robotId ?? ui.selectedRobot ?? "");
  if (!r || ui.mode !== "live") return null;
  const driving = d.robotId === r.id;
  if (!d.panel) {
    if (!driving) return null;
    return (
      <div className="live-pill live-head panel drive-pill">
        <span className="live-dot drive" />
        <b>You drive {r.label}</b>
        <button type="button" className="btn small" onClick={() => drive.stop()}>
          Stop
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Show the drive settings"
          onClick={() => drive.setPanel(true)}
        >
          ▾
        </button>
      </div>
    );
  }
  return (
    <div className="live-panel panel drive-panel">
      <div className="live-head">
        <span className={`live-dot ${driving ? "drive" : "idle"}`} />
        <b>Drive {r.label}</b>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close the drive settings"
          onClick={() => drive.setPanel(false)}
        >
          ▴
        </button>
      </div>
      <div className="row">
        <fieldset className="modes" aria-label="Drive with">
          {INPUTS.map((i) => (
            <button
              key={i.kind}
              type="button"
              className={d.input === i.kind ? "on" : ""}
              onClick={() => drive.setInput(i.kind)}
            >
              {i.label}
            </button>
          ))}
        </fieldset>
        <InfoButton
          label={info ? "Hide the controls" : "The controls"}
          onClick={() => setInfo(!info)}
        />
      </div>
      {info && (
        <div className="setting-pop small" role="note">
          {DRIVE_KEYS[d.input]}. {r.label} walks one floor tile at a time, around furniture and
          people; it takes no jobs while you drive. The arms are a gesture, not physics.
        </div>
      )}
      <div className="row">
        {driving ? (
          <button type="button" className="btn small" onClick={() => drive.stop()}>
            Stop driving
          </button>
        ) : (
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
        )}
      </div>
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

/** While you drive with touch: a joystick to walk (left), one for the arms (right), Grip. */
export function DriveSticks() {
  const d = useDrive();
  const { ui } = useStore();
  if (!d.robotId || d.input !== "touch" || ui.mode !== "live") return null;
  return (
    <div className={`drive-sticks${ui.barCollapsed ? " low" : ""}`}>
      <Stick
        label="Walk"
        onMove={(x, y) => {
          drive.touchMove = { x, y };
        }}
      />
      <div className="drive-right">
        <button
          type="button"
          className="btn grip-btn"
          onPointerDown={() => {
            drive.touchGrip = true;
          }}
          onPointerUp={() => {
            drive.touchGrip = false;
          }}
          onPointerLeave={() => {
            drive.touchGrip = false;
          }}
        >
          Grip
        </button>
        <Stick
          label="Arms"
          onMove={(x, y) => {
            drive.touchArm = { x, y };
          }}
        />
      </div>
    </div>
  );
}
