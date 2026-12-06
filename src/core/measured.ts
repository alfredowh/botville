import g1 from "../data/g1/skills.json";
import { binOf, CATALOG, PALM_H, potOf, RACK_H, reachHeight } from "./catalog";
import { footprintSize } from "./grid";
import type { Rng } from "./rng";
import type { RobotState, Simulation } from "./sim";
import { CELL_M, slotCounts, slotPosition } from "./slots";
import type { Cell, RobotSpec, WorldObject } from "./types";

/** Measured skills: outcomes and durations from simulated rollouts of a real robot model
 * (measure/g1), looked up by the situation in the home instead of one assumed success rate.
 * Each measured skill is a short program (code as policy) run in MuJoCo physics; its source
 * ships with the data and is shown in the robot's info popup. */

export type Outcome = "ok" | "miss" | "collision" | "unreachable";
export const OUTCOMES: Outcome[] = ["ok", "miss", "collision", "unreachable"];

/** The situation keys a bin can be measured over, with how far a home's situation may be from a
 * measured grid point and still use it. */
export const SITUATION_TOL = {
  forwardM: 0.06,
  lateralM: 0.09,
  surfaceH: 0.11,
  handH: 0.08,
  shelfH: 0.11,
  rackH: 0.11,
  binH: 0.11,
  massKg: 0.5,
  sinkH: 0.06,
  potH: 0.11,
  counterH: 0.06,
} as const;
export type SituationKey = keyof typeof SITUATION_TOL;
export type SkillContext = Partial<Record<SituationKey, number>>;

export interface Bin extends SkillContext {
  n: number;
  ok: number;
  miss: number;
  collision: number;
  unreachable: number;
  /** motion time of the rollouts; null when every rollout was out of reach */
  seconds: { p50: number; p90: number } | null;
  clips: Partial<Record<Outcome, string>>;
  /** how far from the furniture the robot stood */
  standoffM?: number;
  /** trash bag: median hand sag under the load (m) */
  sagM?: number;
  /** "robot part/furniture part" -> how many rollouts collided that way */
  collisionWith?: Record<string, number>;
}

export interface MeasuredSkill {
  item: string;
  /** the program's file name and source (measure/g1/programs) */
  program?: string;
  source?: string;
  bins: Bin[];
}

export interface MeasuredModel {
  version: number;
  robot: string;
  generatedBy: { script: string; date: string; method: string; seedsPerBin: number };
  spec: {
    heightM: number;
    standoffM: number;
    maxShelfH: number;
    /** heaviest trash bag lifted clear in at least half the rollouts (kg) */
    payloadKg?: number;
    grip?: string;
  };
  skills: Record<string, MeasuredSkill>;
}

export const MODELS: Record<string, MeasuredModel> = { g1: g1 as unknown as MeasuredModel };

export function modelFor(spec: RobotSpec): MeasuredModel | undefined {
  return spec.measured ? MODELS[spec.measured] : undefined;
}

export function measuredSkill(spec: RobotSpec, skillId: string): MeasuredSkill | undefined {
  return modelFor(spec)?.skills[skillId];
}

/** The measured bin for a situation: the nearest grid point over the keys the situation names,
 * or null outside the measured range (treated as out of reach). */
export function findBin(ms: MeasuredSkill, ctx: SkillContext): Bin | null {
  let best: Bin | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  const keys = (Object.keys(ctx) as SituationKey[]).filter((k) => ctx[k] !== undefined);
  for (const b of ms.bins) {
    let d = 0;
    let fits = true;
    for (const k of keys) {
      const bv = b[k];
      if (bv === undefined) {
        fits = false;
        break;
      }
      const dk = (bv - (ctx[k] ?? 0)) / SITUATION_TOL[k];
      if (Math.abs(dk) > 1) {
        fits = false;
        break;
      }
      d += dk * dk;
    }
    if (fits && d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

export const pOk = (b: Bin | null) => (b && b.n > 0 ? b.ok / b.n : 0);

export function drawOutcome(b: Bin, rng: Rng): Outcome {
  let u = rng.next() * b.n;
  for (const o of OUTCOMES) {
    u -= b[o];
    if (u < 0) return o;
  }
  return "ok";
}

/** Where the robot's pelvis stands when working from an access cell, and which way it faces:
 * it steps from the cell centre to the measured stand-off from the furniture edge. */
export function standPose(o: WorldObject, cell: Cell, standoffM: number) {
  const { d } = footprintSize(o.type, o.rot);
  let fx = 0;
  let fy = 0;
  if (cell.y >= o.y + d) fy = -1;
  else if (cell.y < o.y) fy = 1;
  else if (cell.x < o.x) fx = 1;
  else fx = -1;
  const step = 0.5 - standoffM / CELL_M;
  return { px: cell.x + 0.5 + fx * step, py: cell.y + 0.5 + fy * step, fx, fy };
}

/** The situation for picking from table place k while standing at an access cell. */
export function slotContext(
  o: WorldObject,
  cell: Cell,
  k: number,
  standoffM: number,
): SkillContext {
  const p = standPose(o, cell, standoffM);
  const s = slotPosition(o, k);
  const rx = s.x - p.px;
  const ry = s.y - p.py;
  return {
    forwardM: (rx * p.fx + ry * p.fy) * CELL_M,
    lateralM: Math.abs(rx * p.fy - ry * p.fx) * CELL_M,
    surfaceH: CATALOG[o.type]?.h,
  };
}

export interface SlotChoice {
  k: number;
  bin: Bin;
  p: number;
}

/** Places with dishes this robot can pick from that cell, most likely to succeed first. */
export function reachableSlots(model: MeasuredModel, o: WorldObject, cell: Cell): SlotChoice[] {
  const ms = model.skills.pickDishes;
  if (!ms) return [];
  const out: SlotChoice[] = [];
  slotCounts(o).forEach((n, k) => {
    if (n <= 0) return;
    const bin = findBin(ms, slotContext(o, cell, k, model.spec.standoffM));
    if (bin && bin.ok > 0) out.push({ k, bin, p: pOk(bin) });
  });
  return out.sort((a, b) => b.p - a.p);
}

/** Access cells from which the robot can reach at least one dish. */
export function pickCells(sim: Simulation, r: RobotState, o: WorldObject): Cell[] {
  const model = modelFor(r.spec);
  if (!model) return sim.grid.accessCells(o);
  return sim.grid.accessCells(o).filter((c) => reachableSlots(model, o, c).length > 0);
}

/** Furthest forward reach with any success, for explanations. */
export function maxReachM(model: MeasuredModel): number {
  const bins = model.skills.pickDishes?.bins ?? [];
  return Math.max(0, ...bins.filter((b) => b.ok > 0).map((b) => b.forwardM ?? 0));
}

/** Botville skills that run the same measured program as another one. */
const MEASURED_AS: Record<string, string> = { returnCleanDishes: "loadDishes" };

/** The measured program behind a Botville skill, if this robot has one. */
export function measuredId(model: MeasuredModel, skillId: string): string | null {
  const id = MEASURED_AS[skillId] ?? skillId;
  return model.skills[id] ? id : null;
}

/** The situation a measured skill finds at a piece of furniture (or a type, as furnished). */
export function situationFor(id: string, objectType: string, o?: WorldObject): SkillContext {
  switch (id) {
    case "takeDrink":
      return { shelfH: reachHeight("fridge", o) }; // the drinks shelf
    case "putAwayDishes":
      return { shelfH: reachHeight(objectType, o) ?? CATALOG[objectType]?.h ?? 1 };
    case "serveDrink":
      return { handH: PALM_H };
    case "loadDishes":
    case "unloadDishes":
      return { rackH: RACK_H };
    case "takeTrash": {
      const b = binOf(o);
      return { binH: b.binH, massKg: b.trashKg };
    }
    case "fillWater":
      return { sinkH: CATALOG.sink?.h ?? 0.9 };
    case "waterPlant":
      return { potH: potOf(o) };
    case "pickKnife":
    case "pickBoard":
      return { counterH: CATALOG.counter?.h ?? 0.9 };
    default:
      return {};
  }
}

/** The situation for a measured skill on this object, as seen from the robot's current cell. */
export function contextFor(
  model: MeasuredModel,
  skillId: string,
  o: WorldObject,
  cell: Cell,
): { id: string; ctx: SkillContext; slot?: number; bin: Bin | null } | null {
  const id = measuredId(model, skillId);
  if (!id) return null;
  const ms = model.skills[id] as MeasuredSkill;
  if (id === "pickDishes") {
    const best = reachableSlots(model, o, cell)[0];
    if (!best) return { id, ctx: { forwardM: 99, lateralM: 0 }, bin: null };
    return {
      id,
      ctx: slotContext(o, cell, best.k, model.spec.standoffM),
      slot: best.k,
      bin: best.bin,
    };
  }
  const ctx = situationFor(id, o.type, o);
  return { id, ctx, bin: findBin(ms, ctx) };
}

/** Where the robot stood in the rollouts of this bin (pelvis to the furniture's near edge). */
export function binStandoff(model: MeasuredModel, id: string, b: Bin | null): number {
  return b?.standoffM ?? STANDOFF[id] ?? model.spec.standoffM;
}

/** Stand-offs of the skills whose bins do not name one (measure/g1/measure.py). */
const STANDOFF: Record<string, number> = {
  pickDishes: 0.15,
  serveDrink: 0.15,
  loadDishes: 0.2,
  unloadDishes: 0.2,
  takeTrash: 0.15,
  fillWater: 0.15,
  waterPlant: 0.15,
  pickKnife: 0.15,
  pickBoard: 0.22,
};

/** Why a measured skill cannot work at this piece of furniture (or this type, as furnished). */
export function measuredBlocker(
  spec: RobotSpec,
  skillId: string,
  objectType: string,
  o?: WorldObject,
): string | null {
  const model = modelFor(spec);
  const id = model && measuredId(model, skillId);
  if (!model || !id || id === "pickDishes") return null;
  const ctx = situationFor(id, objectType, o);
  const b = findBin(model.skills[id] as MeasuredSkill, ctx);
  if (b && b.ok > 0) return null;
  return `${situationWords(id, ctx)}: ${b ? outcomeReason(id, dominantFailure(b), b) : "outside what was measured"} (measured${b ? ` ${b.ok}/${b.n}` : ""})`;
}

function dominantFailure(b: Bin): Outcome {
  const fails: Outcome[] = ["unreachable", "collision", "miss"];
  return fails.reduce((a, o) => (b[o] > b[a] ? o : a), "unreachable");
}

/** The situation in words, e.g. "drinks shelf at 1.2 m". */
export function situationWords(id: string, ctx: SkillContext): string {
  switch (id) {
    case "takeDrink":
      return `Drinks shelf at ${ctx.shelfH} m`;
    case "putAwayDishes":
      return `Shelf at ${ctx.shelfH} m`;
    case "serveDrink":
      return `Handing a drink into a palm at ${ctx.handH} m`;
    case "loadDishes":
    case "unloadDishes":
      return `Dishwasher rack at ${ctx.rackH} m`;
    case "takeTrash":
      return `A ${ctx.massKg} kg bag in a ${ctx.binH} m bin`;
    case "fillWater":
      return `Sink at ${ctx.sinkH} m`;
    case "waterPlant":
      return `Pot rim at ${ctx.potH} m`;
    case "pickKnife":
    case "pickBoard":
      return `Counter at ${ctx.counterH} m`;
    default:
      return "Here";
  }
}

const WHERE: Record<string, string> = {
  pickDishes: "table",
  putAwayDishes: "shelf",
  takeDrink: "fridge",
  serveDrink: "resident",
  loadDishes: "rack",
  unloadDishes: "rack",
  takeTrash: "bin",
  fillWater: "sink",
  waterPlant: "plant",
  pickKnife: "counter",
  pickBoard: "counter",
};

const HELD: Record<string, string> = {
  bowl: "bowl",
  can: "can",
  bag: "bag",
  wcan: "watering can",
  knife: "knife",
  board: "cutting board",
};

/** What usually collides in this situation, in words. */
function collisionWords(b: Bin | undefined, where: string): string {
  const top = Object.entries(b?.collisionWith ?? {}).sort((x, y) => y[1] - x[1])[0]?.[0] ?? "";
  const held = HELD[top.split("/")[0] ?? ""];
  if (held) return `the ${held} hit the ${where}`;
  if (top.includes("wrist")) return `the wrist pressed into the ${where}`;
  if (top.includes("torso")) return `the body bumped the ${where}`;
  if (top.includes("shoulder") || top.includes("elbow")) return `the arm hit the ${where}`;
  return `the fingers hit the ${where}`;
}

const MISS: Record<string, string> = {
  pickDishes: "missed the bowl rim",
  putAwayDishes: "the bowl did not land on the shelf",
  takeDrink: "missed the can",
  serveDrink: "the can did not stay standing in the resident's palm",
  loadDishes: "the bowl did not land in the rack",
  unloadDishes: "missed the bowl rim",
  takeTrash: "the bag was too heavy to lift clear",
  fillWater: "the water missed the can's opening, or the lever was not pushed down",
  waterPlant: "too little water landed in the pot",
  pickKnife: "the pinch missed the knife's handle",
  pickBoard:
    "the board did not come off the counter (not pulled far enough, or the pinch missed its edge)",
};

/** Plain-language reason for a failed measured attempt. */
export function outcomeReason(skillId: string, o: Outcome, b?: Bin): string {
  const id = MEASURED_AS[skillId] ?? skillId;
  switch (o) {
    case "miss":
      return MISS[id] ?? "it did not work";
    case "collision":
      return collisionWords(b, WHERE[id] ?? "furniture");
    case "unreachable":
      return id === "takeTrash"
        ? "can't lift the bag high enough"
        : "out of reach for the palm-down pinch";
    default:
      return "done";
  }
}

export function binSummary(b: Bin): string {
  return `${b.ok}/${b.n} ok, ${b.miss} missed, ${b.collision} hit the furniture, ${b.unreachable} out of reach`;
}
