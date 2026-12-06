import { CATALOG, FRIENDLY, ITEM_WEIGHT } from "./catalog";
import { footprintCells, Grid } from "./grid";
import {
  type Bin,
  binStandoff,
  contextFor,
  drawOutcome,
  modelFor,
  type Outcome,
  outcomeReason,
  standPose,
} from "./measured";
import { candidates, comfort, REQUEST_DEADLINE, scheduleNextRequest, updateNeeds } from "./needs";
import { distanceField, planPath, Reservations, STEP, type TimedCell } from "./pathfinding";
import {
  DEFAULT_RESIDENTS,
  DRINK_PATIENCE,
  newResident,
  placeResident,
  type ResidentConfig,
  type ResidentState,
  releaseResident,
  updateResident,
} from "./resident";
import { Rng } from "./rng";
import { G1_NAMES, normalizeFleet, ROBOT_SPECS } from "./robots";
import { freshLayout } from "./scenario";
import {
  freeHands,
  itemsMoved,
  SKILLS,
  type Skill,
  skillDuration,
  skillsFor,
  staticBlocker,
} from "./skills";
import { takeFromSlot } from "./slots";
import {
  compositeTasksFor,
  type Step,
  TASKS,
  type TaskDef,
  type TaskInstance,
  taskBlocker,
} from "./tasks";
import type { Cell, Item, Layout, LogEvent, RobotSpec, Rot, WallEdge, WorldObject } from "./types";

export interface RobotStats {
  /** seconds */
  busy: number;
  idle: number;
  blocked: number;
  /** cells travelled */
  cells: number;
  tasksDone: number;
  tasksFailed: number;
  retries: number;
  /** seconds spent charging at the dock */
  charging: number;
  /** jobs dropped because the battery ran low */
  lowBattery: number;
  /** seconds charging below RESUME_BATTERY, i.e. not available for jobs */
  unavailable: number;
}

export interface RobotState {
  id: string;
  spec: RobotSpec;
  label: string;
  cell: Cell;
  heading: number;
  path: TimedCell[] | null;
  holding: Item[];
  queue: TaskInstance[];
  step: Step | null;
  phase: "idle" | "moving" | "working" | "blocked";
  /** 0..100 % */
  battery: number;
  /** charging at its dock this tick */
  charging: boolean;
  /** battery ran empty away from a dock: the robot cannot move any more */
  flat: boolean;
  /** the robot gave up on a measured skill and asks the user what to do */
  help: { reason: string; since: number } | null;
  /** the measured attempt in progress: its outcome is drawn when it starts, so the clip that
   * plays matches what will happen */
  attempt: MeasuredAttempt | null;
  /** step index at which current work ends; -1 = not working */
  workEnd: number;
  workTotal: number;
  attempts: number;
  retryAt: number;
  blockedCount: number;
  autonomy: boolean;
  dockId: string | null;
  /** where the user last sent it ("Go here"): it waits there when idle instead of at its dock */
  parkAt: Cell | null;
  /** the player drives it (keyboard, gamepad, touch): the direction they push on the grid
   * (-1, 0 or 1 each); no jobs while driven */
  drive: { dx: number; dy: number; parked: boolean } | null;
  stats: RobotStats;
}

export interface MeasuredAttempt {
  skill: string;
  outcome: Outcome;
  bin: Bin;
  slot?: number;
  clip?: string;
  /** tick the attempt started and how many ticks it lasts */
  start: number;
  ticks: number;
  /** the attempt runs in live physics (the app's MuJoCo worker) instead of the drawn outcome and
   * clip; the robot keeps working until finishLive reports what happened */
  live?: { since: number; teleop: boolean };
}

export interface Sample {
  t: number;
  comfort: number;
  /** the household's mood (the residents' mean), when someone lives here */
  mood?: number;
  parts: Record<string, number>;
}

export interface Metrics {
  requests: number;
  requestsServed: number;
  requestsExpired: number;
  /** seconds from request to drink served */
  serveTimes: number[];
  tasksDone: number;
  tasksFailed: number;
  /** auto jobs interrupted for an urgent request */
  preemptions: number;
  /** jobs dropped because a battery ran low */
  lowBatteryAborts: number;
  /** robots whose battery ran empty away from a dock */
  ranFlat: number;
  /** a robot asked the user for help after repeated measured failures */
  helpRequests: number;
  /** help requests nobody answered in time (the robot skipped the job) */
  helpTimeouts: number;
  /** measured attempts a person drove (part of) in live physics, and how many of them ended ok */
  teleopAttempts: number;
  teleopOk: number;
  series: Sample[];
}

export interface MenuOption {
  kind: "task" | "skill";
  id: string;
  label: string;
  enabled: boolean;
  reason?: string;
}

export interface SimOptions {
  seed?: number;
  fleet?: string[];
  autonomy?: boolean;
  /** urgent requests may interrupt lower-priority auto jobs (default true) */
  preempt?: boolean;
  /** robot specs by id that extend or override ROBOT_SPECS (reference person, sensitivity runs) */
  specs?: Record<string, RobotSpec>;
  /** residents with needs and a mood live in the home and make the jobs (the app; true: the
   * default household, Miko and Mika); without them the household follows fixed meal times and
   * random drink requests (the comfort benchmark) */
  resident?: boolean | ResidentConfig[];
  /** household seconds per physical second: by day, and at night while everyone sleeps
   * (the app runs a 16-hour day in 30 minutes; default 1, real time) */
  clock?: { day: number; night: number };
}

/** The app's household clock: a 16-hour day in 30 real minutes at 1x, a night in about 2. */
export const GAME_CLOCK = { day: 32, night: 255 };

const BACKGROUND = new Set(["dock", "park", "stow", "charge"]);
const MAX_LOG = 400;
const RETRY_LIMIT = 3;
const BLOCKED_LIMIT = 120; // retries, one per second
const FAIL_COOLDOWN = 60; // seconds before the allocator retries a job that just failed
/** Battery policy (percent). */
export const LOW_BATTERY = 30; // an idle robot below this goes to charge
export const CRITICAL_BATTERY = 10; // a working robot below this drops its job to charge
export const RESUME_BATTERY = 60; // a charging robot above this may leave for a job
const IDLE_DRAIN = 0.1; // standby drain as a fraction of the active drain
const URGENT_PRIORITY = 3; // jobs at or above this priority may preempt others
/** seconds a robot waits for an answer to a help request before it skips the job */
export const HELP_TIMEOUT = 300;

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

export function moveSteps(spec: RobotSpec): number {
  return Math.max(1, Math.ceil(1 / spec.speed / STEP));
}

/** Headless, deterministic household simulation. One tick = STEP seconds. */
export class Simulation {
  layout: Layout;
  grid: Grid;
  res: Reservations;
  robots: RobotState[] = [];
  tick = 0;
  rng: Rng;
  claims = new Map<string, string>();
  events: LogEvent[] = [];
  metrics: Metrics = {
    requests: 0,
    requestsServed: 0,
    requestsExpired: 0,
    serveTimes: [],
    tasksDone: 0,
    tasksFailed: 0,
    preemptions: 0,
    lowBatteryAborts: 0,
    ranFlat: 0,
    helpRequests: 0,
    helpTimeouts: 0,
    teleopAttempts: 0,
    teleopOk: 0,
    series: [],
  };
  /** urgent requests may interrupt lower-priority auto jobs */
  preempt: boolean;
  nextRequestAt = Number.POSITIVE_INFINITY;
  /** bumped on layout or fleet changes so the UI can rebuild */
  revision = 0;
  /** household time (s since day 1, 07:00): needs, meals, the clock; runs `clock` times
   * faster than the physical time robots move and work in */
  houseTime = 0;
  /** who lives here (empty: the classic household without residents) */
  residents: ResidentState[] = [];
  /** the home has residents (the app's household), even when all of them were removed */
  readonly lived: boolean;
  private clockScale: { day: number; night: number };
  private uid = 0;
  private objCounter = 0;
  private robotCounter = 0;
  private failedUntil = new Map<string, number>();
  private extraSpecs: Record<string, RobotSpec>;

  constructor(layout: Layout, opts: SimOptions = {}) {
    this.preempt = opts.preempt ?? true;
    this.extraSpecs = opts.specs ?? {};
    this.layout = structuredClone(layout);
    this.grid = new Grid(this.layout);
    this.res = new Reservations(this.layout.width);
    this.rng = new Rng(opts.seed ?? 1);
    this.clockScale = opts.clock ?? { day: 1, night: 1 };
    this.lived = !!opts.resident;
    if (!opts.resident) scheduleNextRequest(this, 0);
    for (const id of normalizeFleet(opts.fleet ?? [])) {
      const r = this.addRobot(id);
      if (typeof r !== "string") r.autonomy = opts.autonomy ?? true;
    }
    if (opts.resident)
      for (const cfg of opts.resident === true ? DEFAULT_RESIDENTS : opts.resident)
        this.addResident(cfg);
    this.sample();
  }

  get time(): number {
    return this.tick * STEP;
  }

  /** The first resident (the one shown first), or null. */
  get resident(): ResidentState | null {
    return this.residents[0] ?? null;
  }

  /** The household's mood: the residents' mean (null without residents). */
  householdMood(): number | null {
    const ps = this.residents;
    return ps.length ? ps.reduce((s, p) => s + p.mood, 0) / ps.length : null;
  }

  /** A resident moves in (placed near the sofa); null if one with that id lives here already. */
  addResident(cfg: ResidentConfig): ResidentState | null {
    if (this.residents.some((p) => p.id === cfg.id)) return null;
    const p = newResident(cfg);
    this.residents.push(p);
    placeResident(this, p);
    return p;
  }

  /** A resident moves out: their request on the sofa goes, their reservations too. */
  removeResident(id: string): void {
    const p = this.residents.find((x) => x.id === id);
    if (!p) return;
    if (p.waitingSince !== null)
      for (const s of this.objectsOfType("sofa")) if (s.state.request) s.state.request = false;
    releaseResident(this, p);
    this.residents = this.residents.filter((x) => x !== p);
  }

  // ---------------------------------------------------------------- queries

  obj(id: string): WorldObject | undefined {
    return this.layout.objects.find((o) => o.id === id);
  }

  objectsOfType(type: string): WorldObject[] {
    return this.layout.objects.filter((o) => o.type === type);
  }

  robot(id: string): RobotState | undefined {
    return this.robots.find((r) => r.id === id);
  }

  roomName(id: string): string {
    return this.grid.rooms.find((r) => r.id === id)?.name ?? id;
  }

  /** Nearest object of a type by walking distance, optionally filtered. */
  nearestObject(
    robot: RobotState,
    type: string,
    pred?: (o: WorldObject) => boolean,
  ): WorldObject | undefined {
    const dist = distanceField(this.grid, robot.cell);
    let best: WorldObject | undefined;
    let bestD = Number.POSITIVE_INFINITY;
    for (const o of this.objectsOfType(type)) {
      if (pred && !pred(o)) continue;
      const d = this.minDist(dist, this.grid.accessCells(o));
      if (d >= 0 && d < bestD) {
        best = o;
        bestD = d;
      }
    }
    return best;
  }

  private minDist(dist: Int32Array, cells: Cell[]): number {
    let best = -1;
    for (const c of cells) {
      const d = dist[this.grid.idx(c)] ?? -1;
      if (d >= 0 && (best < 0 || d < best)) best = d;
    }
    return best;
  }

  skillPre(robot: RobotState, skill: Skill, obj: WorldObject): string | null {
    return skill.pre({ sim: this, robot, obj });
  }

  serveRequest(sofa: WorldObject, robot: RobotState): void {
    const deadline = Number(sofa.state.deadline ?? 0);
    sofa.state.request = false;
    this.metrics.requestsServed++;
    const patience = this.lived ? DRINK_PATIENCE : REQUEST_DEADLINE;
    const waited = this.houseTime - (deadline - patience);
    this.metrics.serveTimes.push(waited);
    // the resident waiting on this sofa
    const p =
      this.residents.find((x) => x.waitingSince !== null && x.at === sofa.id) ??
      this.residents.find((x) => x.waitingSince !== null);
    if (p) {
      p.served = true;
      this.log({
        kind: "request_served",
        robot: robot.id,
        msg: `Drink served to ${p.name} after ${Math.max(1, Math.round(waited / 60))} min`,
      });
      return;
    }
    this.log({
      kind: "request_served",
      robot: robot.id,
      msg: `Drink served with ${Math.max(0, Math.round((deadline - this.houseTime) / 60))} min to spare`,
    });
  }

  /** The robot could ever do this task in this home. */
  canDoTask(r: RobotState, defId: string): boolean {
    const def = TASKS[defId];
    return !!def && !this.blocker(r, def);
  }

  /** Free for a new job: nothing to do, docking, or charging with enough battery to leave. */
  isIdle(r: RobotState): boolean {
    if (r.flat || r.help || r.drive) return false;
    const t = r.queue[0];
    if (!t) return true;
    if (t.source !== "auto") return false;
    return (
      t.def === "dock" || t.def === "park" || (t.def === "charge" && r.battery >= RESUME_BATTERY)
    );
  }

  /** Standing on (or next to) its own dock. */
  atDock(r: RobotState): boolean {
    const dock = r.dockId ? this.obj(r.dockId) : undefined;
    return !!dock && this.grid.accessCells(dock).some((c) => same(c, r.cell));
  }

  log(e: Omit<LogEvent, "t">): void {
    this.events.push({ t: this.houseTime, ...e });
    if (this.events.length > MAX_LOG) this.events.splice(0, this.events.length - MAX_LOG);
  }

  comfort() {
    return comfort(this);
  }

  // ---------------------------------------------------------------- loop

  step(): void {
    this.res.gc(this.tick);
    // the night passes quickly once everyone is asleep (or out)
    const night =
      this.residents.length > 0 &&
      this.residents.every((p) => p.asleep || p.away) &&
      this.residents.some((p) => p.asleep);
    const dt = STEP * (night ? this.clockScale.night : this.clockScale.day);
    updateNeeds(this, this.houseTime, dt);
    for (const p of this.residents) updateResident(this, p, dt);
    this.houseTime += dt;
    if (this.tick % 4 === 0) this.allocate();
    for (const r of this.robots) {
      this.runRobot(r);
      this.energy(r);
      if (r.phase === "blocked") r.stats.blocked += STEP;
      if (r.queue.length > 0 && !BACKGROUND.has(r.queue[0]?.def ?? "")) r.stats.busy += STEP;
      else r.stats.idle += STEP;
    }
    this.tick++;
    if (this.tick % 240 === 0) this.sample();
  }

  runFor(seconds: number): void {
    const end = this.tick + Math.round(seconds / STEP);
    while (this.tick < end) this.step();
  }

  private sample(): void {
    const c = comfort(this);
    this.metrics.series.push({
      t: this.houseTime,
      comfort: c.score,
      parts: c.parts,
      ...(this.residents.length ? { mood: this.householdMood() ?? 0 } : {}),
    });
  }

  /** Drain the battery while active, charge it while waiting at the dock. */
  private energy(r: RobotState): void {
    const s = r.spec;
    const front = r.queue[0]?.def;
    const waiting = !front || front === "dock" || front === "charge";
    r.charging = waiting && r.path === null && r.battery < 100 && this.atDock(r);
    if (r.charging) {
      r.battery = Math.min(100, r.battery + (100 / (s.chargeMin * 60)) * STEP);
      r.stats.charging += STEP;
      if (r.battery < RESUME_BATTERY) r.stats.unavailable += STEP;
      if (r.flat && r.battery >= LOW_BATTERY) r.flat = false;
      return;
    }
    if (r.flat) return;
    const active = r.phase === "moving" || r.phase === "working";
    r.battery -= (100 / (s.batteryMin * 60)) * (active ? 1 : IDLE_DRAIN) * STEP;
    if (r.battery <= 0) {
      r.battery = 0;
      r.flat = true;
      this.metrics.ranFlat++;
      this.clearQueue(r, true);
      this.log({ kind: "event", robot: r.id, msg: `${r.label}: battery empty, stopped` });
    }
  }

  private runRobot(r: RobotState): void {
    this.advanceMotion(r);
    if (r.flat) {
      r.phase = "idle";
      return;
    }
    if (r.drive) {
      this.runDrive(r);
      return;
    }
    if (r.help) {
      r.phase = "idle";
      // on the fast household clock (the app) an unanswered robot moves on after a minute
      if (this.time - r.help.since >= (this.clockScale.day > 1 ? 60 : HELP_TIMEOUT)) {
        this.metrics.helpTimeouts++;
        this.answerHelp(r.id, "skip", "No answer: skipped");
      }
      return;
    }
    for (let guard = 0; guard < 8; guard++) {
      if (!r.step) {
        const task = r.queue[0];
        if (!task) {
          r.phase = "idle";
          return;
        }
        if (!task.started) {
          task.started = true;
          task.startedAt = this.time;
          if (!BACKGROUND.has(task.def))
            this.log({ kind: "task_start", robot: r.id, msg: task.label });
        }
        const def = TASKS[task.def];
        if (!def) {
          this.finishTask(r, false, `Unknown task ${task.def}`);
          continue;
        }
        const next = def.next({ sim: this, robot: r, task });
        if ("done" in next) {
          this.finishTask(r, true);
          continue;
        }
        if ("fail" in next) {
          this.finishTask(r, false, next.fail);
          continue;
        }
        r.step = next;
        r.attempts = 0;
        r.blockedCount = 0;
        r.workEnd = -1;
      }
      const out = this.runStep(r, r.step);
      if (out === "running") return;
      if (out !== "done") {
        this.finishTask(r, false, out.fail);
        continue;
      }
      const s = r.step;
      r.queue[0]?.completed.push(s.kind === "skill" ? s.skill : s.kind === "work" ? s.id : "goto");
      r.step = null;
    }
  }

  private runStep(r: RobotState, step: Step): "running" | "done" | { fail: string } {
    let goals: Cell[];
    let obj: WorldObject | undefined;
    if (step.kind === "skill") {
      obj = this.obj(step.objectId);
      if (!obj) return { fail: "Object no longer exists" };
      goals = step.cells?.length ? step.cells : this.grid.accessCells(obj);
      if (goals.length === 0)
        return { fail: `No free spot next to the ${CATALOG[obj.type]?.label ?? obj.type}` };
    } else {
      goals = step.goals;
    }
    const atGoal = r.path === null && goals.some((g) => same(g, r.cell));
    if (!atGoal) {
      r.workEnd = -1;
      if (r.path) {
        r.phase = "moving";
        return "running";
      }
      if (this.tick < r.retryAt) return "running";
      return this.planTo(r, goals);
    }
    if (step.kind === "goto") return "done";

    const skill = step.kind === "skill" ? SKILLS[step.skill] : undefined;
    if (step.kind === "skill" && !skill) return { fail: `Unknown skill ${step.skill}` };
    const ctx = obj && { sim: this, robot: r, obj };

    if (r.workEnd < 0) {
      let seconds: number;
      if (skill && ctx) {
        const blocker = staticBlocker(r.spec, skill, obj);
        if (blocker) return { fail: blocker };
        const why = skill.pre(ctx);
        if (why) return { fail: why };
        seconds = skillDuration(r.spec, skill);
        r.attempt = null;
        const model = modelFor(r.spec);
        const m = model && obj ? contextFor(model, skill.id, obj, r.cell) : null;
        if (m) {
          // measured skill: outcome and duration come from the rollouts for this situation
          if (!m.bin || m.bin.ok === 0) return { fail: `${skill.label}: out of reach (measured)` };
          const outcome = drawOutcome(m.bin, this.rng);
          seconds = (m.bin.seconds?.p50 ?? seconds) * itemsMoved(skill.id, ctx, m.slot);
          r.attempt = {
            skill: skill.id,
            outcome,
            bin: m.bin,
            slot: m.slot,
            clip: m.bin.clips[outcome] ?? m.bin.clips.ok,
            start: this.tick,
            ticks: Math.max(1, Math.round(seconds / STEP)),
          };
        }
        // an assumed skill is a timer, not motion: it takes its time on the household clock,
        // like the resident's own activities (measured skills replay real motion, real time)
        if (!r.attempt) seconds /= this.clockScale.day;
        if (obj) this.face(r, obj);
        if (m && obj && model) {
          // measured clips face the furniture edge square on, as in the rollouts
          const pose = standPose(obj, r.cell, binStandoff(model, m.id, m.bin));
          r.heading = Math.atan2(pose.fx, pose.fy);
        }
      } else {
        seconds = step.kind === "work" ? step.seconds : 0;
      }
      const steps = Math.max(1, Math.round(seconds / STEP));
      r.workEnd = this.tick + steps;
      r.workTotal = steps;
      r.phase = "working";
      return "running";
    }
    if (this.tick < r.workEnd) {
      r.phase = "working";
      return "running";
    }
    r.workEnd = -1;
    if (skill && ctx) {
      const why = skill.pre(ctx);
      if (why) return { fail: why };
      const att = r.attempt;
      r.attempt = null;
      if (att && att.skill === skill.id) return this.finishMeasured(r, skill, ctx, att);
      if (skill.manip && this.rng.next() > r.spec.successRate) {
        r.attempts++;
        r.stats.retries++;
        this.log({ kind: "skill_retry", robot: r.id, msg: `${skill.label} slipped, retrying` });
        if (r.attempts >= RETRY_LIMIT)
          return { fail: `${skill.label} failed ${RETRY_LIMIT} times in a row` };
        return "running";
      }
      skill.apply(ctx);
    } else if (step.kind === "work") {
      step.effect(this);
    }
    return "done";
  }

  /** Hand the robot's measured attempt in progress to live physics: the drawn outcome and clip are
   * set aside and the robot works until finishLive. The seeded draw has already happened, so the
   * rest of the day's random stream is the same as without live physics. Returns the attempt, or
   * null when the robot is not starting a measured attempt. */
  goLive(robotId: string): MeasuredAttempt | null {
    const r = this.robot(robotId);
    const att = r?.attempt;
    if (!r || !att || att.live || r.phase !== "working") return null;
    att.live = { since: this.tick, teleop: false };
    att.clip = undefined;
    r.workEnd = Number.MAX_SAFE_INTEGER;
    return att;
  }

  /** The live attempt ended with this outcome (judged by the measurement's rule) after `seconds` of
   * physics; the robot applies it, retries or asks for help, as for a drawn outcome. `teleop`: a
   * person drove the hand for part of it. */
  finishLive(robotId: string, outcome: Outcome, teleop: boolean): void {
    const r = this.robot(robotId);
    const att = r?.attempt;
    if (!r || !att?.live) return;
    att.outcome = outcome;
    att.live.teleop = teleop;
    r.workTotal = Math.max(1, this.tick - att.live.since);
    r.workEnd = this.tick;
    if (teleop) {
      this.metrics.teleopAttempts++;
      if (outcome === "ok") this.metrics.teleopOk++;
    }
    this.log({
      kind: "event",
      robot: r.id,
      msg: `${r.label}: ${SKILLS[att.skill]?.label ?? att.skill} in live physics${teleop ? " (you drove)" : ""}: ${outcome === "ok" ? "done" : outcomeReason(att.skill, outcome, att.bin)}`,
    });
  }

  /** End of a measured attempt: apply it, retry, or ask for help after repeated failures. */
  private finishMeasured(
    r: RobotState,
    skill: Skill,
    ctx: { sim: Simulation; robot: RobotState; obj: WorldObject },
    att: MeasuredAttempt,
  ): "running" | "done" {
    if (att.outcome === "ok") {
      if (skill.id === "pickDishes" && att.slot !== undefined) {
        const n = takeFromSlot(ctx.obj, att.slot, Math.max(1, freeHands(r)));
        for (let i = 0; i < n; i++)
          r.holding.push({ kind: "dishDirty", weight: ITEM_WEIGHT.dishDirty });
      } else skill.apply(ctx);
      return "done";
    }
    r.attempts++;
    r.stats.retries++;
    const why = outcomeReason(skill.id, att.outcome, att.bin);
    this.log({ kind: "skill_retry", robot: r.id, msg: `${skill.label}: ${why}, retrying` });
    if (r.attempts >= RETRY_LIMIT) {
      const label = CATALOG[ctx.obj.type]?.label.toLowerCase() ?? ctx.obj.type;
      this.requestHelp(
        r,
        `${skill.label} at the ${label}: ${why} ${RETRY_LIMIT} times (measured ${att.bin.ok}/${att.bin.n} here)`,
      );
    }
    return "running";
  }

  private requestHelp(r: RobotState, reason: string): void {
    r.help = { reason, since: this.time };
    r.phase = "idle";
    this.metrics.helpRequests++;
    this.log({ kind: "help", robot: r.id, msg: `${r.label} needs help: ${reason}` });
  }

  /** The user's answer to a help request: try again from scratch, or give up on the job. */
  answerHelp(robotId: string, answer: "retry" | "skip", note?: string): void {
    const r = this.robot(robotId);
    if (!r?.help) return;
    r.help = null;
    r.attempts = 0;
    r.workEnd = -1;
    if (answer === "retry") {
      this.log({ kind: "event", robot: r.id, msg: `${r.label}: trying again` });
      return;
    }
    this.finishTask(r, false, note ?? "Skipped after asking for help");
  }

  private face(r: RobotState, o: WorldObject): void {
    const fp = footprintCells(o);
    const cx = fp.reduce((s, c) => s + c.x, 0) / fp.length;
    const cy = fp.reduce((s, c) => s + c.y, 0) / fp.length;
    r.heading = Math.atan2(cx - r.cell.x, cy - r.cell.y);
  }

  private planTo(r: RobotState, goals: Cell[]): "running" | { fail: string } {
    const dist = distanceField(this.grid, r.cell);
    if (this.minDist(dist, goals) < 0) return { fail: "Unreachable from here" };
    const ms = moveSteps(r.spec);
    this.res.release(r.id);
    const path = planPath(this.grid, this.res, r.id, r.cell, this.tick, goals, ms);
    if (path) {
      this.res.commit(path, ms, r.id);
      r.path = path.length > 1 ? path : null;
      r.blockedCount = 0;
      r.phase = r.path ? "moving" : "idle";
      return "running";
    }
    this.park(r);
    r.blockedCount++;
    r.phase = "blocked";
    r.retryAt = this.tick + 4;
    if (r.blockedCount % 3 === 0) this.requestYield(r, goals);
    if (r.blockedCount === 6)
      this.log({ kind: "blocked", robot: r.id, msg: "Waiting for a clear path" });
    if (r.blockedCount >= BLOCKED_LIMIT) return { fail: "Blocked: no free path" };
    return "running";
  }

  /** Robots standing still on these cells (idle, waiting for help, blocked) step aside to a free
   * neighbouring cell: the resident needs to get there. Returns whether one moved. */
  makeWay(cells: Cell[]): boolean {
    let moved = false;
    for (const r of this.robots) {
      if (r.path || r.phase === "working" || !cells.some((c) => same(c, r.cell))) continue;
      const around = this.grid.neighbors(r.cell).filter((n) => !cells.some((c) => same(c, n)));
      this.res.release(r.id);
      const ms = moveSteps(r.spec);
      const path = planPath(this.grid, this.res, r.id, r.cell, this.tick, around, ms, {
        horizon: 40,
      });
      if (path && path.length > 1) {
        this.res.commit(path, ms, r.id);
        r.path = path;
        moved = true;
      } else this.park(r);
    }
    return moved;
  }

  /** The player takes the robot (it drops its jobs and stands where it is) or gives it back. */
  startDrive(robotId: string): boolean {
    const r = this.robot(robotId);
    if (!r || r.flat || r.attempt?.live) return false;
    this.clearQueue(r, true);
    r.attempt = null;
    r.help = null;
    r.workEnd = -1;
    r.drive = { dx: 0, dy: 0, parked: false };
    this.log({ kind: "event", robot: r.id, msg: `You drive ${r.label}` });
    return true;
  }

  stopDrive(robotId: string): void {
    const r = this.robot(robotId);
    if (!r?.drive) return;
    r.drive = null;
    if (!r.path) this.park(r);
    this.log({ kind: "event", robot: r.id, msg: `${r.label} is back on its own` });
  }

  /** Which way the player pushes (a stick or keys, -1..1 on the grid's x and y): the robot walks
   * one cell at a time along the stronger axis, at its own speed, around furniture and people. */
  setDrive(robotId: string, x: number, y: number): void {
    const d = this.robot(robotId)?.drive;
    if (!d) return;
    const dead = 0.3;
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    d.dx = ax < dead && ay < dead ? 0 : ax >= ay ? Math.sign(x) : 0;
    d.dy = ax < dead && ay < dead ? 0 : ay > ax ? Math.sign(y) : 0;
  }

  private runDrive(r: RobotState): void {
    const d = r.drive as NonNullable<RobotState["drive"]>;
    if (r.path) {
      r.phase = "moving";
      return;
    }
    if (!d.parked) {
      this.park(r);
      d.parked = true;
    }
    r.phase = "idle";
    if (d.dx === 0 && d.dy === 0) return;
    r.heading = Math.atan2(d.dx, d.dy);
    const to = { x: r.cell.x + d.dx, y: r.cell.y + d.dy };
    if (!this.grid.neighbors(r.cell).some((n) => same(n, to))) return; // a wall or furniture
    this.res.release(r.id);
    const ms = moveSteps(r.spec);
    const path = planPath(this.grid, this.res, r.id, r.cell, this.tick, [to], ms, {
      horizon: 4 * ms,
    });
    if (path && path.length > 1) {
      this.res.commit(path, ms, r.id);
      r.path = path;
      r.phase = "moving";
      d.parked = false;
    } else this.park(r); // someone stands there
  }

  private park(r: RobotState): void {
    this.res.release(r.id);
    this.res.reserve(r.cell, this.tick, Number.POSITIVE_INFINITY, r.id);
  }

  private advanceMotion(r: RobotState): void {
    const p = r.path;
    if (!p) return;
    while (p.length > 1 && (p[1] as TimedCell).t <= this.tick) {
      const a = p.shift() as TimedCell;
      const b = p[0] as TimedCell;
      if (!same(a, b)) r.stats.cells++;
    }
    const head = p[0] as TimedCell;
    r.cell = { x: head.x, y: head.y };
    const nxt = p[1];
    if (nxt && !same(nxt, head)) r.heading = Math.atan2(nxt.x - head.x, nxt.y - head.y);
    if (p.length === 1) r.path = null;
  }

  /** Stop at the next cell boundary and hold position there. */
  private stopMotion(r: RobotState): void {
    const p = r.path;
    if (!p) {
      this.park(r);
      return;
    }
    let i = p.findIndex((w) => w.t >= this.tick);
    if (i < 0) i = p.length - 1;
    const kept = p.slice(0, i + 1);
    this.res.release(r.id);
    this.res.commit(kept, moveSteps(r.spec), r.id);
    r.path = kept.length > 1 ? kept : null;
  }

  /** Ask idle robots standing in the way to step aside. */
  private requestYield(r: RobotState, goals: Cell[]): void {
    const idleOther = (id: string) => {
      const o = this.robot(id);
      return !!o && o !== r && this.isIdle(o);
    };
    const path = planPath(this.grid, this.res, r.id, r.cell, this.tick, goals, moveSteps(r.spec), {
      ignore: idleOther,
    });
    if (!path) return;
    const avoid = new Set(path.map((c) => this.grid.idx(c)));
    const asked = new Set<string>();
    for (const c of path)
      for (const h of this.res.holders(c, this.tick))
        if (idleOther(h) && !asked.has(h)) {
          asked.add(h);
          this.stepAside(this.robot(h) as RobotState, avoid);
        }
  }

  private stepAside(o: RobotState, avoid: Set<number>): void {
    const seen = new Set([this.grid.idx(o.cell)]);
    const q: Cell[] = [o.cell];
    for (let i = 0; i < q.length; i++) {
      const c = q[i] as Cell;
      for (const n of this.grid.neighbors(c)) {
        const k = this.grid.idx(n);
        if (seen.has(k)) continue;
        seen.add(k);
        if (!avoid.has(k) && this.res.free(n, this.tick, Number.POSITIVE_INFINITY, o.id)) {
          this.clearQueue(o, false);
          o.queue.push(this.makeTask("goto", `${n.x},${n.y}`, "auto"));
          if (o.queue[0]) o.queue[0].label = "Making way";
          return;
        }
        q.push(n);
      }
    }
  }

  // ---------------------------------------------------------------- allocation

  private allocate(): void {
    this.batteryCheck();
    const idle = this.robots.filter((r) => r.autonomy && this.isIdle(r));
    if (idle.length === 0 && !this.preempt) return;
    const free: RobotState[] = [];
    for (const r of idle) {
      if (r.battery < LOW_BATTERY && r.queue[0]?.def !== "charge") {
        if (r.dockId) {
          this.assign(r, this.makeTask("charge", r.dockId, "auto"));
          continue;
        }
      }
      if (r.holding.length > 0) {
        if ((this.failedUntil.get(`stow:${r.id}`) ?? 0) <= this.time)
          this.assign(r, this.makeTask("stow", r.id, "auto"));
      } else free.push(r);
    }
    const now = this.time;
    const cands = candidates(this).filter(
      (c) => !this.claims.has(c.key) && (this.failedUntil.get(c.key) ?? 0) <= now,
    );
    const pairs: { r: RobotState; key: string; def: string; target: string; score: number }[] = [];
    for (const r of free) {
      const dist = distanceField(this.grid, r.cell);
      for (const c of cands) {
        const def = TASKS[c.def];
        if (!def || this.blocker(r, def)) continue;
        if (def.feasible && !def.feasible(this, r, c.target)) continue;
        const o = this.obj(c.target);
        const cells = o ? this.grid.accessCells(o) : this.grid.roomCells(c.target);
        const d = this.minDist(dist, cells);
        if (d < 0) continue;
        const travelSec = d / r.spec.speed;
        pairs.push({
          r,
          key: c.key,
          def: c.def,
          target: c.target,
          score: (def.priority * c.urgency) / (1 + travelSec / 120),
        });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    const taken = new Set<string>();
    for (const p of pairs) {
      if (taken.has(p.r.id) || this.claims.has(p.key)) continue;
      taken.add(p.r.id);
      this.assign(p.r, this.makeTask(p.def, p.target, "auto"));
    }
    if (this.preempt) this.preemptFor(cands.filter((c) => !this.claims.has(c.key)));
    for (const r of free) {
      if (taken.has(r.id) || r.queue.length > 0) continue;
      if (r.parkAt) {
        // sent somewhere by the user: wait there, and walk back after a job
        if (!same(r.parkAt, r.cell))
          r.queue.push(this.makeTask("park", `${r.parkAt.x},${r.parkAt.y}`, "auto"));
        continue;
      }
      this.ensureDock(r);
      const dock = r.dockId ? this.obj(r.dockId) : undefined;
      if (dock && !this.grid.accessCells(dock).some((c) => same(c, r.cell)))
        r.queue.push(this.makeTask("dock", dock.id, "auto"));
    }
  }

  /** A robot whose battery is critical drops what it is doing and goes to charge. */
  private batteryCheck(): void {
    for (const r of this.robots) {
      if (r.flat || r.drive || r.battery >= CRITICAL_BATTERY || !r.dockId) continue;
      const front = r.queue[0];
      if (front?.def === "charge") continue;
      if (front && !BACKGROUND.has(front.def)) {
        r.stats.lowBattery++;
        this.metrics.lowBatteryAborts++;
        this.log({
          kind: "task_fail",
          robot: r.id,
          msg: `${front.label}: battery low, going to charge`,
        });
        if (front.key) this.failedUntil.set(front.key, this.time + FAIL_COOLDOWN);
      }
      this.clearQueue(r, false);
      r.queue.push(this.makeTask("charge", r.dockId, "auto"));
    }
  }

  /** Urgent jobs nobody idle could take may interrupt a lower-priority auto job. The
   * interrupted job is not lost: its need persists and the allocator offers it again. */
  private preemptFor(cands: ReturnType<typeof candidates>): void {
    for (const c of cands) {
      const def = TASKS[c.def];
      if (!def || def.priority < URGENT_PRIORITY || this.claims.has(c.key)) continue;
      const o = this.obj(c.target);
      if (!o) continue;
      const cells = this.grid.accessCells(o);
      let best: RobotState | undefined;
      let bestCost = Number.POSITIVE_INFINITY;
      for (const r of this.robots) {
        const t = r.queue[0];
        if (!r.autonomy || r.flat || r.battery < LOW_BATTERY || !t || t.source !== "auto") continue;
        // any auto job below the urgent one, including stowing and charging (battery >= LOW)
        if ((TASKS[t.def]?.priority ?? 0) >= def.priority) continue;
        if (freeHands(r) <= 0 || this.blocker(r, def)) continue;
        const d = this.minDist(distanceField(this.grid, r.cell), cells);
        if (d < 0) continue;
        // travel time plus a share of the work in progress that would be thrown away
        const lost = r.workEnd >= 0 ? (this.tick - (r.workEnd - r.workTotal)) * STEP : 0;
        const cost = d / r.spec.speed + 0.25 * lost;
        if (cost < bestCost) {
          best = r;
          bestCost = cost;
        }
      }
      if (!best) continue;
      const urgent = this.makeTask(c.def, c.target, "auto");
      this.metrics.preemptions++;
      this.cancelTask(best.id, 0, `Interrupted for "${urgent.label}"`);
      this.assign(best, urgent);
    }
  }

  private ensureDock(r: RobotState): void {
    if (r.dockId && this.obj(r.dockId)) return;
    const used = new Set(this.robots.filter((o) => o !== r).map((o) => o.dockId));
    r.dockId = this.objectsOfType("dock").find((d) => !used.has(d.id))?.id ?? null;
  }

  private makeTask(
    def: string,
    target: string,
    source: "user" | "auto",
    arg?: string,
  ): TaskInstance {
    const d = TASKS[def];
    const t: TaskInstance = {
      uid: ++this.uid,
      def,
      target,
      arg,
      key: d && d.need !== "user" && !BACKGROUND.has(def) ? `${def}:${target}` : null,
      label: "",
      source,
      completed: [],
      started: false,
      startedAt: 0,
    };
    t.label = d ? d.label(this, t) : def;
    return t;
  }

  /** Replace whatever an idle robot was doing (docking) with a new task. */
  private assign(r: RobotState, t: TaskInstance): void {
    this.clearQueue(r, false);
    this.enqueue(r, t);
  }

  private enqueue(r: RobotState, t: TaskInstance): void {
    if (t.key) {
      const holder = this.claims.get(t.key);
      if (holder && holder !== r.id) {
        const other = this.robot(holder);
        const i = other?.queue.findIndex((q) => q.key === t.key) ?? -1;
        if (other && i >= 0) this.cancelTask(other.id, i, "Taken over by user command");
      }
      this.claims.set(t.key, r.id);
    }
    r.queue.push(t);
  }

  private finishTask(r: RobotState, ok: boolean, reason?: string): void {
    const t = r.queue.shift();
    r.step = null;
    r.workEnd = -1;
    r.attempt = null;
    if (!t) return;
    if (t.key && this.claims.get(t.key) === r.id) this.claims.delete(t.key);
    if (BACKGROUND.has(t.def) && ok) return;
    const took = Math.round((this.time - t.startedAt) / 60);
    if (ok) {
      r.stats.tasksDone++;
      this.metrics.tasksDone++;
      this.log({ kind: "task_done", robot: r.id, msg: `${t.label} (${took} min)` });
    } else {
      r.stats.tasksFailed++;
      this.metrics.tasksFailed++;
      const coolKey = t.def === "stow" ? `stow:${r.id}` : t.key;
      if (coolKey) this.failedUntil.set(coolKey, this.time + FAIL_COOLDOWN);
      this.log({ kind: "task_fail", robot: r.id, msg: `${t.label}: ${reason ?? "failed"}` });
    }
  }

  private clearQueue(r: RobotState, logIt: boolean): void {
    r.help = null;
    r.attempt = null;
    for (const t of r.queue) {
      if (t.key && this.claims.get(t.key) === r.id) this.claims.delete(t.key);
      if (logIt && !BACKGROUND.has(t.def))
        this.log({ kind: "task_cancel", robot: r.id, msg: `Cancelled: ${t.label}` });
    }
    r.queue = [];
    r.step = null;
    r.workEnd = -1;
    this.stopMotion(r);
  }

  /** Why this robot can never do the task in this home (its actual furniture), or null. */
  blocker(r: RobotState, def: TaskDef): string | null {
    return taskBlocker(r.spec, def, (t) => this.objectsOfType(t));
  }

  /** Switch a piece of furniture to its robot-friendly variant, or back (catalog FRIENDLY). */
  setFriendly(objectId: string, on: boolean): void {
    const o = this.obj(objectId);
    if (!o || !FRIENDLY[o.type]) return;
    o.state.friendly = on;
    this.revision++;
    this.log({
      kind: "event",
      msg: `${CATALOG[o.type]?.label ?? o.type}: ${on ? FRIENDLY[o.type]?.label.toLowerCase() : "as furnished"}`,
    });
  }

  // ---------------------------------------------------------------- user commands

  /** Options for the click menu on an object, with reasons for the disabled ones. */
  menuFor(robotId: string, objectId: string): MenuOption[] {
    const r = this.robot(robotId);
    const o = this.obj(objectId);
    if (!r || !o) return [];
    const out: MenuOption[] = [];
    for (const def of compositeTasksFor(o.type)) {
      const reason = this.blocker(r, def) ?? undefined;
      const tmp = this.makeTask(def.id, o.id, "user");
      this.uid--;
      out.push({ kind: "task", id: def.id, label: tmp.label, enabled: !reason, reason });
    }
    for (const sk of skillsFor(o.type)) {
      const reason = staticBlocker(r.spec, sk, o) ?? this.skillPre(r, sk, o) ?? undefined;
      out.push({ kind: "skill", id: sk.id, label: sk.label, enabled: !reason, reason });
    }
    return out;
  }

  floorMenu(robotId: string, cell: Cell): MenuOption[] {
    const r = this.robot(robotId);
    if (!r) return [];
    const out: MenuOption[] = [];
    const reachable = this.minDist(distanceField(this.grid, r.cell), [cell]) >= 0;
    out.push({
      kind: "task",
      id: "goto",
      label: "Go here",
      enabled: reachable,
      reason: reachable ? undefined : "Can't get there",
    });
    return out;
  }

  /** Give a robot a task. `replace` interrupts what it is doing, `queue` appends. */
  command(
    robotId: string,
    def: string,
    target: string,
    mode: "replace" | "queue" = "replace",
    arg?: string,
  ): TaskInstance | string {
    const r = this.robot(robotId);
    const d = TASKS[def];
    if (!r || !d) return "Unknown robot or task";
    if (r.flat) return "Battery empty";
    const blocker =
      def === "skill"
        ? staticBlocker(r.spec, SKILLS[arg ?? ""] as Skill, this.obj(target))
        : this.blocker(r, d);
    if (blocker) return blocker;
    if (mode === "replace") this.clearQueue(r, true);
    if (def === "goto") {
      const [x, y] = target.split(",").map(Number);
      r.parkAt = { x: x ?? 0, y: y ?? 0 };
    } else if (def === "dock") {
      r.parkAt = null;
      this.ensureDock(r);
      if (r.dockId) target = r.dockId;
    }
    const t = this.makeTask(def, target, "user", arg);
    this.enqueue(r, t);
    return t;
  }

  cancelTask(robotId: string, index: number, reason = "Cancelled"): void {
    const r = this.robot(robotId);
    const t = r?.queue[index];
    if (!r || !t) return;
    if (t.key && this.claims.get(t.key) === r.id) this.claims.delete(t.key);
    if (!BACKGROUND.has(t.def))
      this.log({ kind: "task_cancel", robot: r.id, msg: `${reason}: ${t.label}` });
    r.queue.splice(index, 1);
    if (index === 0) {
      r.step = null;
      r.workEnd = -1;
      r.help = null;
      r.attempt = null;
      this.stopMotion(r);
    }
  }

  /** Name a robot (empty: it keeps its name). */
  renameRobot(robotId: string, name: string): void {
    const r = this.robot(robotId);
    const n = name.trim().slice(0, 24);
    if (r && n) r.label = n;
  }

  setAutonomy(robotId: string | "all", on: boolean): void {
    for (const r of this.robots) if (robotId === "all" || r.id === robotId) r.autonomy = on;
  }

  // ---------------------------------------------------------------- fleet

  addRobot(specId: string): RobotState | string {
    const spec = this.extraSpecs[specId] ?? ROBOT_SPECS[specId];
    if (!spec) return `Unknown robot type ${specId}`;
    const id = `${specId}-${++this.robotCounter}`;
    const r: RobotState = {
      id,
      spec,
      // a G1 gets the first free default name (Simi, Juno, ...); other models their number
      label:
        (specId === "g1" ? G1_NAMES.find((n) => !this.robots.some((q) => q.label === n)) : null) ??
        `${spec.name} ${this.robots.filter((q) => q.spec.id === specId).length + 1}`,
      cell: { x: 0, y: 0 },
      heading: 0,
      path: null,
      holding: [],
      queue: [],
      step: null,
      phase: "idle",
      workEnd: -1,
      workTotal: 1,
      attempts: 0,
      retryAt: 0,
      blockedCount: 0,
      battery: 100,
      charging: false,
      flat: false,
      help: null,
      attempt: null,
      autonomy: true,
      dockId: null,
      parkAt: null,
      drive: null,
      stats: {
        busy: 0,
        idle: 0,
        blocked: 0,
        cells: 0,
        tasksDone: 0,
        tasksFailed: 0,
        retries: 0,
        charging: 0,
        lowBattery: 0,
        unavailable: 0,
      },
    };
    this.ensureDockFor(r);
    const start = this.spawnCell(r);
    if (!start) return "No free floor to place the robot";
    r.cell = start;
    this.robots.push(r);
    this.park(r);
    this.revision++;
    return r;
  }

  private ensureDockFor(r: RobotState): void {
    const used = new Set(this.robots.map((o) => o.dockId));
    r.dockId = this.objectsOfType("dock").find((d) => !used.has(d.id))?.id ?? null;
  }

  private spawnCell(r: RobotState): Cell | null {
    const freeNow = (c: Cell) =>
      this.grid.walkable(c) && this.res.free(c, this.tick, Number.POSITIVE_INFINITY, r.id);
    const dock = r.dockId ? this.obj(r.dockId) : undefined;
    const prefer = dock ? this.grid.accessCells(dock) : [];
    for (const c of prefer) if (freeNow(c)) return c;
    for (let y = 0; y < this.grid.height; y++)
      for (let x = 0; x < this.grid.width; x++) if (freeNow({ x, y })) return { x, y };
    return null;
  }

  /** One dock per robot (the app; the benchmark keeps the homes' docks as they are): docks no
   * robot uses are taken away, and a robot without one gets a new dock beside the others (or
   * near where it stands). */
  fitDocks(): void {
    let changed = false;
    for (const r of this.robots) this.ensureDock(r);
    const used = new Set(this.robots.map((r) => r.dockId));
    const spare = this.objectsOfType("dock").filter((d) => !used.has(d.id));
    if (spare.length) {
      const gone = new Set(spare.map((d) => d.id));
      this.layout.objects = this.layout.objects.filter((o) => !gone.has(o.id));
      changed = true;
    }
    for (const r of this.robots) {
      if (r.dockId && this.obj(r.dockId)) continue;
      const docks = this.objectsOfType("dock");
      const near: { x: number; y: number; rot: Rot }[] = [];
      for (const d of docks)
        for (let k = 1; k <= 4; k++)
          for (const [dx, dy] of [
            [k, 0],
            [-k, 0],
            [0, k],
            [0, -k],
          ] as const)
            near.push({ x: d.x + dx, y: d.y + dy, rot: d.rot });
      for (let k = 0; k <= 3; k++)
        for (let dy = -k; dy <= k; dy++)
          for (let dx = -k; dx <= k; dx++)
            near.push({ x: r.cell.x + dx, y: r.cell.y + dy, rot: 0 });
      const at = near.find((c) => this.canPlace("dock", c.x, c.y, c.rot) === null);
      if (!at) continue;
      const t = CATALOG.dock as (typeof CATALOG)[string];
      let id = `dock-${++this.objCounter}`;
      while (this.obj(id)) id = `dock-${++this.objCounter}`;
      this.layout.objects.push({
        id,
        type: "dock",
        x: at.x,
        y: at.y,
        rot: at.rot,
        state: structuredClone(t.initial),
      });
      r.dockId = id;
      changed = true;
    }
    if (changed) this.rebuild("One dock per robot");
  }

  removeRobot(id: string): void {
    const r = this.robot(id);
    if (!r) return;
    this.clearQueue(r, true);
    this.res.release(id);
    this.robots = this.robots.filter((q) => q !== r);
    this.revision++;
  }

  // ---------------------------------------------------------------- build mode

  canPlace(type: string, x: number, y: number, rot: Rot, ignoreId?: string): string | null {
    const t = CATALOG[type];
    if (!t) return "Unknown object";
    const fp = footprintCells({ type, x, y, rot });
    if (fp.some((c) => !this.grid.inBounds(c))) return "Outside the home";
    const mine = new Set(fp.map((c) => this.grid.idx(c)));
    for (const o of this.layout.objects) {
      if (o.id === ignoreId) continue;
      if (footprintCells(o).some((c) => mine.has(this.grid.idx(c))))
        return `Overlaps the ${CATALOG[o.type]?.label.toLowerCase() ?? o.type}`;
    }
    for (const c of fp)
      for (const n of [
        { x: c.x + 1, y: c.y },
        { x: c.x, y: c.y + 1 },
      ])
        if (mine.has(this.grid.idx(n)) && this.grid.inBounds(n) && this.grid.hasWall(c, n))
          return "Crosses a wall";
    if (!t.walkable)
      for (const r of this.robots) {
        const cells = [r.cell, ...(r.path ?? [])];
        if (cells.some((c) => mine.has(this.grid.idx(c)))) return "A robot is in the way";
      }
    return null;
  }

  placeObject(type: string, x: number, y: number, rot: Rot): WorldObject | string {
    const why = this.canPlace(type, x, y, rot);
    if (why) return why;
    const t = CATALOG[type] as (typeof CATALOG)[string];
    let id = `${type}-${++this.objCounter}`;
    while (this.obj(id)) id = `${type}-${++this.objCounter}`;
    const o: WorldObject = { id, type, x, y, rot, state: structuredClone(t.initial) };
    this.layout.objects.push(o);
    this.rebuild(`Placed ${t.label}`);
    return o;
  }

  moveObject(id: string, x: number, y: number, rot: Rot): string | null {
    const o = this.obj(id);
    if (!o) return "No such object";
    const why = this.canPlace(o.type, x, y, rot, id);
    if (why) return why;
    o.x = x;
    o.y = y;
    o.rot = rot;
    this.rebuild(`Moved ${CATALOG[o.type]?.label ?? o.type}`);
    return null;
  }

  removeObject(id: string): void {
    const o = this.obj(id);
    if (!o) return;
    this.layout.objects = this.layout.objects.filter((q) => q !== o);
    this.rebuild(`Removed ${CATALOG[o.type]?.label ?? o.type}`);
  }

  /** Build or remove the wall on one inner cell edge. Returns why not, or null. */
  toggleWall(e: WallEdge): string | null {
    const { width: W, height: H } = this.layout;
    const inside =
      e.o === "h"
        ? e.x >= 0 && e.x < W && e.y >= 0 && e.y < H - 1
        : e.x >= 0 && e.x < W - 1 && e.y >= 0 && e.y < H;
    if (!inside) return "The outer walls stay";
    const key = (w: WallEdge) => `${w.o}${w.x},${w.y}`;
    const has = this.layout.walls.some((w) => key(w) === key(e));
    if (!has) {
      const a = { x: e.x, y: e.y };
      const b = e.o === "h" ? { x: e.x, y: e.y + 1 } : { x: e.x + 1, y: e.y };
      for (const o of this.layout.objects) {
        const fp = footprintCells(o);
        if (fp.some((c) => same(c, a)) && fp.some((c) => same(c, b)))
          return `A wall can't go through the ${CATALOG[o.type]?.label.toLowerCase() ?? o.type}`;
      }
    }
    // a new array, so views that cache the walls redraw
    this.layout.walls = has
      ? this.layout.walls.filter((w) => key(w) !== key(e))
      : [...this.layout.walls, { o: e.o, x: e.x, y: e.y }];
    this.rebuild(has ? "Removed a wall" : "Built a wall");
    return null;
  }

  /** Furniture and rooms robots can no longer get to from the first dock (or any floor). */
  unreachable(): string[] {
    const dock = this.objectsOfType("dock")[0];
    let start = dock ? this.grid.accessCells(dock)[0] : undefined;
    for (let y = 0; !start && y < this.grid.height; y++)
      for (let x = 0; !start && x < this.grid.width; x++)
        if (this.grid.walkable({ x, y })) start = { x, y };
    if (!start) return [];
    const d = distanceField(this.grid, start);
    const ok = (c: Cell) => (d[this.grid.idx(c)] ?? -1) >= 0;
    const out: string[] = [];
    for (const o of this.layout.objects)
      if (!this.grid.accessCells(o).some(ok)) out.push(CATALOG[o.type]?.label ?? o.type);
    for (const r of this.grid.rooms) if (!this.grid.roomCells(r.id).some(ok)) out.push(r.name);
    return [...new Set(out)];
  }

  private rebuild(msg: string): void {
    this.grid = new Grid(this.layout);
    this.revision++;
    // force every moving robot to replan against the new floor plan
    for (const r of this.robots) if (r.path) this.stopMotion(r);
    // residents step off furniture that was placed where they stood
    for (const p of this.residents)
      if (!p.away && !this.grid.walkable(p.cell)) {
        releaseResident(this, p);
        p.path = null;
        placeResident(this, p);
      }
    this.log({ kind: "build", msg });
  }

  /** The design only: floor plan and furniture with fresh (initial) object state, so a saved,
   * shared or benchmarked home always starts a clean day. */
  exportLayout(): Layout {
    return freshLayout(this.layout);
  }
}

/** Interpolated pose for rendering at fractional step `t`. */
export function robotPose(r: RobotState, t: number): { x: number; y: number; heading: number } {
  return pathPose(r, t);
}

/** Where an agent on a timed path (a robot, the resident) is at fractional tick `t`. */
export function pathPose(
  r: { path: TimedCell[] | null; cell: Cell; heading: number },
  t: number,
): { x: number; y: number; heading: number } {
  const p = r.path;
  if (p && p.length > 1) {
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i] as TimedCell;
      const b = p[i + 1] as TimedCell;
      if (t < b.t) {
        if (t <= a.t || same(a, b)) return { x: a.x, y: a.y, heading: r.heading };
        const u = (t - a.t) / (b.t - a.t);
        return {
          x: a.x + (b.x - a.x) * u,
          y: a.y + (b.y - a.y) * u,
          heading: Math.atan2(b.x - a.x, b.y - a.y),
        };
      }
    }
    const last = p[p.length - 1] as TimedCell;
    return { x: last.x, y: last.y, heading: r.heading };
  }
  return { x: r.cell.x, y: r.cell.y, heading: r.heading };
}
