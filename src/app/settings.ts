// Player settings, kept in the browser (localStorage). Sound: mute all, background music (which
// track, its volume) and sound effects; vibration feedback while you drive the G1; time: fast
// forward while the resident is out. Sound and
// vibration are on by default; the music starts with "Night Charge".
import { useSyncExternalStore } from "react";

/** A background track by id (src/app/music.ts TRACKS), or every track in turn. */
export type TrackChoice = string;
export const ALL_TRACKS = "all";

export interface Settings {
  /** silence all sound (music and effects) without changing their own settings */
  muted: boolean;
  /** vibrate the phone while you drive the G1's hand (where the browser supports it) */
  vibration: boolean;
  music: boolean;
  /** 0..1 */
  musicVolume: number;
  /** the track to play (looped), or ALL_TRACKS */
  track: TrackChoice;
  /** short sounds for moments: a job done, a low battery, a drink request (src/app/sfx.ts) */
  sounds: boolean;
  /** run the house fast while the resident is out (at work, shopping), back to normal on return */
  fastWhileAway: boolean;
}

const KEY = "botville.settings.v1";
export const DEFAULTS: Settings = {
  muted: false,
  vibration: true,
  music: true,
  musicVolume: 0.35,
  track: "night-charge",
  sounds: true,
  fastWhileAway: true,
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      muted: typeof s.muted === "boolean" ? s.muted : DEFAULTS.muted,
      vibration: typeof s.vibration === "boolean" ? s.vibration : DEFAULTS.vibration,
      music: typeof s.music === "boolean" ? s.music : DEFAULTS.music,
      sounds: typeof s.sounds === "boolean" ? s.sounds : DEFAULTS.sounds,
      fastWhileAway:
        typeof s.fastWhileAway === "boolean" ? s.fastWhileAway : DEFAULTS.fastWhileAway,
      musicVolume:
        typeof s.musicVolume === "number"
          ? Math.max(0, Math.min(1, s.musicVolume))
          : DEFAULTS.musicVolume,
      track: typeof s.track === "string" && s.track ? s.track : DEFAULTS.track,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let current: Settings = load();
const listeners = new Set<() => void>();

export const settings = {
  get: (): Settings => current,
  set(patch: Partial<Settings>): void {
    current = { ...current, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // storage unavailable (private mode): the setting holds for this visit
    }
    for (const fn of listeners) fn();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function useSettings(): Settings {
  return useSyncExternalStore(settings.subscribe, settings.get);
}

/** The browser can vibrate (Android browsers can; iPhone browsers cannot). */
export const canVibrate = (): boolean => typeof navigator !== "undefined" && "vibrate" in navigator;
