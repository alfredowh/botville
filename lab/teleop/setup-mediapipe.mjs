// Self-host MediaPipe hand tracking: copy the WebAssembly runtime from node_modules and the hand
// model (the one ../ANTS/hurobo uses) into public/mediapipe, so the page loads nothing from Google
// at runtime. The model comes from hurobo's cache if present, else it is downloaded once here.
//   npm run setup
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const out = join(import.meta.dirname, "public", "mediapipe");
mkdirSync(out, { recursive: true });
const wasm = join(import.meta.dirname, "node_modules", "@mediapipe", "tasks-vision", "wasm");
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(join(wasm, f), join(out, f));
const model = join(out, "hand_landmarker.task");
const cached = join(homedir(), ".cache", "hurobo", "hand_landmarker.task");
if (existsSync(cached)) copyFileSync(cached, model);
else if (!existsSync(model)) {
  const url =
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download failed: ${r.status}`);
  writeFileSync(model, Buffer.from(await r.arrayBuffer()));
}
console.log(`public/mediapipe ready (${existsSync(cached) ? "model from hurobo cache" : "model downloaded"})`);
