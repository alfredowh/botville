// Settings: vibration while you drive the G1, background music and its volume. Kept in the
// browser (src/app/settings.ts); vibration and music are on by default.
import { useSyncExternalStore } from "react";
import { music, TRACKS } from "../music";
import { canVibrate, settings, useSettings } from "../settings";
import { store } from "../store";

export function SettingsPanel() {
  const s = useSettings();
  const playing = useSyncExternalStore(
    (fn) => music.subscribe(fn),
    () => music.playing,
  );
  const vib = canVibrate();
  return (
    <div className="settings-panel panel" role="dialog" aria-label="Settings">
      <div className="row">
        <b>Settings</b>
        <span className="spacer" />
        <button type="button" className="btn small" onClick={() => store.set({ settings: false })}>
          Close
        </button>
      </div>
      <label className="setting">
        <input
          type="checkbox"
          checked={s.vibration}
          onChange={(e) => settings.set({ vibration: e.target.checked })}
        />
        <span>
          <b>Vibration</b>
          <span className="small muted">
            Feel the hand while you drive the G1: ticks that speed up near the grip, a buzz that
            grows with pressure on furniture, taps when the grasp catches or lets go.
            {vib ? "" : " This browser cannot vibrate (iPhone browsers do not allow it)."}
          </span>
        </span>
      </label>
      <label className="setting">
        <input
          type="checkbox"
          checked={s.music}
          onChange={(e) => settings.set({ music: e.target.checked })}
        />
        <span>
          <b>Music</b>
          <span className="small muted">
            {s.music && playing
              ? `Playing "${playing}".`
              : `${TRACKS.map((t) => `"${t.title}"`).join(" and ")}, in turn.`}{" "}
            Original tracks, generated from code by Botville.
          </span>
        </span>
      </label>
      <label className="setting volume">
        <span className="small">Volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.musicVolume}
          disabled={!s.music}
          onChange={(e) => settings.set({ musicVolume: Number(e.target.value) })}
        />
      </label>
    </div>
  );
}
