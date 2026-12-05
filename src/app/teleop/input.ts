// Keyboard and gamepad operator inputs, mapped to the shared command (./command.ts): the right
// hand's velocity (robot frame: x forward, y left, z up) and the wanted hand closure; on the
// keyboard also the left hand (two-handed tasks) and the pour tilt.
import type { Input } from "./command";

const SPEED = 0.15; // m/s
const FINE = 0.05;
const TILT = 0.8; // rad/s

/** W/S forward and back, A/D left and right, R/F up and down, hold Space to close the hand,
 * Shift for fine moves; the left hand (two-handed tasks) with I/K, J/L, U/O; Q/E tip the held
 * item back / forward (pouring). */
export const KEYS_HINT =
  "W/S A/D R/F move · hold Space to close · Shift fine · left hand I/K J/L U/O · Q/E tip";

export function keyboard(): Input {
  const down = new Set<string>();
  const kd = (e: KeyboardEvent) => {
    if (e.code === "Space") e.preventDefault();
    down.add(e.code);
  };
  const ku = (e: KeyboardEvent) => down.delete(e.code);
  const blur = () => down.clear();
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  window.addEventListener("blur", blur);
  const axis = (pos: string, neg: string) => (down.has(pos) ? 1 : 0) - (down.has(neg) ? 1 : 0);
  return {
    kind: "keyboard",
    status: () => KEYS_HINT,
    read() {
      const s = down.has("ShiftLeft") || down.has("ShiftRight") ? FINE : SPEED;
      const tilt = axis("KeyE", "KeyQ") * TILT;
      return {
        right: {
          vel: [axis("KeyW", "KeyS") * s, axis("KeyA", "KeyD") * s, axis("KeyR", "KeyF") * s],
          pinch: down.has("Space") ? 1 : 0,
        },
        left: {
          vel: [axis("KeyI", "KeyK") * s, axis("KeyJ", "KeyL") * s, axis("KeyU", "KeyO") * s],
          pinch: 1,
        },
        ...(tilt ? { tilt } : {}),
      };
    },
    dispose() {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
    },
  };
}

/** Standard gamepad: left stick moves in the horizontal plane, right stick up and down, right
 * trigger closes the hand (analog). */
export function gamepad(): Input {
  const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
  const pad = () => [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected) ?? null;
  return {
    kind: "gamepad",
    status: () => {
      const g = pad();
      return g
        ? `${g.id.slice(0, 40)} · left stick move · right stick up/down · right trigger close`
        : "No gamepad found: connect one and press a button";
    },
    read() {
      const g = pad();
      if (!g) return { right: { pinch: 0 } };
      const ax = g.axes;
      return {
        right: {
          vel: [-dead(ax[1] ?? 0) * SPEED, -dead(ax[0] ?? 0) * SPEED, -dead(ax[3] ?? 0) * SPEED],
          pinch: g.buttons[7]?.value ?? 0,
        },
      };
    },
    dispose() {},
  };
}
