// The loading screen (index.html #boot): only when loading takes a while (it fades in after half a
// second, so a quick load never shows it), the logo beats until the home is loaded, then it goes.
// Meanwhile the first music track is fetched and decoded, so the music starts the moment the
// player first taps or presses a key (browsers play sound only after that); it does not hold the
// screen, since it could not play before that tap anyway.
import { useProgress } from "@react-three/drei";
import { music } from "./music";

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

/** Watch the loading and take the screen away when it is done. */
export function boot(): void {
  void music.preload().catch(() => undefined);
  const el = document.getElementById("boot");
  if (!el) return;
  const t0 = performance.now();
  const tick = () => {
    const ms = performance.now() - t0;
    if (!sceneLoaded(useProgress.getState(), ms) && ms < GIVE_UP_MS) {
      setTimeout(tick, 120);
      return;
    }
    const shown = Number.parseFloat(getComputedStyle(el).opacity) > 0;
    if (!shown || typeof el.animate !== "function") {
      el.remove();
      return;
    }
    el.style.animation = "none";
    el.style.visibility = "visible";
    el.style.pointerEvents = "none";
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, easing: "ease" }).finished.then(
      () => el.remove(),
      () => el.remove(),
    );
  };
  tick();
}
