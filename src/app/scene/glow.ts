// A soft round glow (a radial gradient), drawn once and shared by the floating symbols above the
// residents (mood orbs) and the robots (faceted status orbs), added on top of the scene (additive light).
import { CanvasTexture, Color } from "three";

let tex: CanvasTexture | null = null;

export function glowTexture(): CanvasTexture {
  if (tex) return tex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.25, "rgba(255,255,255,0.55)");
    r.addColorStop(0.6, "rgba(255,255,255,0.12)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
  }
  tex = new CanvasTexture(c);
  return tex;
}

/** Mood colours, from miserable to very happy: rose, coral, butter, mint, aqua. */
const MOOD_STOPS: [number, Color][] = [
  [10, new Color("#ff5f8a")],
  [30, new Color("#ff9a6c")],
  [50, new Color("#ffd66e")],
  [70, new Color("#72e8a4")],
  [90, new Color("#4fe3f0")],
];

/** The mood orb's colour for a mood of 0 to 100 (blended between the stops). */
export function moodColor(mood: number, out = new Color()): Color {
  const first = MOOD_STOPS[0] as [number, Color];
  const last = MOOD_STOPS[MOOD_STOPS.length - 1] as [number, Color];
  if (mood <= first[0]) return out.copy(first[1]);
  if (mood >= last[0]) return out.copy(last[1]);
  for (let i = 1; i < MOOD_STOPS.length; i++) {
    const [b, cb] = MOOD_STOPS[i] as [number, Color];
    const [a, ca] = MOOD_STOPS[i - 1] as [number, Color];
    if (mood <= b) return out.lerpColors(ca, cb, (mood - a) / (b - a));
  }
  return out.copy(last[1]);
}
