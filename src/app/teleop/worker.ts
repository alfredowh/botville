// Teleop physics in a Web Worker: loads MuJoCo (WebAssembly, single-threaded, so no special server
// headers) and the scene, steps in real time with the catch-up capped at 50 ms per tick, and posts
// the state to the page every tick.
import loadMujoco from "@mujoco/mujoco";
import { taskFromScene, type Verdict } from "../../core/teleop";
import { type Command, type Meta, TeleopSim, type TeleopState, type TrajectorySample } from "./sim";

export type ToWorker =
  | { type: "init"; base: string; task: string }
  | { type: "cmd"; cmd: Command }
  | { type: "reset" }
  | { type: "stop" };
export type FromWorker =
  | { type: "ready"; meta: Meta; loadMs: number }
  | { type: "state"; state: TeleopState; stepsPerS: number }
  | { type: "verdict"; verdict: Verdict; trajectory: TrajectorySample[] }
  | { type: "error"; message: string };

const post = (m: FromWorker) => postMessage(m);
/** absolute URL of public/teleop/scene/, sent by the page: a relative base would resolve against
 * this worker's own script location in a production build */
let base = "";
let task = "table_bowl";
let cmd: Command = { pinch: 0 };
let sim: TeleopSim | null = null;
let running = true;

self.addEventListener("message", (e: MessageEvent<ToWorker>) => {
  if (e.data.type === "init") {
    base = e.data.base;
    task = e.data.task;
    boot().catch((err: unknown) =>
      post({ type: "error", message: err instanceof Error ? err.message : String(err) }),
    );
  } else if (e.data.type === "cmd") cmd = e.data.cmd;
  else if (e.data.type === "reset") sim?.reset();
  else if (e.data.type === "stop") {
    running = false;
    sim?.dispose();
    sim = null;
  }
});

async function boot() {
  const t0 = performance.now();
  const [mj, xml, meta] = await Promise.all([
    loadMujoco(),
    fetch(`${base}${task}.xml`).then((r) => r.text()),
    fetch(`${base}${task}.json`).then((r) => r.json() as Promise<Meta>),
  ]);
  const files = [...new Set([...xml.matchAll(/file="([^"]+)"/g)].map((m) => m[1] ?? ""))];
  const meshes: Record<string, Uint8Array> = {};
  await Promise.all(
    files.map(async (f) => {
      const res = await fetch(`${base}meshes/${f}`);
      const buf: ArrayBuffer = await res.arrayBuffer();
      meshes[`meshes/${f}`] = new Uint8Array(buf);
    }),
  );
  if (!running) return;
  sim = new TeleopSim(mj, xml, meshes, meta, taskFromScene(meta));
  post({ type: "ready", meta, loadMs: Math.round(performance.now() - t0) });
  let last = performance.now();
  let steps = 0;
  let rateT = last;
  let rate = 0;
  const tick = () => {
    if (!running || !sim) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const v = sim.advance(cmd, dt);
    steps += Math.round(dt / sim.meta.timestep);
    if (now - rateT > 1000) {
      rate = (steps * 1000) / (now - rateT);
      steps = 0;
      rateT = now;
    }
    if (v) post({ type: "verdict", verdict: v, trajectory: sim.trajectory });
    post({ type: "state", state: sim.state(), stepsPerS: Math.round(rate) });
    setTimeout(tick, 16);
  };
  tick();
}
