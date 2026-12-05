// Shared types for the headless simulation core. No DOM, no rendering.

/** Grid rotation: the direction an object's front faces. 0=+y, 1=+x, 2=-y, 3=-x. */
export type Rot = 0 | 1 | 2 | 3;

export interface Cell {
  x: number;
  y: number;
}

export type ItemKind =
  | "dishDirty"
  | "dishClean"
  | "drink"
  | "water"
  | "trash"
  /** the kitchen knife from cooking */
  | "knife"
  /** the cutting board from cooking */
  | "board"
  /** the cooking pot */
  | "pot"
  /** a bag of groceries from the front door */
  | "groceries";

export interface Item {
  kind: ItemKind;
  /** kg */
  weight: number;
}

export type Capability = "manipulate" | "bimanual";

export interface RobotSpec {
  id: string;
  name: string;
  tagline: string;
  /** cells per second */
  speed: number;
  /** number of items it can hold at once */
  hands: number;
  /** kg, total carried weight */
  payload: number;
  /** metres, highest shelf it can reach */
  reach: number;
  capabilities: Capability[];
  /** ASSUMED time multiplier vs. a person doing the same skill (3 = three times slower) */
  workFactor: number;
  /** ASSUMED per-attempt success probability of a manipulation skill */
  successRate: number;
  /** ASSUMED minutes of active work (moving or working) on a full battery */
  batteryMin: number;
  /** ASSUMED minutes to charge from empty to full at a dock */
  chargeMin: number;
  /** id of a measured skill model (src/data/<id>/skills.json); measured skills use it instead of
   * the assumed success rate */
  measured?: string;
  color: string;
}

/** Object state is a flat bag of numbers/booleans so it serializes trivially. */
export type ObjState = Record<string, number | boolean>;

export interface WorldObject {
  id: string;
  type: string;
  x: number;
  y: number;
  rot: Rot;
  state: ObjState;
}

export interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

/** A wall on the edge between two cells. `h` edges lie between (x,y) and (x,y+1);
 * `v` edges lie between (x,y) and (x+1,y). */
export interface WallEdge {
  o: "h" | "v";
  x: number;
  y: number;
}

/** Serializable layout: what the build mode edits and what users save/share. */
export interface Layout {
  version: 1;
  name: string;
  width: number;
  height: number;
  rooms: Room[];
  walls: WallEdge[];
  objects: WorldObject[];
}

export interface LogEvent {
  t: number;
  kind:
    | "task_start"
    | "task_done"
    | "task_fail"
    | "task_cancel"
    | "skill_retry"
    | "request_new"
    | "request_served"
    | "request_expired"
    | "event"
    | "blocked"
    | "help"
    | "build";
  robot?: string;
  msg: string;
}
