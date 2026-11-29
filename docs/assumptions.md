# Assumptions

Botville models what a fleet can do in a home, not how motors move. Every number below is an assumption chosen to be plausible and is shown in the UI; changing one changes the results, so the benchmark is re-run whenever one changes ([evaluation rules](releases.md)).

## Household workload (v0.2)

**Principle:** each skill has the time a **person** needs for it; a robot takes that time multiplied by its work factor.

- **Calibration target:** the American Time Use Survey 2024 reports 0.62 h of housework and 0.13 h of kitchen and food cleanup per person per day ([BLS ATUS Table 1](https://www.bls.gov/news.release/atus.t01.htm), [A-1 table](https://www.bls.gov/tus/tables/a1-2024.pdf)). Two adults: about 90 minutes a day of the chores Botville models. Cooking is excluded (robots do not cook here).
- **Check:** a reference person (walking 1.3 m/s, two hands, every capability) doing all the starter apartment's jobs needs the minutes reported in the [benchmark](results/benchmark-v0.2.0.md#workload-calibration); a unit test keeps it between 60 and 120.
- **Person times per attempt** (`src/core/skills.ts`): seconds for quick actions (open the fridge 3 s, take a drink 5 s), half a minute for loading or unloading a dishwasher batch, 2 minutes to take a trash bag outside, 5 minutes to clean the toilet, 10 minutes to fold a load of laundry, 6 s to vacuum one 0.36 m² cell (about 0.06 m²/s).
- **Frequencies** (`src/core/needs.ts`, unchanged from v0.1): three meals with 4 dishes each, groceries at 17:00, drink requests about every 75 minutes between 09:00 and 22:00 with an 8-minute deadline, dirt, laundry, toilet and trash building up per hour.

## Robot archetypes

|                          | Rover              | Humanoid          | Sweeper   |
| ------------------------ | ------------------ | ----------------- | --------- |
| Speed                    | 1.0 m/s            | 0.6 m/s           | 0.5 m/s   |
| Arms / payload / reach   | 1 / 3.5 kg / 1.3 m | 2 / 12 kg / 1.9 m | 0 / – / – |
| Work factor (× a person) | 4                  | 4                 | 3.5       |
| Skill success rate       | 95%                | 90%               | 100%      |
| Battery (active work)    | 4 h                | 2 h               | 2.5 h     |
| Charge, empty to full    | 2 h                | 1.5 h             | 4 h       |
| Price                    | $25k               | $60k              | $600      |

- **Work factor.** Autonomous manipulation is still several times slower than a person. Published data points: the SpeedFolding system (UC Berkeley and KIT, 2022) folds 30 to 40 garments an hour, about 90 to 120 s each ([NPR](https://www.npr.org/2022/10/22/1130552239/robot-folding-laundry), [Popular Science](https://www.popsci.com/technology/laundry-folding-robot/)); a humanoid company demo (Figure 02) folded towels at about 22 s each ([AOL](https://www.aol.com/watch-figure-02-humanoid-fold-120000651.html)), while a person needs a few seconds per towel. That spans roughly 3× to 10× slower; Botville uses 4× and the benchmark sweeps 2× to 8×. The sweeper's 3.5× is coverage: about 1 m² per minute for a robot vacuum vs. about 3.5 m² per minute for a person.
- **Battery.** Runtime while active; standing drains a tenth of that. Values are typical of the class (small humanoids around 2 h, mobile manipulators longer, robot vacuums 2 to 3 h with slow charging), not of a product.
- **Price.** Order-of-magnitude list prices for the class: a full-size general-purpose humanoid, a one-arm mobile manipulator, a mid-range robot vacuum. Used only to compare fleets.

## The measured G1 (v0.3)

The G1 is a real robot model (Unitree G1, 29 joints and Dex3 hands, from `unitree_rl_gym`), not an archetype. Two of its skills are **measured**, the rest assumed like the archetypes.

- **Measured:** picking a bowl from the dining table and placing it on a shelf, in MuJoCo with 20 seeded rollouts per situation (`measure/g1/README.md`). Botville looks up the situation in the home: how far in front and to the side the dish is from where the robot stands, or how high the shelf is. The outcome (ok, missed the rim, hit the furniture, out of reach) and the motion time come from those rollouts.
- **Simplifications of the rollouts:** legs kinematic (no balance), weld grasp assist (no slip), right hand only (dishes on its left use the mirrored result), motion time only (no perception or planning time), a bowl rather than a flat plate (the Dex3 cannot pinch a plate lying on a table).
- **Assumed for the G1:** walking 0.6 m/s, 3 kg total payload, 2 h battery and 1.5 h charge, $40k with dexterous hands, 4× a person's time and 90% success for the skills that are not measured.
- **Reach** is the highest shelf with any measured success (1.3 m); Botville's tall cabinet is used at 1.6 m.

## Policies (not physical facts, design choices)

- Battery: charge below 30%, charge to 95%, free for jobs above 60%, drop a job below 10%.
- Preemption: only for urgent jobs (drink requests); see [architecture](architecture.md).
- Fleet targets: average comfort at least 90 and at least 95% of drink requests served on time.

## What is not modelled

Cooking, tidying clutter, stairs, doors that need opening, people moving around (planned for v0.5), and the physics of every skill except the G1's two measured ones.
