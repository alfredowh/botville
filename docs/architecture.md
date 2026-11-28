# Architecture

```
 browser
 ┌───────────────────────────────────────────────────────────────────────┐
 │ src/app   UI (React)  ── click menus, roster, build mode, planner      │
 │           scene (three.js / r3f)  ── renders state, never mutates it  │
 │           store  ── game loop: fixed-step sim, interpolated rendering │
 │           benchWorker  ── full-day simulations off the main thread   │
 ├───────────────────────────────────────────────────────────────────────┤
 │ src/core  headless, deterministic simulation (no DOM, unit-tested)    │
 │   Layout ─► Grid (walls, walkability, access cells, memoized BFS)     │
 │   Catalog (object types)   RobotSpecs (embodiments)                   │
 │   Skills  (affordances: pre, effect, duration, assumed success)       │
 │   Tasks   (multi-step jobs, re-evaluated after every step)            │
 │   Needs   (household dynamics ─► job candidates, comfort metric)      │
 │   Allocator (greedy utility / travel-time matching, claims)           │
 │   Reservations + space-time A* (collision-free multi-robot motion)    │
 │   Simulation (tick = 0.25 s, seeded RNG, event log, metrics)          │
 │   Benchmark (full-day runs per fleet, summaries)                      │
 └───────────────────────────────────────────────────────────────────────┘
```

## Layers

**Layout and grid.** A `Layout` is the serializable design: size, rooms, wall edges, objects with state. `Grid` derives walkability, wall-respecting adjacency, rooms and the cells a robot must stand on to use each object (front / around / on top). The grid is immutable; a build edit creates a new one, so BFS distance fields and access cells are memoized safely.

**Skills (affordances).** Each object type offers primitive skills, which become its click menu. A skill declares:

- static requirements, checked once per embodiment: arms, two arms, reach height, payload of the item it picks up;
- a runtime precondition with a human-readable reason ("Fridge is closed", "Hands full");
- an effect on world and robot state;
- a nominal duration (scaled by embodiment dexterity) and, for manipulation, an **assumed** per-attempt success rate. A failed attempt costs time and is retried up to 3 times.

This is the seam for future backends: a physics rollout or a real robot can implement the same contract.

**Tasks (jobs).** A task is a method that returns the next step from the current world state: `goto`, `skill(object)` or `work(at cells)`. Because it is re-evaluated after every step, it reacts to changes by other robots or the user (dishwasher started meanwhile, so put the dishes back). Every task has a claim key so two robots never do the same job.

**Needs and comfort.** Needs grow over a 07:00–23:00 day (dirt per room, plant water, laundry, toilet, trash), meals put dishes on the table, groceries restock the fridge, and residents ask for drinks with an 8-minute deadline (Poisson arrivals). Needs generate job candidates with an urgency. Comfort = 100 × (1 − weighted mess index).

**Allocation.** Once per simulated second, idle autonomous robots are matched to open, unclaimed, statically feasible jobs by greedy maximization of `priority × urgency / (1 + travel_time / 120 s)`. Robots holding items get a stow job first. Idle robots return to their dock. Failed jobs cool down for 60 s.

**Motion.** Prioritized cooperative A* in space-time (Silver 2005). Each robot reserves the cells it occupies over time, both cells during a move, and parks at its goal indefinitely. Planners route around reservations, so robots never share a cell or swap. Goals parked on by others are pruned before searching. When blocked, a robot asks idle robots on its path to step aside; after 2 minutes blocked the job fails.

**Interruption.** A user command either replaces the queue (the robot stops at the next cell boundary, cancels the current job and releases its claims) or is appended. Items in hand stay in hand and are stowed later.

**Determinism.** Fixed tick (0.25 s), seeded RNG, no wall-clock in the core, so a full day with the same seed and layout reproduces exactly (a unit test checks this).

## Performance

One simulated day with three robots runs in about 0.5 s in Node. The fleet planner runs 9 fleets × 3 days in a Web Worker.

## Extension points

| Extension       | Where                                                                |
| --------------- | -------------------------------------------------------------------- |
| New object type | `CATALOG` + optional `REACH_HEIGHT` + mesh in `scene/ObjectMesh.tsx` |
| New skill       | `SKILL_LIST` in `core/skills.ts`                                     |
| New job         | `DEFS` in `core/tasks.ts` + candidate generation in `core/needs.ts`  |
| New embodiment  | `ROBOT_SPECS` + mesh in `scene/RobotMesh.tsx`                        |
| New scenario    | a `Layout` (JSON); build mode exports one                            |
