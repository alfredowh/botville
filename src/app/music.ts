// Background music: Botville's four generated tracks (public/audio, made by scripts/music.ts).
// The chosen track (Settings > Sound; "Night Charge" by default) plays on a loop, or all four in
// turn, with a quiet pause between plays, as cosy life-sims do. Browsers only play sound after the
// player has interacted with the page, so the music starts on the first click, tap or key press.
import { ALL_TRACKS, settings, type TrackChoice } from "./settings";

export const TRACKS = [
  { id: "night-charge", file: "night-charge.mp3", title: "Night Charge" },
  { id: "tidy-morning", file: "tidy-morning.mp3", title: "Tidy Morning" },
  { id: "sofa-bossa", file: "sofa-bossa.mp3", title: "Sofa Bossa" },
  { id: "watering-waltz", file: "watering-waltz.mp3", title: "Watering Waltz" },
] as const;
const PAUSE_MS = 8000;
const FADE_MS = 1200;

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

class Music {
  private audio: HTMLAudioElement | null = null;
  private index = 0;
  private choice: TrackChoice | null = null;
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

  /** follow the settings and page visibility: play, pause, change the volume or the track */
  private apply(): void {
    const s = settings.get();
    if (this.choice !== s.track) {
      // another track chosen: fade the old one out, start the new one from its beginning
      this.choice = s.track;
      this.index = startIndex(s.track);
      clearTimeout(this.gapTimer);
      const old = this.audio;
      this.audio = null;
      if (old) {
        old.onended = null;
        this.fadeTo(0, () => old.pause(), old);
      }
    }
    const want = this.unlocked && !s.muted && s.music && document.visibilityState === "visible";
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
      this.index = nextIndex(this.choice ?? ALL_TRACKS, this.index);
      this.gapTimer = setTimeout(() => this.apply(), PAUSE_MS);
    };
    this.audio = a;
    void a.play().catch(() => {});
    this.fadeTo(this.target());
    this.playing = t.title;
    this.notify();
  }

  /** fade `a` (the playing track by default) to volume `v` */
  private fadeTo(v: number, done?: () => void, a = this.audio): void {
    if (!a) return;
    if (a === this.audio) cancelAnimationFrame(this.fade ?? 0);
    const from = a.volume;
    const t0 = performance.now();
    const step = () => {
      const u = Math.min(1, (performance.now() - t0) / FADE_MS);
      a.volume = from + (v - from) * u;
      if (u < 1) {
        const id = requestAnimationFrame(step);
        if (a === this.audio) this.fade = id;
      } else done?.();
    };
    step();
  }
}

export const music = new Music();
