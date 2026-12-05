// On-screen buttons for touch teleop: per hand Open / Grip / Close and a spring-back Reach slider
// (depth velocity), plus a Pour hold-button. Drags on the scene itself are handled by touch().
import { type PointerEvent, useEffect, useState } from "react";
import { PINCH } from "./command";
import { type Arm, POUR_RATE, sliderDeflection, type TouchInput } from "./touch";

const CLOSURES = [
  { label: "Open", value: PINCH.open },
  { label: "Grip", value: PINCH.grip },
  { label: "Close", value: PINCH.close },
] as const;

/** Vertical slider that springs back to the centre on release: deflection -1..1, up = away. */
function ReachSlider({ arm, input }: { arm: Arm; input: TouchInput }) {
  const [d, setD] = useState(0);
  const set = (v: number) => {
    setD(v);
    input.setDepth(arm, v);
  };
  const track = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    set(sliderDeflection(e.clientY, r.top, r.height));
  };
  return (
    <div
      className="touch-reach"
      role="slider"
      tabIndex={0}
      aria-label={`${arm} hand reach: up away from you, down towards you`}
      aria-orientation="vertical"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Math.round(d * 100) / 100}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) track(e);
      }}
      onPointerUp={() => set(0)}
      onPointerCancel={() => set(0)}
      onLostPointerCapture={() => set(0)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") set(1);
        else if (e.key === "ArrowDown") set(-1);
      }}
      onKeyUp={() => set(0)}
      onBlur={() => set(0)}
    >
      <span className="touch-reach-end">away</span>
      <span className="touch-reach-knob" style={{ top: `${50 - d * 40}%` }} />
      <span className="touch-reach-end">near</span>
    </div>
  );
}

function HandColumn({ arm, input, pour }: { arm: Arm; input: TouchInput; pour: boolean }) {
  const [pinch, setPinch] = useState(input.pinch(arm));
  return (
    <div className={`touch-arm panel ${arm}`}>
      <div className="touch-arm-title">{arm === "left" ? "Left hand" : "Right hand"}</div>
      <div className="touch-arm-body">
        <div className="touch-closures">
          {CLOSURES.map((c) => (
            <button
              key={c.label}
              type="button"
              className={`btn touch-btn${pinch === c.value ? " on" : ""}`}
              aria-pressed={pinch === c.value}
              onClick={() => {
                input.setPinch(arm, c.value);
                setPinch(c.value);
              }}
            >
              {c.label}
            </button>
          ))}
          {pour && <PourButton input={input} />}
        </div>
        <ReachSlider arm={arm} input={input} />
      </div>
    </div>
  );
}

/** Tilts the held item forward while pressed. */
function PourButton({ input }: { input: TouchInput }) {
  const [on, setOn] = useState(false);
  const hold = (v: boolean) => {
    setOn(v);
    input.setTilt(v ? POUR_RATE : 0);
  };
  return (
    <button
      type="button"
      className={`btn touch-btn touch-pour${on ? " on" : ""}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        hold(true);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onLostPointerCapture={() => hold(false)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") hold(true);
      }}
      onKeyUp={() => hold(false)}
      onBlur={() => hold(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      Pour (hold)
    </button>
  );
}

/** Overlay for touch teleop. Render it inside the positioned element that holds the scene; it
 * covers it with pointer-events off except on its own controls. The Pour button sits with the
 * right hand. */
export function TouchControls({
  input,
  arms,
  pour = false,
}: {
  input: TouchInput;
  arms: 1 | 2;
  pour?: boolean;
}) {
  // a control unmounted mid-press must not leave the hand reaching or tilting
  useEffect(
    () => () => {
      input.setTilt(0);
      input.setDepth("left", 0);
      input.setDepth("right", 0);
    },
    [input],
  );
  return (
    <div className="touch-controls">
      {arms === 2 && <HandColumn arm="left" input={input} pour={false} />}
      <HandColumn arm="right" input={input} pour={pour} />
    </div>
  );
}
