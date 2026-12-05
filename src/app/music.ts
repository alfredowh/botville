// Background music: Botville's two generated tracks (public/audio, made by scripts/music.ts) in
// turn, with a quiet pause between them, as cosy life-sims do. Browsers only play sound after the
// player has interacted with the page, so the music starts on the first click, tap or key press.
import { settings } from "./settings";

export const TRACKS = [
  { file: "tidy-morning.mp3", title: "Tidy Morning" },
  { file: "sofa-bossa.mp3", title: "Sofa Bossa" },
] as const;
const PAUSE_MS = 8000;
const FADE_MS = 1200;

class Music {
  private audio: HTMLAudioElement | null = null;
  private index = 0;
  private unlocked = false;
  private gapTimer: ReturnType<typeof setTimeout> | undefined;
  private fade: number | undefined;
  /** title of the track playing, for the settings panel */
  playing: string | null = null;
  private listeners = new Set<() => void>();

  init(): void {
    const unlock = () => {
      this.unlocked = true;
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      this.apply();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    settings.subscribe(() => this.apply());
    document.addEventListener("visibilitychange", () => this.apply());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private target(): number {
    return settings.get().musicVolume;
  }

  /** follow the settings and page visibility: play, pause or change the volume */
  private apply(): void {
    const s = settings.get();
    const want = this.unlocked && s.music && document.visibilityState === "visible";
    if (!want) {
      clearTimeout(this.gapTimer);
      if (this.audio && !this.audio.paused) this.fadeTo(0, () => this.audio?.pause());
      this.playing = null;
      this.notify();
      return;
    }
    if (!this.audio) this.start();
    else if (this.audio.paused) {
      void this.audio.play().catch(() => {});
      this.fadeTo(this.target());
      this.playing = TRACKS[this.index]?.title ?? null;
      this.notify();
    } else this.fadeTo(this.target());
  }

  private start(): void {
    const t = TRACKS[this.index];
    if (!t) return;
    const a = new Audio(`${import.meta.env.BASE_URL}audio/${t.file}`);
    a.volume = 0;
    a.onended = () => {
      this.audio = null;
      this.playing = null;
      this.notify();
      this.index = (this.index + 1) % TRACKS.length;
      this.gapTimer = setTimeout(() => this.apply(), PAUSE_MS);
    };
    this.audio = a;
    void a.play().catch(() => {});
    this.fadeTo(this.target());
    this.playing = t.title;
    this.notify();
  }

  private fadeTo(v: number, done?: () => void): void {
    const a = this.audio;
    if (!a) return;
    cancelAnimationFrame(this.fade ?? 0);
    const from = a.volume;
    const t0 = performance.now();
    const step = () => {
      const u = Math.min(1, (performance.now() - t0) / FADE_MS);
      a.volume = from + (v - from) * u;
      if (u < 1) this.fade = requestAnimationFrame(step);
      else done?.();
    };
    step();
  }
}

export const music = new Music();
