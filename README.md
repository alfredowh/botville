# Botville

**Design a home, deploy a robot fleet into it, and supervise it at the level of jobs, in your browser.**

![After breakfast in Botville: a drink request interrupts the humanoid clearing the table, the sweeper vacuums, battery bars on every robot](docs/images/demo.gif)

Pick a robot in the bottom bar, click the fridge, and a ring of actions shows what it can do and **why it can't**: _"Can't reach Wardrobe at 1.8 m (max 1.3 m)"_. Robots pick household jobs themselves, plan collision-free paths around each other, and you can interrupt them at any time. Build mode lets you redesign the home; the fleet planner tells you which robots it actually needs.

**[▶ Play it in your browser](https://alfredowh.github.io/botville/)** · [demo video (mp4)](docs/images/demo.mp4) · [releases](https://github.com/alfredowh/botville/releases) · [roadmap](docs/roadmap.md)

## Headline result

With chore times calibrated to US time-use data, robots that need **4× a person's time** and batteries, **a humanoid plus a floor sweeper ($61k) is the cheapest fleet that keeps the starter apartment tidy (comfort 91.8) and serves 96% of drink requests on time**, but only because urgent requests may interrupt other jobs: without that, on-time drinks drop to 77%. If robots are **6× slower** than a person, that fleet falls to 84.8 and adding a $25k one-arm rover becomes necessary (92.1).

![Home comfort vs fleet cost](docs/images/fleet-benchmark.svg)

![Average comfort by robot slowness](docs/images/speed-sensitivity.svg)

10 simulated days per fleet (5 for the speed sweep), logged in [`docs/results/benchmark-v0.2.0.md`](docs/results/benchmark-v0.2.0.md). Robot speeds, batteries, prices and success rates are illustrative assumptions, not vendor data ([assumptions](docs/assumptions.md)).

## How it works

![Rover menu on the wardrobe explaining the reach limit](docs/images/hero.png)

- **Objects advertise affordances.** The click menu _is_ the robot skill API: preconditions, effects, duration and an assumed success rate per embodiment.
- **Jobs, not joints.** Multi-step jobs ("bring a drink to the sofa": open fridge, take drink, close fridge, serve) re-plan after every step.
- **Autonomy.** Household needs (meals, dust, thirsty plants, laundry, trash, drink requests) create jobs; an allocator assigns them across the fleet.
- **Fleet operations.** Robots work at a calibrated multiple of a person's time, drain batteries and charge at their docks; urgent requests may interrupt lower-priority jobs. The planner recommends the cheapest fleet that meets comfort and on-time targets.
- **Multi-robot motion.** Cooperative space-time A*: robots reserve cells over time, never collide, idle robots step aside.
- **Deterministic core.** Pure TypeScript, fixed tick, seeded RNG; a full simulated day runs in about 0.6 s.

Details: [concept](docs/concept.md) · [architecture](docs/architecture.md) · [assumptions](docs/assumptions.md) · [releases](docs/releases.md) · [roadmap](docs/roadmap.md) · [ideas](ideas/)

## Quick start

```bash
npm ci
npm run dev        # open the printed URL
npm test           # core simulation tests
npm run bench      # re-run the fleet benchmark
```

## Limitations

Grid world (one cell ~ 0.6 m), one home, residents who don't move yet, and symbolic skills: a failure is a dice roll against an assumed rate, not a physical cause. Next: a Unitree G1 measured in physics doing Botville's own chores (v0.3, see the [roadmap](docs/roadmap.md)).
