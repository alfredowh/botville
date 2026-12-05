// The resident: a person living in the home, with needs that run down over the day, a mood made
// of reasons, and activities they choose from their needs (cooking and eating, drinks, sleep, TV
// and reading, the bathroom, going out). What they do leaves jobs for the robots: dishes on the
// table, a cutting board, knife and pot in the kitchen, a dirty toilet, a towel, groceries at the
// door, and drink requests from the sofa. Their mood is the home's main score in the app.
//
// Headless and deterministic (seeded choices). Times here are household time (Simulation
// .houseTime, which runs faster than physical time in the app). All rates are illustrative
// assumptions, tuned so a 16-hour day keeps one G1 busy (docs/assumptions.md).
import { footprintCells } from "./grid";
import { planPath, type TimedCell } from "./pathfinding";
import type { Simulation } from "./sim";
import { addToSlots } from "./slots";
import type { Cell, WorldObject } from "./types";

export const NEEDS = ["hunger", "thirst", "energy", "fun", "bladder", "hygiene"] as const;
export type Need = (typeof NEEDS)[number];

/** How each need reads when it is low (100 = fully satisfied). */
export const NEED_LABEL: Record<Need, string> = {
  hunger: "Hunger",
  thirst: "Thirst",
  energy: "Energy",
  fun: "Fun",
  bladder: "Bladder",
  hygiene: "Hygiene",
};

const LOW_WORDS: Record<Need, [string, string]> = {
  hunger: ["Hungry", "Starving"],
  thirst: ["Thirsty", "Parched"],
  energy: ["Tired", "Exhausted"],
  fun: ["Bored", "Very bored"],
  bladder: ["Needs the toilet", "Desperate for the toilet"],
  hygiene: ["Feels grimy", "Feels filthy"],
};

/** Points lost per household hour while awake (asleep: energy recovers, the rest slows). */
const DECAY: Record<Need, number> = {
  hunger: 11,
  thirst: 16,
  energy: 5.5,
  fun: 9,
  bladder: 14,
  hygiene: 4.5,
};
const SLEEP_GAIN = 14; // energy per hour asleep
const SLEEP_DECAY = 0.3; // the other needs, asleep
const AWAY_DECAY = 0.5; // out of the home (they eat and drink there too)

/** The day starts at 07:00 (household time 0); bedtime from 22:30. */
const BEDTIME = 15.5 * 3600;
const HOUR = 3600;
const MIN = 60;
/** waiting this long for a drink, they fetch it themselves */
export const DRINK_PATIENCE = 45 * MIN;
const PERSON_MOVE_STEPS = 2; // half a second per cell (1.2 m/s)
/** poses on the furniture itself (the floor cell in front stays free) */
const ON_FURNITURE = new Set<string>(["sit", "sleep", "bath"]);
/** furniture one person uses at a time (the sofa, the bed and the table are shared) */
const EXCLUSIVE = new Set<string>(["toilet", "bathtub", "stove", "counter", "bookshelf"]);
/** walking attempts that found no way before a resident squeezes past another one */
const SQUEEZE_AFTER = 12;
/** each resident reserves its own cells and path */
const owner = (r: ResidentState) => `resident:${r.id}`;

export type Pose =
  | "stand"
  | "walk"
  | "sit"
  | "sleep"
  | "cut"
  | "cook"
  | "eat"
  | "read"
  | "bath"
  | "toilet";
export type ResidentItem = "food" | "plate" | "drink" | "groceries" | null;

export interface MoodReason {
  key: string;
  label: string;
  value: number;
  /** household time it fades (timed reasons); state reasons have none */
  until?: number;
}

interface Stage {
  /** object type to go to, "away" for out of the home */
  at: string;
  label: string;
  pose: Pose;
  /** household minutes; 0 = open-ended (ends by `done`) */
  minutes: number;
  /** needs restored over the stage, in total */
  restore?: Partial<Record<Need, number>>;
  start?(sim: Simulation, o: WorldObject, r: ResidentState): void;
  end?(sim: Simulation, o: WorldObject, r: ResidentState): void;
  /** open-ended stages: done yet? */
  done?(sim: Simulation, o: WorldObject, r: ResidentState): boolean;
}

interface ActivityDef {
  id: string;
  label: string;
  /** what the resident expects it to restore (for choosing) */
  gives: Partial<Record<Need, number>>;
  /** can it be chosen now? */
  when?(sim: Simulation, r: ResidentState): boolean;
  stages: Stage[];
  /** low needs below this interrupt it */
  interruptible?: boolean;
}

/** Who lives in the home: picked, named and given an occupation by the player. */
export interface ResidentConfig {
  /** stable id ("miko", "mika") */
  id: string;
  name: string;
  /** the figure: Miko is a man, Mika a woman */
  look: "miko" | "mika";
  occupation: string;
}

/** The default household: Miko and Mika, both prompt engineers at agAIn. */
export const DEFAULT_RESIDENTS: ResidentConfig[] = [
  { id: "miko", name: "Miko", look: "miko", occupation: "Prompt engineer at agAIn" },
  { id: "mika", name: "Mika", look: "mika", occupation: "Prompt engineer at agAIn" },
];

export interface ResidentState {
  id: string;
  name: string;
  look: "miko" | "mika";
  occupation: string;
  cell: Cell;
  path: TimedCell[] | null;
  heading: number;
  needs: Record<Need, number>;
  activity: string | null;
  stage: number;
  /** household time the current stage ends (or started, open-ended), -1 while walking there */
  stageEnd: number;
  stageStart: number;
  /** the object of the current stage */
  at: string | null;
  holding: ResidentItem;
  away: boolean;
  asleep: boolean;
  pose: Pose;
  /** timed mood reasons (meals, drinks, sleep) */
  events: MoodReason[];
  /** state mood reasons, recomputed every second */
  reasons: MoodReason[];
  mood: number;
  /** household time a drink was asked for, or null */
  waitingSince: number | null;
  /** walking attempts that found no way, for the current stage */
  stuck: number;
  /** the day number they last went to work */
  workedDay: number;
  /** the drink was served (set by the robot's serve skill) */
  served: boolean;
  /** the stage is over, waiting to get up off the furniture (a robot in front of it) */
  leaving: boolean;
}

// ---------------------------------------------------------------------- helpers

const num = (o: WorldObject | undefined, k: string) => Number(o?.state[k] ?? 0);
const dayTime = (sim: Simulation) => sim.houseTime % 86400;
const dayOf = (sim: Simulation) => Math.floor(sim.houseTime / 86400);
const first = (sim: Simulation, type: string) => sim.objectsOfType(type)[0];
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

function moodEvent(
  sim: Simulation,
  r: ResidentState,
  key: string,
  label: string,
  value: number,
  hours: number,
) {
  r.events = r.events.filter((e) => e.key !== key);
  r.events.push({ key, label, value, until: sim.houseTime + hours * HOUR });
}

/** Someone could bring them a drink: a robot that can serve one, a drink to bring, and nobody
 * else on the sofa waiting for one already (a robot serves one request at a time). */
function canAskForDrink(sim: Simulation): boolean {
  if (sim.objectsOfType("sofa").some((o) => o.state.request)) return false;
  const drinks =
    sim.objectsOfType("fridge").some((f) => num(f, "drinks") > 0) ||
    sim.robots.some((r) => r.holding.some((i) => i.kind === "drink"));
  return drinks && sim.robots.some((r) => !r.flat && sim.canDoTask(r, "serveDrink"));
}

// ---------------------------------------------------------------------- activities

const ACTIVITIES: ActivityDef[] = [
  {
    id: "cook",
    label: "Cooking",
    gives: { hunger: 75 },
    when: (sim) =>
      dayTime(sim) < 14.5 * HOUR &&
      !sim.residents.some((p) => p.activity === "cook") &&
      sim.objectsOfType("fridge").some((f) => num(f, "food") > 0) &&
      !!first(sim, "stove") &&
      !!first(sim, "table"),
    stages: [
      {
        at: "fridge",
        label: "Taking food from the fridge",
        pose: "stand",
        minutes: 2,
        end: (_sim, o, r) => {
          o.state.food = Math.max(0, num(o, "food") - 1);
          r.holding = "food";
        },
      },
      {
        at: "counter",
        label: "Cutting vegetables",
        pose: "cut",
        minutes: 8,
        start: (_sim, o) => {
          o.state.board = 1;
          o.state.knife = 1;
        },
      },
      {
        at: "stove",
        label: "Cooking",
        pose: "cook",
        minutes: 14,
        start: (_sim, o) => {
          o.state.cooking = true;
          o.state.pot = 1;
        },
        end: (sim, o, r) => {
          o.state.cooking = false;
          r.holding = "plate";
          for (const b of sim.objectsOfType("trashbin"))
            b.state.fill = Math.min(100, num(b, "fill") + 6);
        },
      },
      {
        at: "table",
        label: "Eating",
        pose: "eat",
        minutes: 16,
        restore: { hunger: 75, thirst: 10 },
        start: (_sim, _o, r) => {
          r.holding = null;
        },
        end: (sim, o, r) => {
          addToSlots(o, 3); // plate, cup and cutlery stay on the table
          moodEvent(sim, r, "meal", "Good meal", 12, 3);
          sim.log({ kind: "event", msg: `${r.name} finished eating: dishes on the table` });
        },
      },
    ],
  },
  {
    id: "askDrink",
    label: "Asking for a drink",
    gives: { thirst: 65 },
    when: (sim) => canAskForDrink(sim) && !!first(sim, "sofa"),
    stages: [
      {
        at: "sofa",
        label: "Waiting for a drink",
        pose: "sit",
        minutes: 0,
        start: (sim, o, r) => {
          r.waitingSince = sim.houseTime;
          r.served = false;
          o.state.request = true;
          o.state.deadline = sim.houseTime + DRINK_PATIENCE;
          sim.metrics.requests++;
          sim.log({ kind: "request_new", msg: `${r.name} asks for a drink` });
        },
        done: (sim, o, r) => {
          if (r.served) return true;
          if (sim.houseTime - (r.waitingSince ?? sim.houseTime) >= DRINK_PATIENCE) {
            o.state.request = false;
            sim.metrics.requestsExpired++;
            sim.log({ kind: "request_expired", msg: `${r.name} waited too long and gets a drink` });
            return true;
          }
          return false;
        },
        end: (sim, _o, r) => {
          const waited = sim.houseTime - (r.waitingSince ?? sim.houseTime);
          r.waitingSince = null;
          if (r.served) {
            r.needs.thirst = clamp(r.needs.thirst + 65);
            if (waited <= 20 * MIN) moodEvent(sim, r, "drink", "Drink brought quickly", 10, 2);
            else moodEvent(sim, r, "drink", "Drink brought", 5, 2);
          } else {
            moodEvent(sim, r, "drink", "Had to get the drink myself", -8, 3);
            startActivity(sim, r, "fetchDrink");
          }
        },
      },
    ],
  },
  {
    id: "fetchDrink",
    label: "Getting a drink",
    gives: { thirst: 60 },
    stages: [
      {
        at: "fridge",
        label: "Getting a drink",
        pose: "stand",
        minutes: 2,
        restore: { thirst: 60 },
        end: (_sim, o) => {
          if (num(o, "drinks") > 0) o.state.drinks = num(o, "drinks") - 1;
        },
      },
    ],
  },
  {
    id: "sleep",
    label: "Sleeping",
    gives: { energy: 90 },
    when: (sim) => !!first(sim, "bed"),
    stages: [
      {
        at: "bed",
        label: "Sleeping",
        pose: "sleep",
        minutes: 0,
        start: (_sim, _o, r) => {
          r.asleep = true;
        },
        done: (sim, _o, r) => {
          const night = dayTime(sim) >= BEDTIME;
          // at night until morning; a daytime nap until rested
          return night ? false : r.needs.energy >= (dayTime(sim) < HOUR ? 85 : 70);
        },
        end: (sim, _o, r) => {
          r.asleep = false;
          if (r.needs.energy >= 80) moodEvent(sim, r, "sleep", "Slept well", 10, 6);
        },
      },
    ],
  },
  {
    id: "tv",
    label: "Watching TV",
    gives: { fun: 45 },
    interruptible: true,
    when: (sim) => !!first(sim, "sofa") && !!first(sim, "tv"),
    stages: [
      {
        at: "sofa",
        label: "Watching TV",
        pose: "sit",
        minutes: 40,
        restore: { fun: 45 },
        end: (sim, _o, r) => moodEvent(sim, r, "fun", "Had fun", 6, 2),
      },
    ],
  },
  {
    id: "relax",
    label: "Relaxing on the sofa",
    gives: { fun: 25 },
    interruptible: true,
    when: (sim) => !!first(sim, "sofa") && !first(sim, "tv"),
    stages: [
      {
        at: "sofa",
        label: "Relaxing on the sofa",
        pose: "sit",
        minutes: 30,
        restore: { fun: 25 },
      },
    ],
  },
  {
    id: "read",
    label: "Reading",
    gives: { fun: 30 },
    interruptible: true,
    when: (sim) => !!first(sim, "bookshelf"),
    stages: [
      {
        at: "bookshelf",
        label: "Reading",
        pose: "read",
        minutes: 30,
        restore: { fun: 32 },
        end: (sim, _o, r) => moodEvent(sim, r, "fun", "A good book", 5, 2),
      },
    ],
  },
  {
    id: "toilet",
    label: "In the bathroom",
    gives: { bladder: 100 },
    when: (sim) => !!first(sim, "toilet"),
    stages: [
      {
        at: "toilet",
        label: "In the bathroom",
        pose: "toilet",
        minutes: 4,
        restore: { bladder: 100 },
        end: (_sim, o) => {
          o.state.dirt = Math.min(100, num(o, "dirt") + 7);
        },
      },
    ],
  },
  {
    id: "bath",
    label: "Taking a bath",
    gives: { hygiene: 100 },
    when: (sim) => !!first(sim, "bathtub"),
    stages: [
      {
        at: "bathtub",
        label: "Taking a bath",
        pose: "bath",
        minutes: 20,
        restore: { hygiene: 100 },
        end: (sim, o, r) => {
          o.state.towel = 1;
          moodEvent(sim, r, "bath", "Refreshed", 8, 3);
        },
      },
    ],
  },
  {
    id: "work",
    label: "At work",
    gives: {},
    when: (sim, r) => {
      const t = dayTime(sim);
      return !!first(sim, "door") && t >= 2 * HOUR && t < 5 * HOUR && r.workedDay !== dayOf(sim);
    },
    stages: [
      { at: "door", label: "Leaving for work", pose: "stand", minutes: 1 },
      {
        at: "away",
        label: "At work",
        pose: "stand",
        minutes: 180,
        start: (sim, _o, r) => {
          r.workedDay = dayOf(sim);
        },
      },
    ],
  },
  {
    id: "shop",
    label: "Shopping",
    gives: {},
    when: (sim) => {
      const t = dayTime(sim);
      // one of them goes; the other stays (and not twice at once)
      if (sim.residents.some((p) => p.activity === "shop")) return false;
      const food = sim.objectsOfType("fridge").reduce((s, f) => s + num(f, "food"), 0);
      const drinks = sim.objectsOfType("fridge").reduce((s, f) => s + num(f, "drinks"), 0);
      return !!first(sim, "door") && t < 12 * HOUR && (food <= 1 || drinks <= 2);
    },
    stages: [
      { at: "door", label: "Going shopping", pose: "stand", minutes: 1 },
      {
        at: "away",
        label: "Shopping",
        pose: "stand",
        minutes: 60,
        end: (sim, _o, r) => {
          const d = first(sim, "door");
          if (d) d.state.groceries = 1;
          r.holding = null;
          sim.log({ kind: "event", msg: `${r.name} is back with groceries` });
        },
      },
    ],
  },
];

const BY_ID = new Map(ACTIVITIES.map((a) => [a.id, a]));

/** What the resident is doing right now, in words. */
export function residentStatus(r: ResidentState): string {
  const a = r.activity ? BY_ID.get(r.activity) : undefined;
  if (!a) return "Deciding what to do";
  const s = a.stages[r.stage];
  if (!s) return a.label;
  return r.stageEnd < 0 && s.at !== "away" ? a.label : s.label;
}

// ---------------------------------------------------------------------- state

/** Morning needs: each resident a little different, so they do not move in lockstep. */
const START_NEEDS: Record<string, Record<Need, number>> = {
  miko: { hunger: 55, thirst: 70, energy: 90, fun: 60, bladder: 75, hygiene: 70 },
  mika: { hunger: 70, thirst: 55, energy: 85, fun: 70, bladder: 60, hygiene: 80 },
};

export function newResident(
  cfg: ResidentConfig = DEFAULT_RESIDENTS[0] as ResidentConfig,
): ResidentState {
  return {
    id: cfg.id,
    name: cfg.name,
    look: cfg.look,
    occupation: cfg.occupation,
    cell: { x: 0, y: 0 },
    path: null,
    heading: 0,
    needs: { ...(START_NEEDS[cfg.look] ?? START_NEEDS.miko) } as Record<Need, number>,
    activity: null,
    stage: 0,
    stageEnd: -1,
    stageStart: 0,
    at: null,
    holding: null,
    away: false,
    asleep: false,
    pose: "stand",
    events: [],
    reasons: [],
    mood: 60,
    waitingSince: null,
    stuck: 0,
    workedDay: -1,
    served: false,
    leaving: false,
  };
}

/** Put the resident on a free floor cell near the sofa (or anywhere reachable). */
export function placeResident(sim: Simulation, r: ResidentState): void {
  const sofa = first(sim, "sofa");
  const cells = sofa ? sim.grid.accessCells(sofa) : [];
  const free = (c: Cell) =>
    sim.grid.walkable(c) && sim.res.free(c, sim.tick, Number.POSITIVE_INFINITY, owner(r));
  const all: Cell[] = [];
  for (let y = 0; y < sim.grid.height; y++)
    for (let x = 0; x < sim.grid.width; x++) if (sim.grid.walkable({ x, y })) all.push({ x, y });
  const start = cells.find(free) ?? all.find(free) ?? all[0] ?? { x: 0, y: 0 };
  r.cell = { ...start };
  sim.res.reserve(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r));
}

/** Take a resident out of the home (their reservations go with them). */
export function releaseResident(sim: Simulation, r: ResidentState): void {
  sim.res.release(owner(r));
}

/** Another resident is using this piece of furniture that only one can use at a time. */
function inUse(sim: Simulation, o: WorldObject, r: ResidentState): boolean {
  return (
    EXCLUSIVE.has(o.type) &&
    sim.residents.some((p) => p !== r && !p.away && p.at === o.id && p.activity !== null)
  );
}

/** A free one of this type, if every one of them is taken by someone else. */
function freeOf(sim: Simulation, type: string, r: ResidentState): boolean {
  return sim.objectsOfType(type).some((o) => !inUse(sim, o, r));
}

// ---------------------------------------------------------------------- choosing

const urgency = (v: number) => ((100 - v) / 100) ** 2;

function chooseActivity(sim: Simulation, r: ResidentState): string {
  const t = dayTime(sim);
  if ((t >= BEDTIME || r.needs.energy < 15) && BY_ID.get("sleep")?.when?.(sim, r)) return "sleep";
  let best = "tv";
  let bestScore = Number.NEGATIVE_INFINITY;
  const ask = canAskForDrink(sim);
  for (const a of ACTIVITIES) {
    // a drink: ask for one when someone can bring it, else get it
    if (a.id === "sleep" || a.id === (ask ? "fetchDrink" : "askDrink")) continue;
    if (a.when && !a.when(sim, r)) continue;
    // furniture someone else is using (the bath, the toilet, the stove), or whose every reachable
    // spot someone else is on (a sofa reachable from one cell): something else for now
    if (a.stages.some((st) => EXCLUSIVE.has(st.at) && !freeOf(sim, st.at, r))) continue;
    if (a.stages.some((st) => st.at !== "away" && !roomAt(sim, st.at, r))) continue;
    let s = 0;
    for (const [k, v] of Object.entries(a.gives) as [Need, number][])
      s += Math.min(v, 100 - r.needs[k]) * urgency(r.needs[k]) * 4;
    if (a.id === "work" || a.id === "shop") s = 30; // obligations, when their time has come
    if ((a.id === "askDrink" || a.id === "fetchDrink") && r.needs.thirst > 60) s = 0;
    if (a.id === "cook" && r.needs.hunger > 55) s = 0;
    s += sim.rng.next() * 3; // a little variety
    if (s > bestScore) {
      bestScore = s;
      best = a.id;
    }
  }
  return best;
}

function startActivity(sim: Simulation, r: ResidentState, id: string): void {
  r.activity = id;
  r.stage = 0;
  r.stageEnd = -1;
  r.at = null;
  r.stuck = 0;
  const a = BY_ID.get(id);
  if (a && id !== "fetchDrink" && id !== "askDrink")
    sim.log({ kind: "event", msg: `${r.name}: ${a.label.toLowerCase()}` });
}

// ---------------------------------------------------------------------- update

/** Advance a resident by `dt` household seconds (called every simulation step). */
export function updateResident(sim: Simulation, r: ResidentState, dt: number): void {
  decay(r, dt);
  if (sim.tick % 4 === 0) refreshMood(sim, r);

  // walking: arrive at the stage's object, then start the stage
  if (r.path) {
    const last = r.path[r.path.length - 1] as TimedCell;
    if (sim.tick < last.t) {
      r.pose = "walk";
      return;
    }
    r.cell = { x: last.x, y: last.y };
    r.path = null;
  }

  if (!r.activity) startActivity(sim, r, chooseActivity(sim, r));
  const a = BY_ID.get(r.activity ?? "");
  if (!a) {
    r.activity = null;
    return;
  }
  const s = a.stages[r.stage];
  if (!s) {
    finishActivity(sim, r);
    return;
  }

  if (r.stageEnd < 0) {
    // not there yet: go
    if (s.at === "away") {
      beginStage(sim, r, s, null);
      return;
    }
    const o = r.at ? sim.obj(r.at) : undefined;
    const target = o ?? nearest(sim, r, s.at);
    if (!target) {
      finishActivity(sim, r);
      return;
    }
    if (sim.grid.accessCells(target).some((c) => c.x === r.cell.x && c.y === r.cell.y)) {
      // someone else got there first (the bath, the toilet): wait a little, then give up
      if (inUse(sim, target, r)) {
        if (++r.stuck > 240) finishActivity(sim, r);
        return;
      }
      beginStage(sim, r, s, target);
      return;
    }
    r.at = target.id;
    walkTo(sim, r, target);
    return;
  }

  const o = r.at ? sim.obj(r.at) : undefined;
  // restore needs gradually over the stage
  if (s.restore && s.minutes > 0)
    for (const [k, v] of Object.entries(s.restore) as [Need, number][])
      r.needs[k] = clamp(r.needs[k] + (v * dt) / (stageMinutes(s) * MIN));
  // a very low need cuts a pastime short
  if (a.interruptible && NEEDS.some((k) => k !== "fun" && r.needs[k] < 15)) {
    endStage(sim, r, s, o);
    finishActivity(sim, r);
    return;
  }
  const over =
    r.leaving ||
    (s.minutes > 0
      ? sim.houseTime >= r.stageEnd
      : s.done
        ? s.done(sim, o as WorldObject, r)
        : true);
  if (!over) return;
  // off the furniture only onto a free floor cell: a robot standing there steps aside first
  if (
    ON_FURNITURE.has(s.pose) &&
    !sim.res.free(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r))
  ) {
    if (!r.leaving || sim.tick % 8 === 0) sim.makeWay([r.cell]);
    r.leaving = true;
    return;
  }
  r.leaving = false;
  endStage(sim, r, s, o);
  // the stage may have started another activity (fetching the drink themselves)
  if (r.activity !== a.id) return;
  r.stage++;
  r.stageEnd = -1;
  r.at = null;
  if (r.stage >= a.stages.length) finishActivity(sim, r);
}

/** How long the resident takes over what they do at home, relative to the minutes written in
 * ACTIVITIES (an assumption, for pacing: on the 30-minute day each activity stays on screen long
 * enough to watch). Time out of the home (work, shopping) keeps its hours. */
export const HOME_PACE = 2;

function stageMinutes(s: Stage): number {
  return s.at === "away" ? s.minutes : s.minutes * HOME_PACE;
}

function beginStage(sim: Simulation, r: ResidentState, s: Stage, o: WorldObject | null): void {
  r.stageStart = sim.houseTime;
  r.stageEnd = s.minutes > 0 ? sim.houseTime + stageMinutes(s) * MIN : sim.houseTime;
  r.pose = s.pose;
  if (s.at === "away") {
    r.away = true;
    sim.res.release(owner(r));
  } else if (o) {
    r.at = o.id;
    face(sim, r, o);
    // sitting on the sofa, in bed or in the bath they are on the furniture, not on the floor in
    // front of it: a robot may stand there (to hand over a drink)
    if (ON_FURNITURE.has(s.pose)) sim.res.release(owner(r));
  }
  if (o || s.at === "away") s.start?.(sim, o as WorldObject, r);
}

function endStage(sim: Simulation, r: ResidentState, s: Stage, o: WorldObject | undefined): void {
  s.end?.(sim, o as WorldObject, r);
  // up from the furniture onto the floor in front of it, once nobody stands there
  if (
    ON_FURNITURE.has(s.pose) &&
    sim.res.free(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r))
  )
    sim.res.reserve(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r));
  if (s.at === "away") {
    r.away = false;
    // back in through the front door
    const door = first(sim, "door");
    const cells = door ? sim.grid.accessCells(door) : [];
    const c =
      cells.find((x) => sim.res.free(x, sim.tick, Number.POSITIVE_INFINITY, owner(r))) ?? cells[0];
    if (c) r.cell = { ...c };
    sim.res.release(owner(r));
    sim.res.reserve(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r));
  }
}

function finishActivity(_sim: Simulation, r: ResidentState): void {
  r.activity = null;
  r.stage = 0;
  r.stageEnd = -1;
  r.at = null;
  r.pose = "stand";
}

function nearest(sim: Simulation, r: ResidentState, type: string): WorldObject | undefined {
  const all = sim.objectsOfType(type);
  const free = all.filter((o) => !inUse(sim, o, r));
  const cands = free.length ? free : all;
  if (cands.length <= 1) return cands[0];
  let best = cands[0];
  let bestD = Number.POSITIVE_INFINITY;
  for (const o of cands) {
    const d = sim.grid
      .accessCells(o)
      .reduce((m, c) => Math.min(m, Math.abs(c.x - r.cell.x) + Math.abs(c.y - r.cell.y)), 1e9);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

function walkTo(sim: Simulation, r: ResidentState, o: WorldObject): void {
  sim.res.release(owner(r));
  // not where another resident stands or sits in front of it (on the sofa they free the floor)
  const taken = (c: Cell) =>
    sim.residents.some((p) => p !== r && !p.away && p.cell.x === c.x && p.cell.y === c.y);
  const all = sim.grid.accessCells(o);
  const open = all.filter((c) => !taken(c));
  const goals = open.length ? open : all;
  let path = planPath(sim.grid, sim.res, owner(r), r.cell, sim.tick, goals, PERSON_MOVE_STEPS, {
    horizon: 160,
  });
  // stuck for a while behind another resident who is busy there (cooking in a narrow kitchen):
  // people squeeze past each other, so walk through their cell (never a robot's, and never to
  // stop on theirs)
  if ((!path || path.length < 2) && r.stuck >= SQUEEZE_AFTER && open.length) {
    path = planPath(sim.grid, sim.res, owner(r), r.cell, sim.tick, open, PERSON_MOVE_STEPS, {
      horizon: 160,
      ignore: (who) => who.startsWith("resident:"),
    });
  }
  if (!path || path.length < 2) {
    // hold their cell again, unless a robot stands there (then neither could move)
    if (sim.res.free(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r)))
      sim.res.reserve(r.cell, sim.tick, Number.POSITIVE_INFINITY, owner(r));
    // no way right now: a robot standing in the way steps aside; give up after about 15 s
    // (including the cell they stand up onto from the sofa)
    if (++r.stuck >= 4 && r.stuck % 8 === 4) {
      sim.makeWay([...goals, r.cell]);
      unjam(sim, r);
    }
    if (r.stuck > 60) {
      sim.log({
        kind: "event",
        msg: `${r.name} could not get to the ${o.type} and does something else`,
      });
      finishActivity(sim, r);
    }
    return;
  }
  r.stuck = 0;
  sim.res.commit(path, PERSON_MOVE_STEPS, owner(r));
  r.path = path;
}

/** Two residents each waiting for the other to move (in a narrow home one stands on the cell the
 * other needs): the later one in the household's order steps aside, to the nearest free cell off
 * the other's way, and then carries on with what it was doing. */
function unjam(sim: Simulation, r: ResidentState): void {
  for (const p of sim.residents) {
    if (p === r || p.away || p.path || p.stuck < 4 || p.stageEnd >= 0) continue;
    const [yields, other] = sim.residents.indexOf(r) > sim.residents.indexOf(p) ? [r, p] : [p, r];
    if (stepAside(sim, yields, other)) return;
  }
}

/** Some piece of this type has a spot in front of it nobody else is on. */
function roomAt(sim: Simulation, type: string, r: ResidentState): boolean {
  const others = sim.residents.filter((p) => p !== r && !p.away);
  return sim
    .objectsOfType(type)
    .some((o) =>
      sim.grid
        .accessCells(o)
        .some((c) => !others.some((p) => p.cell.x === c.x && p.cell.y === c.y)),
    );
}

/** Walk `y` to the nearest free cell that is neither where `other` is heading nor on its shortest
 * way there. Returns whether a way was found. */
function stepAside(sim: Simulation, y: ResidentState, other: ResidentState): boolean {
  const target = other.at ? sim.obj(other.at) : undefined;
  if (!target) return false;
  const key = (c: Cell) => c.y * sim.grid.width + c.x;
  const goals = new Set(sim.grid.accessCells(target).map(key));
  // the other's shortest way, ignoring everyone (breadth first over the floor)
  const from = new Map<number, number>([[key(other.cell), -1]]);
  const queue: Cell[] = [other.cell];
  let end: Cell | null = null;
  while (queue.length && !end) {
    const c = queue.shift() as Cell;
    for (const n of sim.grid.neighbors(c)) {
      if (from.has(key(n))) continue;
      from.set(key(n), key(c));
      if (goals.has(key(n))) {
        end = n;
        break;
      }
      queue.push(n);
    }
  }
  const way = new Set<number>(goals);
  for (let k = end ? key(end) : -1; k >= 0; k = from.get(k) ?? -1) way.add(k);
  // the nearest free cell off that way
  const seen = new Set<number>([key(y.cell)]);
  const q: Cell[] = [y.cell];
  const free = (c: Cell) =>
    sim.res.free(c, sim.tick, Number.POSITIVE_INFINITY, owner(y)) &&
    !sim.residents.some((p) => p !== y && p.cell.x === c.x && p.cell.y === c.y);
  while (q.length) {
    const c = q.shift() as Cell;
    if (seen.size > 80) break;
    for (const n of sim.grid.neighbors(c)) {
      if (seen.has(key(n))) continue;
      seen.add(key(n));
      if (!way.has(key(n)) && free(n)) {
        sim.res.release(owner(y));
        const path = planPath(
          sim.grid,
          sim.res,
          owner(y),
          y.cell,
          sim.tick,
          [n],
          PERSON_MOVE_STEPS,
          {
            horizon: 120,
          },
        );
        if (path && path.length > 1) {
          sim.res.commit(path, PERSON_MOVE_STEPS, owner(y));
          y.path = path;
          y.stuck = 0;
          return true;
        }
        sim.res.reserve(y.cell, sim.tick, Number.POSITIVE_INFINITY, owner(y));
      }
      q.push(n);
    }
  }
  return false;
}

function face(sim: Simulation, r: ResidentState, o: WorldObject): void {
  const cells = sim.grid.accessCells(o);
  if (!cells.some((c) => c.x === r.cell.x && c.y === r.cell.y)) return;
  // face the object's footprint centre
  const fp = footprintCells(o);
  const cx = fp.reduce((s, c) => s + c.x, 0) / fp.length;
  const cy = fp.reduce((s, c) => s + c.y, 0) / fp.length;
  r.heading = Math.atan2(cx - r.cell.x, cy - r.cell.y);
}

function decay(r: ResidentState, dt: number): void {
  const h = dt / HOUR;
  for (const k of NEEDS) {
    if (r.asleep && k === "energy") {
      r.needs.energy = clamp(r.needs.energy + SLEEP_GAIN * h);
      continue;
    }
    const f = r.asleep ? SLEEP_DECAY : r.away ? AWAY_DECAY : 1;
    r.needs[k] = clamp(r.needs[k] - DECAY[k] * f * h);
  }
}

// ---------------------------------------------------------------------- mood

/** How messy the kitchen is: dirty dishes on tables, the board and knife, a pot on the stove. */
export function kitchenMess(sim: Simulation): number {
  let m = 0;
  for (const t of sim.objectsOfType("table")) m += num(t, "dirty");
  for (const c of sim.objectsOfType("counter")) m += num(c, "board") + num(c, "knife");
  for (const s of sim.objectsOfType("stove")) if (!s.state.cooking) m += num(s, "pot");
  return m;
}

function refreshMood(sim: Simulation, r: ResidentState): void {
  r.events = r.events.filter((e) => (e.until ?? 0) > sim.houseTime);
  const out: MoodReason[] = [];
  for (const k of NEEDS) {
    const v = r.needs[k];
    if (v < 15) out.push({ key: k, label: LOW_WORDS[k][1], value: -14 });
    else if (v < 35) out.push({ key: k, label: LOW_WORDS[k][0], value: -6 });
  }
  if (!r.away && !r.asleep) {
    const mess = kitchenMess(sim);
    const trash = sim.objectsOfType("trashbin").some((b) => num(b, "fill") >= 80);
    const toilet = sim.objectsOfType("toilet").some((t) => num(t, "dirt") >= 50);
    const plants = sim.objectsOfType("plant").some((p) => num(p, "water") < 25);
    const towel = sim.objectsOfType("bathtub").some((b) => num(b, "towel") > 0);
    const groceries = sim.objectsOfType("door").some((d) => num(d, "groceries") > 0);
    if (mess > 0)
      out.push({ key: "kitchen", label: "Messy kitchen", value: -Math.min(12, 3 + mess * 1.5) });
    if (trash) out.push({ key: "trash", label: "Overflowing trash", value: -5 });
    if (toilet) out.push({ key: "toilet", label: "Dirty toilet", value: -6 });
    if (plants) out.push({ key: "plants", label: "Wilting plants", value: -3 });
    if (towel) out.push({ key: "towel", label: "Wet towel lying around", value: -3 });
    if (groceries) out.push({ key: "groceries", label: "Groceries not put away", value: -2 });
    if (mess === 0 && !trash && !toilet && !plants && !towel && !groceries)
      out.push({ key: "tidy", label: "Tidy home", value: 10 });
  }
  if (r.waitingSince !== null) {
    // the first 10 minutes are fine; then the wait starts to show
    const waited = (sim.houseTime - r.waitingSince) / MIN;
    if (waited >= 14)
      out.push({
        key: "waiting",
        label: "Waiting for a drink",
        value: -Math.min(12, Math.round((waited - 10) / 4)),
      });
  }
  r.reasons = out;
  r.mood = clamp(50 + [...out, ...r.events].reduce((s, e) => s + e.value, 0));
}

/** Mood in words, from miserable to very happy. */
export function moodWord(mood: number): { word: string; cls: "good" | "ok" | "bad" } {
  if (mood >= 85) return { word: "Very happy", cls: "good" };
  if (mood >= 65) return { word: "Happy", cls: "good" };
  if (mood >= 45) return { word: "Fine", cls: "ok" };
  if (mood >= 25) return { word: "Uneasy", cls: "bad" };
  return { word: "Miserable", cls: "bad" };
}

/** Needs running low, in words ("Thirsty"), lowest first. */
export function lowNeeds(r: ResidentState): string[] {
  return NEEDS.filter((k) => r.needs[k] < 35)
    .sort((a, b) => r.needs[a] - r.needs[b])
    .map((k) => LOW_WORDS[k][r.needs[k] < 15 ? 1 : 0]);
}

/** All mood reasons, strongest first. */
export function moodReasons(r: ResidentState): MoodReason[] {
  return [...r.reasons, ...r.events].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}
