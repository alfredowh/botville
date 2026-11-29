# Botville

**Design a home, deploy a robot fleet into it, and supervise it at the level of jobs, in your browser.**

![After breakfast in Botville: a drink request interrupts the humanoid clearing the table, the sweeper vacuums, battery bars on every robot](docs/images/demo.gif)

Pick a robot in the bottom bar, click the fridge, and a ring of actions shows what it can do and **why it can't**: _"Can't reach Wardrobe at 1.8 m (max 1.3 m)"_. Robots pick household jobs themselves, plan collision-free paths around each other, and you can interrupt them at any time. Build mode lets you redesign the home, walls included, and share it as a link; the fleet planner tells you which robots it actually needs.

**[▶ Play it in your browser](https://alfredowh.github.io/botville/)** · [demo video (mp4)](docs/images/demo.mp4) · [releases](https://github.com/alfredowh/botville/releases) · [roadmap](docs/roadmap.md)

## Headline results

**v0.4: your home, shareable.** Draw walls, load a studio or a family house, and share a home as a link (the floor plan travels in the URL; nothing is uploaded). The fleet answer holds across homes: **Humanoid + Sweeper is the cheapest fleet that meets the targets in all three** (91.4 to 92.0 comfort), and the measured G1 stays near 78 everywhere.

![Load the family house, build a wall, copy the share link, open it](docs/images/homes-demo.gif)

**v0.3: a real robot, measured.** A Unitree G1 model picks bowls and shelves them in MuJoCo physics (20 rollouts per situation), and Botville plays those rollouts in your home. Measured, **a G1 plus a sweeper keeps the starter apartment at 77.8 comfort, against 91.8 with an assumed full-size humanoid**: the G1 reaches shelves only up to 1.3 m (measured; the cabinet is at 1.6 m) and is assumed to carry 3 kg, so dishes, trash and laundry stay put. Where it can reach, it picks a bowl 12 to 18 times out of 20, and asks you for help after three misses.

![The measured G1 clears the table, misses the rim three times, asks for help and tries again](docs/images/g1-demo.gif)

**v0.2: fleet operations.** With chore times calibrated to US time-use data, robots that need **4× a person's time** and batteries, a humanoid plus a floor sweeper ($61k) is the cheapest fleet that keeps the home tidy (91.8) and serves 96% of drink requests on time, thanks to letting urgent requests interrupt other jobs (77% without). At 6× slower, a $25k rover becomes necessary.

![Home comfort vs fleet cost](docs/images/fleet-benchmark.svg)

10 simulated days per fleet (5 per home in the comparison across homes), logged in [`docs/results/benchmark-v0.4.0.md`](docs/results/benchmark-v0.4.0.md). Archetype specs, batteries and prices are assumptions ([assumptions](docs/assumptions.md)); the G1's two measured skills come from [`measure/g1`](measure/g1/README.md), with the simplifications listed there.

## How it works

![Rover menu on the wardrobe explaining the reach limit](docs/images/hero.png)

- **Objects advertise affordances.** The click menu _is_ the robot skill API: preconditions, effects, duration and a success rate per embodiment, assumed or measured.
- **Measured skills.** For the G1, picking and shelving outcomes come from physics rollouts looked up by where the dish is; the recorded motion plays in the scene.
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

Grid world (one cell ~ 0.6 m), three preset homes plus your own, residents who don't move yet. Only two G1 skills are measured (legs kinematic, weld grasp, right hand); every other skill is a dice roll against an assumed rate. Next: residents who move around and robots that work around them (v0.5, see the [roadmap](docs/roadmap.md)). The G1 model is BSD-3 from Unitree's `unitree_rl_gym`; Botville is not affiliated with Unitree.
