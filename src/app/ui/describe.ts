import { CATALOG } from "../../core/catalog";
import { clock } from "../../core/needs";
import type { RobotState, Simulation } from "../../core/sim";
import { SKILLS } from "../../core/skills";
import type { ItemKind, WorldObject } from "../../core/types";

export const ITEM_LABEL: Record<ItemKind, string> = {
  dishDirty: "dirty dish",
  dishClean: "clean dish",
  drink: "drink",
  water: "watering can",
  trash: "trash bag",
  laundryDirty: "dirty laundry",
  laundryClean: "clean laundry",
  laundryFolded: "folded laundry",
};

export const NEED_LABEL: Record<string, string> = {
  dishes: "Dishes",
  floors: "Floors",
  plants: "Plants",
  trash: "Trash",
  laundry: "Laundry",
  bathroom: "Bathroom",
  requests: "Requests",
};

export function hhmm(t: number): string {
  return clock(t).split(" ")[2] ?? "";
}

export function objLabel(o: WorldObject | undefined): string {
  return o ? (CATALOG[o.type]?.label ?? o.type) : "?";
}

/** Short human-readable state of an object for the click menu header. */
export function objectStatus(sim: Simulation, o: WorldObject): string[] {
  const s = o.state;
  const n = (k: string) => Math.round(Number(s[k] ?? 0));
  const timer = () => `${Math.max(0, Math.ceil((n("doneAt") - sim.time) / 60))} min left`;
  switch (o.type) {
    case "fridge":
      return [`${s.open ? "Open" : "Closed"}`, `${n("drinks")} drinks`];
    case "table":
      return [`${n("dirty")} dirty dishes`];
    case "dishwasher":
      return s.running
        ? ["Running", timer()]
        : [`${n("load")} loaded`, `${n("clean")} clean inside`];
    case "washer":
      return s.running
        ? ["Running", timer()]
        : [n("clean") ? "Clean laundry inside" : n("load") ? "Loaded" : "Empty"];
    case "cabinet":
      return [`${n("dishes")} dishes stored`];
    case "plant":
      return [`Water ${n("water")}%`];
    case "trashbin":
      return [`${n("fill")}% full`];
    case "basket":
      return [`${n("fill")}% full`];
    case "toilet":
      return [`Dirt ${n("dirt")}%`];
    case "sofa":
      return s.request
        ? [`Wants a drink (${Math.max(0, Math.ceil((n("deadline") - sim.time) / 60))} min)`]
        : ["Resident relaxing"];
    case "door":
      return [`${n("trashOut")} trash bags taken out`];
    case "bed":
      return n("folded") ? [`${n("folded")} folded loads on bed`] : [];
    case "wardrobe":
      return [`${n("clothes")} loads stored`];
    default:
      return [];
  }
}

export function robotStatus(sim: Simulation, r: RobotState): string {
  if (r.help) return "Waiting for your answer";
  if (r.flat)
    return r.charging
      ? `Battery empty, charging (${Math.floor(r.battery)}%)`
      : "Battery empty: stopped away from a dock";
  if (r.charging)
    return r.battery >= 99.5
      ? "Docked, battery full"
      : `Charging at the dock (${Math.floor(r.battery)}%)`;
  if (r.phase === "blocked") return "Waiting for a clear path";
  const step = r.step;
  if (!step)
    return r.queue.length ? "Thinking" : r.autonomy ? "Idle, looking for work" : "Idle (manual)";
  if (step.kind === "skill") {
    const sk = SKILLS[step.skill];
    const o = sim.obj(step.objectId);
    const verb = r.phase === "moving" ? "Going to" : r.attempts > 0 ? `Retry ${r.attempts}:` : "";
    return r.phase === "moving"
      ? `${verb} ${objLabel(o).toLowerCase()}`
      : `${verb} ${sk?.label ?? step.skill} (${objLabel(o).toLowerCase()})`.trim();
  }
  if (step.kind === "work") return r.phase === "moving" ? "Moving to next spot" : step.label;
  return step.label;
}
