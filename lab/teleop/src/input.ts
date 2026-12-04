// Operator inputs, all mapped to the same command: hand velocity (robot frame: x forward, y left,
// z up) or an absolute target, plus the wanted hand closure.
import type { Command } from "./sim";

export type InputKind = "keyboard" | "gamepad" | "hand";

export interface Input {
  kind: InputKind;
  /** a short status for the HUD ("no gamepad found", "hand lost") */
  status(): string;
  read(): Command;
  dispose(): void;
}

const SPEED = 0.15; // m/s
const FINE = 0.05;

/** W/S forward and back, A/D left and right, R/F up and down, hold Space to close the hand,
 * Shift for fine moves. */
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
    status: () => "W/S A/D R/F move · hold Space to close · Shift fine",
    read() {
      const s = down.has("ShiftLeft") || down.has("ShiftRight") ? FINE : SPEED;
      return {
        vel: [axis("KeyW", "KeyS") * s, axis("KeyA", "KeyD") * s, axis("KeyR", "KeyF") * s],
        pinch: down.has("Space") ? 1 : 0,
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
      if (!g) return { pinch: 0 };
      const ax = g.axes;
      return {
        vel: [
          -dead(ax[1] ?? 0) * SPEED,
          -dead(ax[0] ?? 0) * SPEED,
          -dead(ax[3] ?? 0) * SPEED,
        ],
        pinch: g.buttons[7]?.value ?? 0,
      };
    },
    dispose() {},
  };
}
