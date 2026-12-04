// Self-host MediaPipe hand tracking for teleop: copy the WebAssembly runtime from node_modules and
// the hand landmark model (the one ../ANTS/hurobo uses) into public/teleop/mediapipe, so the page
// loads nothing from Google at runtime. The model comes from hurobo's cache when present, else it
// is downloaded once (CI). Runs before `npm run dev` and `npm run build`.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const out = join(root, "public", "teleop", "mediapipe");
mkdirSync(out, { recursive: true });
const wasm = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"])
  copyFileSync(join(wasm, f), join(out, f));
const model = join(out, "hand_landmarker.task");
const cached = join(homedir(), ".cache", "hurobo", "hand_landmarker.task");
if (!existsSync(model)) {
  if (existsSync(cached)) copyFileSync(cached, model);
  else {
    const url =
      "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";
    const r = await fetch(url);
    if (!r.ok) throw new Error(`hand model download failed: ${r.status}`);
    writeFileSync(model, Buffer.from(await r.arrayBuffer()));
  }
}
console.log("public/teleop/mediapipe ready");
