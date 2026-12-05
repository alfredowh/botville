// Background music: Botville's four generated tracks (public/audio, made by scripts/music.ts).
// The chosen track (Settings > Sound; "Night Charge" by default) plays on a loop, or all four in
// turn, with a quiet pause between plays, as cosy life-sims do. It tries to start as soon as the page
// opens; most browsers refuse sound before the player's first interaction, so then it starts on
// the first tap, click or key press (on a first visit: the welcome card's Start), and every later
// one tries again until it plays.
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

/** Events that let a page start sound. On phones a touch counts when it ends (pointerup,
 * touchend, click), not when it starts, so pointerdown alone is not enough. */
export const GESTURES = ["pointerup", "touchend", "click", "keydown"] as const;

class Music {
  /** one audio element for every track: iPhones only let an element play later on if it was
   * first started inside a tap */
  private el: HTMLAudioElement | null = null;
  /** the track whose file is in `el` */
  private loaded: number | null = null;
  private index = 0;
  private choice: TrackChoice | null = null;
  /** fading out the old track before the new one starts */
  private switching = false;
  private gapTimer: ReturnType<typeof setTimeout> | undefined;
  private fade: number | undefined;
  /** title of the track playing, for the settings panel */
  playing: string | null = null;
  private listeners = new Set<() => void>();
  private onGesture = () => this.apply();

  init(): void {
    // every gesture retries until a track has really started (a refused play waits for the next)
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

  private target(): number {
    return settings.get().musicVolume;
  }

  /** follow the settings and page visibility: play, pause, change the volume or the track */
  private apply(): void {
    if (this.switching) return;
    const s = settings.get();
    const el = this.el;
    if (this.choice !== s.track) {
      // another track chosen: fade the old one out, then start the new one from its beginning
      this.choice = s.track;
      this.index = startIndex(s.track);
      clearTimeout(this.gapTimer);
      if (el && !el.paused) {
        this.switching = true;
        this.fadeTo(0, () => {
          el.pause();
          this.switching = false;
          this.apply();
        });
        return;
      }
    }
    const want = !s.muted && s.music && document.visibilityState === "visible";
    if (!want) {
      clearTimeout(this.gapTimer);
      if (el && !el.paused) this.fadeTo(0, () => el.pause());
      if (this.playing) {
        this.playing = null;
        this.notify();
      }
      return;
    }
    this.play();
  }

  private play(): void {
    const el = this.element();
    const t = TRACKS[this.index];
    if (!t) return;
    if (this.loaded !== this.index) {
      el.src = `${import.meta.env.BASE_URL}audio/${t.file}`;
      el.volume = 0;
      this.loaded = this.index;
    }
    if (!el.paused) {
      this.fadeTo(this.target());
      return;
    }
    el.play().then(
      () => {
        for (const e of GESTURES) window.removeEventListener(e, this.onGesture);
        this.playing = t.title;
        this.notify();
        this.fadeTo(this.target());
      },
      () => {
        // refused (no gesture yet that the browser accepts): the next tap or key tries again
        this.playing = null;
        this.notify();
      },
    );
  }

  private element(): HTMLAudioElement {
    if (this.el) return this.el;
    const el = new Audio();
    el.preload = "auto";
    el.onended = () => {
      this.playing = null;
      this.notify();
      this.index = nextIndex(this.choice ?? ALL_TRACKS, this.index);
      this.gapTimer = setTimeout(() => this.apply(), PAUSE_MS);
    };
    this.el = el;
    return el;
  }

  /** fade the music to volume `v` */
  private fadeTo(v: number, done?: () => void): void {
    const a = this.el;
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
