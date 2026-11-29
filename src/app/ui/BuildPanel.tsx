import { useRef, useState } from "react";
import { formatUsd } from "../../core/benchmark";
import { CATALOG, type ObjectType } from "../../core/catalog";
import { ROBOT_SPECS } from "../../core/robots";
import { starterApartment, validateLayout } from "../../core/scenario";
import type { Layout, Rot } from "../../core/types";
import { store, useStore } from "../store";
import { objLabel } from "./describe";

const CATEGORIES: ObjectType["category"][] = [
  "kitchen",
  "living",
  "bedroom",
  "bathroom",
  "utility",
];

export function BuildPanel() {
  const { sim, ui } = useStore();
  const [tab, setTab] = useState<"furniture" | "robots">("furniture");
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
      const data = JSON.parse(await f.text()) as { layout?: Layout; fleet?: string[] };
      const layout = data.layout ?? (data as unknown as Layout);
      const why = validateLayout(layout);
      if (why) {
        store.toast(`Import failed: ${why}`);
        return;
      }
      const fleet = (data.fleet ?? []).filter((id) => id in ROBOT_SPECS);
      store.reset(layout, fleet);
      store.toast("Home imported");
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
          className={tab === "robots" ? "on" : ""}
          onClick={() => setTab("robots")}
        >
          Robots
        </button>
        <span className="spacer" />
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
              store.reset(starterApartment());
          }}
        >
          Reset
        </button>
      </div>
      {tab === "furniture" ? (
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
      ) : (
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
                    else store.set({ selectedRobot: r.id });
                  }}
                >
                  + Add
                </button>
              </div>
              <div className="small muted">{s.tagline}</div>
              <table className="spec-table">
                <tbody>
                  <tr>
                    <td>Speed</td>
                    <td>{(s.speed * 0.6).toFixed(1)} m/s</td>
                    <td>Reach</td>
                    <td>{s.reach ? `${s.reach} m` : "–"}</td>
                  </tr>
                  <tr>
                    <td>Arms</td>
                    <td>{s.hands}</td>
                    <td>Payload</td>
                    <td>{s.payload ? `${s.payload} kg` : "–"}</td>
                  </tr>
                  <tr>
                    <td>Success*</td>
                    <td>{Math.round(s.successRate * 100)}%</td>
                    <td>Skills</td>
                    <td>{s.capabilities.join(", ")}</td>
                  </tr>
                  <tr>
                    <td>Work time*</td>
                    <td>{s.workFactor}× a person</td>
                    <td>Battery*</td>
                    <td>
                      {+(s.batteryMin / 60).toFixed(1)} h, charge {Math.round(s.chargeMin)} min
                    </td>
                  </tr>
                  <tr>
                    <td>Price*</td>
                    <td>{formatUsd(s.price)}</td>
                    <td />
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
          <p className="small muted">
            *Assumptions: per-attempt success rate of a manipulation skill, time for a chore
            relative to a person, battery runtime while working, and purchase price. All specs are
            illustrative archetypes, not vendor data.
          </p>
        </div>
      )}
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
    </div>
  );
}
