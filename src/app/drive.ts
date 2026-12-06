// Driving a G1 yourself, any time, also when it has nothing to do. Two modes:
// - walk: walk it around the home (one floor tile at a time, Simulation.setDrive) and hold its
//   arms up or out as a gesture; pushing "up" walks away from the camera.
// - hands: it stands still and you steer one hand to a point in front of it (the hand's centre,
//   in 3D: forward and back, left and right, up and down); inverse kinematics on the model
//   (scene/armIk.ts) bends the arm to get there. Pick the left or the right hand.
// Both hands grip on their own (GL, GR). Keyboard, gamepad or on-screen joysticks (touch).
// All of this is a pose drawn on the model (G1Mesh), not physics.
import { useSyncExternalStore } from "react";
import type { Camera } from "three";
import { Vector3 } from "three";
import { store } from "./store";

export type DriveInput = "keyboard" | "gamepad" | "touch";
export type DriveMode = "walk" | "hands";
export type Side = "left" | "right";

/** Walk mode's arm gesture: lift 0 (down) to 1 (up), reach 0 (in) to 1 (out). */
export interface Arm {
  lift: number;
  reach: number;
}

export const DRIVE_KEYS: Record<DriveMode, Record<DriveInput, string>> = {
  walk: {
    keyboard:
      "W A S D or the arrows walk · R / F raise and lower the arms · Q / E reach in and out · hold Z / C to grip left / right",
    gamepad:
      "left stick walks · right stick up and down raises the arms, left and right reaches · left / right trigger grips",
    touch:
      "left joystick walks · right joystick raises the arms (up, down) and reaches (left, right) · GL / GR grip",
  },
  hands: {
    keyboard:
      "W / S move the hand forward and back, A / D left and right, R / F up and down · X switches hands · hold Z / C to grip left / right",
    gamepad:
      "left stick moves the hand forward, back, left, right · right stick up and down · LB / RB pick the hand · left / right trigger grips",
    touch:
      "left joystick moves the hand forward, back, left, right · right joystick up and down · L / R pick the hand · GL / GR grip",
  },
};

const ARM_SPEED = 1.2; // per second, walk mode's gesture
/** how fast the hand moves in hands mode, m/s at full push */
export const HAND_SPEED = 0.25;

class Drive {
  /** the robot being driven, or null */
  robotId: string | null = null;
  input: DriveInput = "keyboard";
  mode: DriveMode = "walk";
  /** the hand you steer in hands mode */
  hand: Side = "right";
  /** the panel with the drive settings is open */
  panel = false;
  /** walk mode's arm gesture (smoothed) */
  arm: Arm = { lift: 0, reach: 0 };
  /** how far each hand is closed, 0 open to 1 (smoothed) */
  grip: Record<Side, number> = { left: 0, right: 0 };
  /** hands mode: where each hand should be, in the torso's frame (m; x forward, y left, z up);
   * null until the model sets it from where the hand is */
  tcp: Record<Side, Vector3 | null> = { left: null, right: null };
  private want: Arm = { lift: 0, reach: 0 };
  /** the touch joysticks (-1..1, y up) and grip buttons */
  touchMove = { x: 0, y: 0 };
  touchArm = { x: 0, y: 0 };
  touchGrip: Record<Side, boolean> = { left: false, right: false };
  private keys = new Set<string>();
  private pads = new Set<number>();
  private listeners = new Set<() => void>();
  private version = 0;
  private last = 0;

  constructor() {
    if (typeof window === "undefined") return;
    window.addEventListener("keydown", (e) => {
      if (!this.robotId || this.input !== "keyboard") return;
      if (e.code === "KeyX" && !e.repeat && this.mode === "hands")
        this.setHand(this.hand === "right" ? "left" : "right");
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;
  private notify(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  /** Keys the drive uses while it drives with the keyboard (the app's own shortcuts skip them). */
  usesKey(code: string): boolean {
    return (
      this.robotId !== null &&
      this.input === "keyboard" &&
      /^(Key[WASDRFQEZCX]|Arrow|Space)/.test(code)
    );
  }

  setPanel(open: boolean): void {
    this.panel = open;
    this.notify();
  }

  private clearInputs(): void {
    this.keys.clear();
    this.touchMove = { x: 0, y: 0 };
    this.touchArm = { x: 0, y: 0 };
    this.touchGrip = { left: false, right: false };
  }

  setInput(input: DriveInput): void {
    this.input = input;
    this.clearInputs();
    if (this.robotId && input === "touch" && window.innerWidth <= 760)
      store.set({ barCollapsed: true });
    this.notify();
  }

  setMode(mode: DriveMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    // hands mode starts from where the hands are now
    this.tcp = { left: null, right: null };
    this.want = { lift: 0, reach: 0 };
    this.clearInputs();
    this.notify();
  }

  setHand(side: Side): void {
    this.hand = side;
    this.notify();
  }

  start(robotId: string): void {
    if (!store.sim.startDrive(robotId)) {
      store.toast("It can't be driven right now");
      return;
    }
    this.robotId = robotId;
    this.arm = { lift: 0, reach: 0 };
    this.want = { lift: 0, reach: 0 };
    this.grip = { left: 0, right: 0 };
    this.tcp = { left: null, right: null };
    store.set({ selectedRobot: robotId, camera: "follow", menu: null });
    store.focusRobot(robotId);
    if (this.input === "touch" && window.innerWidth <= 760) store.set({ barCollapsed: true });
    this.notify();
  }

  stop(): void {
    if (this.robotId) store.sim.stopDrive(this.robotId);
    this.robotId = null;
    this.clearInputs();
    this.notify();
  }

  /** Every frame: read the input, walk the robot or move the hand, open and close the grips. */
  frame(camera: Camera | null): void {
    const id = this.robotId;
    const now = performance.now() / 1000;
    const dt = this.last ? Math.min(0.1, now - this.last) : 0;
    this.last = now;
    if (!id) return;
    const r = store.sim.robot(id);
    if (!r?.drive) {
      // the robot went (removed, a new home): stop
      this.robotId = null;
      this.notify();
      return;
    }
    // two sticks (left: x, y; right: x, y) and two grips, whatever the device
    let lx = 0;
    let ly = 0;
    let rx = 0;
    let ry = 0;
    const grip: Record<Side, boolean> = { left: false, right: false };
    if (this.input === "keyboard") {
      const k = (c: string) => this.keys.has(c);
      lx = (k("KeyD") || k("ArrowRight") ? 1 : 0) - (k("KeyA") || k("ArrowLeft") ? 1 : 0);
      ly = (k("KeyW") || k("ArrowUp") ? 1 : 0) - (k("KeyS") || k("ArrowDown") ? 1 : 0);
      ry = (k("KeyR") ? 1 : 0) - (k("KeyF") ? 1 : 0);
      rx = (k("KeyE") ? 1 : 0) - (k("KeyQ") ? 1 : 0);
      grip.left = k("KeyZ");
      grip.right = k("KeyC");
      if (k("Space")) {
        if (this.mode === "hands") grip[this.hand] = true;
        else grip.left = grip.right = true;
      }
    } else if (this.input === "gamepad") {
      const g = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
      if (g) {
        const dead = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
        lx = dead(g.axes[0] ?? 0);
        ly = -dead(g.axes[1] ?? 0);
        rx = dead(g.axes[2] ?? 0);
        ry = -dead(g.axes[3] ?? 0);
        grip.left = (g.buttons[6]?.value ?? 0) > 0.4;
        grip.right = (g.buttons[7]?.value ?? 0) > 0.4;
        // LB / RB pick the hand (on press)
        for (const [b, side] of [
          [4, "left"],
          [5, "right"],
        ] as const) {
          const down = !!g.buttons[b]?.pressed;
          if (down && !this.pads.has(b) && this.mode === "hands") this.setHand(side);
          if (down) this.pads.add(b);
          else this.pads.delete(b);
        }
      }
    } else {
      lx = this.touchMove.x;
      ly = this.touchMove.y;
      rx = this.touchArm.x;
      ry = this.touchArm.y;
      grip.left = this.touchGrip.left;
      grip.right = this.touchGrip.right;
    }

    if (this.mode === "walk") {
      // the push in the view (right, up) on the floor: the camera's right and forward, flattened
      let gx = lx;
      let gy = -ly;
      if (camera) {
        const e = camera.matrixWorld.elements;
        const right = new Vector3(e[0], 0, e[2]).normalize();
        const fwd = new Vector3(-(e[8] ?? 0), 0, -(e[10] ?? 0)).normalize();
        const w = right.multiplyScalar(lx).add(fwd.multiplyScalar(ly));
        gx = w.x;
        gy = w.z;
      }
      store.sim.setDrive(id, gx, gy);
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      this.want.lift = clamp(this.want.lift + ry * ARM_SPEED * dt);
      this.want.reach = clamp(this.want.reach + rx * ARM_SPEED * dt);
    } else {
      // it stands; the stick moves the hand in its own frame: up = forward, right = its right
      store.sim.setDrive(id, 0, 0);
      const t = this.tcp[this.hand];
      if (t) t.add(new Vector3(ly, -lx, ry).multiplyScalar(HAND_SPEED * dt));
    }
    const k = Math.min(1, dt * 10);
    this.arm.lift += (this.want.lift - this.arm.lift) * k;
    this.arm.reach += (this.want.reach - this.arm.reach) * k;
    for (const s of ["left", "right"] as const)
      this.grip[s] += ((grip[s] ? 1 : 0) - this.grip[s]) * k;
  }
}

export const drive = new Drive();

export function useDrive(): Drive {
  useSyncExternalStore(drive.subscribe, drive.getVersion);
  return drive;
}
