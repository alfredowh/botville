# Assumptions

Botville models what the G1 can do in a home, not how motors move. Every number below is either measured in physics (and says so) or an assumption chosen to be plausible and shown in the UI; changing one changes the results, so the benchmark is re-run whenever one changes ([evaluation rules](releases.md)).

## Household workload

**Principle:** each skill has the time a **person** needs for it; a robot takes that time multiplied by its work factor.

- **Chores modelled (since v0.6):** dishes (clear the table, run the dishwasher, put dishes away), watering plants, taking out the trash, cleaning the toilet, and bringing drinks on request. Floors and laundry were modelled until v0.5 and removed with the Sweeper; cooking was never modelled.
- **Check:** a reference person (walking 1.3 m/s, two hands, reaching everything) doing all the starter apartment's jobs needs about half an hour a day ([benchmark](results/benchmark-v0.6.0.md#workload-calibration)); a unit test keeps it between 20 and 60 minutes. For scale, the American Time Use Survey 2024 reports 0.62 h of housework and 0.13 h of kitchen and food cleanup per person per day for all chores ([BLS ATUS Table 1](https://www.bls.gov/news.release/atus.t01.htm), [A-1 table](https://www.bls.gov/tus/tables/a1-2024.pdf)); the v0.2 calibration matched about 90 minutes for two adults with floors and laundry included.
- **Person times per attempt** (`src/core/skills.ts`): seconds for quick actions (open the fridge 3 s, take a drink 5 s), half a minute for loading or unloading a dishwasher batch, 2 minutes to take a trash bag outside, 5 minutes to clean the toilet.
- **Frequencies** (`src/core/needs.ts`, unchanged since v0.1): three meals with 4 dishes each, groceries at 17:00, drink requests about every 75 minutes between 09:00 and 22:00 with an 8-minute deadline, plants, toilet and trash building up per hour.

## Robots of earlier versions

Until v0.4 Botville had an archetype humanoid, and until v0.5 a Rover (one-arm mobile manipulator) and a Sweeper (robot vacuum), all with assumed numbers and prices, plus a fleet planner that ranked fleets by price. v0.6 keeps only the G1, whose household skills are measured; the old robots' numbers are in the [v0.5 assumptions](https://github.com/alfredowh/botville/blob/df201d0/docs/assumptions.md) and their results in [`results/`](results/).

## The measured G1 (v0.5)

The G1 is a real robot model (Unitree G1, 29 joints and Dex3 hands, from `unitree_rl_gym`), not an archetype. Seven of its skills are **measured**; the rest are assumed.

- **Measured, as programs:** each skill is a short Python program (code as policy) on a small robot API with the ANTS palm-down top pinch, run in MuJoCo with 20 seeded rollouts per situation (`measure/g1/README.md`): pick a bowl from the table, put it on a shelf, take a can from the fridge, set it down by the sofa, load and unload the dishwasher rack, lift a trash bag out of a bin. Botville looks up the situation in the home (where the dish is, the shelf, rack or bin height, the bag's weight). The outcome (ok, missed, hit the furniture, out of reach) and the motion time come from those rollouts; an attempt that moves several dishes takes the measured time once per dish.
- **Measured spec:** reach is the highest shelf with any success (1.1 m), payload the heaviest bag lifted clear in at least half the rollouts (3 kg); the arm's motor torque limits decide the payload.
- **Simplifications of the rollouts:** legs kinematic (no balance, no stepping during a skill), weld grasp assist (no slip, no finger forces), right hand only (mirrored for the left side), rigid items (the trash bag is a box with a tie), perception noise 1.5 cm (head camera) or 0.5 cm (wrist camera, assumed), motion time only (no perception or planning time).
- **Assumed for the G1:** walking 0.6 m/s, 2 h battery and 1.5 h charge, 4× a person's time and 90% success for the skills that are not measured (watering, the toilet, the fridge door, the dishwasher button, carrying the bag outside).
- **Work factor.** Autonomous manipulation is still several times slower than a person. Published data points: the SpeedFolding system (UC Berkeley and KIT, 2022) folds 30 to 40 garments an hour, about 90 to 120 s each ([NPR](https://www.npr.org/2022/10/22/1130552239/robot-folding-laundry), [Popular Science](https://www.popsci.com/technology/laundry-folding-robot/)); a humanoid company demo (Figure 02) folded towels at about 22 s each ([AOL](https://www.aol.com/watch-figure-02-humanoid-fold-120000651.html)), while a person needs a few seconds per towel. That spans roughly 3× to 10× slower; Botville uses 4× and the benchmark sweeps 2× to 8×.
- **Battery.** Runtime while active; standing drains a tenth of that. Typical of small humanoids, not a product figure.

## Robot-friendly furniture (v0.5)

Botville's furniture is sized for a person: the cabinet is used up to 1.6 m, the drinks stand on the fridge's 1.2 m shelf, and the kitchen bin is 0.7 m tall with 6 kg bags. Each of these pieces has a robot-friendly variant the player can switch on (its info popup), marked with a green frame: dishes on the shelves up to 1.1 m, drinks on the 1.05 m shelf, a small 0.45 m bin with 3 kg bags. The variants cost nothing in the simulation (storage space and more frequent emptying are not modelled).

## Handing a drink over (v0.8 work)

The resident on the sofa holds out an open palm (9 x 8 cm) at 0.7 m (`PALM_H`, assumed for a seated adult reaching out); the G1 sets the can upright into it and lets go. The person is a static figure in the measurement: they do not grip, move or react, so the handover is measured as "the can stands on the palm within 2.5 cm of its centre". Measured palm heights 0.6, 0.7, 0.85 m.

## Live physics (v0.8 work)

Live attempts in the house run the measured situation in MuJoCo WebAssembly with two simplifications: the pelvis, legs and idle left arm are rigid (the waist on springs), and the hand follows a weld target (no whole-body IK, no motor torque limits). Perception noise, the grasp rule, the reach check and the end-state rule are the measured ones. Where this changes the outcome (the measured IK leans or bends the knees), the measured rollout plays instead ([parity](results/live-parity.md)); at the fridge's 1.05 m shelf live physics is more forgiving than the measurement.

## Policies (not physical facts, design choices)

- Battery: charge below 30%, charge to 95%, free for jobs above 60%, drop a job below 10%.
- Preemption: only for urgent jobs (drink requests); see [architecture](architecture.md).

## What is not modelled

Floors, laundry, cooking, tidying clutter, stairs, doors that need opening, people moving around, and the physics of every skill except the G1's seven measured ones.
