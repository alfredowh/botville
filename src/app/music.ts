// Background music: Botville's four generated tracks (public/audio, made by scripts/music.ts).
// The chosen track (Settings > Sound; "Night Charge" by default) plays on a loop, or all four in
// turn, without a break: each play crossfades into the next (Web Audio, scheduled on the audio
// clock), so the loop is not heard. It tries to start as soon as the page opens; most browsers
// refuse sound before the player's first interaction, so then it starts on the first tap, click
// or key press (on a first visit: the welcome card's Start), and every later one tries again
// until it plays.
import { ALL_TRACKS, settings, type TrackChoice } from "./settings";

export const TRACKS = [
  { id: "night-charge", file: "night-charge.mp3", title: "Night Charge" },
  { id: "tidy-morning", file: "tidy-morning.mp3", title: "Tidy Morning" },
  { id: "sofa-bossa", file: "sofa-bossa.mp3", title: "Sofa Bossa" },
  { id: "watering-waltz", file: "watering-waltz.mp3", title: "Watering Waltz" },
] as const;
/** how long the end of one play and the start of the next overlap (s): the loop is not heard */
export const CROSSFADE_S = 4;
const FADE_S = 1.2;

/** When (seconds into a play of `duration` seconds) the next play starts, fading in while this
 * one fades out over `xfade` seconds. */
export function crossfadeAt(duration: number, xfade = CROSSFADE_S): number {
  return Math.max(0, duration - Math.min(xfade, duration / 3));
}

/** Where a choice starts: its track, or the first track for "all" (or an unknown id). */
export function startIndex(choice: TrackChoice): number {
  return Math.max(
    0,
    TRACKS.findIndex((t) => t.id === choice),
  );
}

/** The track after `index` has ended: the same one again, or the next for "all". */
export function nextIndex(choice: TrackChoice, index: number): number {
  return choice === ALL_TRACKS ? (index + 1) % TRACKS.length : startIndex(choice);
}

/** Events that let a page start sound. On phones a touch counts when it ends (pointerup,
 * touchend, click), not when it starts, so pointerdown alone is not enough. */
export const GESTURES = ["pointerup", "touchend", "click", "keydown"] as const;

interface Play {
  src: AudioBufferSourceNode;
  gain: GainNode;
  index: number;
  /** audio-clock time it started */
  start: number;
}

class Music {
  private ctx: AudioContext | null = null;
  /** the music's volume (settings), above each play's own fade */
  private master: GainNode | null = null;
  private buffers = new Map<number, Promise<AudioBuffer>>();
  private current: Play | null = null;
  private next: ReturnType<typeof setTimeout> | undefined;
  private index = 0;
  private choice: TrackChoice | null = null;
  /** title of the track playing, for the settings panel */
  playing: string | null = null;
  private listeners = new Set<() => void>();
  private onGesture = () => this.apply();
  private starting = false;

  init(): void {
    // every gesture retries until a track has really started (a refused start waits for the next)
    for (const e of GESTURES) window.addEventListener(e, this.onGesture);
    settings.subscribe(() => this.apply());
    document.addEventListener("visibilitychange", () => this.apply());
    this.apply(); // where the browser allows sound without a tap, the music starts right away
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const C =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    this.ctx = new C();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  private buffer(i: number): Promise<AudioBuffer> {
    let b = this.buffers.get(i);
    const t = TRACKS[i];
    const ctx = this.ctx;
    if (!b && t && ctx) {
      b = fetch(`${import.meta.env.BASE_URL}audio/${t.file}`)
        .then((r) => r.arrayBuffer())
        .then((a) => ctx.decodeAudioData(a));
      b.catch(() => this.buffers.delete(i));
      this.buffers.set(i, b);
    }
    return b ?? Promise.reject(new Error("no audio"));
  }

  /** Fetch and decode the track the music will start with, before the first tap (the loading
   * screen waits for it), so the tap starts it without a pause. Resolves when it is ready. */
  preload(): Promise<void> {
    const s = settings.get();
    if (s.muted || !s.music || !this.context()) return Promise.resolve();
    return this.buffer(this.choice === null ? startIndex(s.track) : this.index).then(() => {});
  }

  /** ramp the music's volume to `v` */
  private volume(v: number, s = FADE_S): void {
    const g = this.master?.gain;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(v, now + s);
  }

  /** follow the settings and page visibility: play, pause, change the volume or the track */
  private apply(): void {
    const s = settings.get();
    const want = !s.muted && s.music && document.visibilityState === "visible";
    const ctx = this.context();
    if (!ctx) return;
    if (!want) {
      this.volume(0);
      if (this.playing) {
        this.playing = null;
        this.notify();
      }
      // let the fade finish, then stop the clock (the plays wait where they are)
      setTimeout(
        () => {
          const t = settings.get();
          if (t.muted || !t.music || document.visibilityState !== "visible") void ctx.suspend();
        },
        FADE_S * 1000 + 100,
      );
      return;
    }
    if (this.choice !== s.track) {
      // another track chosen: fade the old one out, start the new one from its beginning
      const first = this.choice === null;
      this.choice = s.track;
      this.index = startIndex(s.track);
      if (!first && this.current) {
        this.stopCurrent(FADE_S);
        this.current = null;
      }
    }
    void ctx.resume().then(
      () => {
        for (const e of GESTURES) window.removeEventListener(e, this.onGesture);
        this.volume(this.target());
        if (!this.current) void this.startPlay(this.index, FADE_S);
        else this.title();
      },
      () => {
        // refused (no gesture yet that the browser accepts): the next tap or key tries again
      },
    );
  }

  private target(): number {
    return settings.get().musicVolume;
  }

  private title(): void {
    const t = this.current ? TRACKS[this.current.index] : undefined;
    const now = t ? t.title : null;
    if (now !== this.playing) {
      this.playing = now;
      this.notify();
    }
  }

  private stopCurrent(fade: number): void {
    const c = this.current;
    const ctx = this.ctx;
    if (!c || !ctx) return;
    const now = ctx.currentTime;
    c.gain.gain.cancelScheduledValues(now);
    c.gain.gain.setValueAtTime(c.gain.gain.value, now);
    c.gain.gain.linearRampToValueAtTime(0, now + fade);
    c.src.stop(now + fade + 0.05);
    clearTimeout(this.next);
  }

  /** Start track `i` now, fading in over `fade` s, and schedule the crossfade into the next. */
  private async startPlay(i: number, fade: number): Promise<void> {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.starting) return;
    this.starting = true;
    let buf: AudioBuffer;
    try {
      buf = await this.buffer(i);
    } catch {
      this.starting = false;
      return;
    }
    this.starting = false;
    if (i !== this.index || this.current) {
      // another track was chosen while this one loaded: that one starts instead
      if (!this.current) void this.startPlay(this.index, fade);
      return;
    }
    const gain = ctx.createGain();
    gain.connect(master);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(gain);
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    src.start(now);
    const play: Play = { src, gain, index: i, start: now };
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
    };
    this.current = play;
    this.title();
    this.scheduleNext(play, buf.duration);
  }

  /** Shortly before the crossfade point, start the next play so the two overlap. */
  private scheduleNext(play: Play, duration: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    clearTimeout(this.next);
    const at = play.start + crossfadeAt(duration);
    const check = () => {
      if (this.current !== play || !this.ctx) return;
      const left = at - this.ctx.currentTime;
      // the audio clock stops while the music is paused: wait for it, in short steps
      if (left > 0.05) {
        this.next = setTimeout(check, Math.min(1000, left * 1000));
        return;
      }
      const xfade = duration - crossfadeAt(duration);
      this.stopCurrent(xfade);
      this.current = null;
      this.index = nextIndex(this.choice ?? ALL_TRACKS, play.index);
      void this.startPlay(this.index, xfade);
    };
    check();
  }
}

export const music = new Music();
