import { useSyncExternalStore } from "react";
import { STEP } from "../core/pathfinding";
import {
  DEFAULT_FLEET,
  defaultHome,
  robotFriendly,
  upgradeHome,
  validateLayout,
} from "../core/scenario";
import { GAME_CLOCK, Simulation } from "../core/sim";
import type { Cell, Layout, Rot, WallEdge } from "../core/types";
import { settings } from "./settings";
import { awayFastForward } from "./time";

export type Mode = "live" | "build";

/** overview: the whole home; follow: the camera keeps the selected robot centred; side: close
 * beside the selected robot, at the height of its hands; ego: the view from its head. Side and
 * ego look closely enough for live physics (src/app/live). */
export type CameraMode = "overview" | "follow" | "side" | "ego";
export const CAMERA_MODES: CameraMode[] = ["overview", "follow", "side", "ego"];

export type MenuTarget =
  | { kind: "object"; id: string; sx: number; sy: number }
  | { kind: "floor"; cell: Cell; sx: number; sy: number };

/** What the info popup explains. */
export type InfoTarget =
  | { kind: "robot"; id: string }
  | { kind: "object"; id: string }
  | { kind: "home" }
  | { kind: "log" }
  /** what a robot carries (id), or every robot */
  | { kind: "inventory"; id?: string };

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
  /** the settings panel is open */
  settings: boolean;
  /** phones: the bottom panel is tucked away (a corner button brings it back) */
  barCollapsed: boolean;
  info: InfoTarget | null;
  /** build mode: the wall tool is on, and the edge under the pointer */
  wallTool: boolean;
  wallHover: WallEdge | null;
  /** camera request: centre on this grid point (n changes on every request) */
  focus: { x: number; y: number; zoom: number; n: number; azimuth?: number } | null;
  toast: string | null;
  /** the live-physics panel is open (else a small indicator) */
  liveOpen: boolean;
  /** asks the camera to frame the whole home again (changes on every request) */
  homeFit: number;
}

const SAVE_KEY = "botville.save.v1";
const HELP_KEY = "botville.help.seen";
export const SPEEDS = [0, 1, 3, 10, 30, 100];

interface Save {
  layout: Layout;
  fleet: string[];
  /** 2 since the default home is robot-friendly (v0.9): older saves of the untouched default
   * are switched once */
  defaults?: number;
}

/** The old default home's name: saved before v0.9, it was furnished for people. */
const OLD_DEFAULT = "Starter apartment";

function loadSave(): (Save & { notice: string | null }) | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Save>;
    if (!Array.isArray(s.fleet)) return null;
    const up = upgradeHome(s.layout, s.fleet);
    if (validateLayout(up.layout)) return null;
    let layout = up.layout as Layout;
    let notice = up.notice;
    if ((s.defaults ?? 1) < 2 && layout.name === OLD_DEFAULT) {
      layout = robotFriendly(layout);
      notice =
        "The G1 can now do every task here: the fridge, cabinet and trash bin use their robot-friendly variants (lower shelves, a lighter bag). Switch any back in its ⓘ popup.";
    }
    return { layout, fleet: up.fleet, notice };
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
    settings: false,
    barCollapsed: false,
    info: null,
    wallTool: false,
    wallHover: null,
    focus: null,
    toast: null,
    liveOpen: window.matchMedia?.("(min-width: 761px)").matches ?? true,
    homeFit: 0,
  };
  private version = 0;
  private listeners = new Set<() => void>();
  private acc = 0;
  private last = 0;
  private lastNotify = 0;
  private savedRevision = -1;
  /** highest speed the house may run at: real time while an attempt runs in live physics */
  speedCap = Number.POSITIVE_INFINITY;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const save = loadSave();
    this.sim = this.makeSim(save?.layout ?? defaultHome(), save?.fleet ?? DEFAULT_FLEET);
    this.ui.selectedRobot = this.sim.robots[0]?.id ?? null;
    if (save?.notice) this.toast(save.notice);
  }

  private makeSim(layout: Layout, fleet: string[]): Simulation {
    return new Simulation(layout, {
      seed: urlSeed() ?? Date.now() % 100000,
      fleet,
      autonomy: true,
      // a resident lives here on the game clock: a 16-hour day in 30 minutes at 1x
      resident: true,
      clock: GAME_CLOCK,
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

  /** While the resident is out (and the setting is on), the speed the house runs at instead of
   * the chosen one, and why; null otherwise. A job in live physics still holds it at real time. */
  fastForward(): { speed: number; why: string } | null {
    const { speed, mode } = this.ui;
    return awayFastForward(this.sim.resident, speed, mode, settings.get().fastWhileAway);
  }

  /** The speed the house runs at now. */
  speedNow(): number {
    return Math.min(this.fastForward()?.speed ?? this.ui.speed, this.speedCap);
  }

  private wasFast = false;

  frame(now: number): void {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const ff = this.fastForward();
    if (!!ff !== this.wasFast) {
      this.wasFast = !!ff;
      const p = this.sim.resident;
      if (ff) this.toast(`${ff.why}: time runs ×${ff.speed} until they are back`);
      else if (p && !p.away) this.toast(`${p.name} is back: time runs at ×${this.ui.speed} again`);
    }
    if (this.ui.speed > 0 && this.ui.mode === "live") {
      this.acc += dt * this.speedNow();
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
        defaults: 2,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      // storage unavailable (private mode): the session still works, it just is not saved
    }
  }

  reset(layout: Layout = defaultHome(), fleet: string[] = DEFAULT_FLEET): void {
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

  /** Back to the view of the whole home, framed to fill the screen. */
  goHome(): void {
    this.set({ camera: "overview", homeFit: this.ui.homeFit + 1, menu: null });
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
