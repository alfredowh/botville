// Physics in a Web Worker: loads MuJoCo (WebAssembly, single-threaded) and the scene, steps in real
// time (catch-up capped), and posts the state to the page every frame.
import loadMujoco from "@mujoco/mujoco";
import { PICK_BOWL, type Verdict } from "./monitor";
import { type Command, type Meta, TeleopSim } from "./sim";

export type ToWorker = { type: "cmd"; cmd: Command } | { type: "reset" };
export type FromWorker =
  | { type: "ready"; meta: Meta; loadMs: number }
  | { type: "state"; state: ReturnType<TeleopSim["state"]>; stepsPerS: number; pressN: number }
  | { type: "verdict"; verdict: Verdict }
  | { type: "error"; message: string };

const post = (m: FromWorker) => postMessage(m);
const base = `${import.meta.env.BASE_URL}scene/`;
let cmd: Command = { pinch: 0 };
let sim: TeleopSim | null = null;

onmessage = (e: MessageEvent<ToWorker>) => {
  if (e.data.type === "cmd") cmd = e.data.cmd;
  else if (e.data.type === "reset") sim?.reset();
};

async function boot() {
  const t0 = performance.now();
  const [mj, xml, meta] = await Promise.all([
    loadMujoco(),
    fetch(`${base}table_bowl.xml`).then((r) => r.text()),
    fetch(`${base}meta.json`).then((r) => r.json() as Promise<Meta>),
  ]);
  const files = [...new Set([...xml.matchAll(/file="([^"]+)"/g)].map((m) => m[1] as string))];
  const meshes: Record<string, Uint8Array> = {};
  await Promise.all(
    files.map(async (f) => {
      const buf = await fetch(`${base}meshes/${f}`).then((r) => r.arrayBuffer());
      meshes[`meshes/${f}`] = new Uint8Array(buf);
    }),
  );
  sim = new TeleopSim(mj, xml, meshes, meta, PICK_BOWL);
  post({ type: "ready", meta, loadMs: Math.round(performance.now() - t0) });
  let last = performance.now();
  let steps = 0;
  let rateT = last;
  let rate = 0;
  const tick = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000); // catch up at most 50 ms per tick
    last = now;
    if (sim) {
      const v = sim.advance(cmd, dt);
      steps += Math.round(dt / sim.meta.timestep);
      if (now - rateT > 1000) {
        rate = (steps * 1000) / (now - rateT);
        steps = 0;
        rateT = now;
      }
      if (v) post({ type: "verdict", verdict: v });
      post({ type: "state", state: sim.state(), stepsPerS: Math.round(rate), pressN: sim.pressN });
    }
    setTimeout(tick, 16);
  };
  tick();
}

boot().catch((e) => post({ type: "error", message: String(e?.stack ?? e) }));
