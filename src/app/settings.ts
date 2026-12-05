// Player settings, kept in the browser (localStorage): vibration feedback while you drive the G1,
// background music and its volume. Vibration and music are on by default.
import { useSyncExternalStore } from "react";

export interface Settings {
  /** vibrate the phone while you drive the G1's hand (where the browser supports it) */
  vibration: boolean;
  music: boolean;
  /** 0..1 */
  musicVolume: number;
}

const KEY = "botville.settings.v1";
export const DEFAULTS: Settings = { vibration: true, music: true, musicVolume: 0.35 };

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      vibration: typeof s.vibration === "boolean" ? s.vibration : DEFAULTS.vibration,
      music: typeof s.music === "boolean" ? s.music : DEFAULTS.music,
      musicVolume:
        typeof s.musicVolume === "number"
          ? Math.max(0, Math.min(1, s.musicVolume))
          : DEFAULTS.musicVolume,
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
