// Fast forward while the residents are out: at work or shopping nobody is home to watch, so the
// house runs at AWAY_SPEED until someone comes back (settings.fastWhileAway). Pure, so it is
// unit-tested.
import type { ResidentState } from "../core/resident";

/** how fast the house runs while the residents are out, at least */
export const AWAY_SPEED = 10;

const where = (p: ResidentState) => (p.activity === "shop" ? "out shopping" : "at work");

/** "Miko is at work", "Miko and Mika are at work", "Miko is at work, Mika is out shopping". */
export function awayWords(ps: ResidentState[]): string {
  const places = new Set(ps.map(where));
  if (places.size === 1) {
    const names = ps.map((p) => p.name);
    const who =
      names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    return `${who} ${ps.length > 1 ? "are" : "is"} ${where(ps[0] as ResidentState)}`;
  }
  return ps.map((p) => `${p.name} is ${where(p)}`).join(", ");
}

/** The speed the house runs at instead of the chosen one while every resident is out, and why;
 * null when the chosen speed holds (someone is home, nobody lives here, the house is paused or
 * already faster, the setting is off, or build mode). */
export function awayFastForward(
  residents: ResidentState[],
  speed: number,
  mode: string,
  enabled: boolean,
): { speed: number; why: string } | null {
  if (residents.length === 0 || !residents.every((p) => p.away)) return null;
  if (!enabled || mode !== "live" || speed <= 0 || speed >= AWAY_SPEED) return null;
  return { speed: AWAY_SPEED, why: awayWords(residents) };
}
