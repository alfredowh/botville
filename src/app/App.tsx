import { useEffect } from "react";
import type { Rot } from "../core/types";
import { Scene } from "./scene/Scene";
import { SPEEDS, store, useStore } from "./store";
import { BottomBar } from "./ui/BottomBar";
import { BuildPanel } from "./ui/BuildPanel";
import { FleetPlanner } from "./ui/FleetPlanner";
import { Help } from "./ui/Help";
import { InfoPopup } from "./ui/InfoPopup";
import { RadialMenu } from "./ui/RadialMenu";
import { TopHud } from "./ui/TopHud";

function useKeys() {
  useEffect(() => {
    let lastSpeed = 3;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const ui = store.ui;
      if (e.key === "Escape") {
        if (ui.info) store.set({ info: null });
        else if (ui.planner) store.set({ planner: false });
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
      } else if (e.key === "b" || e.key === "B") {
        store.set(
          ui.mode === "build"
            ? { mode: "live", placing: null, buildSelected: null }
            : { mode: "build", menu: null },
        );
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
  useKeys();
  return (
    <div className={`app mode-${ui.mode}`}>
      <div className="stage">
        <Scene />
      </div>
      <TopHud />
      {ui.mode === "build" ? <BuildPanel /> : <BottomBar />}
      <RadialMenu key={ui.menu ? `${ui.menu.sx},${ui.menu.sy}` : "none"} />
      <InfoPopup />
      {ui.planner && <FleetPlanner />}
      {ui.help && <Help />}
      {ui.toast && <div className="toast">{ui.toast}</div>}
    </div>
  );
}
