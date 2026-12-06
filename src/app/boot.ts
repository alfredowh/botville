// The loading screen (index.html #boot): the logo beats while the home loads (the G1 model and
// the first music track), then it gets out of the way. Browsers play sound only after a tap or a
// key, so when the music is on it ends with "Tap to start", and that tap starts the music right
// away (the track is already decoded). It ends by itself when that tap is not needed: on a first
// visit (the welcome's Start is the tap) or with the music off.
import { useProgress } from "@react-three/drei";
import { music } from "./music";
import { settings } from "./settings";

export type BootEnd = "tap" | "auto";

/** How the loading screen ends: with a tap when that tap is what starts the music. */
export function bootEnd(s: { muted: boolean; music: boolean }, firstVisit: boolean): BootEnd {
  return firstVisit || s.muted || !s.music ? "auto" : "tap";
}

/** Is the scene loaded? three.js loaders report through drei's progress store; with nothing to
 * load (a home without robots) it counts as loaded after a moment. */
export function sceneLoaded(
  p: { active: boolean; loaded: number; total: number },
  elapsedMs: number,
): boolean {
  if (p.total > 0) return !p.active && p.loaded >= p.total;
  return elapsedMs > 1500;
}

const GIVE_UP_MS = 15000; // a slow or failed load never keeps the game hidden

function withTimeout(p: Promise<unknown>, ms: number): Promise<unknown> {
  return Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
}

/** Start watching; `firstVisit`: the welcome dialog shows (its Start button is the tap). */
export function boot(firstVisit: boolean): void {
  const el = document.getElementById("boot");
  if (!el) return;
  const t0 = performance.now();
  const scene = new Promise<void>((resolve) => {
    const tick = () => {
      const ms = performance.now() - t0;
      if (sceneLoaded(useProgress.getState(), ms) || ms > GIVE_UP_MS) resolve();
      else setTimeout(tick, 150);
    };
    tick();
  });
  void Promise.all([scene, withTimeout(music.preload(), 8000)]).then(() => {
    const end = bootEnd(settings.get(), firstVisit);
    el.classList.add("ready", end);
    const hide = () => {
      el.classList.add("out");
      setTimeout(() => el.remove(), 450);
    };
    if (end === "auto") {
      hide();
      return;
    }
    const button = el.querySelector("button");
    button?.focus();
    // the click (or a key) also reaches the music's gesture listener, which starts the track
    el.addEventListener("click", hide, { once: true });
    window.addEventListener("keydown", hide, { once: true });
  });
}
