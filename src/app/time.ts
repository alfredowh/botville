// Fast forward while the resident is out: at work or shopping nobody is home to watch, so the house
// runs at AWAY_SPEED until they come back (settings.fastWhileAway). Pure, so it is unit-tested.
import type { ResidentState } from "../core/resident";

/** how fast the house runs while the resident is out, at least */
export const AWAY_SPEED = 10;

/** The speed the house runs at instead of the chosen one while the resident is out, and why;
 * null when the chosen speed holds (they are home, the house is paused or already faster, the
 * setting is off, or build mode). */
export function awayFastForward(
  resident: ResidentState | null | undefined,
  speed: number,
  mode: string,
  enabled: boolean,
): { speed: number; why: string } | null {
  if (!resident?.away || !enabled || mode !== "live" || speed <= 0 || speed >= AWAY_SPEED)
    return null;
  return {
    speed: AWAY_SPEED,
    why: `${resident.name} is ${resident.activity === "shop" ? "out shopping" : "at work"}`,
  };
}
