# Concept

## One line

Design a home, put a measured Unitree G1 into it, and supervise it at the level of jobs, in your browser.

## The problem

Robot simulators are built for robot engineers: heavy installs, GPU, Linux, physics first. The questions that people deploying robots actually ask come first in time and are higher level:

- _Will this robot work in my home or factory?_ Can it reach the cabinet, carry the trash bag, fit through the door?
- _What would have to change in my home?_ Which shelf, bin or fridge layout lets the robot take over a chore?
- _How do I supervise it?_ Assign jobs, interrupt, re-prioritize, without teleoperating joints.

## The idea

A life-sim-style world where a humanoid robot is the residents' helper. Since v0.6 that robot is the Unitree G1 only, with eleven household skills measured in physics; earlier versions compared mixed fleets of assumed robots.

| Life-sim mechanic                    | Botville                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Click an object, pick an interaction | Click furniture, pick a job; greyed-out options explain _why_ this robot can't (reach, payload, arms) |
| Interaction                          | Skill with preconditions, effects, duration and a measured or assumed success rate                    |
| Needs (hunger, hygiene)              | Household needs: dishes, plants, trash, bathroom, resident requests                                   |
| Autonomous mode                      | Allocator matches jobs to G1s; a G1 picks work when idle                                              |
| Agents walking around each other     | Cooperative space-time A*: robots reserve cells over time, never collide, idle robots step aside      |
| Build mode                           | Place, move, rotate, delete furniture; walls; add and remove G1s; import, export, share the home      |

On top: **robot-friendly furniture** (lower shelves, drinks on the middle shelf, a small bin) shows which changes to a home let the G1 take over a chore.

## Design principle: assume the low level, make the assumptions visible

The simulation does not model motor control. Eleven G1 skills are programs measured in MuJoCo physics; the rest are assumed to work with an assumed duration and success rate, and the UI shows which is which. Every skill sits behind an interface so a physics-backed or real-robot implementation can replace an assumption one skill at a time (see [architecture](architecture.md)).

## Uses

1. **Pre-deployment planning:** test the G1 in your floor plan before buying; find reach and payload gaps and the furniture changes that close them.
2. **Supervision interface:** the same job-level UI could drive real robots later (sim and real share the skill API).
3. **Planner sandbox:** compare task-allocation and multi-agent planning strategies on user-built worlds.
4. **Data and education:** long-horizon household task plans; robotics concepts anyone can play with.

## Roadmap

The version plan is in [roadmap](roadmap.md); the ideas behind it are in [`ideas/`](../ideas/).

## Limitations (v0.6)

- The G1's measured skills come from simplified rollouts (legs kinematic, weld grasp, right hand, rigid items, [`measure/g1`](../measure/g1/README.md)); its speed, battery, work time and every other skill are assumptions ([assumptions](assumptions.md)).
- Chore times are calibrated to time-use averages; frequencies (meals, requests) are hand-set. Floors and laundry are not modelled.
- Three preset homes plus your own, one floor, grid world (one cell ~ 0.6 m), 4-connected motion; residents do not move yet.
