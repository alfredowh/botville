// Sound effects for the moments that matter: a job done or failed, a drink request, a battery
// running low or charged, a robot asking for help, and in live physics the grasp catching and the
// hand changing drivers. Synthesised in the browser (Web Audio: soft bell tones through a gentle
// echo), so there are no sound files; original, made for Botville.
//
// `Cues` (pure, unit-tested) turns the simulation's log and the robots' batteries into cues;
// `sfx` plays them, when "Sound effects" is on in Settings (the default), sound is not muted and
// the page is visible.
import type { LogEvent } from "../core/types";
import { GESTURES } from "./music";
import { settings } from "./settings";

export type Cue =
  | "done"
  | "fail"
  | "request"
  | "lowBattery"
  | "charged"
  | "help"
  | "grasp"
  | "takeOver"
  | "giveBack";

/** A robot's battery as the cue watcher sees it. */
export interface BatteryView {
  id: string;
  battery: number;
}

/** below this a robot's battery is low (src/core/sim.ts LOW_BATTERY); charged at CHARGED */
export const LOW = 30;
export const CHARGED = 95;
/** the same cue at most this often (s): at high house speeds jobs finish in bursts */
export const MIN_GAP_S = 0.6;

const FROM_LOG: Partial<Record<LogEvent["kind"], Cue>> = {
  task_done: "done",
  task_fail: "fail",
  request_new: "request",
  help: "help",
};

/** Turns new log events and battery crossings into cues. */
export class Cues {
  /** the newest log event already looked at, and its time */
  private lastEvent: LogEvent | null = null;
  private lastT = Number.NEGATIVE_INFINITY;
  private started = false;
  private battery = new Map<string, number>();
  private last = new Map<Cue, number>();

  /** `events` is the simulation's log (oldest first, trimmed at the front); `now` is wall-clock
   * seconds, for the rate limit. What is in the log at the first call (a loaded home) is not
   * played, nor a new home's log. */
  update(events: readonly LogEvent[], robots: readonly BatteryView[], now: number): Cue[] {
    const out: Cue[] = [];
    const newest = events[events.length - 1] ?? null;
    let fresh: readonly LogEvent[] = [];
    if (this.started && newest && newest !== this.lastEvent) {
      const i = this.lastEvent ? events.lastIndexOf(this.lastEvent) : -1;
      if (i >= 0) fresh = events.slice(i + 1);
      else if (newest.t >= this.lastT) fresh = events.filter((e) => e.t > this.lastT);
      else this.battery.clear(); // the clock went back: another home was loaded
    }
    for (const e of fresh) {
      const c = FROM_LOG[e.kind];
      // jobs a robot does for itself (charging, docking) are not worth a chime
      if (c && !(c === "done" && /^(Charg|Dock|Return|Back to its spot)/.test(e.msg))) out.push(c);
    }
    this.started = true;
    this.lastEvent = newest;
    this.lastT = newest?.t ?? Number.NEGATIVE_INFINITY;
    for (const r of robots) {
      const was = this.battery.get(r.id);
      if (was !== undefined) {
        if (was >= LOW && r.battery < LOW) out.push("lowBattery");
        if (was < CHARGED && r.battery >= CHARGED) out.push("charged");
      }
      this.battery.set(r.id, r.battery);
    }
    return this.limit(out, now);
  }

  /** a cue from the app itself (live physics), through the same rate limit */
  direct(c: Cue, now: number): Cue[] {
    return this.limit([c], now);
  }

  private limit(cues: Cue[], now: number): Cue[] {
    const out: Cue[] = [];
    for (const c of new Set(cues)) {
      const t = this.last.get(c);
      if (t !== undefined && now - t < MIN_GAP_S) continue;
      this.last.set(c, now);
      out.push(c);
    }
    return out;
  }
}

// ------------------------------------------------------------------ the sounds

/** One note: frequency (Hz), start (s after the cue), length (s), level, bell partials on/off. */
interface Note {
  f: number;
  at: number;
  len: number;
  gain: number;
  bell?: boolean;
}

const N = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Each cue as notes. Bright and rising for good news, warm and falling for trouble, short. */
export const SOUNDS: Record<Cue, Note[]> = {
  // a two-note chime, a fourth up (G5 -> C6)
  done: [
    { f: N(79), at: 0, len: 0.5, gain: 0.5, bell: true },
    { f: N(84), at: 0.11, len: 0.9, gain: 0.55, bell: true },
  ],
  // a soft falling minor third (E5 -> C#5), muted
  fail: [
    { f: N(76), at: 0, len: 0.35, gain: 0.35 },
    { f: N(73), at: 0.16, len: 0.6, gain: 0.35 },
  ],
  // a doorbell: high, then a third lower (B5 -> G5)
  request: [
    { f: N(83), at: 0, len: 0.6, gain: 0.45, bell: true },
    { f: N(79), at: 0.28, len: 1.0, gain: 0.45, bell: true },
  ],
  // three warm notes down (A4 F4 D4)
  lowBattery: [
    { f: N(69), at: 0, len: 0.3, gain: 0.4 },
    { f: N(65), at: 0.17, len: 0.3, gain: 0.4 },
    { f: N(62), at: 0.34, len: 0.7, gain: 0.45 },
  ],
  // a rising arpeggio (C5 E5 G5 C6)
  charged: [
    { f: N(72), at: 0, len: 0.35, gain: 0.3, bell: true },
    { f: N(76), at: 0.08, len: 0.35, gain: 0.3, bell: true },
    { f: N(79), at: 0.16, len: 0.35, gain: 0.3, bell: true },
    { f: N(84), at: 0.24, len: 0.8, gain: 0.35, bell: true },
  ],
  // two soft pulses on one note (D5), asking for attention
  help: [
    { f: N(74), at: 0, len: 0.22, gain: 0.4 },
    { f: N(74), at: 0.26, len: 0.4, gain: 0.4 },
  ],
  // a short wooden tick
  grasp: [{ f: N(88), at: 0, len: 0.08, gain: 0.35 }],
  takeOver: [
    { f: N(67), at: 0, len: 0.12, gain: 0.3 },
    { f: N(74), at: 0.06, len: 0.25, gain: 0.3 },
  ],
  giveBack: [
    { f: N(74), at: 0, len: 0.12, gain: 0.3 },
    { f: N(67), at: 0.06, len: 0.25, gain: 0.3 },
  ],
};

class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private cues = new Cues();
  private unlocked = false;

  init(): void {
    // phones only let a page start sound from a finished tap or a key press: create and wake the
    // audio engine there, and keep trying on each gesture until it runs
    const gesture = () => {
      this.unlocked = true;
      const ctx = this.context();
      if (!ctx) return;
      const done = () => {
        if (ctx.state !== "running") return;
        for (const e of GESTURES) window.removeEventListener(e, gesture);
      };
      if (ctx.state === "running") done();
      else void ctx.resume().then(done, () => {});
      // older iPhones also want a sound started inside the tap: a silent one-sample buffer
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      src.connect(ctx.destination);
      src.start();
    };
    for (const e of GESTURES) window.addEventListener(e, gesture);
  }

  /** Called every frame with the house: plays the cues of what just happened. */
  watch(events: readonly LogEvent[], robots: readonly BatteryView[]): void {
    for (const c of this.cues.update(events, robots, performance.now() / 1000)) this.play(c);
  }

  /** A cue from the app (live physics). */
  cue(c: Cue): void {
    for (const k of this.cues.direct(c, performance.now() / 1000)) this.play(k);
  }

  /** the audio engine and its gentle chain (soft top end, then a short echo for air) */
  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const out = ctx.createGain();
    out.gain.value = 0.22;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 5000;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.19;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    out.connect(tone);
    tone.connect(ctx.destination);
    tone.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(ctx.destination);
    this.ctx = ctx;
    this.out = out;
    return ctx;
  }

  private ready(): boolean {
    const s = settings.get();
    if (!this.unlocked || s.muted || !s.sounds || document.visibilityState !== "visible")
      return false;
    const ctx = this.context();
    if (!ctx) return false;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return true;
  }

  play(c: Cue): void {
    if (!this.ready() || !this.ctx || !this.out) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.01;
    for (const n of SOUNDS[c]) {
      const start = t0 + n.at;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(n.gain, start + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0005, start + n.len);
      env.connect(this.out);
      // a sine body, a quiet octave, and for bells an inharmonic partial that fades first
      const partials: [number, number, number][] = [
        [1, 1, 1],
        [2, 0.18, 0.6],
        ...(n.bell ? ([[2.76, 0.12, 0.35]] as [number, number, number][]) : []),
      ];
      for (const [ratio, level, decay] of partials) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = n.f * ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, start);
        g.gain.exponentialRampToValueAtTime(0.001, start + n.len * decay);
        o.connect(g);
        g.connect(env);
        o.start(start);
        o.stop(start + n.len + 0.05);
      }
    }
  }
}

export const sfx = new Sfx();
