import { CATALOG } from "./catalog";
import { measuredSkill, pickCells } from "./measured";
import type { RobotState, Simulation } from "./sim";
import { freeHands, SKILLS, staticBlocker } from "./skills";
import type { Capability, Cell, ItemKind, WorldObject } from "./types";

export type Step =
  | { kind: "goto"; goals: Cell[]; label: string }
  | { kind: "skill"; skill: string; objectId: string; cells?: Cell[] }
  | {
      kind: "work";
      id: string;
      goals: Cell[];
      seconds: number;
      label: string;
      effect: (sim: Simulation) => void;
    };

export type NextResult = Step | { done: true } | { fail: string };

export interface TaskInstance {
  uid: number;
  def: string;
  /** object id, room id or "x,y" */
  target: string;
  /** extra argument (skill id for single-skill tasks) */
  arg?: string;
  /** claim key so two robots never take the same job */
  key: string | null;
  label: string;
  source: "user" | "auto";
  /** ids of completed steps, in order */
  completed: string[];
  waypoints?: Cell[];
  started: boolean;
  startedAt: number;
}

export interface TaskCtx {
  sim: Simulation;
  robot: RobotState;
  task: TaskInstance;
}

export interface TaskDef {
  id: string;
  label: (sim: Simulation, t: TaskInstance) => string;
  /** which household need this serves (for metrics) */
  need: string;
  priority: number;
  /** primitive skills used: every one must be statically feasible for the robot */
  skills: string[];
  capabilities?: Capability[];
  /** object type this task is offered on in the click menu */
  menuOn?: string;
  /** whether this robot could make progress right now (the allocator skips it otherwise) */
  feasible?(sim: Simulation, robot: RobotState, target: string): boolean;
  next(c: TaskCtx): NextResult;
}

const DONE = { done: true } as const;
/** seconds a person needs to vacuum one cell (0.36 m2, about 0.06 m2/s; docs/assumptions.md) */
export const VACUUM_SEC_PER_CELL = 6;
/** charge until this battery level, then the robot is free again */
export const CHARGE_TO = 95;
const S = (skill: string, obj: WorldObject): Step => ({ kind: "skill", skill, objectId: obj.id });
const has = (t: TaskInstance, id: string) => t.completed.includes(id);
const st = (o: WorldObject, k: string) => Number(o.state[k] ?? 0);
const holds = (r: RobotState, k: ItemKind) => r.holding.some((i) => i.kind === k);

function objLabel(sim: Simulation, id: string): string {
  const o = sim.obj(id);
  return o ? (CATALOG[o.type]?.label ?? o.type) : id;
}

function targetObj(c: TaskCtx): WorldObject | { fail: string } {
  const o = c.sim.obj(c.task.target);
  return o ?? { fail: `${c.task.target} no longer exists` };
}

const DEFS: TaskDef[] = [
  {
    id: "clearTable",
    label: () => "Clear the table",
    need: "dishes",
    priority: 1.2,
    skills: ["pickDishes", "loadDishes"],
    menuOn: "table",
    feasible: (sim, robot, target) => {
      const table = sim.obj(target);
      if (!table || !robot.spec.measured || !measuredSkill(robot.spec, "pickDishes")) return true;
      return pickCells(sim, robot, table).length > 0;
    },
    next: (c) => {
      const table = targetObj(c);
      if ("fail" in table) return table;
      const { sim, robot, task } = c;
      if (holds(robot, "dishDirty")) {
        const dw = sim.nearestObject(
          robot,
          "dishwasher",
          (o) => !o.state.running && st(o, "clean") === 0,
        );
        return dw ? S("loadDishes", dw) : S("returnDishes", table);
      }
      if (has(task, "returnDishes")) return { fail: "Dishwasher busy, dishes put back" };
      if (st(table, "dirty") > 0) {
        if (freeHands(robot) <= 0) return { fail: "Hands full" };
        if (robot.spec.measured && measuredSkill(robot.spec, "pickDishes")) {
          // a measured robot reaches only the dishes in front of it: go to a side that has some
          const cells = pickCells(sim, robot, table);
          if (cells.length === 0)
            return holds(robot, "dishDirty")
              ? DONE
              : { fail: "No dish within reach from any side" };
          return { kind: "skill", skill: "pickDishes", objectId: table.id, cells };
        }
        return S("pickDishes", table);
      }
      return DONE;
    },
  },
  {
    id: "runDishwasher",
    label: () => "Run the dishwasher",
    need: "dishes",
    priority: 1.0,
    skills: ["startDishwasher"],
    menuOn: "dishwasher",
    next: (c) => {
      const dw = targetObj(c);
      if ("fail" in dw) return dw;
      if (has(c.task, "startDishwasher")) return DONE;
      if (!dw.state.running && st(dw, "load") > 0) return S("startDishwasher", dw);
      return DONE;
    },
  },
  {
    id: "putAwayDishes",
    label: () => "Put clean dishes away",
    need: "dishes",
    priority: 0.8,
    skills: ["unloadDishes", "putAwayDishes"],
    menuOn: "dishwasher",
    next: (c) => {
      const dw = targetObj(c);
      if ("fail" in dw) return dw;
      const { sim, robot } = c;
      if (holds(robot, "dishClean")) {
        const cab = sim.nearestObject(robot, "cabinet");
        return cab ? S("putAwayDishes", cab) : { fail: "No cabinet in this home" };
      }
      if (st(dw, "clean") > 0 && !dw.state.running && freeHands(robot) > 0)
        return S("unloadDishes", dw);
      return DONE;
    },
  },
  {
    id: "waterPlant",
    label: (sim, t) => `Water the ${objLabel(sim, t.target).toLowerCase()}`,
    need: "plants",
    priority: 0.8,
    skills: ["fillWater", "waterPlant"],
    menuOn: "plant",
    next: (c) => {
      const plant = targetObj(c);
      if ("fail" in plant) return plant;
      const { sim, robot, task } = c;
      if (has(task, "waterPlant")) return DONE;
      if (holds(robot, "water")) return S("waterPlant", plant);
      const sink = sim.nearestObject(robot, "sink");
      return sink ? S("fillWater", sink) : { fail: "No sink in this home" };
    },
  },
  {
    id: "serveDrink",
    label: () => "Bring a drink to the sofa",
    need: "requests",
    priority: 3,
    skills: ["openFridge", "takeDrink", "closeFridge", "serveDrink"],
    menuOn: "sofa",
    next: (c) => {
      const sofa = targetObj(c);
      if ("fail" in sofa) return sofa;
      const { sim, robot, task } = c;
      if (has(task, "serveDrink")) return DONE;
      if (holds(robot, "drink")) {
        const open = sim.nearestObject(robot, "fridge", (o) => Boolean(o.state.open));
        if (open && has(task, "openFridge")) return S("closeFridge", open);
        return S("serveDrink", sofa);
      }
      const fridge = sim.nearestObject(robot, "fridge", (o) => st(o, "drinks") > 0);
      if (!fridge) return { fail: "No drinks left" };
      return fridge.state.open ? S("takeDrink", fridge) : S("openFridge", fridge);
    },
  },
  {
    id: "closeFridge",
    label: () => "Close the fridge",
    need: "kitchen",
    priority: 0.9,
    skills: ["closeFridge"],
    next: (c) => {
      const f = targetObj(c);
      if ("fail" in f) return f;
      return has(c.task, "closeFridge") || !f.state.open ? DONE : S("closeFridge", f);
    },
  },
  {
    id: "takeOutTrash",
    label: () => "Take out the trash",
    need: "trash",
    priority: 1.0,
    skills: ["takeTrash", "dropTrash"],
    menuOn: "trashbin",
    next: (c) => {
      const bin = targetObj(c);
      if ("fail" in bin) return bin;
      const { sim, robot, task } = c;
      if (has(task, "dropTrash")) return DONE;
      if (holds(robot, "trash")) {
        const door = sim.nearestObject(robot, "door");
        return door ? S("dropTrash", door) : S("returnTrash", bin);
      }
      if (has(task, "returnTrash")) return { fail: "No front door to take trash to" };
      return S("takeTrash", bin);
    },
  },
  {
    id: "loadLaundry",
    label: () => "Start a laundry load",
    need: "laundry",
    priority: 0.8,
    skills: ["pickLaundry", "loadWasher", "startWasher"],
    menuOn: "basket",
    next: (c) => {
      const basket = targetObj(c);
      if ("fail" in basket) return basket;
      const { sim, robot, task } = c;
      if (has(task, "startWasher")) return DONE;
      if (holds(robot, "laundryDirty")) {
        const w = sim.nearestObject(
          robot,
          "washer",
          (o) => !o.state.running && st(o, "load") === 0 && st(o, "clean") === 0,
        );
        return w ? S("loadWasher", w) : S("returnLaundry", basket);
      }
      if (has(task, "returnLaundry")) return { fail: "Washer busy, laundry put back" };
      if (has(task, "loadWasher")) {
        const w = sim.nearestObject(robot, "washer", (o) => !o.state.running && st(o, "load") > 0);
        return w ? S("startWasher", w) : DONE;
      }
      return S("pickLaundry", basket);
    },
  },
  {
    id: "foldLaundry",
    label: () => "Fold and store laundry",
    need: "laundry",
    priority: 0.9,
    skills: ["unloadWasher", "foldLaundry", "putAwayClothes"],
    menuOn: "washer",
    next: (c) => {
      const washer = targetObj(c);
      if ("fail" in washer) return washer;
      const { sim, robot, task } = c;
      if (has(task, "putAwayClothes") || has(task, "leaveFolded")) return DONE;
      if (holds(robot, "laundryFolded")) {
        const wr = sim.nearestObject(robot, "wardrobe");
        if (wr) return S("putAwayClothes", wr);
        const bed = sim.nearestObject(robot, "bed");
        return bed ? S("leaveFolded", bed) : { fail: "Nowhere to put clothes" };
      }
      if (holds(robot, "laundryClean")) {
        const bed = sim.nearestObject(robot, "bed");
        return bed ? S("foldLaundry", bed) : { fail: "No bed to fold on" };
      }
      if (st(washer, "clean") > 0 && !washer.state.running) return S("unloadWasher", washer);
      return DONE;
    },
  },
  {
    id: "cleanToilet",
    label: () => "Clean the toilet",
    need: "bathroom",
    priority: 0.9,
    skills: ["cleanToilet"],
    menuOn: "toilet",
    next: (c) => {
      const t = targetObj(c);
      if ("fail" in t) return t;
      return has(c.task, "cleanToilet") ? DONE : S("cleanToilet", t);
    },
  },
  {
    id: "vacuumRoom",
    label: (sim, t) => `Vacuum the ${sim.roomName(t.target).toLowerCase()}`,
    need: "floors",
    priority: 1.0,
    skills: [],
    capabilities: ["vacuum"],
    next: (c) => {
      const { sim, task, robot } = c;
      if (!task.waypoints) task.waypoints = sim.vacuumWaypoints(task.target);
      const wps = task.waypoints;
      const i = task.completed.length;
      if (wps.length === 0) return { fail: "Room has no free floor" };
      if (i >= wps.length) return DONE;
      const area = sim.grid.roomCells(task.target).length;
      const remaining = wps.length - i;
      return {
        kind: "work",
        id: "vacuum",
        goals: [wps[i] as Cell],
        seconds: (area * VACUUM_SEC_PER_CELL * robot.spec.workFactor) / wps.length,
        label: "Vacuuming",
        effect: (s) => s.scaleDirt(task.target, (remaining - 1) / remaining),
      };
    },
  },
  {
    id: "goto",
    label: () => "Go here",
    need: "user",
    priority: 0,
    skills: [],
    next: (c) => {
      if (has(c.task, "goto")) return DONE;
      const [x, y] = c.task.target.split(",").map(Number);
      return { kind: "goto", goals: [{ x: x ?? 0, y: y ?? 0 }], label: "Walking" };
    },
  },
  {
    id: "dock",
    label: () => "Return to dock",
    need: "dock",
    priority: 0,
    skills: [],
    next: (c) => {
      if (has(c.task, "goto")) return DONE;
      const dock = c.sim.obj(c.task.target);
      if (!dock) return { fail: "Dock is gone" };
      return { kind: "goto", goals: c.sim.grid.accessCells(dock), label: "Docking" };
    },
  },
  {
    id: "charge",
    label: () => "Charging",
    need: "dock",
    priority: 0,
    skills: [],
    next: (c) => {
      const { sim, robot } = c;
      if (robot.battery >= CHARGE_TO) return DONE;
      const dock = robot.dockId ? sim.obj(robot.dockId) : undefined;
      if (!dock) return { fail: "No dock to charge at" };
      const cells = sim.grid.accessCells(dock);
      if (!cells.some((g) => g.x === robot.cell.x && g.y === robot.cell.y))
        return { kind: "goto", goals: cells, label: "Going to charge" };
      // charging itself happens in Simulation.step() while the robot waits at its dock
      return {
        kind: "work",
        id: "charge",
        goals: cells,
        seconds: 30,
        label: "Charging",
        effect: () => {},
      };
    },
  },
  {
    id: "skill",
    label: (sim, t) => `${SKILLS[t.arg ?? ""]?.label ?? t.arg}: ${objLabel(sim, t.target)}`,
    need: "user",
    priority: 0,
    skills: [],
    next: (c) => {
      const o = targetObj(c);
      if ("fail" in o) return o;
      return has(c.task, c.task.arg ?? "") ? DONE : S(c.task.arg ?? "", o);
    },
  },
  {
    id: "stow",
    label: () => "Put away what I'm holding",
    need: "dock",
    priority: 0,
    skills: [],
    next: (c) => {
      const { sim, robot, task } = c;
      const item = robot.holding[0];
      if (!item) return DONE;
      if (task.completed.length >= 6) return { fail: "Could not put items away" };
      for (const [skill, type] of STOW[item.kind]) {
        const sk = SKILLS[skill];
        if (!sk) continue;
        const o = sim.nearestObject(
          robot,
          type,
          (obj) => !staticBlocker(robot.spec, sk, obj) && sim.skillPre(robot, sk, obj) === null,
        );
        if (o) return S(skill, o);
      }
      return { fail: `Nowhere to put ${item.kind}` };
    },
  },
];

/** Where a held item goes, best option first. */
const STOW: Record<ItemKind, [string, string][]> = {
  dishDirty: [
    ["loadDishes", "dishwasher"],
    ["returnDishes", "table"],
  ],
  dishClean: [
    ["putAwayDishes", "cabinet"],
    ["returnCleanDishes", "dishwasher"],
  ],
  drink: [["serveDrink", "sofa"]],
  water: [
    ["waterPlant", "plant"],
    ["pourWater", "sink"],
  ],
  trash: [
    ["dropTrash", "door"],
    ["returnTrash", "trashbin"],
  ],
  laundryDirty: [
    ["loadWasher", "washer"],
    ["returnLaundry", "basket"],
  ],
  laundryClean: [
    ["foldLaundry", "bed"],
    ["returnCleanLaundry", "washer"],
  ],
  laundryFolded: [
    ["putAwayClothes", "wardrobe"],
    ["leaveFolded", "bed"],
  ],
};

export const TASKS: Record<string, TaskDef> = Object.fromEntries(DEFS.map((d) => [d.id, d]));

export function compositeTasksFor(objectType: string): TaskDef[] {
  return DEFS.filter((d) => d.menuOn === objectType);
}

/** Reason this robot can never do the task, or null. With `objects` (the furniture of a home by
 * type) a skill counts as possible if it works at any piece of its type there; without, at the
 * type as furnished. */
export function taskBlocker(
  spec: RobotState["spec"],
  def: TaskDef,
  objects?: (type: string) => WorldObject[],
): string | null {
  for (const cap of def.capabilities ?? [])
    if (!spec.capabilities.includes(cap)) return `${spec.name} can't ${cap}`;
  for (const id of def.skills) {
    const sk = SKILLS[id];
    if (!sk) continue;
    const pieces = objects?.(sk.objectType) ?? [];
    const reasons = pieces.length
      ? pieces.map((o) => staticBlocker(spec, sk, o))
      : [staticBlocker(spec, sk)];
    if (reasons.every((r) => r !== null)) return reasons[0] ?? null;
  }
  return null;
}
