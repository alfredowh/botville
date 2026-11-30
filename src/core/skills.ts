import { binOf, CATALOG, ITEM_WEIGHT, reachHeight } from "./catalog";
import { maxReachM, measuredBlocker, measuredId, modelFor, reachableSlots } from "./measured";
import type { RobotState, Simulation } from "./sim";
import { addToSlots, slotCounts, takeAny } from "./slots";
import type { Capability, ItemKind, RobotSpec, WorldObject } from "./types";

/** A primitive skill is one affordance an object offers (one entry in its click menu).
 * This layer assumes the low-level motor skill works: it models duration, an ASSUMED
 * success rate, preconditions and effects. A physics-backed implementation can replace a
 * skill later without changing anything above it. */
export interface Skill {
  id: string;
  label: string;
  objectType: string;
  /** seconds a person needs for one attempt (calibration in docs/assumptions.md) */
  duration: number;
  /** manipulation skills can fail (then retry) */
  manip: boolean;
  needs?: Capability[];
  /** item this skill picks up (static payload check) */
  picks?: ItemKind;
  /** runtime precondition: returns a human-readable reason when not possible */
  pre(c: SkillCtx): string | null;
  apply(c: SkillCtx): void;
}

export interface SkillCtx {
  sim: Simulation;
  robot: RobotState;
  obj: WorldObject;
}

const n = (o: WorldObject, k: string): number => Number(o.state[k] ?? 0);
const slotCount = (o: WorldObject, k: number): number => slotCounts(o)[k] ?? 0;
const b = (o: WorldObject, k: string): boolean => Boolean(o.state[k]);

export function freeHands(r: RobotState): number {
  return r.spec.hands - r.holding.length;
}

function carried(r: RobotState): number {
  return r.holding.reduce((s, i) => s + i.weight, 0);
}

function holds(r: RobotState, kind: ItemKind): number {
  return r.holding.filter((i) => i.kind === kind).length;
}

/** How many of `kind` the robot can pick up right now (hands and payload). */
function canTake(r: RobotState, kind: ItemKind, weight?: number): number {
  const w = weight ?? ITEM_WEIGHT[kind];
  return Math.max(0, Math.min(freeHands(r), Math.floor((r.spec.payload - carried(r)) / w + 1e-9)));
}

function take(r: RobotState, kind: ItemKind, count: number, weight?: number): void {
  for (let i = 0; i < count; i++) r.holding.push({ kind, weight: weight ?? ITEM_WEIGHT[kind] });
}

function drop(r: RobotState, kind: ItemKind): number {
  const before = r.holding.length;
  r.holding = r.holding.filter((i) => i.kind !== kind);
  return before - r.holding.length;
}

/** A measured robot can pick only dishes it actually reaches (from where it stands, or from
 * any side when it is elsewhere). */
function measuredPickBlocker(sim: Simulation, r: RobotState, o: WorldObject): string | null {
  const model = modelFor(r.spec);
  if (!model?.skills.pickDishes) return null;
  const here = sim.grid.accessCells(o).some((c) => c.x === r.cell.x && c.y === r.cell.y);
  const cells = here ? [r.cell] : sim.grid.accessCells(o);
  if (cells.some((c) => reachableSlots(model, o, c).length > 0)) return null;
  const reach = maxReachM(model).toFixed(2);
  return here
    ? `No dish within reach from here (${r.spec.name} reaches ${reach} m, measured)`
    : `No dish within reach from any side (${r.spec.name} reaches ${reach} m, measured)`;
}

const handsReason = (r: RobotState, kind: ItemKind, weight?: number): string | null => {
  if (freeHands(r) <= 0) return "Hands full";
  if (canTake(r, kind, weight) <= 0) return "Over payload";
  return null;
};

const SKILL_LIST: Skill[] = [
  {
    id: "openFridge",
    label: "Open",
    objectType: "fridge",
    duration: 3,
    manip: true,
    pre: ({ obj }) => (b(obj, "open") ? "Already open" : null),
    apply: ({ obj }) => {
      obj.state.open = true;
    },
  },
  {
    id: "closeFridge",
    label: "Close",
    objectType: "fridge",
    duration: 2,
    manip: true,
    pre: ({ obj }) => (b(obj, "open") ? null : "Already closed"),
    apply: ({ obj }) => {
      obj.state.open = false;
    },
  },
  {
    id: "takeDrink",
    label: "Take a drink",
    objectType: "fridge",
    duration: 5,
    manip: true,
    picks: "drink",
    pre: ({ obj, robot }) => {
      if (!b(obj, "open")) return "Fridge is closed";
      if (n(obj, "drinks") <= 0) return "No drinks left";
      return handsReason(robot, "drink");
    },
    apply: ({ obj, robot }) => {
      obj.state.drinks = n(obj, "drinks") - 1;
      take(robot, "drink", 1);
    },
  },
  {
    id: "pickDishes",
    label: "Pick up dishes",
    objectType: "table",
    duration: 8,
    manip: true,
    picks: "dishDirty",
    pre: ({ obj, robot, sim }) => {
      if (n(obj, "dirty") <= 0) return "No dirty dishes";
      return handsReason(robot, "dishDirty") ?? measuredPickBlocker(sim, robot, obj);
    },
    apply: ({ obj, robot }) => {
      take(robot, "dishDirty", takeAny(obj, canTake(robot, "dishDirty")));
    },
  },
  {
    id: "loadDishes",
    label: "Load dishes",
    objectType: "dishwasher",
    duration: 15,
    manip: true,
    pre: ({ obj, robot }) => {
      if (holds(robot, "dishDirty") === 0) return "Not holding dirty dishes";
      if (b(obj, "running")) return "Dishwasher is running";
      if (n(obj, "clean") > 0) return "Clean dishes still inside";
      return null;
    },
    apply: ({ obj, robot }) => {
      obj.state.load = n(obj, "load") + drop(robot, "dishDirty");
    },
  },
  {
    id: "startDishwasher",
    label: "Start",
    objectType: "dishwasher",
    duration: 10,
    manip: true,
    pre: ({ obj }) => {
      if (b(obj, "running")) return "Already running";
      if (n(obj, "load") <= 0) return "Empty";
      return null;
    },
    apply: ({ obj, sim }) => {
      obj.state.running = true;
      obj.state.doneAt = sim.time + 40 * 60;
    },
  },
  {
    id: "unloadDishes",
    label: "Unload clean dishes",
    objectType: "dishwasher",
    duration: 30,
    manip: true,
    picks: "dishClean",
    pre: ({ obj, robot }) => {
      if (b(obj, "running")) return "Still running";
      if (n(obj, "clean") <= 0) return "No clean dishes";
      return handsReason(robot, "dishClean");
    },
    apply: ({ obj, robot }) => {
      const k = Math.min(n(obj, "clean"), canTake(robot, "dishClean"));
      obj.state.clean = n(obj, "clean") - k;
      take(robot, "dishClean", k);
    },
  },
  {
    id: "putAwayDishes",
    label: "Put dishes away",
    objectType: "cabinet",
    duration: 30,
    manip: true,
    pre: ({ robot }) => (holds(robot, "dishClean") ? null : "Not holding clean dishes"),
    apply: ({ obj, robot }) => {
      obj.state.dishes = n(obj, "dishes") + drop(robot, "dishClean");
    },
  },
  {
    id: "fillWater",
    label: "Fill watering can",
    objectType: "sink",
    duration: 30,
    manip: true,
    picks: "water",
    pre: ({ robot }) => handsReason(robot, "water"),
    apply: ({ robot }) => take(robot, "water", 1),
  },
  {
    id: "pourWater",
    label: "Empty watering can",
    objectType: "sink",
    duration: 10,
    manip: true,
    pre: ({ robot }) => (holds(robot, "water") ? null : "Not holding water"),
    apply: ({ robot }) => {
      drop(robot, "water");
    },
  },
  {
    id: "waterPlant",
    label: "Water",
    objectType: "plant",
    duration: 30,
    manip: true,
    pre: ({ robot }) => (holds(robot, "water") ? null : "Needs a filled watering can"),
    apply: ({ obj, robot }) => {
      obj.state.water = 100;
      drop(robot, "water");
    },
  },
  {
    id: "takeTrash",
    label: "Take trash bag",
    objectType: "trashbin",
    duration: 60,
    manip: true,
    picks: "trash",
    pre: ({ obj, robot }) =>
      n(obj, "fill") < 10 ? "Nearly empty" : handsReason(robot, "trash", binOf(obj).trashKg),
    apply: ({ obj, robot }) => {
      obj.state.fill = 0;
      take(robot, "trash", 1, binOf(obj).trashKg);
    },
  },
  {
    id: "dropTrash",
    label: "Put trash outside",
    objectType: "door",
    duration: 120,
    manip: true,
    pre: ({ robot }) => (holds(robot, "trash") ? null : "Not holding trash"),
    apply: ({ obj, robot }) => {
      obj.state.trashOut = n(obj, "trashOut") + drop(robot, "trash");
    },
  },
  {
    id: "returnTrash",
    label: "Put trash bag back",
    objectType: "trashbin",
    duration: 10,
    manip: true,
    pre: ({ robot }) => (holds(robot, "trash") ? null : "Not holding trash"),
    apply: ({ obj, robot }) => {
      obj.state.fill = Math.min(100, n(obj, "fill") + 60 * drop(robot, "trash"));
    },
  },
  {
    id: "pickLaundry",
    label: "Pick up laundry",
    objectType: "basket",
    duration: 30,
    manip: true,
    picks: "laundryDirty",
    pre: ({ obj, robot }) =>
      n(obj, "fill") < 20 ? "Not enough laundry" : handsReason(robot, "laundryDirty"),
    apply: ({ obj, robot }) => {
      obj.state.fill = Math.max(0, n(obj, "fill") - 50);
      take(robot, "laundryDirty", 1);
    },
  },
  {
    id: "returnLaundry",
    label: "Put laundry back",
    objectType: "basket",
    duration: 10,
    manip: true,
    pre: ({ robot }) => (holds(robot, "laundryDirty") ? null : "Not holding dirty laundry"),
    apply: ({ obj, robot }) => {
      obj.state.fill = Math.min(100, n(obj, "fill") + 50 * drop(robot, "laundryDirty"));
    },
  },
  {
    id: "loadWasher",
    label: "Load laundry",
    objectType: "washer",
    duration: 60,
    manip: true,
    pre: ({ obj, robot }) => {
      if (holds(robot, "laundryDirty") === 0) return "Not holding dirty laundry";
      if (b(obj, "running")) return "Washer is running";
      if (n(obj, "load") > 0 || n(obj, "clean") > 0) return "Washer is full";
      return null;
    },
    apply: ({ obj, robot }) => {
      obj.state.load = n(obj, "load") + drop(robot, "laundryDirty");
    },
  },
  {
    id: "startWasher",
    label: "Start",
    objectType: "washer",
    duration: 20,
    manip: true,
    pre: ({ obj }) => {
      if (b(obj, "running")) return "Already running";
      if (n(obj, "load") <= 0) return "Empty";
      return null;
    },
    apply: ({ obj, sim }) => {
      obj.state.running = true;
      obj.state.doneAt = sim.time + 45 * 60;
    },
  },
  {
    id: "unloadWasher",
    label: "Unload laundry",
    objectType: "washer",
    duration: 60,
    manip: true,
    picks: "laundryClean",
    pre: ({ obj, robot }) => {
      if (b(obj, "running")) return "Still running";
      if (n(obj, "clean") <= 0) return "No clean laundry";
      return handsReason(robot, "laundryClean");
    },
    apply: ({ obj, robot }) => {
      obj.state.clean = n(obj, "clean") - 1;
      take(robot, "laundryClean", 1);
    },
  },
  {
    id: "returnCleanLaundry",
    label: "Put laundry back in",
    objectType: "washer",
    duration: 20,
    manip: true,
    pre: ({ robot }) => (holds(robot, "laundryClean") ? null : "Not holding clean laundry"),
    apply: ({ obj, robot }) => {
      obj.state.clean = n(obj, "clean") + drop(robot, "laundryClean");
    },
  },
  {
    id: "foldLaundry",
    label: "Fold laundry",
    objectType: "bed",
    duration: 600,
    manip: true,
    needs: ["bimanual"],
    pre: ({ robot }) => (holds(robot, "laundryClean") ? null : "Not holding clean laundry"),
    apply: ({ robot }) => {
      const k = drop(robot, "laundryClean");
      take(robot, "laundryFolded", k);
    },
  },
  {
    id: "leaveFolded",
    label: "Leave folded laundry here",
    objectType: "bed",
    duration: 10,
    manip: true,
    pre: ({ robot }) => (holds(robot, "laundryFolded") ? null : "Not holding folded laundry"),
    apply: ({ obj, robot }) => {
      obj.state.folded = n(obj, "folded") + drop(robot, "laundryFolded");
    },
  },
  {
    id: "putAwayClothes",
    label: "Put clothes away",
    objectType: "wardrobe",
    duration: 120,
    manip: true,
    pre: ({ robot }) => (holds(robot, "laundryFolded") ? null : "Not holding folded laundry"),
    apply: ({ obj, robot }) => {
      obj.state.clothes = n(obj, "clothes") + drop(robot, "laundryFolded");
    },
  },
  {
    id: "serveDrink",
    label: "Serve a drink",
    objectType: "sofa",
    duration: 5,
    manip: true,
    pre: ({ robot }) => (holds(robot, "drink") ? null : "Not holding a drink"),
    apply: ({ obj, robot, sim }) => {
      drop(robot, "drink");
      obj.state.drinks = n(obj, "drinks") + 1;
      if (b(obj, "request")) sim.serveRequest(obj, robot);
    },
  },
  {
    id: "returnDishes",
    label: "Put dirty dishes back",
    objectType: "table",
    duration: 8,
    manip: true,
    pre: ({ robot }) => (holds(robot, "dishDirty") ? null : "Not holding dirty dishes"),
    apply: ({ obj, robot }) => {
      addToSlots(obj, drop(robot, "dishDirty"));
    },
  },
  {
    id: "returnCleanDishes",
    label: "Put clean dishes back",
    objectType: "dishwasher",
    duration: 15,
    manip: true,
    pre: ({ obj, robot }) => {
      if (!holds(robot, "dishClean")) return "Not holding clean dishes";
      if (b(obj, "running")) return "Dishwasher is running";
      return null;
    },
    apply: ({ obj, robot }) => {
      obj.state.clean = n(obj, "clean") + drop(robot, "dishClean");
    },
  },
  {
    id: "cleanToilet",
    label: "Clean",
    objectType: "toilet",
    duration: 300,
    manip: true,
    pre: ({ obj }) => (n(obj, "dirt") < 5 ? "Already clean" : null),
    apply: ({ obj }) => {
      obj.state.dirt = 0;
    },
  },
];

export const SKILLS: Record<string, Skill> = Object.fromEntries(SKILL_LIST.map((s) => [s.id, s]));

export function skillsFor(objectType: string): Skill[] {
  return SKILL_LIST.filter((s) => s.objectType === objectType);
}

/** Can this embodiment ever do this skill at this piece of furniture (or at the type as
 * furnished), regardless of world state? Returns a reason if not. */
export function staticBlocker(spec: RobotSpec, skill: Skill, o?: WorldObject): string | null {
  if (skill.manip && !spec.capabilities.includes("manipulate")) return `${spec.name} has no arms`;
  for (const cap of skill.needs ?? []) {
    if (!spec.capabilities.includes(cap))
      return cap === "bimanual" ? `Needs two arms` : `Needs ${cap}`;
  }
  // a measured skill: the rollouts for this situation decide reach and load
  const model = modelFor(spec);
  if (model && measuredId(model, skill.id))
    return measuredBlocker(spec, skill.id, skill.objectType, o);
  const height = reachHeight(skill.objectType, o);
  if (height !== undefined && spec.reach < height) {
    const label = CATALOG[skill.objectType]?.label ?? skill.objectType;
    return `Can't reach ${label} at ${height} m (max ${spec.reach} m${spec.measured ? ", measured" : ""})`;
  }
  if (skill.picks) {
    const w = skill.picks === "trash" ? binOf(o).trashKg : ITEM_WEIGHT[skill.picks];
    if (spec.hands < 1) return `${spec.name} can't carry items`;
    if (spec.payload < w) return `Too heavy: ${w} kg > ${spec.payload} kg payload`;
  }
  return null;
}

/** How many items one attempt moves: a measured program handles one item per run, so a
 * measured attempt lasts its measured time this many times. */
export function itemsMoved(skillId: string, c: SkillCtx, slot?: number): number {
  const r = c.robot;
  switch (skillId) {
    case "pickDishes":
      return (
        Math.min(canTake(r, "dishDirty"), slot === undefined ? 1 : slotCount(c.obj, slot)) || 1
      );
    case "unloadDishes":
      return Math.min(n(c.obj, "clean"), canTake(r, "dishClean")) || 1;
    case "loadDishes":
      return holds(r, "dishDirty") || 1;
    case "putAwayDishes":
    case "returnCleanDishes":
      return holds(r, "dishClean") || 1;
    default:
      return 1;
  }
}

/** Seconds this robot needs for one attempt: the person time times its work factor. */
export function skillDuration(spec: RobotSpec, skill: Skill): number {
  return skill.duration * spec.workFactor;
}
