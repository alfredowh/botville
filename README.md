# Botville

**A life sim in the browser: two people live in a home, and a Unitree G1 humanoid keeps it running for them. Its skills are measured in MuJoCo physics, so it can only do what a real robot could.**

![The starter apartment: Miko cooks, Mika asks for a drink from the sofa, the robot Simi by the TV](docs/images/readme/home.jpg)

**[▶ Play in your browser](https://alfredowh.github.io/botville/)** · [Gameplay](docs/gameplay.md) · [Architecture](docs/architecture.md) · [Benchmark](docs/benchmark.md) · [Releases](https://github.com/alfredowh/botville/releases)

## How it plays

1. **People live their day.** Miko and Mika cook, eat, watch TV, bathe, go to work and sleep. Their needs run down, and an orb above each head shows their mood.
2. **They leave work behind.** Dishes on the table, a knife on the counter, a drink asked for from the sofa, a full bin. The robot, Simi, picks up these jobs on its own.
3. **It says why it can't.** A shelf too high or a bag too heavy is a measured limit. Change the furniture and see which chores it gains.
4. **Take over.** Watch a chore through its eyes in live physics, take its hand, or drive it yourself.

## Features

|                                                                                                                                                                                                                                                                                                    |                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Mika's mood, its reasons and her needs](docs/images/readme/mood.jpg)<br>**Residents with needs and moods.** Six needs each; mood rises with a tidy home and prompt drinks. Rename them, change jobs, let one move out.                                                                           | ![The fridge's action ring: Take a drink is out of reach](docs/images/readme/why-not.jpg)<br>**Why it can't.** Click furniture for the robot's actions; a greyed one gives the measured reason. Robot-friendly variants (lower shelves, lighter bags) change what it can do. |
| ![Simi's details with its measured skills](docs/images/readme/robot.jpg)<br>**A measured robot.** Eleven skills are code-as-policy programs run 20 times per situation in MuJoCo; each shows its program and result. It works on its own, charges at its dock, asks for help after three failures. | ![Eyes camera: the program closes the hand on a bowl](docs/images/readme/eyes.jpg)<br>**Live physics, through its eyes.** A chore you watch runs in MuJoCo WebAssembly in your browser, the program's current line highlighted.                                              |
| ![Taking over the hand with touch](docs/images/readme/takeover.jpg)<br>**Take over the hand.** Press T: keyboard, gamepad, touch or your own hand on the webcam (MediaPipe, local). The program carries on when you give it back; a monitor scores your attempt.                                   | ![Driving in Hands mode with touch joysticks](docs/images/readme/drive.jpg)<br>**Drive it yourself.** Walk it around the home, or (Hands mode) steer and turn one hand in 3D with inverse kinematics; each hand grips on its own.                                            |
| ![Build mode with the furniture catalogue](docs/images/readme/build.jpg)<br>**Build and share.** Place furniture, draw walls, add G1s; three preset homes; share a home as a link (nothing uploaded).                                                                                              | ![Average comfort in three homes, as furnished vs robot-friendly](docs/images/homes.svg)<br>**Fleet benchmark.** Simulate whole days for each home and fleet; several G1s plan collision-free paths in space and time.                                                       |

Also: picture bubbles for what people want, a red outline on what needs doing, furniture that moves when used, the speed jumping to Fastest while everyone is out, four cameras, original generated music, haptics on phones. Details and all controls: **[Gameplay](docs/gameplay.md)**.

## Headline result

In the starter apartment furnished for people, a G1 lifts home comfort from **60.2 to 72.7** but serves **no drinks**: the 1.2 m drinks shelf is out of its measured reach. With robot-friendly furniture the same G1 keeps the home at **95.7** and brings **99%** of drinks on time; the household's mood rises from **45.6 to 55.0** (two G1s: 60.4). Simulation, with assumed needs and mood rates ([benchmark](docs/benchmark.md), v0.10.5).

## How it's built

```mermaid
flowchart LR
  M["measure/g1 (Python, MuJoCo)<br/>skill programs × 20 rollouts"] --> J["skills.json<br/>outcomes, clips, programs"]
  J --> C["src/core (TypeScript)<br/>deterministic simulation"]
  C --> A["src/app (React, three.js)<br/>the game"]
  J --> L["live physics<br/>MuJoCo WebAssembly + program interpreter"]
  L --> A
```

- **Measured skills.** Each G1 skill is a short program on a small robot API (look, move, open and close the hand), run 20 times per situation in MuJoCo with whole-body IK ([`measure/g1`](measure/g1/README.md)). The game looks up the situation in your home and replays a recorded rollout with the drawn outcome.
- **Simulation core.** Pure TypeScript, fixed tick, seeded RNG: grid, jobs re-planned after every step, needs and mood, a job allocator, cooperative space-time A* for robots and people. A full simulated day runs in under a second.
- **Live physics.** MuJoCo's WebAssembly build in a Web Worker runs the measured situation; the same Python programs run through a small interpreter; teleop via keyboard, gamepad, touch or MediaPipe hand tracking.
- **Rendering.** React and three.js; the Unitree G1 model with recorded joint trajectories; Drive's hand control is CCD inverse kinematics on the model.

More: [architecture](docs/architecture.md) · [concept](docs/concept.md) · [assumptions](docs/assumptions.md) · [roadmap](docs/roadmap.md) · [ideas](ideas/)

## Quick start

```bash
npm ci
npm run dev        # open the printed URL
npm test           # simulation tests
npm run bench      # re-run the benchmark (writes docs/results/)
```

## References

Works this project builds on directly:

1. E. Todorov, T. Erez, Y. Tassa. [MuJoCo: A physics engine for model-based control](https://doi.org/10.1109/IROS.2012.6386109). IROS 2012. The physics for every measured skill, in Python and, through its WebAssembly build, live in the browser.
2. J. Liang, W. Huang, F. Xia, P. Xu, K. Hausman, B. Ichter, P. Florence, A. Zeng. [Code as Policies: Language Model Programs for Embodied Control](https://arxiv.org/abs/2209.07753). ICRA 2023. The skills are written in this style: short programs on a perception and control API.
3. K. Zakka. [Mink: Python inverse kinematics based on MuJoCo](https://github.com/kevinzakka/mink). Software, 2025. Whole-body IK for the G1 in the measurements.
4. D. Silver. Cooperative Pathfinding. AIIDE 2005. Space-time A* with reservations, so robots and people never collide.
5. F. Zhang, V. Bazarevsky, A. Vakunov, A. Tkachenka, G. Sung, C.-L. Chang, M. Grundmann. [MediaPipe Hands: On-device Real-time Hand Tracking](https://arxiv.org/abs/2006.10214). CVPR Workshops 2020. Webcam hand tracking for taking over the robot's hand.
6. Unitree Robotics. [unitree_rl_gym](https://github.com/unitreerobotics/unitree_rl_gym) (BSD-3). The G1 model.
7. U.S. Bureau of Labor Statistics. [American Time Use Survey 2024](https://www.bls.gov/news.release/atus.t01.htm). Calibration of how long chores take a person.

## Limitations

Simulation only. A grid home (one cell about 0.6 m); the residents are timed animations with assumed needs and mood rates. Eleven G1 skills are measured (legs kinematic, a weld grasp assist, rigid items); every other skill is assumed. Live physics and teleop hold the robot's body still, so some situations play the recorded rollout; no success rates from human operators yet. Drive's arm poses are kinematic, not physics. Details: [assumptions](docs/assumptions.md). The G1 model is BSD-3 from Unitree's `unitree_rl_gym`; Botville is not affiliated with Unitree.
