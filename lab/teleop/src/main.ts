// G1 teleop page: renders the physics state from the worker, reads the operator input, shows the
// success monitor and the session's statistics next to the measured autonomous rate.
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import g1Url from "../../../public/g1/g1.gltf.json?url";
import skills from "../../../src/data/g1/skills.json";
import { type HandInput, hand } from "./hand";
import { gamepad, type Input, type InputKind, keyboard } from "./input";
import { PICK_BOWL, stats, type Verdict } from "./monitor";
import type { Meta } from "./sim";
import type { FromWorker, ToWorker } from "./worker";

// ---------------------------------------------------------------- scene
const mjToThree = new Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1);
const v3 = (p: number[]) => new Vector3(p[1], p[2], p[0]); // MuJoCo (x fwd, y left, z up) -> three

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
const scene = new Scene();
scene.background = new Color("#e9ece6");
scene.add(new AmbientLight("#ffffff", 1.4));
const sun = new DirectionalLight("#ffffff", 2.2);
sun.position.set(-1, 3, 2);
scene.add(sun);

const world = new Group(); // children in MuJoCo coordinates
world.matrixAutoUpdate = false;
world.matrix.copy(mjToThree);
scene.add(world);

const mat = (c: string) => new MeshStandardMaterial({ color: c, roughness: 0.8 });
const floor = new Mesh(new PlaneGeometry(6, 6), mat("#d8d2c4"));
world.add(floor);
const table = new Group();
const top = new Mesh(new BoxGeometry(1.2, 1.2, 0.03), mat("#a87b4f"));
top.position.set(0.3 + 0.6, 0, 0.735);
table.add(top);
for (const sx of [-1, 1])
  for (const sy of [-1, 1]) {
    const leg = new Mesh(new BoxGeometry(0.06, 0.06, 0.72), mat("#6b4a2e"));
    leg.position.set(0.9 + sx * 0.55, sy * 0.55, 0.36);
    table.add(leg);
  }
world.add(table);

// the bowl: base 4.5 cm, rim 8 cm radius, 5.5 cm high (g1lib constants), open on top
const bowlProfile = [
  new Vector2(0, 0),
  new Vector2(0.045, 0),
  new Vector2(0.06, 0.02),
  new Vector2(0.075, 0.045),
  new Vector2(0.08, 0.055),
];
const bowlMat = new MeshStandardMaterial({ color: "#f4f1ea", side: DoubleSide, roughness: 0.5 });
const bowl = new Group();
const bowlMesh = new Mesh(new LatheGeometry(bowlProfile, 32), bowlMat);
bowlMesh.rotation.x = Math.PI / 2; // lathe axis (local y) -> MuJoCo z
bowl.add(bowlMesh);
world.add(bowl);

const marker = (c: string, r: number) =>
  new Mesh(
    new SphereGeometry(r, 16, 12),
    new MeshStandardMaterial({ color: c, transparent: true, opacity: 0.55 }),
  );
const targetDot = marker("#1baf7a", 0.012);
world.add(targetDot);

const camSide = new PerspectiveCamera(50, 1, 0.02, 30);
camSide.position.copy(v3([1.45, -1.25, 1.55]));
const controls = new OrbitControls(camSide, canvas);
controls.target.copy(v3([0.4, -0.15, 0.82]));
controls.update();
const camEyes = new PerspectiveCamera(80, 1, 0.02, 30);
camEyes.position.copy(v3([0.08, 0, 1.22]));
camEyes.lookAt(v3([0.5, -0.15, 0.76]));
let cam: PerspectiveCamera = camSide;

// ---------------------------------------------------------------- the G1
interface Joint {
  node: Object3D;
  rest: Quaternion;
  axis: Vector3;
}
const joints = new Map<string, Joint>();
let pelvis: Object3D | null = null;
let meta: Meta | null = null;
new GLTFLoader().load(g1Url, (gltf) => {
  gltf.scene.traverse((o) => {
    const j = o.userData?.joint;
    const a = o.userData?.axis;
    if (typeof j === "string" && Array.isArray(a))
      joints.set(j, { node: o, rest: o.quaternion.clone(), axis: new Vector3(a[0], a[1], a[2]) });
    if (o.name === "pelvis") pelvis = o;
  });
  scene.add(gltf.scene);
});
const tq = new Quaternion();
function poseG1(q: Record<string, number>) {
  if (!meta) return;
  if (pelvis) pelvis.position.set(0, 0, meta.stand_z);
  for (const [name, j] of joints) {
    const angle = q[name] ?? meta.pose[name] ?? 0;
    j.node.quaternion.copy(j.rest).multiply(tq.setFromAxisAngle(j.axis, angle));
  }
}

// ---------------------------------------------------------------- HUD
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const verdicts: Verdict[] = [];
const attempts: (Verdict & { input: InputKind; at: string })[] = [];

// the measured autonomous rate for the nearest situation (bowl 0.45 m ahead, 0.18 m to the side)
const bins = (skills as unknown as { skills: Record<string, { bins: { forwardM: number; lateralM: number; ok: number; n: number }[] }> })
  .skills.pickDishes?.bins ?? [];
const near = bins.reduce<(typeof bins)[number] | null>((best, b) => {
  const d = Math.hypot(b.forwardM - 0.45, b.lateralM - 0.18);
  return !best || d < Math.hypot(best.forwardM - 0.45, best.lateralM - 0.18) ? b : best;
}, null);

function renderStats() {
  const s = stats(PICK_BOWL.id, verdicts);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  $("stats").innerHTML = `
    <table>
      <tr><th></th><th>You (teleop)</th><th>G1 program (measured)</th></tr>
      <tr><td>Success</td><td>${s.done}/${s.attempts}${s.attempts ? ` · ${pct(s.rate)} [${pct(s.ci95[0])}–${pct(s.ci95[1])}]` : ""}</td>
          <td>${near ? `${near.ok}/${near.n} · ${pct(near.ok / near.n)}` : "–"}</td></tr>
      <tr><td>Mean time to done</td><td>${s.meanDoneS !== null ? `${s.meanDoneS.toFixed(1)} s` : "–"}</td><td>–</td></tr>
      <tr><td>Missed closes</td><td>${s.misses}</td><td>${near ? (near as unknown as { miss: number }).miss : "–"}</td></tr>
    </table>
    <div class="small">Outcomes: ${Object.entries(s.outcomes)
      .filter(([, n]) => n)
      .map(([k, n]) => `${k.replace("_", " ")} ${n}`)
      .join(" · ") || "none yet"}. 95% Wilson interval. Measured: nearest situation (${near?.forwardM} m ahead, ${near?.lateralM} m to the side), 20 rollouts of the program in MuJoCo.</div>`;
}
renderStats();

// ---------------------------------------------------------------- worker and loop
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
const send = (m: ToWorker) => worker.postMessage(m);
let input: Input = keyboard();
let lastState: Extract<FromWorker, { type: "state" }> | null = null;

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const m = e.data;
  if (m.type === "ready") {
    meta = m.meta;
    $("load").textContent = `physics ready in ${(m.loadMs / 1000).toFixed(1)} s`;
  } else if (m.type === "state") lastState = m;
  else if (m.type === "verdict") {
    verdicts.push(m.verdict);
    attempts.push({ ...m.verdict, input: input.kind, at: new Date().toISOString() });
    const ok = m.verdict.outcome === "done";
    const b = $("verdict");
    b.className = ok ? "ok" : "bad";
    b.textContent = `${ok ? "Done" : "Not done"}: ${m.verdict.why} (${m.verdict.t.toFixed(1)} s${m.verdict.misses ? `, ${m.verdict.misses} missed close${m.verdict.misses > 1 ? "s" : ""}` : ""}). Press N for a new attempt.`;
    renderStats();
  } else if (m.type === "error") $("load").textContent = `error: ${m.message}`;
};

function newAttempt() {
  send({ type: "reset" });
  $("verdict").className = "";
  $("verdict").textContent = "";
}

async function setInput(kind: InputKind) {
  input.dispose();
  input = keyboard(); // while the camera starts
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-input]"))
    b.classList.toggle("on", b.dataset.input === kind);
  $("preview").style.display = kind === "hand" ? "block" : "none";
  if (kind === "gamepad") input = gamepad();
  else if (kind === "hand") {
    $("hud-input").textContent = "Starting the camera and hand tracking…";
    try {
      input.dispose();
      input = await hand();
    } catch (e) {
      $("hud-input").textContent = `Hand tracking failed: ${String(e)}`;
      input = keyboard();
    }
  }
}

/** webcam preview with the tracked hand (mirrored like a selfie) */
const preview = $("preview") as HTMLCanvasElement;
const pctx = preview.getContext("2d") as CanvasRenderingContext2D;
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
function drawPreview() {
  if (input.kind !== "hand") return;
  const h = input as HandInput;
  const W = preview.width;
  const H = preview.height;
  pctx.save();
  pctx.translate(W, 0);
  pctx.scale(-1, 1);
  pctx.drawImage(h.video, 0, 0, W, H);
  const p = h.landmarks;
  if (p) {
    pctx.strokeStyle = "#1baf7a";
    pctx.lineWidth = 2;
    for (const [a, b] of BONES) {
      const A = p[a as number];
      const B = p[b as number];
      if (!A || !B) continue;
      pctx.beginPath();
      pctx.moveTo(A.x * W, A.y * H);
      pctx.lineTo(B.x * W, B.y * H);
      pctx.stroke();
    }
    const t = p[4];
    const i = p[8];
    if (t && i) {
      pctx.fillStyle = "#ff7a59";
      pctx.beginPath();
      pctx.arc(((t.x + i.x) / 2) * W, ((t.y + i.y) / 2) * H, 5, 0, 7);
      pctx.fill();
    }
  }
  pctx.restore();
}

for (const b of document.querySelectorAll<HTMLButtonElement>("[data-input]"))
  b.onclick = () => void setInput(b.dataset.input as InputKind);
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-cam]"))
  b.onclick = () => {
    cam = b.dataset.cam === "eyes" ? camEyes : camSide;
    for (const o of document.querySelectorAll<HTMLButtonElement>("[data-cam]"))
      o.classList.toggle("on", o === b);
  };
$("new").onclick = newAttempt;
$("export").onclick = () => {
  const blob = new Blob(
    [JSON.stringify({ task: PICK_BOWL, stats: stats(PICK_BOWL.id, verdicts), measured: near, attempts }, null, 1)],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `botville-teleop-${new Date().toISOString().slice(0, 19)}.json`;
  a.click();
};
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyN") newAttempt();
  if (e.code === "KeyK" && input.kind === "hand") (input as HandInput).calibrate();
  if (e.code === "KeyC") (document.querySelector('[data-cam]:not(.on)') as HTMLButtonElement)?.click();
});

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  for (const c of [camSide, camEyes]) {
    c.aspect = w / h;
    c.updateProjectionMatrix();
  }
}
window.addEventListener("resize", resize);
resize();

/** scripted checks may drive the hand instead of a device (headless screenshots) */
let override: ReturnType<Input["read"]> | null = null;

function frame() {
  send({ type: "cmd", cmd: override ?? input.read() });
  const st = lastState?.state;
  if (st) {
    poseG1(st.joints);
    bowl.position.set(st.item[0], st.item[1], st.item[2]);
    bowl.quaternion.set(st.item[4], st.item[5], st.item[6], st.item[3]);
    targetDot.position.set(st.target[0], st.target[1], st.target[2]);
    const near = st.featureDist < (meta?.grasp_capture_m ?? 0.025);
    bowlMat.color.set(st.grasped ? "#8fd3b6" : near ? "#cdeedd" : "#f4f1ea");
    $("status").textContent = st.verdict ? "" : st.status;
    $("hud-input").textContent = input.status();
    $("meter").textContent = `pad ${(st.featureDist * 100).toFixed(1)} cm from the rim · hand ${Math.round(st.closure * 100)}% closed${st.grasped ? " · grasped" : ""} · press on table ${lastState?.pressN.toFixed(0)} N · ${lastState?.stepsPerS} steps/s`;
  }
  drawPreview();
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
frame();

// debug handle for scripted checks (headless screenshots)
(window as unknown as Record<string, unknown>).__teleop = {
  send,
  verdicts,
  get state() {
    return lastState;
  },
  setInput,
  drive(cmd: ReturnType<Input["read"]> | null) {
    override = cmd;
  },
};
