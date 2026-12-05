// Live physics in a Web Worker: loads MuJoCo (WebAssembly, single-threaded, so no special server
// headers) and the collision meshes once, compiles the scene of each live attempt, steps in real
// time with the catch-up capped at 50 ms per tick, and posts the state to the page every tick.
import loadMujoco from "@mujoco/mujoco";
import type { Verdict } from "../../core/teleop";
import type { Command } from "../teleop/command";
import { LiveSim, type LiveState, type SceneMeta, type TrajectorySample } from "./physics";

export type ToWorker =
  | { type: "start"; base: string; scene: string; source: string; seed: number }
  | { type: "cmd"; cmd: Command }
  | { type: "takeOver" }
  | { type: "giveBack" }
  | { type: "pause"; paused: boolean }
  | { type: "stop" };
export type FromWorker =
  | { type: "ready"; scene: string; meta: SceneMeta; loadMs: number }
  | { type: "state"; scene: string; state: LiveState; stepsPerS: number }
  | {
      type: "verdict";
      scene: string;
      verdict: Verdict;
      teleop: boolean;
      trajectory: TrajectorySample[];
    }
  | { type: "error"; message: string };

const post = (m: FromWorker) => postMessage(m);
let mjP: ReturnType<typeof loadMujoco> | null = null;
const meshes: Record<string, Uint8Array> = {};
let sim: LiveSim | null = null;
let current = "";
let cmd: Command = { right: { pinch: 0 } };
let paused = false;
let timer: ReturnType<typeof setTimeout> | undefined;
/** bumped on every start/stop so a slow load cannot start an attempt that was cancelled */
let generation = 0;

self.addEventListener("message", (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "start") {
    generation++;
    stopSim();
    start(m, generation).catch((err: unknown) =>
      post({ type: "error", message: err instanceof Error ? err.message : String(err) }),
    );
  } else if (m.type === "cmd") cmd = m.cmd;
  else if (m.type === "takeOver") sim?.takeOver();
  else if (m.type === "giveBack") sim?.giveBack();
  else if (m.type === "pause") paused = m.paused;
  else if (m.type === "stop") {
    generation++;
    stopSim();
  }
});

function stopSim(): void {
  clearTimeout(timer);
  sim?.dispose();
  sim = null;
  current = "";
}

async function start(m: Extract<ToWorker, { type: "start" }>, gen: number): Promise<void> {
  const t0 = performance.now();
  mjP ??= loadMujoco();
  const [mj, xml, meta] = await Promise.all([
    mjP,
    fetch(`${m.base}${m.scene}.xml`).then((r) => r.text()),
    fetch(`${m.base}${m.scene}.json`).then((r) => r.json() as Promise<SceneMeta>),
  ]);
  const files = [...new Set([...xml.matchAll(/file="([^"]+)"/g)].map((x) => x[1] ?? ""))];
  await Promise.all(
    files
      .filter((f) => !meshes[`meshes/${f}`])
      .map(async (f) => {
        const res = await fetch(`${m.base}meshes/${f}`);
        meshes[`meshes/${f}`] = new Uint8Array(await res.arrayBuffer());
      }),
  );
  if (gen !== generation) return;
  sim = new LiveSim(mj, xml, meshes, meta, m.source, m.seed);
  current = m.scene;
  cmd = { right: { pinch: 0 } };
  post({ type: "ready", scene: m.scene, meta, loadMs: Math.round(performance.now() - t0) });
  let last = performance.now();
  let steps = 0;
  let rateT = last;
  let rate = 0;
  const tick = () => {
    if (gen !== generation || !sim) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused && !sim.verdict) {
      const v = sim.advance(cmd, dt);
      steps += Math.round(dt / sim.meta.timestep);
      if (v)
        post({
          type: "verdict",
          scene: current,
          verdict: v,
          teleop: sim.teleop,
          trajectory: sim.trajectory,
        });
    }
    if (now - rateT > 1000) {
      rate = (steps * 1000) / (now - rateT);
      steps = 0;
      rateT = now;
    }
    post({ type: "state", scene: current, state: sim.state(), stepsPerS: Math.round(rate) });
    timer = setTimeout(tick, 16);
  };
  tick();
}
