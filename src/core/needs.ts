import type { Simulation } from "./sim";
import { addToSlots } from "./slots";
import type { WorldObject } from "./types";

/** Household dynamics: needs build up over the day, meals create dishes, residents ask
 * for drinks. Robots exist to keep these needs low. All rates are illustrative assumptions. */

export const DAY_START_HOUR = 7;
export const DAY_LENGTH = 16 * 3600; // 07:00 -> 23:00
export const MEALS = [1 * 3600, 5.5 * 3600, 12 * 3600]; // 08:00, 12:30, 19:00
export const REQUEST_WINDOW: [number, number] = [2 * 3600, 15 * 3600]; // 09:00 -> 22:00
export const REQUEST_MEAN_INTERVAL = 75 * 60;
export const REQUEST_DEADLINE = 8 * 60;
export const GROCERIES = 10 * 3600; // 17:00, fridge restocked

const PER_HOUR = {
  dirtKitchen: 5,
  dirtOther: 3,
  plantDry: 3,
  laundry: 6,
  toilet: 4,
  trash: 2,
};

export function clock(t: number): string {
  const total = Math.floor(t + DAY_START_HOUR * 3600);
  const day = Math.floor(total / 86400) + 1;
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `Day ${day} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const num = (o: WorldObject, k: string) => Number(o.state[k] ?? 0);

export function updateNeeds(sim: Simulation, t0: number, dt: number): void {
  const h = dt / 3600;
  const t1 = t0 + dt;
  for (const r of sim.grid.rooms) {
    const rate = r.id === "kitchen" ? PER_HOUR.dirtKitchen : PER_HOUR.dirtOther;
    sim.roomDirt[r.id] = Math.min(100, (sim.roomDirt[r.id] ?? 0) + rate * h);
  }
  for (const o of sim.layout.objects) {
    switch (o.type) {
      case "plant":
        o.state.water = Math.max(0, num(o, "water") - PER_HOUR.plantDry * h);
        break;
      case "basket":
        o.state.fill = Math.min(100, num(o, "fill") + PER_HOUR.laundry * h);
        break;
      case "toilet":
        o.state.dirt = Math.min(100, num(o, "dirt") + PER_HOUR.toilet * h);
        break;
      case "trashbin":
        o.state.fill = Math.min(100, num(o, "fill") + PER_HOUR.trash * h);
        break;
      case "dishwasher":
      case "washer":
        if (o.state.running && sim.time >= num(o, "doneAt")) {
          o.state.running = false;
          o.state.clean = num(o, "clean") + num(o, "load");
          o.state.load = 0;
          sim.log({ kind: "event", msg: `${o.type === "washer" ? "Washer" : "Dishwasher"} done` });
        }
        break;
      case "sofa":
        if (o.state.request && sim.time > num(o, "deadline")) {
          o.state.request = false;
          sim.metrics.requestsExpired++;
          sim.log({ kind: "request_expired", msg: "Drink request expired" });
        }
        break;
    }
  }
  // dt is far smaller than the gap between meals, so at most one meal fires per update.
  for (const m of MEALS) {
    const dayT = t0 % 86400;
    if (dayT < m && dayT + dt >= m) meal(sim);
  }
  {
    const dayT = t0 % 86400;
    if (dayT < GROCERIES && dayT + dt >= GROCERIES)
      for (const f of sim.objectsOfType("fridge")) {
        f.state.drinks = num(f, "drinks") + 12;
        sim.log({ kind: "event", msg: "Groceries delivered: fridge restocked" });
      }
  }
  if (t1 >= sim.nextRequestAt) {
    newRequest(sim);
    scheduleNextRequest(sim, t1);
  }
}

function meal(sim: Simulation): void {
  const table = sim.objectsOfType("table")[0];
  if (table) addToSlots(table, 4);
  if ("kitchen" in sim.roomDirt)
    sim.roomDirt.kitchen = Math.min(100, (sim.roomDirt.kitchen ?? 0) + 12);
  for (const bin of sim.objectsOfType("trashbin"))
    bin.state.fill = Math.min(100, num(bin, "fill") + 12);
  sim.log({ kind: "event", msg: "Meal finished: 4 dirty dishes on the table" });
}

function newRequest(sim: Simulation): void {
  const sofa = sim.objectsOfType("sofa")[0];
  if (!sofa || sofa.state.request) return;
  sofa.state.request = true;
  sofa.state.deadline = sim.time + REQUEST_DEADLINE;
  sim.metrics.requests++;
  sim.log({ kind: "request_new", msg: "Resident on the sofa asks for a drink (8 min)" });
}

export function scheduleNextRequest(sim: Simulation, from: number): void {
  const dayT = from % 86400;
  const base = from - dayT;
  let next = from + sim.rng.exp(REQUEST_MEAN_INTERVAL);
  if (next % 86400 < REQUEST_WINDOW[0])
    next = base + REQUEST_WINDOW[0] + sim.rng.exp(REQUEST_MEAN_INTERVAL);
  if (next % 86400 > REQUEST_WINDOW[1]) next = base + 86400 + REQUEST_WINDOW[0];
  sim.nextRequestAt = next;
}

export interface Candidate {
  def: string;
  target: string;
  key: string;
  /** 0..1, how pressing the need is */
  urgency: number;
}

/** Jobs the household currently needs done. The allocator matches them to robots. */
export function candidates(sim: Simulation): Candidate[] {
  const out: Candidate[] = [];
  const add = (def: string, target: string, urgency: number) =>
    out.push({ def, target, key: `${def}:${target}`, urgency: Math.min(1, urgency) });
  const carryingDirty = sim.robots.some((r) => r.holding.some((i) => i.kind === "dishDirty"));
  const clearing = [...sim.claims.keys()].some((k) => k.startsWith("clearTable:"));
  const tables = sim.objectsOfType("table");
  const tablesDirty = tables.some((t) => num(t, "dirty") > 0);

  // only offer clearing when some dishwasher can take dishes, otherwise the job cannot succeed
  const loadable = sim
    .objectsOfType("dishwasher")
    .some((d) => !d.state.running && num(d, "clean") === 0);
  if (loadable)
    for (const t of tables)
      if (num(t, "dirty") > 0) add("clearTable", t.id, 0.4 + num(t, "dirty") / 8);
  for (const dw of sim.objectsOfType("dishwasher")) {
    const load = num(dw, "load");
    if (!dw.state.running && load > 0 && !carryingDirty && !clearing && (load >= 4 || !tablesDirty))
      add("runDishwasher", dw.id, 0.6);
    if (!dw.state.running && num(dw, "clean") > 0) add("putAwayDishes", dw.id, 0.5);
  }
  const serving = [...sim.claims.keys()].some((k) => k.startsWith("serveDrink:"));
  for (const f of sim.objectsOfType("fridge"))
    if (f.state.open && !serving) add("closeFridge", f.id, 0.7);
  for (const p of sim.objectsOfType("plant"))
    if (num(p, "water") < 55) add("waterPlant", p.id, (100 - num(p, "water")) / 100);
  for (const b of sim.objectsOfType("trashbin"))
    if (num(b, "fill") >= 60) add("takeOutTrash", b.id, num(b, "fill") / 100);
  const washerFree = sim
    .objectsOfType("washer")
    .some((w) => !w.state.running && num(w, "load") === 0 && num(w, "clean") === 0);
  for (const b of sim.objectsOfType("basket"))
    if (num(b, "fill") >= 50 && washerFree) add("loadLaundry", b.id, num(b, "fill") / 100);
  for (const w of sim.objectsOfType("washer"))
    if (!w.state.running && num(w, "clean") > 0) add("foldLaundry", w.id, 0.6);
  for (const t of sim.objectsOfType("toilet"))
    if (num(t, "dirt") >= 40) add("cleanToilet", t.id, num(t, "dirt") / 100);
  for (const r of sim.grid.rooms) {
    const d = sim.roomDirt[r.id] ?? 0;
    if (d >= 35) add("vacuumRoom", r.id, d / 100);
  }
  const drinksAvailable =
    sim.objectsOfType("fridge").some((f) => num(f, "drinks") > 0) ||
    sim.robots.some((r) => r.holding.some((i) => i.kind === "drink"));
  for (const s of sim.objectsOfType("sofa"))
    if (s.state.request && drinksAvailable) add("serveDrink", s.id, 1);
  return out;
}

export interface ComfortBreakdown {
  score: number;
  parts: Record<string, number>;
}

/** Home comfort 0..100: 100 minus a weighted mess index. */
export function comfort(sim: Simulation): ComfortBreakdown {
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const dishes = clamp(
    sim.objectsOfType("table").reduce((s, t) => s + num(t, "dirty"), 0) / 8 +
      sim.objectsOfType("dishwasher").reduce((s, d) => s + (num(d, "clean") > 0 ? 0.25 : 0), 0),
  );
  const parts: Record<string, number> = {
    dishes,
    floors: avg(sim.grid.rooms.map((r) => (sim.roomDirt[r.id] ?? 0) / 100)),
    plants: avg(sim.objectsOfType("plant").map((p) => clamp((60 - num(p, "water")) / 60))),
    trash: avg(sim.objectsOfType("trashbin").map((b) => clamp((num(b, "fill") - 50) / 50))),
    laundry: avg(sim.objectsOfType("basket").map((b) => clamp((num(b, "fill") - 50) / 50))),
    bathroom: avg(sim.objectsOfType("toilet").map((t) => num(t, "dirt") / 100)),
    requests: sim.objectsOfType("sofa").some((s) => s.state.request) ? 1 : 0,
  };
  const weights: Record<string, number> = {
    dishes: 2,
    floors: 2,
    plants: 1,
    trash: 1,
    laundry: 1,
    bathroom: 1,
    requests: 2,
  };
  let wsum = 0;
  let mess = 0;
  for (const [k, v] of Object.entries(parts)) {
    const w = weights[k] ?? 1;
    wsum += w;
    mess += w * v;
  }
  return { score: 100 * (1 - mess / wsum), parts };
}
