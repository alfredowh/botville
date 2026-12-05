// Touch teleop: touchscreen, touchpad or mouse drags move the G1's hand(s) the way they look on
// screen. Pointer Events, so one code path serves fingers, pens and mice.
//
// Mapping:
// - a drag of d pixels moves the pad by d * metresPerPixel along the camera's screen axes
//   (screen right -> basis.right, screen up -> basis.up), scaled to the drag element's size so a
//   phone and a laptop give the same reach per swipe;
// - the drag is a displacement the hand follows: each read() turns the not-yet-travelled part
//   into a velocity (first-order lag TAU, capped at MAX_SPEED), so the hand trails the finger and
//   stops when it stops;
// - depth (basis.forward, into the screen) cannot come from a 2D drag: a spring-back slider per
//   arm gives a velocity proportional to its deflection;
// - hand closure and the pour tilt come from buttons (TouchControls), not gestures.
import type { ArmCommand, CameraBasis, Command, Input, Vec3 } from "./command";

export type Arm = "left" | "right";

/** pad travel (m) for a drag across the drag element's shorter side: about the G1's reach */
export const DRAG_SPAN = 0.5;
/** time constant (s) of the hand following the finger */
export const FOLLOW_TAU = 0.1;
/** cap on the follow velocity (m/s): twice the keyboard speed */
export const MAX_SPEED = 0.3;
/** most the finger may run ahead of the hand (m); a longer backlog is dropped */
export const MAX_LAG = 0.15;
/** depth velocity (m/s) at full slider deflection: the keyboard speed */
export const DEPTH_SPEED = 0.15;
/** slider deflection below this counts as centred */
export const DEPTH_DEADZONE = 0.08;
/** wrist roll rate (rad/s) of the Pour hold-button: a quarter turn in about 2 s */
export const POUR_RATE = 0.8;
/** longest gap between reads (s) the follow integrates over (a stalled tab must not jump) */
const MAX_DT = 0.1;
/** mark descendants of the drag element where a drag may start (e.g. the 3D canvas) */
export const TOUCH_DRAG_ATTR = "data-touch-drag";

const ZERO: Vec3 = [0, 0, 0];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const clampLen = (a: Vec3, max: number): Vec3 => {
  const n = norm(a);
  return n > max ? scale(a, max / n) : a;
};

/** Metres of pad travel per pixel of drag on an element of this size. */
export function metresPerPixel(width: number, height: number): number {
  return DRAG_SPAN / Math.max(1, Math.min(width, height));
}

/** A pointer delta in pixels (y down, as in clientY) to a pad displacement in the robot frame. */
export function dragToRobot(dx: number, dy: number, basis: CameraBasis, mpp: number): Vec3 {
  return add(scale(basis.right, dx * mpp), scale(basis.up, -dy * mpp));
}

/** One follow step: the velocity that closes part of the pending displacement over dt, and the
 * displacement still to go. Never overshoots; zero for dt <= 0. */
export function followStep(pending: Vec3, dt: number): { vel: Vec3; rest: Vec3 } {
  if (dt <= 0) return { vel: [...ZERO], rest: pending };
  const frac = Math.min(dt / FOLLOW_TAU, 1);
  const vel = clampLen(scale(pending, frac / dt), MAX_SPEED);
  return { vel, rest: add(pending, scale(vel, -dt)) };
}

/** Spring-back slider deflection (-1..1, positive = away from the viewer) to a velocity along
 * the camera's forward axis. */
export function depthVelocity(deflection: number, basis: CameraBasis): Vec3 {
  const d = Math.max(-1, Math.min(1, deflection));
  if (Math.abs(d) < DEPTH_DEADZONE) return [...ZERO];
  return scale(basis.forward, d * DEPTH_SPEED);
}

/** Slider deflection from a pointer's clientY over a vertical track: +1 at the top, -1 at the
 * bottom, 0 in the middle. */
export function sliderDeflection(clientY: number, top: number, height: number): number {
  const half = Math.max(1, height) / 2;
  return Math.max(-1, Math.min(1, (top + half - clientY) / half));
}

/** Which arm a new pointer drives. One arm: the right, if free. Two arms: the half of the
 * element it lands on (x relative to the element's left edge), else the other arm if free. */
export function assignArm(
  x: number,
  width: number,
  arms: 1 | 2,
  held: Record<Arm, boolean>,
): Arm | null {
  if (arms === 1) return held.right ? null : "right";
  const want: Arm = x < width / 2 ? "left" : "right";
  const other: Arm = want === "left" ? "right" : "left";
  if (!held[want]) return want;
  return held[other] ? null : other;
}

interface ArmState {
  /** displacement the finger has made that the hand has not travelled yet (m) */
  pending: Vec3;
  pinch: number;
  depth: number;
}

/** The DOM-free state behind touch(): pointers bound to arms, pending drags, buttons. */
export function touchCore(arms: 1 | 2) {
  const pointers = new Map<number, { arm: Arm; x: number; y: number; mpp: number }>();
  const state: Record<Arm, ArmState> = {
    left: { pending: [...ZERO], pinch: 0, depth: 0 },
    right: { pending: [...ZERO], pinch: 0, depth: 0 },
  };
  let tilt = 0;
  let last: number | null = null;
  const held = (): Record<Arm, boolean> => {
    const h = { left: false, right: false };
    for (const p of pointers.values()) h[p.arm] = true;
    return h;
  };
  const armCommand = (s: ArmState, dt: number, basis: CameraBasis): ArmCommand => {
    const { vel, rest } = followStep(s.pending, dt);
    s.pending = rest;
    return { vel: add(vel, depthVelocity(s.depth, basis)), pinch: s.pinch };
  };
  return {
    /** a pointer lands at (x, y) client px on an element (rect); returns its arm or null */
    down(id: number, x: number, y: number, rect: { left: number; width: number; height: number }) {
      const arm = assignArm(x - rect.left, rect.width, arms, held());
      if (arm) pointers.set(id, { arm, x, y, mpp: metresPerPixel(rect.width, rect.height) });
      return arm;
    },
    move(id: number, x: number, y: number, basis: CameraBasis) {
      const p = pointers.get(id);
      if (!p) return;
      const s = state[p.arm];
      s.pending = clampLen(add(s.pending, dragToRobot(x - p.x, y - p.y, basis, p.mpp)), MAX_LAG);
      p.x = x;
      p.y = y;
    },
    /** the pointer lifts; the hand still finishes the pending part of the drag */
    up(id: number) {
      pointers.delete(id);
    },
    /** the command at time `now` (s); the first read only starts the clock */
    read(now: number, basis: CameraBasis): Command {
      const dt = last === null ? 0 : Math.min(Math.max(now - last, 0), MAX_DT);
      last = now;
      const cmd: Command = { right: armCommand(state.right, dt, basis) };
      if (arms === 2) cmd.left = armCommand(state.left, dt, basis);
      if (tilt !== 0) cmd.tilt = tilt;
      return cmd;
    },
    pinch: (arm: Arm) => state[arm].pinch,
    setPinch(arm: Arm, value: number) {
      state[arm].pinch = Math.max(0, Math.min(1, value));
    },
    setDepth(arm: Arm, deflection: number) {
      state[arm].depth = Math.max(-1, Math.min(1, deflection));
    },
    setTilt(rate: number) {
      tilt = rate;
    },
  };
}

export interface TouchInput extends Input {
  kind: "touch";
  arms: 1 | 2;
  /** the arm's current closure (0 open .. 1 closed), e.g. to highlight the active button */
  pinch(arm: Arm): number;
  /** hand closure for an arm (use PINCH.open / grip / close); holds until set again */
  setPinch(arm: Arm, value: number): void;
  /** spring-back depth slider deflection for an arm, -1..1 (positive = away from the viewer);
   * set 0 on release */
  setDepth(arm: Arm, deflection: number): void;
  /** wrist roll rate (rad/s) while a hold-button is pressed, positive tips forward; 0 = hold */
  setTilt(rate: number): void;
}

/** Drags on `el` move the hand(s). Drags start only on `el` itself or on descendants marked
 * with TOUCH_DRAG_ATTR, so buttons and other controls inside it keep working. `basis` is read
 * on every move and read(), so an orbiting camera keeps the drag screen-aligned. */
export function touch(
  el: HTMLElement,
  opts: { arms: 1 | 2; basis: () => CameraBasis },
): TouchInput {
  const core = touchCore(opts.arms);
  const prevTouchAction = el.style.touchAction;
  el.style.touchAction = "none";
  const starts = (t: EventTarget | null) =>
    t === el || (t instanceof Element && el.contains(t.closest(`[${TOUCH_DRAG_ATTR}]`)));
  const onDown = (e: PointerEvent) => {
    if (!starts(e.target) || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (!core.down(e.pointerId, e.clientX, e.clientY, el.getBoundingClientRect())) return;
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone; its pointerup still unbinds it
    }
  };
  const onMove = (e: PointerEvent) => core.move(e.pointerId, e.clientX, e.clientY, opts.basis());
  const onUp = (e: PointerEvent) => core.up(e.pointerId);
  const events: [string, (e: PointerEvent) => void][] = [
    ["pointerdown", onDown],
    ["pointermove", onMove],
    ["pointerup", onUp],
    ["pointercancel", onUp],
    ["lostpointercapture", onUp],
  ];
  for (const [type, fn] of events) el.addEventListener(type, fn as EventListener);
  return {
    kind: "touch",
    arms: opts.arms,
    status: () =>
      opts.arms === 2
        ? "One finger per hand: left half left hand, right half right hand · Reach sliders for depth"
        : "Drag to move the hand · Reach slider for depth · Open / Grip / Close",
    read: () => core.read(performance.now() / 1000, opts.basis()),
    pinch: core.pinch,
    setPinch: core.setPinch,
    setDepth: core.setDepth,
    setTilt: core.setTilt,
    dispose() {
      for (const [type, fn] of events) el.removeEventListener(type, fn as EventListener);
      el.style.touchAction = prevTouchAction;
    },
  };
}
