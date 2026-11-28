import { CATALOG } from "./catalog";
import type { Layout, Rot, WallEdge, WorldObject } from "./types";

/** Default fleet for the starter home. */
export const DEFAULT_FLEET = ["rover", "humanoid", "sweeper"];

function walls(o: "h" | "v", fixed: number, from: number, to: number, gaps: number[]): WallEdge[] {
  const out: WallEdge[] = [];
  for (let i = from; i <= to; i++) {
    if (gaps.includes(i)) continue;
    out.push(o === "h" ? { o, x: i, y: fixed } : { o, x: fixed, y: i });
  }
  return out;
}

let counter = 0;
function obj(type: string, x: number, y: number, rot: Rot = 0): WorldObject {
  const t = CATALOG[type];
  if (!t) throw new Error(`unknown type ${type}`);
  return { id: `${type}-${++counter}`, type, x, y, rot, state: structuredClone(t.initial) };
}

/** A two-bedroom-style starter apartment, 16 x 12 cells (one cell ~ 0.6 m). */
export function starterApartment(): Layout {
  counter = 0;
  return {
    version: 1,
    name: "Starter apartment",
    width: 16,
    height: 12,
    rooms: [
      { id: "kitchen", name: "Kitchen", x: 0, y: 0, w: 7, h: 5, color: "#efe3cf" },
      { id: "living", name: "Living room", x: 7, y: 0, w: 9, h: 7, color: "#e3e8d8" },
      { id: "bedroom", name: "Bedroom", x: 0, y: 5, w: 7, h: 7, color: "#e6dcea" },
      { id: "hall", name: "Hall", x: 7, y: 7, w: 4, h: 5, color: "#e9e4dc" },
      { id: "bathroom", name: "Bathroom", x: 11, y: 7, w: 5, h: 5, color: "#d9e7ec" },
    ],
    walls: [
      ...walls("v", 6, 0, 11, [1, 2, 3, 9]), // kitchen|living (open plan), bedroom|hall door
      ...walls("h", 4, 0, 6, []), // kitchen|bedroom
      ...walls("h", 6, 7, 15, [8]), // living|hall door
      ...walls("v", 10, 7, 11, [8]), // hall|bathroom door
    ],
    objects: [
      // kitchen
      obj("fridge", 0, 0),
      obj("counter", 1, 0),
      obj("sink", 3, 0),
      obj("stove", 4, 0),
      obj("dishwasher", 5, 0),
      obj("cabinet", 6, 0),
      obj("table", 2, 2),
      obj("trashbin", 0, 4, 1),
      // living room
      obj("sofa", 10, 0),
      obj("tv", 10, 5, 2),
      obj("bookshelf", 15, 2, 3),
      obj("plant", 7, 0),
      obj("plant", 15, 0),
      obj("dock", 13, 6),
      obj("dock", 14, 6),
      obj("dock", 15, 6),
      // bedroom
      obj("bed", 0, 8),
      obj("wardrobe", 3, 5),
      obj("basket", 5, 11),
      obj("plant", 0, 5),
      // hall
      obj("washer", 7, 11, 2),
      obj("door", 9, 11, 2),
      // bathroom
      obj("toilet", 15, 11, 3),
      obj("bathtub", 12, 11, 2),
    ],
  };
}

/** Copy of a layout with every object's state reset to its catalog default. */
export function freshLayout(l: Layout): Layout {
  const out = structuredClone(l);
  for (const o of out.objects) o.state = structuredClone(CATALOG[o.type]?.initial ?? {});
  return out;
}

/** Validate an untrusted layout (e.g. an imported file). Returns a reason or null. */
export function validateLayout(l: unknown): string | null {
  if (!l || typeof l !== "object") return "Not a layout";
  const x = l as Partial<Layout>;
  if (x.version !== 1) return "Unsupported layout version";
  if (!Number.isInteger(x.width) || !Number.isInteger(x.height)) return "Missing size";
  if ((x.width ?? 0) < 4 || (x.width ?? 0) > 64 || (x.height ?? 0) < 4 || (x.height ?? 0) > 64)
    return "Size must be 4..64 cells";
  if (!Array.isArray(x.rooms) || !Array.isArray(x.walls) || !Array.isArray(x.objects))
    return "Missing rooms, walls or objects";
  for (const o of x.objects)
    if (!o || typeof o.id !== "string" || !CATALOG[o.type]) return `Unknown object ${o?.type}`;
  return null;
}
