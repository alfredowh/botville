import { useEffect, useRef, useState } from "react";
import { CATALOG, type ObjectType } from "../../core/catalog";
import { ROBOT_SPECS } from "../../core/robots";
import {
  defaultHome,
  PRESETS,
  robotFriendly,
  upgradeHome,
  validateLayout,
} from "../../core/scenario";
import type { Layout, Rot } from "../../core/types";
import { shareLink } from "../share";
import { store, useStore } from "../store";
import { objLabel } from "./describe";
import { IconHouse } from "./icons";
import { SPEC_FOOTNOTE, SpecTable } from "./SpecTable";

const CATEGORIES: ObjectType["category"][] = [
  "kitchen",
  "living",
  "bedroom",
  "bathroom",
  "utility",
];

export function BuildPanel() {
  const { sim, ui } = useStore();
  const [tab, setTab] = useState<"furniture" | "walls" | "robots" | "homes">("furniture");
  const [link, setLink] = useState<string | null>(null);
  // the wall tool is on while the Walls tab is open
  useEffect(() => {
    store.set({ wallTool: tab === "walls", wallHover: null, placing: null });
    return () => store.set({ wallTool: false, wallHover: null });
  }, [tab]);

  const share = async () => {
    try {
      const url = await shareLink(
        sim.exportLayout(),
        sim.robots.map((r) => r.spec.id),
      );
      setLink(url);
      await navigator.clipboard.writeText(url);
      store.toast("Share link copied");
    } catch {
      store.toast("Copy the link below to share this home");
    }
  };
  const file = useRef<HTMLInputElement>(null);
  const sel = ui.buildSelected ? sim.obj(ui.buildSelected) : undefined;

  const exportLayout = () => {
    const data = { layout: sim.exportLayout(), fleet: sim.robots.map((r) => r.spec.id) };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "botville-home.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importLayout = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as { layout?: unknown; fleet?: unknown };
      const up = upgradeHome(data.layout ?? data, Array.isArray(data.fleet) ? data.fleet : []);
      const why = validateLayout(up.layout);
      if (why) {
        store.toast(`Import failed: ${why}`);
        return;
      }
      store.reset(up.layout as Layout, up.fleet);
      store.toast(up.notice ?? "Home imported");
    } catch {
      store.toast("Import failed: not a valid JSON file");
    }
  };

  return (
    <div className="build panel">
      <div className="build-tabs">
        <button
          type="button"
          className={tab === "furniture" ? "on" : ""}
          onClick={() => setTab("furniture")}
        >
          Furniture
        </button>
        <button
          type="button"
          className={tab === "walls" ? "on" : ""}
          onClick={() => setTab("walls")}
        >
          Walls
        </button>
        <button
          type="button"
          className={tab === "robots" ? "on" : ""}
          onClick={() => setTab("robots")}
        >
          Robots
        </button>
        <button
          type="button"
          className={tab === "homes" ? "on" : ""}
          onClick={() => setTab("homes")}
        >
          Homes
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="btn primary"
          onClick={() => store.set({ mode: "live", placing: null, buildSelected: null })}
          title="Back to live mode (B)"
        >
          <IconHouse /> Done
        </button>
        {sel && (
          <span className="selbar">
            <b>{objLabel(sel)}</b>
            <button
              type="button"
              className="btn"
              onClick={() =>
                store.set({ placing: { type: sel.type, rot: sel.rot, moving: sel.id } })
              }
            >
              Move
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const why = sim.moveObject(sel.id, sel.x, sel.y, ((sel.rot + 1) % 4) as Rot);
                if (why) store.toast(why);
                store.notify();
              }}
            >
              Rotate
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                sim.removeObject(sel.id);
                store.set({ buildSelected: null });
              }}
            >
              Delete
            </button>
          </span>
        )}
        <button type="button" className="btn" onClick={exportLayout}>
          Export
        </button>
        <button type="button" className="btn" onClick={() => file.current?.click()}>
          Import
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importLayout(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (window.confirm("Reset to the starter apartment? Your changes will be lost."))
              store.reset(defaultHome());
          }}
        >
          Reset
        </button>
      </div>
      {tab === "furniture" && (
        <div className="palette">
          {CATEGORIES.map((cat) => (
            <div key={cat} className="cat">
              <div className="cat-name">{cat}</div>
              <div className="items">
                {Object.values(CATALOG)
                  .filter((t) => t.category === cat)
                  .map((t) => (
                    <button
                      type="button"
                      key={t.type}
                      className={`item ${ui.placing?.type === t.type && !ui.placing.moving ? "on" : ""}`}
                      onClick={() =>
                        store.set({ placing: { type: t.type, rot: 0 }, buildSelected: null })
                      }
                    >
                      <span className="sw" style={{ background: t.color }} />
                      {t.label}
                      <small>
                        {t.w}×{t.d}
                      </small>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === "walls" && (
        <p className="small">
          Click a line between two cells to build a wall there, or click a wall to remove it. The
          outer walls stay, and walls can't cut through furniture. Doors are simply gaps.
        </p>
      )}
      {tab === "homes" && (
        <div className="homes">
          {PRESETS.map((p) => {
            // loaded robot-friendly, so the G1 can do every task (switch pieces back in ⓘ)
            const l = robotFriendly(p.make());
            return (
              <div key={p.id} className="card spec">
                <div className="row">
                  <b>{l.name}</b>
                  <span className="muted small">
                    {(l.width * 0.6).toFixed(1)} × {(l.height * 0.6).toFixed(1)} m ·{" "}
                    {l.rooms.length} rooms
                  </span>
                  <span className="spacer" />
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      store.reset(
                        l,
                        sim.robots.map((r) => r.spec.id),
                      );
                      store.set({ mode: "build" });
                      store.toast(`Loaded ${l.name}, same robots`);
                    }}
                  >
                    Load
                  </button>
                </div>
              </div>
            );
          })}
          <div className="card spec">
            <div className="row">
              <b>Share this home</b>
              <span className="spacer" />
              <button type="button" className="btn primary small" onClick={() => void share()}>
                Copy share link
              </button>
            </div>
            <div className="small muted">
              The link carries the floor plan, furniture and robots; nothing is uploaded.
            </div>
            {link && (
              <input
                id="share-link"
                className="share-link"
                readOnly
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Share link"
              />
            )}
          </div>
        </div>
      )}
      {tab === "robots" && (
        <div className="specs">
          {Object.values(ROBOT_SPECS).map((s) => (
            <div key={s.id} className="card spec">
              <div className="row">
                <span className="dot" style={{ background: s.color }} />
                <b>{s.name}</b>
                <button
                  type="button"
                  className="btn primary small"
                  onClick={() => {
                    const r = sim.addRobot(s.id);
                    if (typeof r === "string") store.toast(r);
                    else {
                      sim.fitDocks(); // a dock for the new robot, beside the others
                      store.set({ selectedRobot: r.id });
                    }
                  }}
                >
                  + Add
                </button>
              </div>
              <div className="small muted">{s.tagline}</div>
              <SpecTable s={s} />
            </div>
          ))}
          <p className="small muted">{SPEC_FOOTNOTE}</p>
        </div>
      )}
      {tab === "furniture" && (
        <div className="small muted build-hint">
          {ui.placing ? (
            <>
              Click to place · <kbd>R</kbd> rotate · <kbd>Esc</kbd> cancel
            </>
          ) : (
            <>
              Pick furniture to place, or click furniture in the home to move, rotate or delete it.
              Time is paused while building.
            </>
          )}
        </div>
      )}
    </div>
  );
}
