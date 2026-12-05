// Live physics in the house: when the selected G1 starts a measured skill that has a live scene,
// at 1x from any camera or at any speed while you look closely (Side or Eyes camera), the attempt
// is handed to MuJoCo in a Web Worker instead of the drawn outcome and recorded clip. The skill's program drives the hand; "Take over" gives it
// to you (keyboard, gamepad, webcam hand, touch), "Give back" lets the program continue. The
// verdict, judged by the measurement's rule, goes back into the house simulation.
//
// The house runs at most at real time while an attempt is live (the physics cannot run faster in
// a browser), and pauses the physics when the house is paused.
import { useSyncExternalStore } from "react";
import { type Camera, Vector3 } from "three";
import type { MeasuredAttempt } from "../../core/sim";
import type { Verdict } from "../../core/teleop";
import g1 from "../../data/g1/skills.json";
import { canVibrate, settings } from "../settings";
import { sfx } from "../sfx";
import { store } from "../store";
import {
  type CameraBasis,
  type Command,
  IDLE,
  type Input,
  type InputKind,
  PINCH,
  type Vec3,
} from "../teleop/command";
import { keyboard } from "../teleop/input";
import type { TouchInput } from "../teleop/touch";
import { Haptics } from "./haptics";
import type { LiveState, SceneMeta, TrajectorySample } from "./physics";
import type { FromWorker, ToWorker } from "./worker";

const BASE = () => new URL(`${import.meta.env.BASE_URL}live/`, document.baseURI).href;
const SOURCES = g1.skills as Record<string, { source?: string }>;

type IndexEntry = { scene: string } & Record<string, number>;

/** One finished live attempt of this browser session (kept while the page is open). */
export interface LiveRecord extends Verdict {
  skill: string;
  scene: string;
  bin: Record<string, number>;
  teleop: boolean;
  input: InputKind | null;
  at: string;
  /** the part you drove, at 10 Hz (a demonstration); empty when the program drove throughout */
  trajectory: TrajectorySample[];
}

export interface LiveView {
  robotId: string;
  attempt: MeasuredAttempt;
  scene: string;
  meta: SceneMeta | null;
  state: LiveState | null;
  verdict: Verdict | null;
  loading: string;
  stepsPerS: number;
}

/** The cameras from which a live attempt starts (looking closely at the robot). */
export const LIVE_CAMERAS = new Set(["side", "ego"]);

/** A measured job of the selected G1 runs live: at 1x from any camera, at any speed from Side
 * or Eyes (the house then runs at real time while it lasts). */
export function liveWanted(ui: { mode: string; camera: string; speed: number }): boolean {
  return ui.mode === "live" && (ui.speed === 1 || LIVE_CAMERAS.has(ui.camera));
}

class LiveController {
  view: LiveView | null = null;
  session: LiveRecord[] = [];
  input: Input | null = null;
  inputKind: InputKind = "keyboard";
  private haptics = new Haptics();
  /** the house scene's camera, set every frame (touch drags move the hand the way it looks) */
  camera: Camera | null = null;
  private worker: Worker | null = null;
  private index: Record<string, IndexEntry[]> | null = null;
  /** the live gate (scripts/live-parity.ts): situations where live physics reproduces the
   * measurement well enough to run in the house */
  private gate: Record<string, { enabled: boolean; liveOk: number; liveN: number }> = {};
  /** the selected robot's measured attempt that plays as the recorded rollout instead, and why */
  measuredOnly: { attempt: MeasuredAttempt; why: string } | null = null;
  private indexP: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private version = 0;
  private clearTimer: ReturnType<typeof setTimeout> | undefined;
  private wasPaused = false;
  /** the attempt that was looked at and plays measured (no live scene): do not look again */
  private skipped: MeasuredAttempt | null = null;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;
  private notify(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  /** The scene of a measured attempt's bin, if the skill runs live there; otherwise why not. */
  sceneFor(att: MeasuredAttempt): { scene: string } | { why: string } {
    const bins = this.index?.[att.skill];
    if (!bins) return { why: "This skill has no live scene: it plays the measured rollout." };
    const b = att.bin as unknown as Record<string, number>;
    const e = bins.find((x) => Object.entries(x).every(([k, v]) => k === "scene" || b[k] === v));
    if (!e) return { why: "This situation has no live scene: it plays the measured rollout." };
    const g = this.gate[e.scene];
    if (!g?.enabled)
      return {
        why: `Here live physics cannot do what the measurement did (${g ? `program ${g.liveOk}/${g.liveN} live vs ${att.bin.ok}/${att.bin.n} measured` : "not checked"}): live, the G1's body is held still, and this reach needs it to lean or bend its knees. You see the measured rollout.`,
      };
    return { scene: e.scene };
  }

  get active(): boolean {
    return this.view !== null && this.view.verdict === null;
  }

  /** Called every animation frame by the house loop. */
  frame(): void {
    const { sim, ui } = store;
    this.indexP ??= Promise.all([
      fetch(`${BASE()}index.json`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${BASE()}parity.json`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([j, p]: [
          Record<string, IndexEntry[]> | null,
          { scenes?: LiveController["gate"] } | null,
        ]) => {
          this.index = j;
          this.gate = p?.scenes ?? {};
        },
      )
      .catch(() => {
        this.index = null;
      });
    const v = this.view;
    if (v) {
      const r = sim.robot(v.robotId);
      // the job was cancelled, preempted or the robot removed: stop the physics
      if (!v.verdict && (!r || r.attempt !== v.attempt)) this.stop();
      const paused = ui.speed === 0 || ui.mode !== "live";
      if (paused !== this.wasPaused) {
        this.wasPaused = paused;
        this.post({ type: "pause", paused });
      }
      if (this.view && this.view.state?.driver === "operator" && this.input)
        this.post({ type: "cmd", cmd: this.input.read() });
      this.vibrate();
      return;
    }
    // while the house fast-forwards (the resident is out), jobs play their recorded rollouts
    const speed = store.fastForward()?.speed ?? ui.speed;
    if (!liveWanted({ ...ui, speed }) || !ui.selectedRobot) return;
    const r = sim.robot(ui.selectedRobot);
    const att = r?.attempt;
    if (this.measuredOnly && this.measuredOnly.attempt !== att) {
      this.measuredOnly = null;
      this.notify();
    }
    if (!r || !att || att.live || r.phase !== "working" || att === this.skipped || !this.index)
      return;
    const found = this.sceneFor(att);
    const source = SOURCES[att.skill]?.source;
    if (!("scene" in found) || !source) {
      this.skipped = att;
      this.measuredOnly = { attempt: att, why: "why" in found ? found.why : "No program source." };
      this.notify();
      return;
    }
    if (!sim.goLive(r.id)) return;
    this.start(r.id, att, found.scene, source);
  }

  /** Adaptive vibration while you drive (see haptics.ts), when switched on and supported. */
  private vibrate(): void {
    const v = this.view;
    const st = v?.state;
    if (!v || !st || !v.meta || !settings.get().vibration || !canVibrate()) return;
    if (st.driver !== "operator" && !(v.verdict && this.drove)) return;
    const p = this.haptics.update({
      now: performance.now() / 1000,
      grasped: st.grasped,
      featureDist: st.featureDist,
      pressN: st.pressN,
      captureM: v.meta.grasp_capture_m,
      water: st.water
        ? {
            running: st.water.into || (st.water.pour > 0 && st.water.inPot),
            spilling:
              (st.water.flow > 0 && !st.water.into) || (st.water.pour > 0 && !st.water.inPot),
          }
        : undefined,
      verdict: v.verdict,
    });
    if (p) navigator.vibrate(p);
  }

  /** you drove in the current attempt (its end is felt too) */
  private drove = false;

  private start(robotId: string, attempt: MeasuredAttempt, scene: string, source: string): void {
    clearTimeout(this.clearTimer);
    this.view = {
      robotId,
      attempt,
      scene,
      meta: null,
      state: null,
      verdict: null,
      loading: "Loading live physics…",
      stepsPerS: 0,
    };
    this.wasPaused = false;
    this.drove = false;
    this.haptics.reset();
    store.speedCap = 1;
    this.worker ??= this.makeWorker();
    this.post({ type: "start", base: BASE(), scene, source, seed: store.sim.tick + 1 });
    this.notify();
  }

  private makeWorker(): Worker {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<FromWorker>) => this.onMessage(e.data);
    return w;
  }

  private onMessage(m: FromWorker): void {
    const v = this.view;
    if (m.type === "error") {
      if (v && !v.verdict) {
        // the physics could not start: the attempt ends as measured (its drawn outcome)
        store.sim.finishLive(v.robotId, v.attempt.outcome, false);
        store.speedCap = Number.POSITIVE_INFINITY;
        v.loading = `Live physics failed: ${m.message}`;
        this.endSoon();
      }
      this.notify();
      return;
    }
    if (!v || m.scene !== v.scene) return;
    if (m.type === "ready") {
      v.meta = m.meta;
      v.loading = `Physics ready in ${(m.loadMs / 1000).toFixed(1)} s`;
      this.notify();
    } else if (m.type === "state") {
      const prev = v.state;
      const switched = prev?.driver !== m.state.driver;
      if (prev && switched) sfx.cue(m.state.driver === "operator" ? "takeOver" : "giveBack");
      if (prev && !prev.grasped && m.state.grasped) sfx.cue("grasp");
      v.state = m.state;
      if (switched) this.notify();
      v.stepsPerS = m.stepsPerS;
      this.version++; // no React re-render per physics state; the panel reads it per frame
    } else if (m.type === "verdict") {
      v.verdict = m.verdict;
      store.speedCap = Number.POSITIVE_INFINITY;
      store.sim.finishLive(v.robotId, m.verdict.outcome, m.teleop);
      this.session.push({
        ...m.verdict,
        skill: v.attempt.skill,
        scene: v.scene,
        bin: v.meta?.bin ?? {},
        teleop: m.teleop,
        input: m.teleop ? this.inputKind : null,
        at: new Date().toISOString(),
        trajectory: m.trajectory,
      });
      this.endSoon();
      this.notify();
    }
  }

  /** Keep the verdict on screen for a moment, then clear the panel. */
  private endSoon(): void {
    clearTimeout(this.clearTimer);
    this.clearTimer = setTimeout(() => {
      if (this.view?.verdict || this.view?.loading.startsWith("Live physics failed")) {
        this.view = null;
        this.notify();
      }
    }, 4000);
  }

  private stop(): void {
    this.post({ type: "stop" });
    store.speedCap = Number.POSITIVE_INFINITY;
    this.view = null;
    this.notify();
  }

  private post(m: ToWorker): void {
    this.worker?.postMessage(m);
  }

  /** Take the hand (with the chosen input; the keyboard if none), or give it back to the
   * program. The input device stays on between attempts (the webcam needs a moment to start). */
  toggleDrive(): void {
    const st = this.view?.state;
    if (!this.active || !st) return;
    if (st.driver === "program") {
      this.input ??= keyboard();
      this.drove = true;
      // the touch buttons start where the hand is: Grip when it holds something
      if (this.input.kind === "touch")
        (this.input as TouchInput).setPinch("right", st.grasped ? PINCH.grip : PINCH.open);
      this.post({ type: "takeOver" });
    } else {
      this.post({ type: "giveBack" });
    }
    this.notify();
  }

  /** Switch the operator's input device. */
  setInput(input: Input): void {
    this.input?.dispose();
    this.input = input;
    this.inputKind = input.kind;
    this.notify();
  }

  /** The house camera's axes in the live robot's frame (x forward, y left, z up). */
  basis(): CameraBasis {
    const r = this.view ? store.sim.robot(this.view.robotId) : undefined;
    const cam = this.camera;
    if (!r || !cam) return { right: [0, -1, 0], up: [0, 0, 1], forward: [1, 0, 0] };
    const h = r.heading;
    // three.js: y up, the robot faces (sin h, 0, cos h) with its left at (cos h, 0, -sin h)
    const toRobot = (v: Vector3): Vec3 => [
      v.x * Math.sin(h) + v.z * Math.cos(h),
      v.x * Math.cos(h) - v.z * Math.sin(h),
      v.y,
    ];
    const e = cam.matrixWorld.elements;
    const col = (i: number) => new Vector3(e[4 * i], e[4 * i + 1], e[4 * i + 2]).normalize();
    return { right: toRobot(col(0)), up: toRobot(col(1)), forward: toRobot(col(2).negate()) };
  }

  /** The command the operator gives right now (for tests and the HUD). */
  command(): Command {
    return this.input?.read() ?? IDLE;
  }
}

export const live = new LiveController();

/** Re-render on live panel changes (start, ready, verdict, driver switch). */
export function useLive(): LiveController {
  useSyncExternalStore(live.subscribe, live.getVersion);
  return live;
}
