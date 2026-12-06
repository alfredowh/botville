# G1 benchmark, v0.10.3

One simulated day (07:00 to 23:00) per run, the G1s fully autonomous. Commit `13b1e20`, 2026-12-06. Raw runs: [`benchmark-v0.10.3.json`](benchmark-v0.10.3.json). Reproduce: `npm run bench`. The G1's measured skills come from physics rollouts; its other numbers and the household workload are assumptions, see [assumptions](../assumptions.md).

## Workload calibration

A person doing every chore in the starter apartment needs **33 minutes a day** (mean of 10 seeds, min 30, max 35). Chores: dishes, plants, trash, toilet, drinks on request; floors and laundry are not part of Botville since v0.6. For scale: the American Time Use Survey 2024 reports 0.62 h of housework plus 0.13 h of kitchen cleanup per person per day, all chores included.

## Starter apartment, as furnished vs robot-friendly (10 seeds)

Robot-friendly: dishes on the shelves up to 1.1 m; drinks on the 0.75 m shelf; small 0.45 m bin, 3 kg bags; on a stand, the pot's rim at 0.5 m.

| Home           | Robots    | Avg comfort | Worst comfort | Drinks on time | Busiest robot | Charging, unavailable | Help requests | Failed jobs | Jobs the G1 can't do                                                                                   |
| -------------- | --------- | ----------- | ------------- | -------------- | ------------- | --------------------- | ------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| as furnished   | No robots | 60.2 ± 0.5  | 16 ± 3        | –              | –             | –                     | 0.0           | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, clean toilet |
| as furnished   | G1        | 72.7 ± 0.6  | 29 ± 4        | 0%             | 6%            | 0 min                 | 0.6           | 0.6 ± 0.7   | put dishes away, serve drinks, take out trash                                                          |
| as furnished   | 2x G1     | 72.8 ± 0.8  | 29 ± 4        | 0%             | 5%            | 0 min                 | 0.6           | 0.6 ± 0.8   | put dishes away, serve drinks, take out trash                                                          |
| as furnished   | 3x G1     | 72.7 ± 0.7  | 29 ± 4        | 0%             | 4%            | 0 min                 | 0.9           | 0.9 ± 0.9   | put dishes away, serve drinks, take out trash                                                          |
| robot-friendly | No robots | 60.2 ± 0.5  | 16 ± 3        | –              | –             | –                     | 0.0           | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, clean toilet |
| robot-friendly | G1        | 95.7 ± 0.3  | 64 ± 4        | 99%            | 8%            | 0 min                 | 0.4           | 1.1 ± 2.5   | none                                                                                                   |
| robot-friendly | 2x G1     | 95.7 ± 0.1  | 64 ± 4        | 100%           | 8%            | 0 min                 | 0.3           | 0.6 ± 1.1   | none                                                                                                   |
| robot-friendly | 3x G1     | 95.8 ± 0.1  | 64 ± 4        | 100%           | 6%            | 0 min                 | 0.4           | 1.3 ± 2.4   | none                                                                                                   |

_Busiest robot_: share of the day the busiest G1 spent on jobs. _Charging, unavailable_: minutes G1s charged below the resume level (60%), total. _Help requests_: times a G1 asked you after three failed measured attempts. Comfort = 100 minus a weighted mess index (dishes, plants, trash, bathroom, open drink requests), sampled every simulated minute.

## Three homes (5 seeds)

Average comfort (drinks on time), as furnished → robot-friendly.

| Robots | Starter apartment (16x12) | Studio (10x8)           | Family house (20x14)    |
| ------ | ------------------------- | ----------------------- | ----------------------- |
| G1     | 72.9 (0%) → 95.5 (99%)    | 76.8 (0%) → 90.1 (100%) | 72.6 (0%) → 95.6 (100%) |
| 2x G1  | 73.1 (0%) → 95.7 (100%)   | 77.0 (0%) → 90.2 (100%) | 72.6 (0%) → 95.6 (100%) |

## Miko and Mika's household: mood (5 seeds)

The household as played in the app: the resident's needs and activities make the jobs, on the 30-minute day (a 16-hour day in 30 real minutes; the G1 moves and its measured skills run at real speed). Mood 0 to 100 (50 plus its reasons: tidiness, prompt drinks, meals, sleep, low needs), mean over the waking day, as furnished → robot-friendly; drinks brought in brackets. The resident's rates are assumptions (docs/assumptions.md).

| Robots    | Starter apartment      | Studio                 | Family house            |
| --------- | ---------------------- | ---------------------- | ----------------------- |
| No robots | 45.6 ± 0.4             | 42.4 ± 1.4             | 45.9 ± 0.3              |
| G1        | 51.5 (0%) → 55.0 (97%) | 42.9 (0%) → 47.0 (90%) | 50.3 (0%) → 54.6 (100%) |
| 2x G1     | 52.3 (0%) → 60.4 (94%) | 42.6 (0%) → 48.3 (90%) | 51.8 (0%) → 59.6 (100%) |

Lowest mood of the day with one robot-friendly G1: Starter apartment 38, Studio 25, Family house 38. Busiest G1's share of the day on jobs: Starter apartment 90%, Studio 75%, Family house 91%.

## How fast must the G1 be? (robot-friendly apartment, 5 seeds)

The G1's time for an assumed skill relative to a person, scaled (measured skills keep their measured time). Average comfort (drinks on time).

| Robots | 2× slower   | 4× slower   | 6× slower   | 8× slower  |
| ------ | ----------- | ----------- | ----------- | ---------- |
| G1     | 95.8 (100%) | 95.5 (99%)  | 95.3 (96%)  | 95.0 (99%) |
| 2x G1  | 95.8 (99%)  | 95.7 (100%) | 95.5 (100%) | 95.4 (98%) |

## The G1's measured skills in Botville's homes

Each skill is a program run in MuJoCo physics (`measure/g1/programs`, 20 rollouts per situation, palm-down top pinch); Botville looks up the situation its homes present. Skills not listed use the assumed success rate and 4× a person's time.

| Skill                     | Situation in Botville                          | Rollouts ok            | Motion time (median) | Main failure                                                             |
| ------------------------- | ---------------------------------------------- | ---------------------- | -------------------- | ------------------------------------------------------------------------ |
| Pick up dishes            | bowls on the 0.75 m table, any reachable place | 277/360 over 18 places | –                    | reaches 0.75 m in front                                                  |
| Put dishes away           | Shelf at 1.6 m                                 | 0/20                   | –                    | out of reach for the palm-down pinch (20)                                |
| Take a drink              | Drinks shelf at 1.2 m                          | 0/20                   | –                    | out of reach for the palm-down pinch (20)                                |
| Hand over a drink         | Handing a drink into a palm at 0.7 m           | 20/20                  | 4.6 s                | none                                                                     |
| Load dishes               | Dishwasher rack at 0.55 m                      | 20/20                  | 6.4 s                | none                                                                     |
| Unload clean dishes       | Dishwasher rack at 0.55 m                      | 16/20                  | 7.3 s                | missed the bowl rim (4)                                                  |
| Take trash bag            | A 6 kg bag in a 0.7 m bin                      | 0/20                   | –                    | can't lift the bag high enough (20)                                      |
| Fill watering can         | Sink at 0.9 m                                  | 10/20                  | 19.4 s               | the water missed the can's opening, or the lever was not pushed down (6) |
| Water                     | Pot rim at 0.3 m                               | 9/20                   | 19.2 s               | too little water landed in the pot (6)                                   |
| Pick up the knife         | Counter at 0.9 m                               | 20/20                  | 6.4 s                | none                                                                     |
| Pick up the cutting board | Counter at 0.9 m                               | 20/20                  | 26.6 s               | none                                                                     |

G1 spec from the rollouts: highest shelf 1.1 m, payload 3 kg (trash bag lifted clear of a 0.45 m bin in at least half the rollouts).

## Urgent requests may interrupt other jobs: on vs off (robot-friendly apartment, 10 seeds)

| Robots | Drinks on time (on / off) | Avg comfort (on / off) | Jobs done (on / off) | Interruptions per day |
| ------ | ------------------------- | ---------------------- | -------------------- | --------------------- |
| G1     | 99% / 98%                 | 95.7 / 95.7            | 25.4 / 25.6          | 0.8                   |
| 2x G1  | 100% / 100%               | 95.7 / 95.7            | 26.3 / 26.3          | 0.0                   |
