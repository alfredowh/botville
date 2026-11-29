import g1 from "../data/g1/skills.json";
import { CATALOG, REACH_HEIGHT } from "./catalog";
import { footprintSize } from "./grid";
import type { Rng } from "./rng";
import type { RobotState, Simulation } from "./sim";
import { CELL_M, slotCounts, slotPosition } from "./slots";
import type { Cell, RobotSpec, WorldObject } from "./types";

/** Measured skills: outcomes and durations from simulated rollouts of a real robot model
 * (measure/g1), looked up by the situation in the home instead of one assumed success rate. */

export type Outcome = "ok" | "miss" | "collision" | "unreachable";
export const OUTCOMES: Outcome[] = ["ok", "miss", "collision", "unreachable"];

export interface Bin {
  forwardM: number;
  lateralM: number;
  surfaceH?: number;
  shelfH?: number;
  n: number;
  ok: number;
  miss: number;
  collision: number;
  unreachable: number;
  /** motion time of the rollouts; null when every rollout was out of reach */
  seconds: { p50: number; p90: number } | null;
  clips: Partial<Record<Outcome, string>>;
  /** shelves: how far from the cabinet the robot stood */
  standoffM?: number;
  /** "robot part/furniture part" -> how many rollouts collided that way */
  collisionWith?: Record<string, number>;
}

export interface MeasuredSkill {
  item: string;
  bins: Bin[];
}

export interface MeasuredModel {
  version: number;
  robot: string;
  generatedBy: { script: string; date: string; method: string; seedsPerBin: number };
  spec: { heightM: number; standoffM: number; maxShelfH: number };
  skills: Record<string, MeasuredSkill>;
}

export const MODELS: Record<string, MeasuredModel> = { g1: g1 as unknown as MeasuredModel };

export interface SkillContext {
  forwardM: number;
  lateralM: number;
  surfaceH?: number;
  shelfH?: number;
}

export function modelFor(spec: RobotSpec): MeasuredModel | undefined {
  return spec.measured ? MODELS[spec.measured] : undefined;
}

export function measuredSkill(spec: RobotSpec, skillId: string): MeasuredSkill | undefined {
  return modelFor(spec)?.skills[skillId];
}

/** The measured bin for a situation: the nearest grid point, or null outside the measured
 * range (treated as out of reach). */
export function findBin(ms: MeasuredSkill, ctx: SkillContext): Bin | null {
  let best: Bin | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const b of ms.bins) {
    const dh =
      ctx.shelfH !== undefined
        ? (b.shelfH ?? 0) - ctx.shelfH
        : ctx.surfaceH !== undefined && b.surfaceH !== undefined
          ? b.surfaceH - ctx.surfaceH
          : 0;
    const df = b.forwardM - ctx.forwardM;
    const dl = b.lateralM - ctx.lateralM;
    if (Math.abs(df) > 0.06 || Math.abs(dl) > 0.09 || Math.abs(dh) > 0.11) continue;
    const d = df * df + dl * dl + dh * dh;
    if (d < bestD) {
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
  return Math.max(0, ...bins.filter((b) => b.ok > 0).map((b) => b.forwardM));
}

/** The situation for a measured skill on this object, as seen from the robot's current cell. */
export function contextFor(
  model: MeasuredModel,
  skillId: string,
  o: WorldObject,
  cell: Cell,
): { ctx: SkillContext; slot?: number; bin: Bin | null } | null {
  const ms = model.skills[skillId];
  if (!ms) return null;
  if (skillId === "pickDishes") {
    const best = reachableSlots(model, o, cell)[0];
    if (!best) return { ctx: { forwardM: 99, lateralM: 0 }, bin: null };
    return {
      ctx: slotContext(o, cell, best.k, model.spec.standoffM),
      slot: best.k,
      bin: best.bin,
    };
  }
  const shelfH = REACH_HEIGHT[o.type] ?? CATALOG[o.type]?.h ?? 1;
  const ctx = { forwardM: 0.3, lateralM: 0, shelfH };
  return { ctx, bin: findBin(ms, ctx) };
}

/** What usually collides in this situation, in words. */
function collisionWords(b: Bin | undefined, where: string): string {
  const top = Object.entries(b?.collisionWith ?? {}).sort((x, y) => y[1] - x[1])[0]?.[0] ?? "";
  if (top.startsWith("bowl")) return `the bowl hit the ${where} edge`;
  if (top.includes("wrist")) return `the wrist pressed into the ${where}`;
  if (top.includes("torso")) return `the body bumped the ${where}`;
  return `the fingers hit the ${where}`;
}

/** Plain-language reason for a failed measured attempt. */
export function outcomeReason(skillId: string, o: Outcome, b?: Bin): string {
  const where = skillId === "putAwayDishes" ? "shelf" : "table";
  switch (o) {
    case "miss":
      return skillId === "putAwayDishes"
        ? "the bowl did not land on the shelf"
        : "missed the bowl rim";
    case "collision":
      return collisionWords(b, where);
    case "unreachable":
      return "could not reach it";
    default:
      return "done";
  }
}

export function binSummary(b: Bin): string {
  return `${b.ok}/${b.n} ok, ${b.miss} missed, ${b.collision} hit the furniture, ${b.unreachable} out of reach`;
}
