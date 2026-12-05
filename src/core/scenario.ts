import { CATALOG, FRIENDLY } from "./catalog";
import { normalizeFleet, RETIRED_ROBOTS, ROBOT_SPECS } from "./robots";
import type { Layout, Rot, WallEdge, WorldObject } from "./types";

/** The robots a new home starts with. */
export const DEFAULT_FLEET = ["g1"];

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
      obj("plant", 0, 5),
      // hall
      obj("door", 9, 11, 2),
      // bathroom
      obj("toilet", 15, 11, 3),
      obj("bathtub", 12, 11, 2),
    ],
  };
}

/** A compact studio, 10 x 8 cells: one living space with a kitchenette, a bathroom and an entry. */
export function studioFlat(): Layout {
  counter = 0;
  return {
    version: 1,
    name: "Studio",
    width: 10,
    height: 8,
    rooms: [
      { id: "studio", name: "Studio", x: 0, y: 0, w: 10, h: 5, color: "#e8e4d8" },
      { id: "bathroom", name: "Bathroom", x: 0, y: 5, w: 4, h: 3, color: "#d9e7ec" },
      { id: "entry", name: "Entry", x: 4, y: 5, w: 6, h: 3, color: "#e9e4dc" },
    ],
    walls: [
      ...walls("h", 4, 0, 9, [7]), // studio | bathroom and entry, door at x 7
      ...walls("v", 3, 5, 7, [6]), // bathroom | entry door
    ],
    objects: [
      obj("fridge", 0, 0),
      obj("counter", 1, 0),
      obj("sink", 3, 0),
      obj("stove", 4, 0),
      obj("dishwasher", 5, 0),
      obj("cabinet", 6, 0),
      obj("plant", 7, 0),
      obj("bed", 8, 0),
      obj("table", 4, 2),
      obj("sofa", 3, 4, 2),
      obj("wardrobe", 8, 4, 2),
      obj("trashbin", 0, 4, 1),
      obj("toilet", 0, 7, 1),
      obj("bathtub", 2, 7, 2),
      obj("dock", 5, 7),
      obj("dock", 6, 7),
      obj("dock", 7, 7),
      obj("door", 9, 7, 2),
    ],
  };
}

/** A family house, 20 x 14 cells: open kitchen and living room, two bedrooms, hall, bathroom. */
export function familyHouse(): Layout {
  counter = 0;
  return {
    version: 1,
    name: "Family house",
    width: 20,
    height: 14,
    rooms: [
      { id: "kitchen", name: "Kitchen", x: 0, y: 0, w: 8, h: 6, color: "#efe3cf" },
      { id: "living", name: "Living room", x: 8, y: 0, w: 12, h: 8, color: "#e3e8d8" },
      { id: "bedroom", name: "Bedroom", x: 0, y: 6, w: 8, h: 8, color: "#e6dcea" },
      { id: "hall", name: "Hall", x: 8, y: 8, w: 4, h: 6, color: "#e9e4dc" },
      { id: "bathroom", name: "Bathroom", x: 12, y: 8, w: 4, h: 6, color: "#d9e7ec" },
      { id: "kids", name: "Kids' room", x: 16, y: 8, w: 4, h: 6, color: "#e4e2f0" },
    ],
    walls: [
      ...walls("v", 7, 0, 5, [1, 2, 3, 4]), // kitchen | living, open plan
      ...walls("v", 7, 6, 13, [10]), // bedroom | living and hall, door to the hall
      ...walls("h", 5, 0, 7, []), // kitchen | bedroom
      ...walls("h", 7, 8, 19, [9, 17]), // living | hall (door x 9) and kids' room (door x 17)
      ...walls("v", 11, 8, 13, [11]), // hall | bathroom door
      ...walls("v", 15, 8, 13, []), // bathroom | kids' room
    ],
    objects: [
      // kitchen
      obj("fridge", 0, 0),
      obj("counter", 1, 0),
      obj("sink", 3, 0),
      obj("stove", 4, 0),
      obj("dishwasher", 5, 0),
      obj("cabinet", 6, 0),
      obj("table", 3, 3),
      obj("trashbin", 0, 5, 1),
      obj("plant", 7, 5),
      // living room
      obj("sofa", 11, 0),
      obj("tv", 11, 4, 2),
      obj("bookshelf", 19, 2, 3),
      obj("plant", 8, 0),
      obj("plant", 19, 0),
      obj("dock", 13, 7),
      obj("dock", 14, 7),
      obj("dock", 15, 7),
      // bedroom
      obj("bed", 0, 9),
      obj("wardrobe", 3, 6),
      obj("plant", 0, 6),
      // hall
      obj("door", 10, 13, 2),
      // bathroom
      obj("toilet", 15, 13, 3),
      obj("bathtub", 12, 13, 2),
      // kids' room
      obj("bed", 18, 10),
      obj("wardrobe", 18, 8),
      obj("plant", 16, 13),
    ],
  };
}

/** Homes offered in build mode and used by the benchmark. */
export const PRESETS: { id: string; make: () => Layout }[] = [
  { id: "starter", make: starterApartment },
  { id: "studio", make: studioFlat },
  { id: "family", make: familyHouse },
];

/** Copy of a layout with every object's state reset to its catalog default; how a piece is
 * set up (robot-friendly) is part of the design and kept. */
export function freshLayout(l: Layout): Layout {
  const out = structuredClone(l);
  for (const o of out.objects) {
    const friendly = o.state.friendly === true;
    o.state = structuredClone(CATALOG[o.type]?.initial ?? {});
    if (friendly) o.state.friendly = true;
  }
  return out;
}

/** Copy of a layout with every piece that has a robot-friendly variant switched to it. */
export function robotFriendly(l: Layout): Layout {
  const out = structuredClone(l);
  out.name = `${l.name}, robot-friendly`;
  for (const o of out.objects) if (FRIENDLY[o.type]) o.state.friendly = true;
  return out;
}

/** The home the app starts with (and Reset returns to): the starter apartment with
 * robot-friendly furniture, so the G1 can do every task in it (the benchmark still compares it
 * with the apartment as furnished for people). */
export function defaultHome(): Layout {
  return robotFriendly(starterApartment());
}

/** Furniture of older versions that is no longer part of Botville (laundry left in v0.6). */
export const RETIRED_OBJECTS = new Set(["basket", "washer"]);

/** An older layout with retired furniture removed, and the types that were removed. Anything
 * that is not a layout is passed through for validateLayout to reject. */
export function upgradeLayout(l: unknown): { layout: unknown; removed: string[] } {
  const x = l as Partial<Layout> | null;
  if (!x || typeof x !== "object" || !Array.isArray(x.objects)) return { layout: l, removed: [] };
  const objects = x.objects.filter((o) => !RETIRED_OBJECTS.has(o?.type));
  const removed = [...new Set(x.objects.map((o) => o?.type).filter((t) => RETIRED_OBJECTS.has(t)))];
  return { layout: { ...x, objects }, removed };
}

const RETIRED_NAMES: Record<string, string> = {
  rover: "the Rover",
  sweeper: "the Sweeper",
  basket: "the laundry basket",
  washer: "the washing machine",
};

/** A home from an older save or share link: retired furniture and robots removed, unknown robot
 * ids dropped. `notice` says what was removed, for the player. */
export function upgradeHome(
  layout: unknown,
  fleet: readonly unknown[],
): { layout: unknown; fleet: string[]; notice: string | null } {
  const up = upgradeLayout(layout);
  const ids = fleet.filter((f): f is string => typeof f === "string");
  const kept = normalizeFleet(ids).filter((f) => f in ROBOT_SPECS);
  const gone = [...new Set(ids.filter((f) => RETIRED_ROBOTS.has(f))), ...up.removed].map(
    (k) => RETIRED_NAMES[k] ?? k,
  );
  const list =
    gone.length > 1 ? `${gone.slice(0, -1).join(", ")} and ${gone[gone.length - 1]}` : gone[0];
  const notice = list
    ? `Botville now has only the G1 and no laundry: ${list} ${gone.length > 1 ? "were" : "was"} removed from this home.`
    : null;
  return { layout: up.layout, fleet: kept, notice };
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
