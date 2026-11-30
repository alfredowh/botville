import type { ObjState } from "./types";

/** Where a robot must stand to use an object.
 * front: the cells in front of the footprint; all: any cell around it; self: on top of it. */
export type Access = "front" | "all" | "self";

export interface ObjectType {
  type: string;
  label: string;
  category: "kitchen" | "living" | "bedroom" | "bathroom" | "utility";
  /** footprint in cells before rotation (w along x, d along y) */
  w: number;
  d: number;
  /** visual height in metres */
  h: number;
  access: Access;
  /** robots can drive over it (docks) */
  walkable?: boolean;
  color: string;
  initial: ObjState;
}

export const CATALOG: Record<string, ObjectType> = {
  fridge: {
    type: "fridge",
    label: "Fridge",
    category: "kitchen",
    w: 1,
    d: 1,
    h: 1.9,
    access: "front",
    color: "#dfe6ec",
    initial: { open: false, drinks: 12 },
  },
  counter: {
    type: "counter",
    label: "Counter",
    category: "kitchen",
    w: 2,
    d: 1,
    h: 0.9,
    access: "front",
    color: "#c9b79c",
    initial: {},
  },
  sink: {
    type: "sink",
    label: "Sink",
    category: "kitchen",
    w: 1,
    d: 1,
    h: 0.9,
    access: "front",
    color: "#b8c4cc",
    initial: {},
  },
  stove: {
    type: "stove",
    label: "Stove",
    category: "kitchen",
    w: 1,
    d: 1,
    h: 0.9,
    access: "front",
    color: "#5d6670",
    initial: {},
  },
  dishwasher: {
    type: "dishwasher",
    label: "Dishwasher",
    category: "kitchen",
    w: 1,
    d: 1,
    h: 0.9,
    access: "front",
    color: "#9aa7b1",
    initial: { load: 0, clean: 0, running: false, doneAt: 0 },
  },
  cabinet: {
    type: "cabinet",
    label: "Tall cabinet",
    category: "kitchen",
    w: 1,
    d: 1,
    h: 2.1,
    access: "front",
    color: "#a8805a",
    initial: { dishes: 0 },
  },
  table: {
    type: "table",
    label: "Dining table",
    category: "kitchen",
    w: 2,
    d: 2,
    h: 0.75,
    access: "all",
    color: "#b08a5e",
    initial: { dirty: 0, s0: 0, s1: 0, s2: 0, s3: 0 },
  },
  trashbin: {
    type: "trashbin",
    label: "Trash bin",
    category: "kitchen",
    w: 1,
    d: 1,
    h: 0.7,
    access: "front",
    color: "#6f7d64",
    initial: { fill: 20 },
  },
  sofa: {
    type: "sofa",
    label: "Sofa",
    category: "living",
    w: 3,
    d: 1,
    h: 0.85,
    access: "front",
    color: "#5b7fa6",
    initial: { request: false, deadline: 0, drinks: 0 },
  },
  tv: {
    type: "tv",
    label: "TV stand",
    category: "living",
    w: 2,
    d: 1,
    h: 1.0,
    access: "front",
    color: "#3b3f45",
    initial: {},
  },
  bookshelf: {
    type: "bookshelf",
    label: "Bookshelf",
    category: "living",
    w: 2,
    d: 1,
    h: 2.0,
    access: "front",
    color: "#8c6a48",
    initial: {},
  },
  plant: {
    type: "plant",
    label: "Plant",
    category: "living",
    w: 1,
    d: 1,
    h: 1.1,
    access: "all",
    color: "#4f8a4b",
    initial: { water: 70 },
  },
  bed: {
    type: "bed",
    label: "Bed",
    category: "bedroom",
    w: 2,
    d: 3,
    h: 0.6,
    access: "all",
    color: "#e2d7c3",
    initial: { folded: 0 },
  },
  wardrobe: {
    type: "wardrobe",
    label: "Wardrobe",
    category: "bedroom",
    w: 2,
    d: 1,
    h: 2.2,
    access: "front",
    color: "#7b5d44",
    initial: { clothes: 0 },
  },
  basket: {
    type: "basket",
    label: "Laundry basket",
    category: "bedroom",
    w: 1,
    d: 1,
    h: 0.6,
    access: "all",
    color: "#c9a96e",
    initial: { fill: 30 },
  },
  washer: {
    type: "washer",
    label: "Washing machine",
    category: "utility",
    w: 1,
    d: 1,
    h: 0.9,
    access: "front",
    color: "#e8edf0",
    initial: { load: 0, clean: 0, running: false, doneAt: 0 },
  },
  toilet: {
    type: "toilet",
    label: "Toilet",
    category: "bathroom",
    w: 1,
    d: 1,
    h: 0.8,
    access: "front",
    color: "#f2f4f5",
    initial: { dirt: 20 },
  },
  bathtub: {
    type: "bathtub",
    label: "Bathtub",
    category: "bathroom",
    w: 2,
    d: 1,
    h: 0.6,
    access: "front",
    color: "#eef2f4",
    initial: {},
  },
  door: {
    type: "door",
    label: "Front door",
    category: "utility",
    w: 1,
    d: 1,
    h: 2.1,
    access: "front",
    color: "#7a4e2d",
    initial: { trashOut: 0 },
  },
  dock: {
    type: "dock",
    label: "Charging dock",
    category: "utility",
    w: 1,
    d: 1,
    h: 0.05,
    access: "self",
    walkable: true,
    color: "#2fbf9f",
    initial: {},
  },
};

/** Height at which each object is manipulated (metres). Drives reach feasibility. */
export const REACH_HEIGHT: Record<string, number> = {
  fridge: 1.2,
  cabinet: 1.6,
  wardrobe: 1.8,
  bookshelf: 1.7,
};

/** Robot-friendly variants, switched on per piece (`state.friendly`): the same furniture used so
 * that a short robot can serve it. Heights the robot reaches into (m), the trash bag's weight. */
export const FRIENDLY: Record<
  string,
  { label: string; reach?: number; binH?: number; trashKg?: number }
> = {
  cabinet: { label: "Dishes on the shelves up to 1.1 m", reach: 1.1 },
  fridge: { label: "Drinks on the 1.05 m shelf", reach: 1.05 },
  wardrobe: { label: "Clothes on the 1.1 m shelf", reach: 1.1 },
  trashbin: { label: "Small 0.45 m bin, 3 kg bags", binH: 0.45, trashKg: 3 },
};

/** The kitchen bin as furnished: a full bag in it weighs ITEM_WEIGHT.trash. */
export const BIN_H = 0.7;

interface HasState {
  type: string;
  state: ObjState;
}

/** Is this piece set up robot-friendly? */
export function isFriendly(o: HasState | undefined): boolean {
  return !!o && !!FRIENDLY[o.type] && o.state.friendly === true;
}

/** How high a robot reaches into this piece (or this type, as furnished), if it matters. */
export function reachHeight(type: string, o?: HasState): number | undefined {
  return (isFriendly(o) ? FRIENDLY[type]?.reach : undefined) ?? REACH_HEIGHT[type];
}

/** The trash bin's height and the weight of a full bag in it. */
export function binOf(o?: HasState): { binH: number; trashKg: number } {
  const f = isFriendly(o) ? FRIENDLY.trashbin : undefined;
  return { binH: f?.binH ?? BIN_H, trashKg: f?.trashKg ?? ITEM_WEIGHT.trash };
}

/** Where a drink is set down for someone on the sofa: its side table (m). */
export const SERVE_H = 0.45;

/** The dishwasher rack bowls go into: the upper rack, pulled out (m above the floor). */
export const RACK_H = 0.55;

export const ITEM_WEIGHT = {
  dishDirty: 0.5,
  dishClean: 0.5,
  drink: 0.4,
  water: 2,
  trash: 6,
  laundryDirty: 3,
  laundryClean: 3.5,
  laundryFolded: 3,
} as const;
