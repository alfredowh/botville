# Botville

**Design a home, deploy a robot fleet into it, and supervise it at the level of jobs, in your browser.**

![The measured Unitree G1 in Botville: it takes a drink from a robot-friendly fridge, asks for help after three misses, serves it, and loads the dishwasher](docs/images/g1-skills-demo.gif)

Pick a robot in the bottom bar, click the fridge, and a ring of actions shows what it can do and **why it can't**: _"Drinks shelf at 1.2 m: out of reach for the palm-down pinch (measured 0/20)"_. Robots pick household jobs themselves, plan collision-free paths around each other, and you can interrupt them at any time. Build mode lets you redesign the home, walls included, and share it as a link; the fleet planner tells you which robots it actually needs.

**[▶ Play it in your browser](https://alfredowh.github.io/botville/)** · [demo video (mp4)](docs/images/g1-skills-demo.mp4) · [G1 skills in MuJoCo (mp4)](docs/images/g1-skills.mp4) · [releases](https://github.com/alfredowh/botville/releases) · [roadmap](docs/roadmap.md)

## Headline results

**v0.5: the measured G1 replaces the assumed humanoid.** Seven household skills are now short programs (code as policy) with a palm-down pinch, each run 20 times per situation in MuJoCo physics: pick and shelve a bowl, take a can from the fridge and serve it, load and unload the dishwasher, lift the trash bag. Measured, the G1 reaches shelves up to **1.1 m** and lifts **3 kg**. In a home furnished for people that leaves dishes, drinks, trash and laundry without a robot: **no fleet meets the targets any more (best 77.9 comfort)**. Switch the cabinet, fridge, wardrobe and bin to their robot-friendly variants and the G1 + sweeper keeps the home at 92.0, but serves only 71% of drinks on time: from the 1.05 m fridge shelf it gets a can 7 times in 20. The cheapest fleet that meets both targets is then a rover and a sweeper ($26k), whose numbers are still assumed.

![Seven G1 skills in MuJoCo, and the limits: a 1.2 m fridge shelf, a full bag in a 0.7 m bin](docs/images/g1-skills-sheet.png)

**v0.4: your home, shareable.** Draw walls, load a studio or a family house, and share a home as a link (the floor plan travels in the URL; nothing is uploaded). With the assumed humanoid of v0.4, Humanoid + Sweeper was the cheapest fleet meeting the targets in all three homes (91.4 to 92.0 comfort).

![Load the family house, build a wall, copy the share link, open it](docs/images/homes-demo.gif)

**v0.3: a real robot, measured.** A Unitree G1 model picks bowls and shelves them in MuJoCo physics (20 rollouts per situation), and Botville plays those rollouts in your home. Measured, **a G1 plus a sweeper keeps the starter apartment at 77.8 comfort, against 91.8 with an assumed full-size humanoid**: the G1 reaches shelves only up to 1.3 m (measured; the cabinet is at 1.6 m) and is assumed to carry 3 kg, so dishes, trash and laundry stay put. Where it can reach, it picks a bowl 12 to 18 times out of 20, and asks you for help after three misses.

![The measured G1 clears the table, misses the rim three times, asks for help and tries again](docs/images/g1-demo.gif)

**v0.2: fleet operations.** (Numbers with the v0.2 archetype humanoid.) With chore times calibrated to US time-use data, robots that need **4× a person's time** and batteries, a humanoid plus a floor sweeper ($61k) is the cheapest fleet that keeps the home tidy (91.8) and serves 96% of drink requests on time, thanks to letting urgent requests interrupt other jobs (77% without). At 6× slower, a $25k rover becomes necessary.

![Home comfort vs fleet cost](docs/images/fleet-benchmark.svg)

10 simulated days per fleet (5 per home in the comparison across homes), logged in [`docs/results/benchmark-v0.5.0.md`](docs/results/benchmark-v0.5.0.md) (earlier versions next to it). Rover and sweeper specs, batteries and prices are assumptions ([assumptions](docs/assumptions.md)); the G1's seven measured skills and their programs come from [`measure/g1`](measure/g1/README.md), with the simplifications listed there.

## How it works

![Rover menu on the wardrobe explaining the reach limit](docs/images/hero.png)

- **Objects advertise affordances.** The click menu _is_ the robot skill API: preconditions, effects, duration and a success rate per embodiment, assumed or measured.
- **Measured skills as programs.** Each G1 skill is a short program on a small robot API (look, move, open and close the hand), run in physics; Botville looks up the outcome for the situation in your home, plays the recorded motion, and shows the program in the robot's info.
- **Robot-friendly furniture.** Lower shelves, drinks on the middle shelf, a small bin: switch a piece to its variant and see which jobs a robot can take over.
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

Grid world (one cell ~ 0.6 m), three preset homes plus your own, residents who don't move yet. Seven G1 skills are measured (legs kinematic, weld grasp, right hand, rigid items); every other skill, and the rover and sweeper, are assumed. Next: residents who move around and robots that work around them (v0.6, see the [roadmap](docs/roadmap.md)). The G1 model is BSD-3 from Unitree's `unitree_rl_gym`; Botville is not affiliated with Unitree.
