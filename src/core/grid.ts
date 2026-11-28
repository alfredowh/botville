import { CATALOG } from "./catalog";
import type { Cell, Layout, Room, Rot, WorldObject } from "./types";

export const DIRS: readonly Cell[] = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];

export function wallKey(o: "h" | "v", x: number, y: number): string {
  return `${o}:${x}:${y}`;
}

/** Key of the wall edge between two 4-adjacent cells. */
export function edgeBetween(a: Cell, b: Cell): string {
  if (a.x === b.x) return wallKey("h", a.x, Math.min(a.y, b.y));
  return wallKey("v", Math.min(a.x, b.x), a.y);
}

/** Footprint size after rotation. */
export function footprintSize(type: string, rot: Rot): { w: number; d: number } {
  const t = CATALOG[type];
  if (!t) throw new Error(`unknown object type ${type}`);
  return rot % 2 === 0 ? { w: t.w, d: t.d } : { w: t.d, d: t.w };
}

export function footprintCells(o: Pick<WorldObject, "type" | "x" | "y" | "rot">): Cell[] {
  const { w, d } = footprintSize(o.type, o.rot);
  const cells: Cell[] = [];
  for (let dy = 0; dy < d; dy++)
    for (let dx = 0; dx < w; dx++) cells.push({ x: o.x + dx, y: o.y + dy });
  return cells;
}

/** Walkability, walls and room lookup derived from a layout. Rebuilt whenever the layout changes. */
export class Grid {
  readonly width: number;
  readonly height: number;
  private walls: Set<string>;
  private blocked: Uint8Array;
  private roomOf: Int16Array;
  /** per cell: indices of walkable, wall-free 4-neighbours (immutable per grid) */
  private adj: Cell[][];
  private distCache = new Map<number, Int32Array>();
  private accessCache = new Map<string, Cell[]>();
  readonly rooms: Room[];

  constructor(layout: Layout) {
    this.width = layout.width;
    this.height = layout.height;
    this.rooms = layout.rooms;
    this.walls = new Set(layout.walls.map((w) => wallKey(w.o, w.x, w.y)));
    this.blocked = new Uint8Array(this.width * this.height);
    for (const o of layout.objects) {
      if (CATALOG[o.type]?.walkable) continue;
      for (const c of footprintCells(o)) if (this.inBounds(c)) this.blocked[this.idx(c)] = 1;
    }
    this.roomOf = new Int16Array(this.width * this.height).fill(-1);
    layout.rooms.forEach((r, i) => {
      for (let y = r.y; y < r.y + r.h; y++)
        for (let x = r.x; x < r.x + r.w; x++)
          if (this.inBounds({ x, y })) this.roomOf[this.idx({ x, y })] = i;
    });
    this.adj = [];
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) {
        const c = { x, y };
        const out: Cell[] = [];
        for (const d of DIRS) {
          const n = { x: x + d.x, y: y + d.y };
          if (this.walkable(n) && !this.hasWall(c, n)) out.push(n);
        }
        this.adj.push(out);
      }
  }

  idx(c: Cell): number {
    return c.y * this.width + c.x;
  }

  cellOf(i: number): Cell {
    return { x: i % this.width, y: Math.floor(i / this.width) };
  }

  inBounds(c: Cell): boolean {
    return c.x >= 0 && c.y >= 0 && c.x < this.width && c.y < this.height;
  }

  hasWall(a: Cell, b: Cell): boolean {
    return this.walls.has(edgeBetween(a, b));
  }

  walkable(c: Cell): boolean {
    return this.inBounds(c) && this.blocked[this.idx(c)] === 0;
  }

  /** Walkable 4-neighbours reachable without crossing a wall. Do not mutate the result. */
  neighbors(c: Cell): Cell[] {
    return this.inBounds(c) ? (this.adj[this.idx(c)] as Cell[]) : [];
  }

  /** Static BFS distance (cells) from `from` to every cell, -1 if unreachable. Memoized:
   * the grid is immutable, a layout edit builds a new Grid. Do not mutate the result. */
  distances(from: Cell): Int32Array {
    const k = this.inBounds(from) ? this.idx(from) : -1;
    const hit = this.distCache.get(k);
    if (hit) return hit;
    const dist = new Int32Array(this.width * this.height).fill(-1);
    if (k >= 0 && this.walkable(from)) {
      const q: Cell[] = [from];
      dist[k] = 0;
      for (let i = 0; i < q.length; i++) {
        const c = q[i] as Cell;
        const d = dist[this.idx(c)] as number;
        for (const n of this.neighbors(c)) {
          const ni = this.idx(n);
          if (dist[ni] === -1) {
            dist[ni] = d + 1;
            q.push(n);
          }
        }
      }
    }
    this.distCache.set(k, dist);
    return dist;
  }

  room(c: Cell): Room | undefined {
    if (!this.inBounds(c)) return undefined;
    const i = this.roomOf[this.idx(c)] ?? -1;
    return i >= 0 ? this.rooms[i] : undefined;
  }

  roomCells(roomId: string): Cell[] {
    const r = this.rooms.find((q) => q.id === roomId);
    if (!r) return [];
    const out: Cell[] = [];
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) if (this.walkable({ x, y })) out.push({ x, y });
    return out;
  }

  /** Cells a robot can stand on to use an object. */
  accessCells(o: WorldObject): Cell[] {
    const key = `${o.id}:${o.type}:${o.x}:${o.y}:${o.rot}`;
    const hit = this.accessCache.get(key);
    if (hit) return hit;
    const cells = this.computeAccess(o);
    this.accessCache.set(key, cells);
    return cells;
  }

  private computeAccess(o: WorldObject): Cell[] {
    const t = CATALOG[o.type];
    if (!t) return [];
    const fp = footprintCells(o);
    if (t.access === "self") return fp.filter((c) => this.inBounds(c));
    const inFp = new Set(fp.map((c) => this.idx(c)));
    const out = new Map<number, Cell>();
    for (const c of fp) {
      DIRS.forEach((d, di) => {
        if (t.access === "front" && di !== o.rot) return;
        const n = { x: c.x + d.x, y: c.y + d.y };
        if (!this.walkable(n) || inFp.has(this.idx(n)) || this.hasWall(c, n)) return;
        out.set(this.idx(n), n);
      });
    }
    return [...out.values()];
  }
}
