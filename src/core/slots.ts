import { footprintSize } from "./grid";
import type { WorldObject } from "./types";

/** Metres per grid cell. */
export const CELL_M = 0.6;
/** Dish places sit this far in from the table edge, one per seat. */
export const SLOT_INSET_M = 0.2;
/** Seat order: south (+y), north (-y), west (-x), east (+x). */
export const SLOT_KEYS = ["s0", "s1", "s2", "s3"] as const;

const num = (o: WorldObject, k: string) => Number(o.state[k] ?? 0);

/** Dirty dishes per place on a table. Layouts saved before places existed spread the total. */
export function slotCounts(o: WorldObject): number[] {
  if (SLOT_KEYS.some((k) => k in o.state)) return SLOT_KEYS.map((k) => num(o, k));
  const total = num(o, "dirty");
  return SLOT_KEYS.map((_, i) => Math.floor(total / 4) + (i < total % 4 ? 1 : 0));
}

function write(o: WorldObject, counts: number[]): void {
  SLOT_KEYS.forEach((k, i) => {
    o.state[k] = counts[i] ?? 0;
  });
  o.state.dirty = counts.reduce((a, b) => a + b, 0);
}

/** Put n dishes on the table, each on the emptiest place. */
export function addToSlots(o: WorldObject, n: number): void {
  const c = slotCounts(o);
  for (let i = 0; i < n; i++) {
    const k = c.indexOf(Math.min(...c));
    c[k] = (c[k] ?? 0) + 1;
  }
  write(o, c);
}

/** Take up to n dishes from place k; returns how many were taken. */
export function takeFromSlot(o: WorldObject, k: number, n: number): number {
  const c = slotCounts(o);
  const got = Math.min(n, c[k] ?? 0);
  c[k] = (c[k] ?? 0) - got;
  write(o, c);
  return got;
}

/** Take up to n dishes from the fullest places (robots that reach the whole table). */
export function takeAny(o: WorldObject, n: number): number {
  const c = slotCounts(o);
  let got = 0;
  while (got < n) {
    const max = Math.max(...c);
    if (max <= 0) break;
    const k = c.indexOf(max);
    c[k] = max - 1;
    got++;
  }
  write(o, c);
  return got;
}

/** Centre of place k in grid coordinates (continuous; cell (x, y) spans x..x+1). */
export function slotPosition(o: WorldObject, k: number): { x: number; y: number } {
  const { w, d } = footprintSize(o.type, o.rot);
  const cx = o.x + w / 2;
  const cy = o.y + d / 2;
  const inset = SLOT_INSET_M / CELL_M;
  switch (k) {
    case 0:
      return { x: cx, y: o.y + d - inset };
    case 1:
      return { x: cx, y: o.y + inset };
    case 2:
      return { x: o.x + inset, y: cy };
    default:
      return { x: o.x + w - inset, y: cy };
  }
}
