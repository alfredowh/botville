// The live-physics panel in the house view: which skill runs in live physics, the program with the
// line being executed, who drives the hand (the program or you), the inputs, the verdict, and this
// session's live results next to the measured rate of the same situation.
import { useEffect, useRef, useState } from "react";
import { MODELS } from "../../core/measured";
import { SKILLS } from "../../core/skills";
import { stats } from "../../core/teleop";
import g1 from "../../data/g1/skills.json";
import { store, useStore } from "../store";
import type { Input, InputKind } from "../teleop/command";
import { type HandInput, hand } from "../teleop/hand";
import { gamepad, KEYS_HINT, keyboard } from "../teleop/input";
import { TouchControls } from "../teleop/TouchControls";
import { type TouchInput, touch } from "../teleop/touch";
import { InfoButton } from "../ui/BottomBar";
import { LIVE_CAMERAS, live, useLive } from "./controller";

const SOURCES = g1.skills as Record<string, { source?: string }>;
const INPUTS: { kind: InputKind; label: string }[] = [
  { kind: "keyboard", label: "Keys" },
  { kind: "gamepad", label: "Gamepad" },
  { kind: "hand", label: "Hand (webcam)" },
  { kind: "touch", label: "Touch" },
];
const HINT: Record<InputKind, string> = {
  keyboard: KEYS_HINT,
  gamepad: "left stick move · right stick up/down · right trigger close",
  hand: "pinch to close · move to steer · closer to the camera reaches forward · K re-centres",
  touch: "drag on the scene to move the hand · Reach slider for depth · Open / Grip / Close",
};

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

/** The webcam picture, mirrored like a selfie, with the tracked hand drawn on it. */
function drawPreview(c: HTMLCanvasElement, h: HandInput): void {
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const W = c.width;
  const H = c.height;
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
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
  }
  ctx.restore();
}

async function makeInput(
  kind: InputKind,
  ready: [number, number, number] | undefined,
  arms: 1 | 2,
): Promise<Input> {
  if (kind === "gamepad") return gamepad();
  if (kind === "hand") return hand(ready);
  if (kind === "touch") {
    const el = document.querySelector<HTMLElement>(".stage");
    if (!el) throw new Error("no scene to touch");
    el.querySelector("canvas")?.setAttribute("data-touch-drag", "");
    return touch(el, { arms, basis: () => live.basis() });
  }
  return keyboard();
}

export function LivePanel() {
  const lv = useLive();
  const { ui } = useStore();
  const v = lv.view;
  const arms: 1 | 2 = v?.meta?.two_arm ? 2 : 1;
  const status = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const code = useRef<HTMLOListElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState("");
  const [idleInfo, setIdleInfo] = useState(false);
  const [hint, setHint] = useState(false);
  // phones: the program and the results start folded, so the strip leaves room for the scene
  const [wide] = useState(() => window.matchMedia("(min-width: 761px)").matches);

  // per-frame text and the executing line, without a React render per physics state
  useEffect(() => {
    let raf = 0;
    let lastLine = -1;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const st = live.view?.state;
      if (!st) return;
      if (status.current) status.current.textContent = live.view?.verdict ? "" : st.status;
      if (meter.current) {
        const w = st.water;
        const where = w
          ? `${w.can.toFixed(2)} l in the can${w.flow > 0 ? (w.into ? " · filling" : " · tap runs into the sink") : ""}${w.poured || w.spilled ? ` · ${w.poured.toFixed(2)} l into the pot, ${w.spilled.toFixed(2)} l spilled` : ""}`
          : `${(st.featureDist * 100).toFixed(1)} cm from the grip`;
        meter.current.textContent = `hand ${Math.round(st.closure * 100)}% closed${st.grasped ? " · holding" : ""} · ${where} · ${live.view?.stepsPerS ?? 0} steps/s · ${st.t.toFixed(1)} s`;
      }
      const line = st.line ?? -1;
      if (line !== lastLine && code.current) {
        lastLine = line;
        for (const [i, li] of [...code.current.children].entries())
          li.classList.toggle("on", i + 1 === line);
      }
      const inp = live.input;
      if (inp?.kind === "hand" && preview.current) drawPreview(preview.current, inp as HandInput);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, []);

  // touch drives one finger per hand in two-handed tasks: rebuild it when the task changes
  useEffect(() => {
    const inp = live.input;
    if (inp?.kind !== "touch" || (inp as TouchInput).arms === arms) return;
    void makeInput("touch", live.view?.meta?.ready, arms)
      .then((i) => live.setInput(i))
      .catch(() => live.setInput(keyboard()));
  }, [arms]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && live.input?.kind === "hand")
        (live.input as HandInput).calibrate();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const chooseInput = async (k: InputKind) => {
    setErr("");
    try {
      lv.setInput(await makeInput(k, v?.meta?.ready, arms));
    } catch (e) {
      setErr(
        `${k === "hand" ? "Hand tracking" : "Input"} failed to start: ${e instanceof Error ? e.message : String(e)}`,
      );
      lv.setInput(keyboard());
    }
  };

  if (!v) {
    // looking closely at a G1: a small indicator; its ⓘ says what will happen
    if (!LIVE_CAMERAS.has(ui.camera) || !ui.selectedRobot) return null;
    const mo = lv.measuredOnly;
    const measured = mo && store.sim.robot(ui.selectedRobot)?.attempt === mo.attempt ? mo : null;
    return (
      <div className="live-pill panel">
        <span className={`live-dot ${measured ? "rec" : "idle"}`} />
        <b>
          {measured
            ? `Recorded rollout: ${SKILLS[measured.attempt.skill]?.label ?? measured.attempt.skill}`
            : "Live physics: waiting for a job"}
        </b>
        <InfoButton label="About live physics" onClick={() => setIdleInfo(!idleInfo)} />
        {idleInfo && (
          <span className="live-pill-info small muted">
            {measured
              ? measured.why
              : "When this G1 starts a measured skill (dishes, the fridge, the dishwasher rack, handing a drink over, watering), it runs here in MuJoCo physics, and you can take over its hand (T)."}
          </span>
        )}
      </div>
    );
  }

  const st = v.state;
  const driving = st?.driver === "operator";
  const skill = v.attempt.skill;
  const src = (SOURCES[skill]?.source ?? "").replace(/\n$/, "").split("\n");
  const bin = v.attempt.bin;
  const mine = lv.session.filter((s) => s.skill === skill);
  const you = stats(mine.filter((s) => s.teleop));
  const prog = stats(mine.filter((s) => !s.teleop));
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const exportJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            note: "Live physics attempts of this session: the G1's measured skill programs in MuJoCo WebAssembly, some driven by a person (teleop). Robot numbers are measured in simulation; see docs/assumptions.md.",
            measuredBy: MODELS.g1?.generatedBy,
            attempts: lv.session,
          },
          null,
          1,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botville-live-${new Date().toISOString().slice(0, 19)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const touchInput = driving && lv.input?.kind === "touch" ? (lv.input as TouchInput) : null;
  const label = SKILLS[skill]?.label ?? skill;

  if (!ui.liveOpen)
    return (
      <div className="live-pill live-head panel">
        <span
          className={`live-dot ${v.verdict ? (v.verdict.outcome === "ok" ? "ok" : "bad") : ""}`}
        />
        <b>
          {v.verdict
            ? `${v.verdict.outcome === "ok" ? "Done" : "Not done"}: ${label}`
            : `Live: ${label}`}
        </b>
        <span className={`live-driver ${driving ? "you" : ""}`}>
          {driving ? "You drive" : "Program"}
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Show the live physics panel"
          title="Show the live physics panel"
          onClick={() => store.set({ liveOpen: true })}
        >
          ▾
        </button>
      </div>
    );

  return (
    <>
      <div className="live-panel panel">
        {/* the same line as the minimized panel, so its button stays where it was clicked */}
        <div className="live-head">
          <span
            className={`live-dot ${v.verdict ? (v.verdict.outcome === "ok" ? "ok" : "bad") : ""}`}
          />
          <b>Live: {label}</b>
          <span className={`live-driver ${driving ? "you" : ""}`}>
            {driving ? "You drive" : "Program"}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Minimize the live physics panel"
            title="Minimize"
            onClick={() => store.set({ liveOpen: false })}
          >
            ▴
          </button>
        </div>
        {!v.meta && <div className="small muted">{v.loading}</div>}
        {v.verdict ? (
          <div className={`live-verdict ${v.verdict.outcome === "ok" ? "ok" : "bad"}`}>
            {v.verdict.outcome === "ok" ? "Done" : "Not done"}: {v.verdict.why} (
            {v.verdict.t.toFixed(1)} s)
          </div>
        ) : (
          <>
            <div className="live-status" ref={status} />
            <div className="row">
              <button
                type="button"
                className={`btn small ${driving ? "" : "primary"}`}
                disabled={!st}
                onClick={() => lv.toggleDrive()}
              >
                {driving ? "Give back (T)" : "Take over (T)"}
              </button>
              <fieldset className="modes" aria-label="Input">
                {INPUTS.map((i) => (
                  <button
                    key={i.kind}
                    type="button"
                    className={lv.inputKind === i.kind && lv.input ? "on" : ""}
                    onClick={() => void chooseInput(i.kind)}
                  >
                    {i.label}
                  </button>
                ))}
              </fieldset>
              <InfoButton
                label={hint ? "Hide the description" : "How to drive"}
                onClick={() => setHint(!hint)}
              />
            </div>
            {hint && (
              <div className="setting-pop small" role="note">
                {driving
                  ? (lv.input?.status() ?? HINT[lv.inputKind])
                  : arms === 2
                    ? "Take over to drive both hands (the left one pushes the tap lever); give back and the program carries on."
                    : "Take over to drive the right hand; give back and the program carries on from where the hand is."}
              </div>
            )}
          </>
        )}
        {err && <div className="small bad-text">{err}</div>}
        <div className="small muted" ref={meter} />
        {lv.input?.kind === "hand" && (
          <canvas ref={preview} className="live-preview" width={240} height={180} />
        )}
        <details className="live-more" open={wide}>
          <summary>The program and the results</summary>
          <ol
            className={`live-code ${driving ? "idle" : ""}`}
            ref={code}
            aria-label="The skill's program"
          >
            {src.map((l, i) => (
              <li key={i}>{l || " "}</li>
            ))}
          </ol>
          <table className="spec-table live-table">
            <thead>
              <tr>
                <th>
                  Here (
                  {Object.entries(v.meta?.bin ?? {})
                    .map(([k, x]) => `${k} ${x}`)
                    .join(", ")}
                  )
                </th>
                <th>Success</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Measured (program, 20 rollouts)</td>
                <td>
                  {bin.ok}/{bin.n}
                </td>
              </tr>
              <tr>
                <td>Live, program drove</td>
                <td>{prog.attempts ? `${prog.ok}/${prog.attempts}` : "–"}</td>
              </tr>
              <tr>
                <td>Live, you drove</td>
                <td>
                  {you.attempts
                    ? `${you.ok}/${you.attempts} · ${pct(you.rate)} [${pct(you.ci95[0])}–${pct(you.ci95[1])}]`
                    : "–"}
                </td>
              </tr>
            </tbody>
          </table>
          <div className="row">
            <span className="small muted">
              Live: pelvis and legs held still, the hand follows a target (no motor torque limits);
              judged by the measurement's rule. Simulation, not a real robot.
            </span>
            <button
              type="button"
              className="btn small"
              onClick={exportJson}
              disabled={!lv.session.length}
            >
              Export
            </button>
          </div>
        </details>
      </div>
      {touchInput && (
        <div className="live-touch">
          <TouchControls
            input={touchInput}
            arms={touchInput.arms}
            pour={v?.meta?.item === "wcan"}
          />
        </div>
      )}
    </>
  );
}
