// Driving a G1 yourself, any time, also when it has nothing to do: walk it around the home and move
// its arms. Keyboard, gamepad or two on-screen joysticks (touch). Pushing "up" walks away from the
// camera, so it steers the way the view looks. The simulation walks it a cell at a time
// (Simulation.setDrive); the arms are a gesture drawn on the model (G1Mesh), not physics.
import { useSyncExternalStore } from "react";
import type { Camera } from "three";
import { Vector3 } from "three";
import { store } from "./store";

export type DriveInput = "keyboard" | "gamepad" | "touch";

/** How the arms are held: lift 0 (down) to 1 (up), reach 0 (in) to 1 (out), grip 0 open to 1. */
export interface Arm {
  lift: number;
  reach: number;
  grip: number;
}

export const DRIVE_KEYS: Record<DriveInput, string> = {
  keyboard:
    "W A S D or the arrows walk · R / F raise and lower the arms · Q / E reach in and out · hold Space to grip",
  gamepad:
    "left stick walks · right stick up and down raises the arms, left and right reaches · right trigger grips",
  touch:
    "left joystick walks · right joystick raises the arms (up, down) and reaches (left, right) · Grip button",
};

const ARM_SPEED = 1.2; // per second, keys and buttons

class Drive {
  /** the robot being driven, or null */
  robotId: string | null = null;
  input: DriveInput = "keyboard";
  /** the panel with the drive settings is open */
  panel = false;
  /** where the arms are (smoothed) and where the inputs want them */
  arm: Arm = { lift: 0, reach: 0, grip: 0 };
  private want: Arm = { lift: 0, reach: 0, grip: 0 };
  /** the touch joysticks: walk and arm, -1..1 (y up) */
  touchMove = { x: 0, y: 0 };
  touchArm = { x: 0, y: 0 };
  touchGrip = false;
  private keys = new Set<string>();
  private listeners = new Set<() => void>();
  private version = 0;
  private last = 0;

  constructor() {
    if (typeof window === "undefined") return;
    window.addEventListener("keydown", (e) => {
      if (this.robotId && this.input === "keyboard") this.keys.add(e.code);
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
      /^(Key[WASDRFQE]|Arrow|Space)/.test(code)
    );
  }

  setPanel(open: boolean): void {
    this.panel = open;
    this.notify();
  }

  setInput(input: DriveInput): void {
    this.input = input;
    this.keys.clear();
    this.touchMove = { x: 0, y: 0 };
    this.touchArm = { x: 0, y: 0 };
    this.touchGrip = false;
    if (this.robotId && input === "touch" && window.innerWidth <= 760)
      store.set({ barCollapsed: true });
    this.notify();
  }

  start(robotId: string): void {
    if (!store.sim.startDrive(robotId)) {
      store.toast("It can't be driven right now");
      return;
    }
    this.robotId = robotId;
    this.arm = { lift: 0, reach: 0, grip: 0 };
    this.want = { lift: 0, reach: 0, grip: 0 };
    store.set({ selectedRobot: robotId, camera: "follow", menu: null });
    store.focusRobot(robotId);
    if (this.input === "touch" && window.innerWidth <= 760) store.set({ barCollapsed: true });
    this.notify();
  }

  stop(): void {
    if (this.robotId) store.sim.stopDrive(this.robotId);
    this.robotId = null;
    this.keys.clear();
    this.notify();
  }

  /** Every frame: read the input, walk the robot, move the arms. */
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
    let mx = 0;
    let my = 0;
    let lift = 0;
    let reach = 0;
    let grip = false;
    if (this.input === "keyboard") {
      const k = (c: string) => this.keys.has(c);
      mx = (k("KeyD") || k("ArrowRight") ? 1 : 0) - (k("KeyA") || k("ArrowLeft") ? 1 : 0);
      my = (k("KeyW") || k("ArrowUp") ? 1 : 0) - (k("KeyS") || k("ArrowDown") ? 1 : 0);
      lift = (k("KeyR") ? 1 : 0) - (k("KeyF") ? 1 : 0);
      reach = (k("KeyE") ? 1 : 0) - (k("KeyQ") ? 1 : 0);
      grip = k("Space");
    } else if (this.input === "gamepad") {
      const g = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
      if (g) {
        const dead = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
        mx = dead(g.axes[0] ?? 0);
        my = -dead(g.axes[1] ?? 0);
        reach = dead(g.axes[2] ?? 0);
        lift = -dead(g.axes[3] ?? 0);
        grip = (g.buttons[7]?.value ?? 0) > 0.4 || !!g.buttons[0]?.pressed;
      }
    } else {
      mx = this.touchMove.x;
      my = this.touchMove.y;
      reach = this.touchArm.x;
      lift = this.touchArm.y;
      grip = this.touchGrip;
    }
    // the push in the view (right, up) on the floor: the camera's right and forward, flattened
    let gx = mx;
    let gy = -my;
    if (camera) {
      const e = camera.matrixWorld.elements;
      const right = new Vector3(e[0], 0, e[2]).normalize();
      const fwd = new Vector3(-(e[8] ?? 0), 0, -(e[10] ?? 0)).normalize();
      const w = right.multiplyScalar(mx).add(fwd.multiplyScalar(my));
      gx = w.x;
      gy = w.z;
    }
    store.sim.setDrive(id, gx, gy);
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    this.want.lift = clamp(this.want.lift + lift * ARM_SPEED * dt);
    this.want.reach = clamp(this.want.reach + reach * ARM_SPEED * dt);
    this.want.grip = grip ? 1 : 0;
    const k = Math.min(1, dt * 10);
    this.arm.lift += (this.want.lift - this.arm.lift) * k;
    this.arm.reach += (this.want.reach - this.arm.reach) * k;
    this.arm.grip += (this.want.grip - this.arm.grip) * k;
  }
}

export const drive = new Drive();

export function useDrive(): Drive {
  useSyncExternalStore(drive.subscribe, drive.getVersion);
  return drive;
}
