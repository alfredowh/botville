// Steps per second of the exported G1 teleop scene in the official MuJoCo WebAssembly build
// (single-threaded, the build a static site can use). Node, not a browser: a lower bound check.
//   node lab/teleop/bench.mjs
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import loadMujoco from "@mujoco/mujoco";

const dir = join(import.meta.dirname, "..", "..", "public", "live");
const meta = JSON.parse(readFileSync(join(dir, "pickDishes_f045_l015_s075.json"), "utf-8"));
const t0 = performance.now();
const mj = await loadMujoco();
const tLoad = performance.now();

const vfs = new mj.MjVFS();
for (const f of readdirSync(join(dir, "meshes")))
  vfs.addBuffer(`meshes/${f}`, new Uint8Array(readFileSync(join(dir, "meshes", f))));
const model = mj.MjModel.from_xml_string(readFileSync(join(dir, "pickDishes_f045_l015_s075.xml"), "utf-8"), vfs);
const data = new mj.MjData(model);
const tCompile = performance.now();
mj.mj_resetDataKeyframe(model, data, model.key("home").id);

const start = Array.from(data.mocap_pos.slice(0, 3));
const goal = [0.32, -0.22, 0.92];
const N = 20000;
const t1 = performance.now();
for (let i = 0; i < N; i++) {
  const u = Math.min(1, i / 2000);
  const mp = data.mocap_pos; // re-read: views go stale if the heap grows
  for (let k = 0; k < 3; k++) mp[k] = start[k] + (goal[k] - start[k]) * u;
  mj.mj_step(model, data);
}
const t2 = performance.now();
const wrist = data.xpos.slice(model.body("right_wrist_yaw_link").id * 3, model.body("right_wrist_yaw_link").id * 3 + 3);
const stepsPerSec = N / ((t2 - t1) / 1000);
console.log(
  JSON.stringify(
    {
      mujoco_wasm: "4.1.0 single-threaded",
      node: process.version,
      scene: "pickDishes_f045_l015_s075.xml",
      nq: model.nq,
      ngeom: model.ngeom,
      timestep: model.opt.timestep,
      load_wasm_ms: Math.round(tLoad - t0),
      compile_ms: Math.round(tCompile - tLoad),
      steps: N,
      steps_per_s: Math.round(stepsPerSec),
      realtime_factor: +(stepsPerSec * model.opt.timestep).toFixed(1),
      ncon_end: data.ncon,
      wrist_end: Array.from(wrist).map((v) => +v.toFixed(3)),
      mujoco_python_export: meta.mujoco_python,
    },
    null,
    1,
  ),
);
data.delete();
model.delete();
vfs.delete();
