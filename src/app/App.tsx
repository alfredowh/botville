import { lazy, Suspense, useEffect } from "react";
import type { Rot } from "../core/types";
import { drive } from "./drive";
import { live, useLive } from "./live/controller";
import { LivePanel } from "./live/LivePanel";
import { Scene } from "./scene/Scene";
import { sharedHome } from "./share";
import { CAMERA_MODES, SPEEDS, store, useStore } from "./store";
import { BottomBar } from "./ui/BottomBar";
import { DrivePanel, DriveSticks } from "./ui/DrivePanel";
import { InfoPopup } from "./ui/InfoPopup";
import { RadialMenu } from "./ui/RadialMenu";
import { ResidentBubbles } from "./ui/ResidentBubbles";
import { RobotTags } from "./ui/RobotTags";
import { SettingsPanel } from "./ui/SettingsPanel";
import { TopHud, toggleMute } from "./ui/TopHud";

// loaded on first use, so the first visit downloads less
const BuildPanel = lazy(() => import("./ui/BuildPanel").then((m) => ({ default: m.BuildPanel })));
const Help = lazy(() => import("./ui/Help").then((m) => ({ default: m.Help })));

/** Open a home shared by link (`#home=...`), now and whenever the hash changes. */
function useSharedHome() {
  useEffect(() => {
    const load = () =>
      void sharedHome().then((h) => {
        if (!h) return;
        store.reset(h.layout, h.fleet);
        store.toast(h.notice ?? `Opened a shared home: ${h.layout.name}`);
      });
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);
}

function useKeys() {
  useEffect(() => {
    let lastSpeed = 3;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // while you drive a robot with the keyboard, its keys walk it and move its arms
      if (drive.usesKey(e.code)) {
        e.preventDefault();
        return;
      }
      const ui = store.ui;
      if (live.active) {
        const driving = live.view?.state?.driver === "operator";
        if (e.key === "t" || e.key === "T" || (driving && e.key === "Escape")) {
          live.toggleDrive();
          return;
        }
        // while you drive with the keyboard, its keys move the hand (W/A/S/D, R/F, Space, Shift)
        if (driving && live.input?.kind === "keyboard" && /^(Key[WASDRF]|Space|Shift)/.test(e.code))
          return;
      }
      if (e.key === "Escape") {
        if (ui.settings) store.set({ settings: false });
        else if (ui.info) store.set({ info: null });
        else if (ui.help) store.dismissHelp();
        else store.set({ menu: null, placing: null });
      } else if (e.key === " ") {
        e.preventDefault();
        if (ui.speed > 0) {
          lastSpeed = ui.speed;
          store.set({ speed: 0 });
        } else store.set({ speed: lastSpeed });
      } else if (e.key === "Tab" && ui.mode === "live") {
        e.preventDefault();
        store.cycleRobot(e.shiftKey ? -1 : 1);
      } else if (/^[1-5]$/.test(e.key)) {
        store.set({ speed: SPEEDS[Number(e.key)] ?? 3 });
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      } else if (e.key === "b" || e.key === "B") {
        store.set(
          ui.mode === "build"
            ? { mode: "live", placing: null, buildSelected: null }
            : { mode: "build", menu: null },
        );
      } else if ((e.key === "c" || e.key === "C") && ui.mode === "live") {
        const i = CAMERA_MODES.indexOf(ui.camera);
        store.set({ camera: CAMERA_MODES[(i + 1) % CAMERA_MODES.length] ?? "overview" });
      } else if ((e.key === "r" || e.key === "R") && ui.placing) {
        store.set({ placing: { ...ui.placing, rot: ((ui.placing.rot + 1) % 4) as Rot } });
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        ui.mode === "build" &&
        ui.buildSelected
      ) {
        store.sim.removeObject(ui.buildSelected);
        store.set({ buildSelected: null });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function App() {
  const { ui } = useStore();
  const lv = useLive();
  const driving = lv.view?.state?.driver === "operator" && !lv.view.verdict;
  useKeys();
  useSharedHome();
  return (
    <div
      className={`app mode-${ui.mode}${driving ? " driving" : ""}${ui.barCollapsed ? " bar-collapsed" : ""}`}
    >
      <div className="stage">
        <Scene />
        <RobotTags />
        <ResidentBubbles />
      </div>
      <TopHud />
      {ui.mode === "build" ? (
        <Suspense fallback={null}>
          <BuildPanel />
        </Suspense>
      ) : (
        <BottomBar />
      )}
      <RadialMenu key={ui.menu ? `${ui.menu.sx},${ui.menu.sy}` : "none"} />
      <InfoPopup />
      {/* what runs on the selected G1, at the left side: stacked, never on top of each other */}
      <div className="side-stack">
        <DrivePanel />
        {ui.mode === "live" && <LivePanel />}
      </div>
      <DriveSticks />
      {ui.settings && <SettingsPanel />}
      <Suspense fallback={null}>{ui.help && <Help />}</Suspense>
      {ui.toast && <div className="toast">{ui.toast}</div>}
    </div>
  );
}
