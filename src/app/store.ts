import { useSyncExternalStore } from "react";
import { STEP } from "../core/pathfinding";
import { DEFAULT_FLEET, starterApartment, upgradeHome, validateLayout } from "../core/scenario";
import { Simulation } from "../core/sim";
import type { Cell, Layout, Rot, WallEdge } from "../core/types";

export type Mode = "live" | "build";

/** overview: the whole home; follow: the camera keeps the selected robot centred; ego: the view
 * from the selected robot's head. */
export type CameraMode = "overview" | "follow" | "ego";
export const CAMERA_MODES: CameraMode[] = ["overview", "follow", "ego"];

export type MenuTarget =
  | { kind: "object"; id: string; sx: number; sy: number }
  | { kind: "floor"; cell: Cell; sx: number; sy: number };

/** What the info popup explains. */
export type InfoTarget =
  | { kind: "robot"; id: string }
  | { kind: "object"; id: string }
  | { kind: "home" }
  | { kind: "log" };

export interface UiState {
  mode: Mode;
  speed: number;
  camera: CameraMode;
  selectedRobot: string | null;
  menu: MenuTarget | null;
  /** build mode: catalog type being placed, or object being moved */
  placing: { type: string; rot: Rot; moving?: string } | null;
  buildSelected: string | null;
  hover: Cell | null;
  help: boolean;
  /** the teleop overlay is open (live physics; the house is paused meanwhile) */
  teleop: boolean;
  info: InfoTarget | null;
  /** build mode: the wall tool is on, and the edge under the pointer */
  wallTool: boolean;
  wallHover: WallEdge | null;
  /** camera request: centre on this grid point (n changes on every request) */
  focus: { x: number; y: number; zoom: number; n: number; azimuth?: number } | null;
  toast: string | null;
}

const SAVE_KEY = "botville.save.v1";
const HELP_KEY = "botville.help.seen";
export const SPEEDS = [0, 1, 3, 10, 30, 100];

interface Save {
  layout: Layout;
  fleet: string[];
}

function loadSave(): (Save & { notice: string | null }) | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Save>;
    if (!Array.isArray(s.fleet)) return null;
    const up = upgradeHome(s.layout, s.fleet);
    if (validateLayout(up.layout)) return null;
    return { layout: up.layout as Layout, fleet: up.fleet, notice: up.notice };
  } catch {
    return null;
  }
}

/** `?seed=4` replays the same day (requests, failures) every time. */
function urlSeed(): number | null {
  const v = Number(new URLSearchParams(window.location.search).get("seed"));
  return Number.isInteger(v) && v > 0 ? v : null;
}

function helpSeen(): boolean {
  try {
    return localStorage.getItem(HELP_KEY) === "1";
  } catch {
    return false;
  }
}

/** One mutable simulation plus UI state, exposed to React through a version counter. */
class Store {
  sim: Simulation;
  ui: UiState = {
    mode: "live",
    speed: 3,
    camera: "overview",
    selectedRobot: null,
    menu: null,
    placing: null,
    buildSelected: null,
    hover: null,
    help: !helpSeen(),
    teleop: false,
    info: null,
    wallTool: false,
    wallHover: null,
    focus: null,
    toast: null,
  };
  private version = 0;
  private listeners = new Set<() => void>();
  private acc = 0;
  private last = 0;
  private lastNotify = 0;
  private savedRevision = -1;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const save = loadSave();
    this.sim = this.makeSim(save?.layout ?? starterApartment(), save?.fleet ?? DEFAULT_FLEET);
    this.ui.selectedRobot = this.sim.robots[0]?.id ?? null;
    if (save?.notice) this.toast(save.notice);
  }

  private makeSim(layout: Layout, fleet: string[]): Simulation {
    return new Simulation(layout, {
      seed: urlSeed() ?? Date.now() % 100000,
      fleet,
      autonomy: true,
    });
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = () => this.version;

  notify(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  set(patch: Partial<UiState>): void {
    this.ui = { ...this.ui, ...patch };
    this.notify();
  }

  toast(msg: string): void {
    this.set({ toast: msg });
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.set({ toast: null }), 2600);
  }

  /** Fractional tick used to interpolate robot motion between simulation steps. */
  renderTick(): number {
    return this.sim.tick + this.acc / STEP;
  }

  frame(now: number): void {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    if (this.ui.speed > 0 && this.ui.mode === "live") {
      this.acc += dt * this.ui.speed;
      let n = 0;
      while (this.acc >= STEP && n < 4000) {
        this.sim.step();
        this.acc -= STEP;
        n++;
      }
    }
    if (now - this.lastNotify > 100) {
      this.lastNotify = now;
      this.autosave();
      this.notify();
    }
  }

  private autosave(): void {
    if (this.sim.revision === this.savedRevision) return;
    this.savedRevision = this.sim.revision;
    try {
      const save: Save = {
        layout: this.sim.exportLayout(),
        fleet: this.sim.robots.map((r) => r.spec.id),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      // storage unavailable (private mode): the session still works, it just is not saved
    }
  }

  reset(layout: Layout = starterApartment(), fleet: string[] = DEFAULT_FLEET): void {
    this.sim = this.makeSim(layout, fleet);
    this.acc = 0;
    this.savedRevision = -1;
    this.set({
      selectedRobot: this.sim.robots[0]?.id ?? null,
      menu: null,
      info: null,
      placing: null,
      buildSelected: null,
    });
  }

  /** Centre the camera on a robot and zoom in. */
  focusRobot(id: string, azimuth?: number): void {
    const r = this.sim.robot(id);
    if (!r) return;
    const n = (this.ui.focus?.n ?? 0) + 1;
    this.set({ focus: { x: r.cell.x + 0.5, y: r.cell.y + 0.5, zoom: 95, n, azimuth } });
  }

  /** Select the next (or previous) robot, as Tab does. */
  cycleRobot(dir: 1 | -1 = 1): void {
    const rs = this.sim.robots;
    if (rs.length === 0) return;
    const i = rs.findIndex((r) => r.id === this.ui.selectedRobot);
    const next = rs[(i + dir + rs.length) % rs.length];
    this.set({ selectedRobot: next?.id ?? null, menu: null });
  }

  private speedBeforeTeleop = 3;

  /** Open teleop: the house pauses while you drive the G1 in live physics. */
  openTeleop(): void {
    if (this.ui.teleop) return;
    this.speedBeforeTeleop = this.ui.speed;
    this.set({ teleop: true, speed: 0, menu: null, info: null });
  }

  closeTeleop(): void {
    if (!this.ui.teleop) return;
    this.set({ teleop: false, speed: this.speedBeforeTeleop });
  }

  dismissHelp(): void {
    try {
      localStorage.setItem(HELP_KEY, "1");
    } catch {
      // ignore
    }
    this.set({ help: false });
  }
}

export const store = new Store();

/** Re-render on every store notification (10 Hz while running, immediately on UI changes). */
export function useStore(): { sim: Simulation; ui: UiState } {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return { sim: store.sim, ui: store.ui };
}
