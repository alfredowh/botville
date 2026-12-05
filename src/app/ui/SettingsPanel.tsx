// Settings, general: sound (mute all, background music and which track, its volume, sound
// effects) and vibration while you drive the G1. Kept in the browser (src/app/settings.ts).
// Each setting shows only its name; the ⓘ beside it opens a small pop-up with what it does.
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { music, TRACKS } from "../music";
import { ALL_TRACKS, canVibrate, settings, useSettings } from "../settings";
import { sfx } from "../sfx";
import { store } from "../store";
import { InfoButton } from "./BottomBar";
import { IconSound } from "./icons";

type InfoId = "sound" | "music" | "sounds" | "vibration";

/** A setting's name with its ⓘ; the pop-up opens under the row. */
function Row({
  id,
  open,
  setOpen,
  checked,
  disabled = false,
  onChange,
  title,
  info,
}: {
  id: InfoId;
  open: InfoId | null;
  setOpen: (id: InfoId | null) => void;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  title: ReactNode;
  info: ReactNode;
}) {
  const shown = open === id;
  return (
    <div className="setting-row">
      <div className="setting-head">
        <label className="setting">
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
          />
          <b className="with-icon">{title}</b>
        </label>
        <InfoButton
          label={shown ? "Hide the description" : "What does this do?"}
          onClick={() => setOpen(shown ? null : id)}
        />
      </div>
      {shown && (
        <div className="setting-pop small" role="note">
          {info}
        </div>
      )}
    </div>
  );
}

export function SettingsPanel() {
  const s = useSettings();
  const playing = useSyncExternalStore(
    (fn) => music.subscribe(fn),
    () => music.playing,
  );
  const [open, setOpen] = useState<InfoId | null>(null);
  // a tap anywhere else closes the pop-up (the ⓘ buttons stop their own clicks)
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);
  const vib = canVibrate();
  const musicOn = s.music && !s.muted;
  const row = { open, setOpen };
  return (
    <div className="settings-panel panel" role="dialog" aria-label="Settings">
      <div className="row">
        <b>General settings</b>
        <span className="spacer" />
        <button type="button" className="btn small" onClick={() => store.set({ settings: false })}>
          Close
        </button>
      </div>

      <section className="settings-group" aria-label="Sound">
        <h4>Sound</h4>
        <Row
          id="sound"
          {...row}
          checked={!s.muted}
          onChange={(on) => {
            settings.set({ muted: !on });
            if (on) sfx.play("takeOver");
          }}
          title={
            <>
              <IconSound muted={s.muted} /> {s.muted ? "Muted" : "Sound on"}
            </>
          }
          info={
            <>
              Mutes music and effects together and keeps the choices below. Also the speaker button
              at the top left, or <kbd>M</kbd>.
            </>
          }
        />
        <Row
          id="music"
          {...row}
          checked={s.music}
          disabled={s.muted}
          onChange={(on) => settings.set({ music: on })}
          title="Music"
          info={
            <>
              {musicOn && playing ? `Playing "${playing}". ` : ""}Four original tracks, generated
              from code by Botville. Pick one to play on a loop, or all of them in turn.
            </>
          }
        />
        <label className="setting select">
          <span className="small">Track</span>
          <select
            value={s.track}
            disabled={!musicOn}
            onChange={(e) => settings.set({ track: e.target.value })}
          >
            {TRACKS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
            <option value={ALL_TRACKS}>All {TRACKS.length}, in turn</option>
          </select>
        </label>
        <label className="setting volume">
          <span className="small">Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.musicVolume}
            disabled={!musicOn}
            onChange={(e) => settings.set({ musicVolume: Number(e.target.value) })}
          />
        </label>
        <Row
          id="sounds"
          {...row}
          checked={s.sounds}
          disabled={s.muted}
          onChange={(on) => {
            settings.set({ sounds: on });
            if (on) sfx.play("done");
          }}
          title="Sound effects"
          info="A chime when a job is done, a doorbell for a drink request, soft notes when a battery runs low or is charged, a tick when the grasp catches."
        />
      </section>

      <section className="settings-group" aria-label="Vibration">
        <h4>Vibration</h4>
        <Row
          id="vibration"
          {...row}
          checked={s.vibration}
          onChange={(on) => settings.set({ vibration: on })}
          title="Vibration"
          info={
            <>
              Feel the hand while you drive the G1: ticks that speed up near the grip, a buzz that
              grows with pressure on furniture, taps when the grasp catches or lets go.
              {vib ? "" : " This browser cannot vibrate (iPhone browsers do not allow it)."}
            </>
          }
        />
      </section>
    </div>
  );
}
