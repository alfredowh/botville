// Teleop overlay: drive the G1 yourself in live MuJoCo physics (keyboard, gamepad or your hand in
// front of the webcam) and see per attempt whether the task was done, with the session's success
// rate next to the G1's measured autonomous rate for the same situation.
import { useEffect, useRef, useState } from "react";
import { type Bin, MODELS } from "../../core/measured";
import { PICK_BOWL, stats, type Verdict } from "../../core/teleop";
import { store } from "../store";
import { type HandInput, hand } from "./hand";
import { gamepad, type Input, type InputKind, keyboard } from "./input";
import type { Meta, TeleopState } from "./sim";
import { TeleopView } from "./view";
import type { FromWorker, ToWorker } from "./worker";

/** attempts of this browser session (kept while the page is open) */
const session: (Verdict & { input: InputKind; at: string })[] = [];

/** the measured situation nearest to the teleop bowl (0.45 m ahead, 0.18 m to the side) */
function measuredNearest(): Bin | null {
  const bins = MODELS.g1?.skills.pickDishes?.bins ?? [];
  const d = (b: Bin) => Math.hypot((b.forwardM ?? 9) - 0.45, (b.lateralM ?? 9) - 0.18);
  return bins.reduce<Bin | null>((best, b) => (!best || d(b) < d(best) ? b : best), null);
}

const BONES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
] as const;

function drawPreview(c: HTMLCanvasElement, h: HandInput): void {
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const W = c.width;
  const H = c.height;
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1); // a mirror, like a selfie
  ctx.drawImage(h.video, 0, 0, W, H);
  const p = h.landmarks;
  if (p) {
    ctx.strokeStyle = "#1baf7a";
    ctx.lineWidth = 2;
    for (const [a, b] of BONES) {
      const A = p[a];
      const B = p[b];
      if (!A || !B) continue;
      ctx.beginPath();
      ctx.moveTo(A.x * W, A.y * H);
      ctx.lineTo(B.x * W, B.y * H);
      ctx.stroke();
    }
    const t = p[4];
    const i = p[8];
    if (t && i) {
      ctx.fillStyle = "#ff7a59";
      ctx.beginPath();
      ctx.arc(((t.x + i.x) / 2) * W, ((t.y + i.y) / 2) * H, 5, 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function Teleop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const viewRef = useRef<TeleopView | null>(null);
  const inputRef = useRef<Input | null>(null);
  const [kind, setKind] = useState<InputKind>("keyboard");
  const [cam, setCam] = useState<"side" | "eyes">("side");
  const [load, setLoad] = useState("Loading physics…");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [, setCount] = useState(session.length);
  const near = measuredNearest();

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const view = new TeleopView(c);
    view.onError = setLoad;
    viewRef.current = view;
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.postMessage({
      type: "init",
      base: new URL(`${import.meta.env.BASE_URL}teleop/scene/`, document.baseURI).href,
    } satisfies ToWorker);
    inputRef.current = keyboard();
    let meta: Meta | null = null;
    let last: { state: TeleopState; stepsPerS: number } | null = null;
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === "ready") {
        meta = m.meta;
        setLoad(`Physics ready in ${(m.loadMs / 1000).toFixed(1)} s`);
      } else if (m.type === "state") last = m;
      else if (m.type === "verdict") {
        session.push({
          ...m.verdict,
          input: inputRef.current?.kind ?? "keyboard",
          at: new Date().toISOString(),
        });
        setVerdict(m.verdict);
        setCount(session.length);
      } else if (m.type === "error") setLoad(`Physics failed to start: ${m.message}`);
    };
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const input = inputRef.current;
      if (input) worker.postMessage({ type: "cmd", cmd: input.read() } satisfies ToWorker);
      const st = last?.state ?? null;
      view.render(st, meta);
      if (input?.kind === "hand" && preview.current)
        drawPreview(preview.current, input as HandInput);
      if (hint.current) hint.current.textContent = input?.status() ?? "";
      if (st && status.current && meter.current) {
        status.current.textContent = st.verdict ? "" : st.status;
        meter.current.textContent = `pad ${(st.featureDist * 100).toFixed(1)} cm from the rim · hand ${Math.round(st.closure * 100)}% closed${st.grasped ? " · grasped" : ""} · press on table ${st.pressN.toFixed(0)} N · ${last?.stepsPerS ?? 0} steps/s`;
      }
    };
    frame();
    // `?debug`: end-to-end scripts drive the hand and read the state (as in the house scene)
    if (new URLSearchParams(window.location.search).has("debug")) {
      const w = window as unknown as Record<string, unknown>;
      w.__teleop = {
        drive: (cmd: ReturnType<Input["read"]> | null) => {
          inputRef.current = cmd
            ? { kind: "keyboard", status: () => "scripted", read: () => cmd, dispose: () => {} }
            : keyboard();
        },
        state: () => last,
        session: () => session,
      };
    }
    const onResize = () => view.resize();
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      worker.postMessage({ type: "stop" } satisfies ToWorker);
      worker.terminate();
      inputRef.current?.dispose();
      view.dispose();
    };
  }, []);

  useEffect(() => {
    if (viewRef.current) viewRef.current.camera = cam;
  }, [cam]);

  const newAttempt = () => {
    workerRef.current?.postMessage({ type: "reset" } satisfies ToWorker);
    setVerdict(null);
  };

  const chooseInput = async (k: InputKind) => {
    inputRef.current?.dispose();
    inputRef.current = keyboard();
    setKind(k);
    if (k === "gamepad") inputRef.current = gamepad();
    else if (k === "hand") {
      try {
        inputRef.current.dispose();
        inputRef.current = await hand();
      } catch (e) {
        setLoad(`Hand tracking failed to start: ${e instanceof Error ? e.message : String(e)}`);
        inputRef.current = keyboard();
        setKind("keyboard");
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyN") newAttempt();
      else if (e.code === "KeyK" && inputRef.current?.kind === "hand")
        (inputRef.current as HandInput).calibrate();
      else if (e.code === "KeyV") setCam((c) => (c === "side" ? "eyes" : "side"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const s = stats(PICK_BOWL.id, session);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const exportJson = () => {
    const blob = new Blob(
      [JSON.stringify({ task: PICK_BOWL, stats: s, measured: near, attempts: session }, null, 1)],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botville-teleop-${new Date().toISOString().slice(0, 19)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="teleop">
      <canvas ref={canvas} className="teleop-canvas" />
      <div className="teleop-top panel">
        <div className="row">
          <b>Teleop the G1: pick up the bowl</b>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => store.closeTeleop()}>
            Close (Esc)
          </button>
        </div>
        <div className="row">
          <span className="small muted">Input</span>
          <fieldset className="modes" aria-label="Teleop input">
            {(["keyboard", "gamepad", "hand"] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={kind === k ? "on" : ""}
                onClick={() => void chooseInput(k)}
              >
                {k === "hand" ? "Hand (webcam)" : k[0]?.toUpperCase() + k.slice(1)}
              </button>
            ))}
          </fieldset>
          <span className="small muted">View</span>
          <fieldset className="modes" aria-label="Teleop view (V)">
            {(["side", "eyes"] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={cam === c ? "on" : ""}
                onClick={() => setCam(c)}
              >
                {c === "side" ? "Side" : "Eyes"}
              </button>
            ))}
          </fieldset>
        </div>
        <div className="small muted" ref={hint} />
        <div className="teleop-status" ref={status} />
        <div className="small muted" ref={meter} />
        {verdict && (
          <div className={`teleop-verdict ${verdict.outcome === "done" ? "ok" : "bad"}`}>
            {verdict.outcome === "done" ? "Done" : "Not done"}: {verdict.why} (
            {verdict.t.toFixed(1)} s
            {verdict.misses
              ? `, ${verdict.misses} missed close${verdict.misses > 1 ? "s" : ""}`
              : ""}
            ). Press N for a new attempt.
          </div>
        )}
        <div className="small muted">{load}</div>
        {kind === "hand" && (
          <canvas ref={preview} className="teleop-preview" width={320} height={240} />
        )}
      </div>
      <div className="teleop-side panel">
        <b>Success monitor</b>
        <table className="spec-table teleop-table">
          <thead>
            <tr>
              <th />
              <th>You (teleop)</th>
              <th>G1 program (measured)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Success</td>
              <td>
                {s.done}/{s.attempts}
                {s.attempts > 0 && ` · ${pct(s.rate)} [${pct(s.ci95[0])}–${pct(s.ci95[1])}]`}
              </td>
              <td>{near ? `${near.ok}/${near.n} · ${pct(near.ok / near.n)}` : "–"}</td>
            </tr>
            <tr>
              <td>Mean time to done</td>
              <td>{s.meanDoneS !== null ? `${s.meanDoneS.toFixed(1)} s` : "–"}</td>
              <td>{near?.seconds ? `${near.seconds.p50.toFixed(1)} s motion` : "–"}</td>
            </tr>
            <tr>
              <td>Missed closes</td>
              <td>{s.misses}</td>
              <td>{near ? near.miss : "–"}</td>
            </tr>
          </tbody>
        </table>
        <div className="small muted">
          Outcomes:{" "}
          {Object.entries(s.outcomes)
            .filter(([, n]) => n > 0)
            .map(([k, n]) => `${k.replace("_", " ")} ${n}`)
            .join(" · ") || "none yet"}
          . 95% Wilson interval. Measured: the nearest situation ({near?.forwardM} m ahead,{" "}
          {near?.lateralM} m to the side), 20 rollouts of the G1's program in MuJoCo.
        </div>
        <div className="row">
          <button type="button" className="btn small primary" onClick={newAttempt}>
            New attempt (N)
          </button>
          <button type="button" className="btn small" onClick={exportJson}>
            Export JSON
          </button>
        </div>
        <div className="small muted">
          Live MuJoCo physics in your browser with the measured programs' grasp rule: the grasp
          holds when the closed pinch is within 2.5 cm of the rim. Keys: W/S A/D R/F move, hold
          Space to close, Shift fine, V view. Hand: pinch to close, move to steer, closer to the
          camera reaches forward, K re-centres. Camera frames stay in your browser.
        </div>
      </div>
    </div>
  );
}
