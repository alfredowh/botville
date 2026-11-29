# Botville

**Design a home, deploy a robot fleet into it, and supervise it at the level of jobs, in your browser.**

![A busy morning in Botville: robots clear the breakfast table, serve a drink, water plants and vacuum](docs/images/demo.gif)

Click the fridge and the robot shows what it can do and **why it can't**: _"Can't reach Wardrobe at 1.8 m (max 1.3 m)"_. Robots pick household jobs themselves, plan collision-free paths around each other, and you can interrupt them at any time. Build mode lets you redesign the home; the fleet planner tells you which robots it actually needs.

**[▶ Play it in your browser](https://alfredowh.github.io/botville/)** · [demo video (mp4)](docs/images/demo.mp4) · [v0.1.0 release](https://github.com/alfredowh/botville/releases/tag/v0.1.0)

## Headline result

Under the assumed household workload, **a humanoid plus a cheap floor sweeper keeps the starter apartment as comfortable as a three-robot fleet (93.6 vs 93.6 average comfort), and a second humanoid adds nothing**. Every fleet is busy less than 3% of the day: what limits a fleet is which jobs it can do (reach, payload, two arms, vacuuming), not how many robots it has.

![Average home comfort per fleet](docs/images/fleet-benchmark.svg)

10 simulated days per fleet, logged in [`docs/results/benchmark-v0.1.0.md`](docs/results/benchmark-v0.1.0.md). Robot specs and skill success rates are illustrative assumptions, not vendor data.

## How it works

![Rover menu on the wardrobe explaining the reach limit](docs/images/hero.png)

- **Objects advertise affordances.** The click menu _is_ the robot skill API: preconditions, effects, duration and an assumed success rate per embodiment.
- **Jobs, not joints.** Multi-step jobs ("bring a drink to the sofa": open fridge, take drink, close fridge, serve) re-plan after every step.
- **Autonomy.** Household needs (meals, dust, thirsty plants, laundry, trash, drink requests) create jobs; an allocator assigns them across the fleet.
- **Multi-robot motion.** Cooperative space-time A*: robots reserve cells over time, never collide, idle robots step aside.
- **Deterministic core.** Pure TypeScript, fixed tick, seeded RNG; a full simulated day runs in about 0.5 s.

Details: [concept](docs/concept.md) · [architecture](docs/architecture.md) · [releases](docs/releases.md) · [roadmap](docs/roadmap.md) · [ideas](ideas/)

## Quick start

```bash
npm ci
npm run dev        # open the printed URL
npm test           # core simulation tests
npm run bench      # re-run the fleet benchmark
```

## Limitations

Grid world (one cell ~ 0.6 m), one home, symbolic skills with assumed numbers, hand-set household dynamics, no robot batteries, no job preemption yet. Next steps live in [`ideas/`](ideas/).
