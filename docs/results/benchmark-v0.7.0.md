# G1 benchmark, v0.7.0

One simulated day (07:00 to 23:00) per run, the G1s fully autonomous. Commit `532066a`, 2026-12-04. Raw runs: [`benchmark-v0.7.0.json`](benchmark-v0.7.0.json). Reproduce: `npm run bench`. The G1's measured skills come from physics rollouts; its other numbers and the household workload are assumptions, see [assumptions](../assumptions.md).

## Workload calibration

A person doing every chore in the starter apartment needs **33 minutes a day** (mean of 10 seeds, min 30, max 35). Chores: dishes, plants, trash, toilet, drinks on request; floors and laundry are not part of Botville since v0.6. For scale: the American Time Use Survey 2024 reports 0.62 h of housework plus 0.13 h of kitchen cleanup per person per day, all chores included.

## Starter apartment, as furnished vs robot-friendly (10 seeds)

Robot-friendly: dishes on the shelves up to 1.1 m; drinks on the 1.05 m shelf; small 0.45 m bin, 3 kg bags.

| Home           | Robots    | Avg comfort | Worst comfort | Drinks on time | Busiest robot | Charging, unavailable | Help requests | Failed jobs | Jobs the G1 can't do                                                                                   |
| -------------- | --------- | ----------- | ------------- | -------------- | ------------- | --------------------- | ------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| as furnished   | No robots | 60.2 ± 0.5  | 16 ± 3        | –              | –             | –                     | 0.0           | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, clean toilet |
| as furnished   | G1        | 72.8 ± 0.6  | 29 ± 4        | 0%             | 6%            | 2 min                 | 0.0           | 0.0 ± 0.0   | put dishes away, serve drinks, take out trash                                                          |
| as furnished   | 2x G1     | 72.9 ± 0.7  | 31 ± 6        | 0%             | 4%            | 1 min                 | 0.0           | 1.0 ± 0.0   | put dishes away, serve drinks, take out trash                                                          |
| as furnished   | 3x G1     | 72.7 ± 0.9  | 31 ± 6        | 0%             | 4%            | 0 min                 | 0.0           | 1.2 ± 0.6   | put dishes away, serve drinks, take out trash                                                          |
| robot-friendly | No robots | 60.2 ± 0.5  | 16 ± 3        | –              | –             | –                     | 0.0           | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, clean toilet |
| robot-friendly | G1        | 94.9 ± 0.3  | 62 ± 7        | 72%            | 12%           | 3 min                 | 3.6           | 3.6 ± 1.6   | none                                                                                                   |
| robot-friendly | 2x G1     | 95.0 ± 0.3  | 65 ± 1        | 65%            | 10%           | 1 min                 | 4.0           | 5.0 ± 2.0   | none                                                                                                   |
| robot-friendly | 3x G1     | 95.2 ± 0.2  | 65 ± 1        | 74%            | 9%            | 0 min                 | 3.0           | 4.4 ± 1.3   | none                                                                                                   |

_Busiest robot_: share of the day the busiest G1 spent on jobs. _Charging, unavailable_: minutes G1s charged below the resume level (60%), total. _Help requests_: times a G1 asked you after three failed measured attempts. Comfort = 100 minus a weighted mess index (dishes, plants, trash, bathroom, open drink requests), sampled every simulated minute.

## Three homes (5 seeds)

Average comfort (drinks on time), as furnished → robot-friendly.

| Robots | Starter apartment (16x12) | Studio (10x8)          | Family house (20x14)   |
| ------ | ------------------------- | ---------------------- | ---------------------- |
| G1     | 73.0 (0%) → 94.9 (76%)    | 77.1 (0%) → 89.3 (66%) | 72.8 (0%) → 94.8 (80%) |
| 2x G1  | 73.1 (0%) → 95.0 (71%)    | 77.1 (0%) → 89.4 (70%) | 72.7 (0%) → 95.0 (75%) |

## How fast must the G1 be? (robot-friendly apartment, 5 seeds)

The G1's time for an assumed skill relative to a person, scaled (measured skills keep their measured time). Average comfort (drinks on time).

| Robots | 2× slower  | 4× slower  | 6× slower  | 8× slower  |
| ------ | ---------- | ---------- | ---------- | ---------- |
| G1     | 95.2 (77%) | 94.9 (76%) | 94.7 (73%) | 93.4 (71%) |
| 2x G1  | 95.3 (76%) | 95.0 (71%) | 95.0 (79%) | 94.9 (74%) |

## The G1's measured skills in Botville's homes

Each skill is a program run in MuJoCo physics (`measure/g1/programs`, 20 rollouts per situation, palm-down top pinch); Botville looks up the situation its homes present. Skills not listed use the assumed success rate and 4× a person's time.

| Skill               | Situation in Botville                          | Rollouts ok            | Motion time (median) | Main failure                              |
| ------------------- | ---------------------------------------------- | ---------------------- | -------------------- | ----------------------------------------- |
| Pick up dishes      | bowls on the 0.75 m table, any reachable place | 277/360 over 18 places | –                    | reaches 0.75 m in front                   |
| Put dishes away     | Shelf at 1.6 m                                 | 0/20                   | –                    | out of reach for the palm-down pinch (20) |
| Take a drink        | Drinks shelf at 1.2 m                          | 0/20                   | –                    | out of reach for the palm-down pinch (20) |
| Serve a drink       | Setting a drink down at 0.45 m                 | 20/20                  | 5.5 s                | none                                      |
| Load dishes         | Dishwasher rack at 0.55 m                      | 20/20                  | 6.4 s                | none                                      |
| Unload clean dishes | Dishwasher rack at 0.55 m                      | 16/20                  | 7.3 s                | missed the bowl rim (4)                   |
| Take trash bag      | A 6 kg bag in a 0.7 m bin                      | 0/20                   | –                    | can't lift the bag high enough (20)       |

G1 spec from the rollouts: highest shelf 1.1 m, payload 3 kg (trash bag lifted clear of a 0.45 m bin in at least half the rollouts).

## Urgent requests may interrupt other jobs: on vs off (robot-friendly apartment, 10 seeds)

| Robots | Drinks on time (on / off) | Avg comfort (on / off) | Jobs done (on / off) | Interruptions per day |
| ------ | ------------------------- | ---------------------- | -------------------- | --------------------- |
| G1     | 72% / 69%                 | 94.9 / 94.9            | 27.8 / 27.7          | 1.2                   |
| 2x G1  | 65% / 69%                 | 95.0 / 95.1            | 28.3 / 27.9          | 0.4                   |
