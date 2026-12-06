# Botville

**Design a home, put a measured Unitree G1 into it, and supervise it at the level of jobs, in your browser.**

![Teleop in live physics: drive the G1's hand to the bowl rim, close the pinch, lift; the success monitor calls it done and shows your rate next to the measured program's](docs/images/g1-teleop-demo.gif)

**Take over the G1, in the house.** When a G1 starts a measured chore at 1x (clearing the table, the fridge, the dishwasher rack, handing a drink over, the knife), that attempt runs in live MuJoCo physics in your browser: its code-as-policy program drives the hand, line by line; the Eyes button looks through its head camera. Press T to take over its hand with the keyboard, a gamepad, touch, or your own hand in front of the webcam (hand tracking runs locally; frames never leave the browser), and T again to give it back: the program carries on from where the hand is. The result goes back into the house. Since v0.8 (v0.7 had teleop as a separate mode). Since v0.10.2: Drive, to walk a G1 around the home yourself and move its arms (keys, gamepad, touch joysticks).

Select the G1 in the bottom bar, click a piece of furniture, and a ring of actions shows what it can do and **why it can't**: with the fridge furnished for people, _"Drinks shelf at 1.2 m: out of reach for the palm-down pinch (measured 0/20)"_. Eleven of its household skills are programs run in MuJoCo physics; Botville looks up the outcome for the situation in your home and replays the recorded motion. Homes start with robot-friendly furniture, so the G1 can do every chore; switch a cabinet, fridge or bin back to how it is furnished for people and see which chores it loses. The G1 picks jobs itself, plans collision-free paths, and you can interrupt it at any time. Build mode lets you redesign the home, walls included, and share it as a link.

**[▶ Play it in your browser](https://alfredowh.github.io/botville/)** · [teleop demo (mp4)](docs/images/g1-teleop-demo.mp4) · [robot-friendly demo (mp4)](docs/images/g1-v06-demo.mp4) · [G1 skills in MuJoCo (mp4)](docs/images/g1-skills.mp4) · [releases](https://github.com/alfredowh/botville/releases) · [roadmap](docs/roadmap.md)

## Headline result

**v0.10: the furniture decides, and Miko and Mika feel it.** In the starter apartment as furnished for people, a G1 lifts home comfort from **60.2 to 72.7** but serves **no drinks** and leaves clean dishes and the trash: the cabinet (1.6 m), the drinks shelf (1.2 m) and a full 6 kg bag are out of its measured reach (1.1 m) and payload (3 kg). With robot-friendly furniture (drinks on the 0.75 m shelf, where the G1 takes a can 18 times in 20) the same G1 keeps the home at **95.7** and brings **99%** of drink requests on time. In the two-person household as played in the app, one G1 lifts the household's mood from **45.6 to 55.0** (robot-friendly, plants on a stand where it waters 20 times in 20; two G1s 60.4), and it picks up the knife and the cutting board after cooking, both **20/20** in physics at the 0.9 m counter. Residents' needs and mood are assumed rates ([v0.10.2 benchmark](docs/results/benchmark-v0.10.2.md)).

![The G1 in three homes: average comfort, as furnished vs robot-friendly](docs/images/homes.svg)

10 simulated days per setup (5 per home and for the mood), logged in [`docs/results/benchmark-v0.10.2.md`](docs/results/benchmark-v0.10.2.md) at commit `d9e7b86`. Changed since v0.10.1: robot-friendly plants are on a stand (pot rim at 0.5 m); comfort is unchanged, the mood with one robot-friendly G1 rises in the starter apartment (53.9 to 55.0) and the family house (52.5 to 54.6), and in the studio stays within its spread (48.7 to 47.0 ± 5.4; two G1s 44.5 to 48.3). Since v0.9 the mood benchmark now has two residents (the household's mood is their mean) whose activities at home take twice as long, so its numbers are not comparable with v0.9's. The measured skills and their programs come from [`measure/g1`](measure/g1/README.md), with the simplifications listed there; the G1's speed, battery, work time and every unmeasured skill are assumptions ([assumptions](docs/assumptions.md)).

![Seven G1 skills in MuJoCo, and the limits: a 1.2 m fridge shelf, a full bag in a 0.7 m bin](docs/images/g1-skills-sheet.png)

Earlier versions compared mixed fleets with assumed robots and prices; their results stay in [`docs/results/`](docs/results/) and the [changelog](CHANGELOG.md).

## How it works

![The fridge menu explains why the G1 can't take a drink](docs/images/hero.png)

- **Objects advertise affordances.** The click menu _is_ the robot skill API: preconditions, effects, duration and a success rate, measured or assumed.
- **Measured skills as programs.** Each G1 skill is a short program on a small robot API (look, move, open and close the hand), run 20 times per situation in physics; the robot's info shows the program and its result in your home.
- **Robot-friendly furniture.** Lower shelves, drinks on the middle shelf, a small bin with lighter bags, switched in each piece's ⓘ popup.
- **Jobs, not joints.** Multi-step jobs ("bring a drink to the sofa": open fridge, take drink, close fridge, serve) re-plan after every step; after three failed measured attempts the G1 asks you for help.
- **Residents with needs and a mood.** Miko and Mika (rename them, change their occupations, let one move out) cook, eat, ask for drinks, watch TV, read, bathe, go to work and shopping, and sleep; their needs run down over a 30-minute day, and each one's mood, shown as an orb above their head, rises with a tidy home and prompt drinks and falls with mess and waiting. The household's mood is the main score. What they leave behind (dishes, a knife and board, a pot, a towel, groceries) is the G1's queue.
- **Autonomy and batteries.** Household needs create jobs; the G1 works at a calibrated multiple of a person's time, charges at its dock, and urgent requests may interrupt other jobs.
- **Feel and sound.** Phones vibrate as the hand nears the grip, presses on furniture or catches the item; four original background tracks are generated from code ([`scripts/music.ts`](scripts/music.ts)); short synthesised sound effects mark the moments (a job done, a drink request, a low battery); each can be switched off in Settings, and the speaker button (or M) mutes all sound.
- **Live physics in the house.** MuJoCo's WebAssembly build in a Web Worker runs the measured situation the G1 is in, with the measured grasp rule and end-state judge; the skill programs run in the browser through a small interpreter; take over and give back with keyboard, gamepad, touch or webcam hand tracking (MediaPipe, self-hosted). Where live physics cannot reproduce the measurement (it holds the body still), the measured rollout plays ([parity](docs/results/live-parity.md)).
- **Cameras.** Home, Follow and the G1's Eyes (C cycles).
- **Several G1s.** Cooperative space-time A*: robots reserve cells over time, never collide, idle robots step aside.
- **Deterministic core.** Pure TypeScript, fixed tick, seeded RNG; a full simulated day runs in well under a second.

Details: [concept](docs/concept.md) · [architecture](docs/architecture.md) · [assumptions](docs/assumptions.md) · [releases](docs/releases.md) · [roadmap](docs/roadmap.md) · [ideas](ideas/)

## Quick start

```bash
npm ci
npm run dev        # open the printed URL
npm test           # core simulation tests
npm run bench      # re-run the G1 benchmark
```

## Limitations

Grid world (one cell ~ 0.6 m), three preset homes plus your own, one resident whose actions are timed animations (not physics), with assumed needs and mood rates. Live physics covers ten measured skills, with the robot's body held still (no whole-body IK, no motor torque limits), so some situations play the measured rollout instead; hand tracking uses a 2D webcam (depth from apparent hand size), and no success rates from human operators are reported yet. Eleven G1 skills are measured (legs kinematic, weld grasp, right hand and for filling the watering can both, rigid items, water as quantities); every other skill is assumed. Floors and laundry are not modelled. The G1 model is BSD-3 from Unitree's `unitree_rl_gym`; Botville is not affiliated with Unitree.
