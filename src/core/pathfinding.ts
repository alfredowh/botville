import type { Grid } from "./grid";
import type { Cell } from "./types";

/** Seconds per discrete time step. The simulation ticks at exactly this rate. */
export const STEP = 0.25;

/** A waypoint in space-time: the robot is at (x, y) at step t. */
export interface TimedCell extends Cell {
  t: number;
}

interface Interval {
  t0: number;
  t1: number; // exclusive; Infinity = parked
  owner: string;
}

/** Space-time reservation table for cooperative multi-robot path planning (prioritized
 * cooperative A*, Silver 2005). Each robot reserves the cells it will occupy over time;
 * later planners route around those reservations, so robots never collide or swap. */
export class Reservations {
  private byCell = new Map<number, Interval[]>();
  private byOwner = new Map<string, { cell: number; iv: Interval }[]>();

  constructor(private width: number) {}

  private key(c: Cell): number {
    return c.y * this.width + c.x;
  }

  reserve(c: Cell, t0: number, t1: number, owner: string): void {
    const k = this.key(c);
    const iv = { t0, t1, owner };
    let list = this.byCell.get(k);
    if (!list) {
      list = [];
      this.byCell.set(k, list);
    }
    list.push(iv);
    let own = this.byOwner.get(owner);
    if (!own) {
      own = [];
      this.byOwner.set(owner, own);
    }
    own.push({ cell: k, iv });
  }

  release(owner: string): void {
    const own = this.byOwner.get(owner);
    if (!own) return;
    for (const { cell, iv } of own) {
      const list = this.byCell.get(cell);
      if (!list) continue;
      const i = list.indexOf(iv);
      if (i >= 0) list.splice(i, 1);
      if (list.length === 0) this.byCell.delete(cell);
    }
    this.byOwner.delete(owner);
  }

  /** True if no other owner holds `c` during [t0, t1). */
  free(c: Cell, t0: number, t1: number, owner: string, ignore?: (o: string) => boolean): boolean {
    const list = this.byCell.get(this.key(c));
    if (!list) return true;
    for (const iv of list) {
      if (iv.owner === owner || ignore?.(iv.owner)) continue;
      if (iv.t0 < t1 && t0 < iv.t1) return false;
    }
    return true;
  }

  /** True if another owner has parked on `c` with no end time. */
  parkedByOther(c: Cell, owner: string, ignore?: (o: string) => boolean): boolean {
    const list = this.byCell.get(this.key(c));
    if (!list) return false;
    return list.some(
      (iv) => iv.owner !== owner && !ignore?.(iv.owner) && iv.t1 === Number.POSITIVE_INFINITY,
    );
  }

  /** Owners holding `c` at any time from t0 on. */
  holders(c: Cell, t0: number): string[] {
    const list = this.byCell.get(this.key(c)) ?? [];
    return list.filter((iv) => iv.t1 > t0).map((iv) => iv.owner);
  }

  /** Drop intervals that ended before `now`. */
  gc(now: number): void {
    for (const [owner, own] of this.byOwner) {
      const keep = own.filter(({ cell, iv }) => {
        if (iv.t1 > now) return true;
        const list = this.byCell.get(cell);
        if (list) {
          const i = list.indexOf(iv);
          if (i >= 0) list.splice(i, 1);
          if (list.length === 0) this.byCell.delete(cell);
        }
        return false;
      });
      if (keep.length) this.byOwner.set(owner, keep);
      else this.byOwner.delete(owner);
    }
  }

  /** Reserve a planned path, then park at its last cell forever (until the next replan). */
  commit(path: TimedCell[], moveSteps: number, owner: string): void {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i] as TimedCell;
      const b = path[i + 1] as TimedCell;
      this.reserve(a, a.t, b.t, owner);
      if (a.x !== b.x || a.y !== b.y) this.reserve(b, a.t, a.t + moveSteps, owner);
    }
    const last = path[path.length - 1] as TimedCell;
    this.reserve(last, last.t, Number.POSITIVE_INFINITY, owner);
  }
}

class MinHeap<T> {
  private a: { f: number; v: T }[] = [];
  get size(): number {
    return this.a.length;
  }
  push(f: number, v: T): void {
    const a = this.a;
    a.push({ f, v });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((a[p] as { f: number }).f <= f) break;
      [a[p], a[i]] = [a[i] as { f: number; v: T }, a[p] as { f: number; v: T }];
      i = p;
    }
  }
  pop(): T | undefined {
    const a = this.a;
    if (a.length === 0) return undefined;
    const top = a[0] as { f: number; v: T };
    const last = a.pop() as { f: number; v: T };
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && (a[l] as { f: number }).f < (a[m] as { f: number }).f) m = l;
        if (r < a.length && (a[r] as { f: number }).f < (a[m] as { f: number }).f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i] as { f: number; v: T }, a[m] as { f: number; v: T }];
        i = m;
      }
    }
    return top.v;
  }
}

export interface PlanOptions {
  /** max steps to search into the future */
  horizon?: number;
  /** reservations of these owners are ignored (used to find who blocks the way) */
  ignore?: (owner: string) => boolean;
}

/** Space-time A* from `start` at step `t0` to any of `goals`. Moving one cell takes
 * `moveSteps` steps and holds both cells meanwhile. The goal must be free from arrival on,
 * because the robot parks there. Returns timed waypoints or null. */
export function planPath(
  grid: Grid,
  res: Reservations,
  owner: string,
  start: Cell,
  t0: number,
  goals: Cell[],
  moveSteps: number,
  opts: PlanOptions = {},
): TimedCell[] | null {
  const horizon = opts.horizon ?? 240;
  const ignore = opts.ignore;
  // A goal parked on forever by another robot can never be reached; drop it up front so a
  // hopeless search does not explore the whole horizon.
  goals = goals.filter((g) => grid.inBounds(g) && !res.parkedByOther(g, owner, ignore));
  const goalSet = new Set(goals.map((g) => grid.idx(g)));
  if (goalSet.size === 0) return null;
  const h = (c: Cell) => {
    let best = Number.POSITIVE_INFINITY;
    for (const g of goals) best = Math.min(best, Math.abs(g.x - c.x) + Math.abs(g.y - c.y));
    return best * moveSteps;
  };
  const span = horizon + moveSteps + 2;
  const key = (c: Cell, t: number) => grid.idx(c) * span + (t - t0);
  const parent = new Map<number, number>();
  const closed = new Set<number>();
  const heap = new MinHeap<TimedCell>();
  const startKey = key(start, t0);
  parent.set(startKey, -1);
  heap.push(h(start), { x: start.x, y: start.y, t: t0 });

  while (heap.size > 0) {
    const cur = heap.pop() as TimedCell;
    const ck = key(cur, cur.t);
    if (closed.has(ck)) continue;
    closed.add(ck);

    if (goalSet.has(grid.idx(cur)) && freeForever(res, cur, cur.t, owner, ignore)) {
      const path: TimedCell[] = [];
      let k = ck;
      while (k !== -1) {
        const ci = Math.floor(k / span);
        const c = grid.cellOf(ci);
        path.push({ x: c.x, y: c.y, t: (k % span) + t0 });
        k = parent.get(k) ?? -1;
      }
      return path.reverse();
    }
    if (cur.t - t0 >= horizon) continue;

    // wait in place
    if (res.free(cur, cur.t, cur.t + 1, owner, ignore)) {
      const nk = key(cur, cur.t + 1);
      if (!closed.has(nk) && !parent.has(nk)) {
        parent.set(nk, ck);
        heap.push(cur.t + 1 - t0 + h(cur), { x: cur.x, y: cur.y, t: cur.t + 1 });
      }
    }
    // move
    for (const n of grid.neighbors(cur)) {
      const t1 = cur.t + moveSteps;
      if (!res.free(cur, cur.t, t1, owner, ignore) || !res.free(n, cur.t, t1, owner, ignore))
        continue;
      const nk = key(n, t1);
      if (closed.has(nk) || parent.has(nk)) continue;
      parent.set(nk, ck);
      heap.push(t1 - t0 + h(n), { x: n.x, y: n.y, t: t1 });
    }
  }
  return null;
}

function freeForever(
  res: Reservations,
  c: Cell,
  t: number,
  owner: string,
  ignore?: (o: string) => boolean,
): boolean {
  return res.free(c, t, Number.POSITIVE_INFINITY, owner, ignore);
}

/** Static shortest path length in cells (no robots), for cost estimates. */
export function distanceField(grid: Grid, from: Cell): Int32Array {
  return grid.distances(from);
}
