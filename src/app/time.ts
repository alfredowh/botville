// Speed up while the residents are out: at work or shopping nobody is home to watch, so when the
// last one leaves the speed buttons switch to Fastest (settings.fastWhileAway); the player can
// slow it down again. When someone comes back, the speed from before returns, unless the player
// changed it meanwhile. Pure, so it is unit-tested.
import type { ResidentState } from "../core/resident";

/** the speed the house switches to when everyone is out: the Fastest button */
export const AWAY_SPEED = 100;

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

/** Is everyone who lives here out (and someone lives here)? */
export function everyoneOut(residents: ResidentState[]): boolean {
  return residents.length > 0 && residents.every((p) => p.away);
}

export interface AwayChange {
  /** the speed to set */
  speed: number;
  /** the speed to return to when someone is back; null when nothing is to be undone */
  before: number | null;
  /** what to tell the player, if anything */
  toast: string | null;
}

/** What happens to the speed when the house empties (out) or someone comes back (!out), given
 * the speed now and the one from before the house sped up (null if it did not). Null: no change.
 * It speeds up only in live mode, running (not paused), slower than AWAY_SPEED, with the
 * setting on. */
export function awaySpeedChange(
  residents: ResidentState[],
  out: boolean,
  speed: number,
  before: number | null,
  mode: string,
  enabled: boolean,
): AwayChange | null {
  if (out) {
    if (!enabled || mode !== "live" || speed <= 0 || speed >= AWAY_SPEED) return null;
    return {
      speed: AWAY_SPEED,
      before: speed,
      toast: `${awayWords(residents)}: time runs at Fastest until someone is back (Normal slows it down)`,
    };
  }
  if (before === null) return null;
  const back = residents.find((p) => !p.away);
  // the player changed the speed while they were out: keep that choice
  if (speed !== AWAY_SPEED) return { speed, before: null, toast: null };
  return {
    speed: before,
    before: null,
    toast: `${back?.name ?? "Someone"} is back: time runs at ×${before} again`,
  };
}
