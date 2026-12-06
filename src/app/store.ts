import { useSyncExternalStore } from "react";
import { STEP } from "../core/pathfinding";
import { DEFAULT_RESIDENTS, type ResidentConfig } from "../core/resident";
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
import { AWAY_SPEED, awaySpeedChange, awayWords, everyoneOut } from "./time";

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
  | { kind: "inventory"; id?: string }
  /** a resident: mood, reasons, needs, who they are */
  | { kind: "resident"; id: string };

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
  /** who lives here, named and with an occupation (v0.10; older saves: the default household) */
  residents?: ResidentConfig[];
  /** the robots' names, in fleet order (v0.10.1; older saves: the default names) */
  names?: string[];
  /** 2 since the default home is robot-friendly (v0.9), 3 since its plants stand on stands
   * (v0.10.2): older saves are switched once */
  defaults?: number;
}

/** The old default home's name: saved before v0.9, it was furnished for people. */
const OLD_DEFAULT = "Starter apartment";

/** A saved household, checked: only the known people, with a name and an occupation. */
function cleanResidents(v: unknown): ResidentConfig[] | null {
  if (!Array.isArray(v)) return null;
  const out: ResidentConfig[] = [];
  for (const x of v as Partial<ResidentConfig>[]) {
    const base = DEFAULT_RESIDENTS.find((d) => d.id === x?.id);
    if (!base || out.some((o) => o.id === base.id)) continue;
    const name =
      typeof x.name === "string" && x.name.trim() ? x.name.trim().slice(0, 24) : base.name;
    const occupation =
      typeof x.occupation === "string" ? x.occupation.trim().slice(0, 60) : base.occupation;
    out.push({ ...base, name, occupation });
  }
  return out;
}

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
    // v0.10.2: a robot-friendly home's plants stand on stands (the G1 waters them 20 in 20 there,
    // 9 in 20 on the floor)
    if ((s.defaults ?? 1) < 3 && layout.name.endsWith(", robot-friendly")) {
      layout = {
        ...layout,
        objects: layout.objects.map((o) =>
          o.type === "plant" ? { ...o, state: { ...o.state, friendly: true } } : o,
        ),
      };
      notice ??= "The plants now stand on low stands, so the G1 can water them reliably.";
    }
    const residents = cleanResidents(s.residents) ?? undefined;
    const names = Array.isArray(s.names)
      ? // the first default name was Tiko until v0.10.2: it is Simi now
        s.names.map((n) => (typeof n === "string" ? (n === "Tiko" ? "Simi" : n.slice(0, 24)) : ""))
      : undefined;
    return { layout, fleet: up.fleet, residents, names, notice };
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
    // short screens (phones held sideways) start with the bottom panel tucked away
    barCollapsed: typeof window !== "undefined" && window.innerHeight <= 500,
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
    this.household = save?.residents ?? DEFAULT_RESIDENTS.map((d) => ({ ...d }));
    this.sim = this.makeSim(save?.layout ?? defaultHome(), save?.fleet ?? DEFAULT_FLEET);
    save?.names?.forEach((n, i) => {
      const r = this.sim.robots[i];
      if (r && n) this.sim.renameRobot(r.id, n);
    });
    this.ui.selectedRobot = this.sim.robots[0]?.id ?? null;
    if (save?.notice) this.toast(save.notice);
  }

  /** who lives here (named, with an occupation); kept with the save */
  household: ResidentConfig[];

  private makeSim(layout: Layout, fleet: string[]): Simulation {
    const sim = new Simulation(layout, {
      seed: urlSeed() ?? Date.now() % 100000,
      fleet,
      autonomy: true,
      // the residents live here on the game clock: a 16-hour day in 30 minutes at 1x
      resident: this.household,
      clock: GAME_CLOCK,
    });
    // as many docks as robots: one G1, one dock
    sim.fitDocks();
    return sim;
  }

  /** Someone moves in (back) or out; at least one person keeps living here. */
  setLivesHere(id: string, here: boolean): void {
    const base = DEFAULT_RESIDENTS.find((d) => d.id === id);
    if (!base) return;
    const has = this.household.some((p) => p.id === id);
    if (here && !has) {
      const cfg = { ...base };
      // keep the order Miko, Mika
      this.household = DEFAULT_RESIDENTS.map(
        (d) => this.household.find((p) => p.id === d.id) ?? (d.id === id ? cfg : null),
      ).filter((p): p is ResidentConfig => p !== null);
      this.sim.addResident(cfg);
      this.sim.residents.sort(
        (a, b) =>
          DEFAULT_RESIDENTS.findIndex((d) => d.id === a.id) -
          DEFAULT_RESIDENTS.findIndex((d) => d.id === b.id),
      );
      this.toast(`${cfg.name} moved in`);
    } else if (!here && has && this.household.length > 1) {
      const name = this.household.find((p) => p.id === id)?.name ?? id;
      this.household = this.household.filter((p) => p.id !== id);
      this.sim.removeResident(id);
      if (this.ui.info && "id" in this.ui.info && this.ui.info.id === id) this.ui.info = null;
      this.toast(`${name} moved out`);
    }
    this.sim.revision++;
    this.notify();
  }

  /** Name a robot (kept with the save). */
  renameRobot(id: string, name: string): void {
    this.sim.renameRobot(id, name);
    this.sim.revision++;
    this.notify();
  }

  /** Rename a resident or change their occupation (the household and the person in the home). */
  editResident(id: string, patch: Partial<Pick<ResidentConfig, "name" | "occupation">>): void {
    const cfg = this.household.find((p) => p.id === id);
    if (!cfg) return;
    if (patch.name !== undefined) cfg.name = patch.name.slice(0, 24);
    if (patch.occupation !== undefined) cfg.occupation = patch.occupation.slice(0, 60);
    const p = this.sim.residents.find((x) => x.id === id);
    if (p) {
      p.name = cfg.name.trim() || (DEFAULT_RESIDENTS.find((d) => d.id === id)?.name ?? id);
      p.occupation = cfg.occupation;
    }
    this.sim.revision++;
    this.notify();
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

  /** the speed from before the house sped up because everyone went out; null when it did not */
  private speedBeforeAway: number | null = null;
  private wasOut = false;

  /** While the house runs at Fastest because everyone is out (and the player has not slowed it
   * down): who is where; null otherwise. */
  awayBoost(): string | null {
    return this.speedBeforeAway !== null &&
      this.ui.speed === AWAY_SPEED &&
      everyoneOut(this.sim.residents)
      ? awayWords(this.sim.residents)
      : null;
  }

  /** The speed the house runs at now. A job in live physics holds it at real time. */
  speedNow(): number {
    return Math.min(this.ui.speed, this.speedCap);
  }

  frame(now: number): void {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const out = everyoneOut(this.sim.residents);
    if (out !== this.wasOut) {
      this.wasOut = out;
      const { speed, mode } = this.ui;
      const c = awaySpeedChange(
        this.sim.residents,
        out,
        speed,
        this.speedBeforeAway,
        mode,
        settings.get().fastWhileAway,
      );
      if (c) {
        this.speedBeforeAway = c.before;
        if (c.speed !== speed) this.set({ speed: c.speed });
        if (c.toast) this.toast(c.toast);
      }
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
        residents: this.household,
        names: this.sim.robots.map((r) => r.label),
        defaults: 3,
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
