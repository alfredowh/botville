# Fleet benchmark, v0.5.0

Starter apartment, one simulated day (07:00 to 23:00) per run, robots fully autonomous. Commit `c11c298`, 2026-11-30. Raw runs: [`benchmark-v0.5.0.json`](benchmark-v0.5.0.json). Reproduce: `npm run bench`. Robot specs, prices and the household workload are assumptions, see [assumptions](../assumptions.md).

## Workload calibration

A person doing every chore in this home needs **81 minutes a day** (mean of 10 seeds, min 71, max 87). Reference: the American Time Use Survey 2024 reports 0.62 h of housework plus 0.13 h of kitchen cleanup per person per day, about 90 minutes for a two-adult home.

## Fleets at the default specs (10 seeds)

Ranked by the cheapest fleet that keeps average comfort at or above 90 and serves at least 95% of drink requests on time (bold), then by comfort.

| Fleet                   | Cost | Avg comfort | Worst comfort | Drinks on time | Busiest robot | Charging, unavailable | Low-battery aborts | Failed jobs | Jobs no robot can do                                                                                                                               |
| ----------------------- | ---- | ----------- | ------------- | -------------- | ------------- | --------------------- | ------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2x Rover + G1 + Sweeper | $91k | 77.9 ± 0.1  | 43 ± 3        | 100%           | 8%            | 0 min                 | 0.0                | 1.1 ± 0.3   | put dishes away, take out trash, fold laundry                                                                                                      |
| 3x Rover + Sweeper      | $76k | 77.9 ± 0.1  | 43 ± 3        | 100%           | 8%            | 0 min                 | 0.0                | 1.1 ± 0.3   | put dishes away, take out trash, fold laundry                                                                                                      |
| Rover + G1 + Sweeper    | $66k | 77.9 ± 0.1  | 42 ± 2        | 100%           | 8%            | 0 min                 | 0.0                | 1.0 ± 0.5   | put dishes away, take out trash, fold laundry                                                                                                      |
| 2x Rover + Sweeper      | $51k | 77.9 ± 0.1  | 42 ± 2        | 100%           | 8%            | 0 min                 | 0.0                | 1.0 ± 0.5   | put dishes away, take out trash, fold laundry                                                                                                      |
| Rover + Sweeper         | $26k | 77.9 ± 0.1  | 43 ± 5        | 100%           | 9%            | 0 min                 | 0.0                | 0.1 ± 0.3   | put dishes away, take out trash, fold laundry                                                                                                      |
| 2x G1 + Sweeper         | $81k | 76.4 ± 0.2  | 42 ± 2        | 0%             | 8%            | 0 min                 | 0.0                | 1.1 ± 0.3   | put dishes away, serve drinks, take out trash, fold laundry                                                                                        |
| G1 + Sweeper            | $41k | 76.4 ± 0.2  | 43 ± 5        | 0%             | 8%            | 2 min                 | 0.0                | 0.1 ± 0.3   | put dishes away, serve drinks, take out trash, fold laundry                                                                                        |
| Rover + G1              | $65k | 71.6 ± 0.1  | 33 ± 2        | 100%           | 6%            | 0 min                 | 0.0                | 1.0 ± 0.5   | put dishes away, take out trash, fold laundry, vacuum floors                                                                                       |
| Rover                   | $25k | 71.5 ± 0.1  | 34 ± 5        | 100%           | 9%            | 0 min                 | 0.0                | 0.1 ± 0.3   | put dishes away, take out trash, fold laundry, vacuum floors                                                                                       |
| 2x G1                   | $80k | 70.1 ± 0.2  | 32 ± 2        | 0%             | 5%            | 0 min                 | 0.0                | 1.1 ± 0.3   | put dishes away, serve drinks, take out trash, fold laundry, vacuum floors                                                                         |
| G1                      | $40k | 70.0 ± 0.2  | 34 ± 5        | 0%             | 7%            | 2 min                 | 0.0                | 0.1 ± 0.3   | put dishes away, serve drinks, take out trash, fold laundry, vacuum floors                                                                         |
| Sweeper                 | $600 | 63.1 ± 0.4  | 27 ± 3        | 0%             | 8%            | 0 min                 | 0.0                | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet                |
| No robots               | $0   | 56.8 ± 0.4  | 17 ± 3        | –              | –             | –                     | 0.0                | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet, vacuum floors |

_Busiest robot_: share of the day the busiest robot spent on jobs. _Charging, unavailable_: minutes robots charged below the resume level (60%), fleet total. Comfort = 100 minus a weighted mess index (dishes, floors, plants, trash, laundry, bathroom, open requests), sampled every simulated minute.

## Robot-friendly apartment (10 seeds)

The same fleets with the robot-friendly variant of every piece that has one: dishes on the shelves up to 1.1 m; drinks on the 1.05 m shelf; clothes on the 1.1 m shelf; small 0.45 m bin, 3 kg bags. Bold: the cheapest fleet meeting both targets.

| Fleet                   | Cost | Avg comfort | Drinks on time | Help requests per day | Jobs no robot can do                                                                                                                               |
| ----------------------- | ---- | ----------- | -------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rover + Sweeper**     | $26k | 92.2 ± 0.1  | 99%            | 0.0                   | fold laundry                                                                                                                                       |
| 2x Rover + Sweeper      | $51k | 92.2 ± 0.2  | 100%           | 0.0                   | fold laundry                                                                                                                                       |
| 3x Rover + Sweeper      | $76k | 92.2 ± 0.1  | 100%           | 0.0                   | fold laundry                                                                                                                                       |
| 2x Rover + G1 + Sweeper | $91k | 92.2 ± 0.1  | 100%           | 0.0                   | fold laundry                                                                                                                                       |
| Rover + G1 + Sweeper    | $66k | 92.2 ± 0.1  | 95%            | 0.5                   | fold laundry                                                                                                                                       |
| 2x G1 + Sweeper         | $81k | 92.2 ± 0.3  | 73%            | 3.5                   | fold laundry                                                                                                                                       |
| G1 + Sweeper            | $41k | 92.0 ± 0.3  | 71%            | 3.2                   | fold laundry                                                                                                                                       |
| Rover + G1              | $65k | 85.9 ± 0.1  | 95%            | 0.5                   | fold laundry, vacuum floors                                                                                                                        |
| Rover                   | $25k | 85.9 ± 0.1  | 99%            | 0.0                   | fold laundry, vacuum floors                                                                                                                        |
| 2x G1                   | $80k | 85.8 ± 0.3  | 73%            | 3.5                   | fold laundry, vacuum floors                                                                                                                        |
| G1                      | $40k | 85.7 ± 0.3  | 71%            | 3.2                   | fold laundry, vacuum floors                                                                                                                        |
| Sweeper                 | $600 | 63.1 ± 0.4  | 0%             | 0.0                   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet                |
| No robots               | $0   | 56.8 ± 0.4  | –              | 0.0                   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet, vacuum floors |

## How fast must robots be? (5 seeds)

Every robot's work factor scaled together; the column names the G1's and rover's time for an assumed skill relative to a person (measured G1 skills keep their measured time).

| Fleet                                 | Cost | 2× slower | 4× slower | 6× slower | 8× slower |
| ------------------------------------- | ---- | --------- | --------- | --------- | --------- |
| Sweeper                               | $600 | 63.1      | 63.1      | 63.1      | 63.0      |
| Rover                                 | $25k | 71.8      | 71.6      | 71.4      | 71.3      |
| G1                                    | $40k | 70.1      | 70.0      | 70.1      | 70.1      |
| Rover + Sweeper                       | $26k | 78.1      | 77.9      | 77.7      | 77.6      |
| G1 + Sweeper                          | $41k | 76.4      | 76.3      | 76.5      | 76.4      |
| Rover + G1                            | $65k | 71.8      | 71.6      | 71.4      | 71.3      |
| 2x G1                                 | $80k | 70.1      | 70.0      | 70.0      | 70.1      |
| 2x Rover + Sweeper                    | $51k | 78.1      | 77.9      | 77.7      | 77.6      |
| Rover + G1 + Sweeper                  | $66k | 78.1      | 77.9      | 77.7      | 77.6      |
| 2x G1 + Sweeper                       | $81k | 76.4      | 76.4      | 76.3      | 76.4      |
| 2x Rover + G1 + Sweeper               | $91k | 78.1      | 77.9      | 77.3      | 76.1      |
| 3x Rover + Sweeper                    | $76k | 78.1      | 77.9      | 77.3      | 76.1      |
| _Cheapest fleet meeting both targets_ |      | none      | none      | none      | none      |

Average comfort; bold = cheapest fleet meeting both targets (comfort ≥ 90, drinks on time ≥ 95%) at that speed.

## The same fleets in three robot-friendly homes (5 seeds)

Average comfort (drinks on time). Bold: the cheapest fleet meeting both targets in that home.

| Fleet                   | Cost | Starter apartment (16x12) | Studio (10x8)   | Family house (20x14) |
| ----------------------- | ---- | ------------------------- | --------------- | -------------------- |
| Rover + Sweeper         | $26k | **92.3 (98%)**            | **91.9 (100%)** | **92.0 (100%)**      |
| G1 + Sweeper            | $41k | 92.0 (71%)                | 87.8 (76%)      | 91.9 (77%)           |
| Rover + G1 + Sweeper    | $66k | 92.3 (97%)                | 92.0 (93%)      | 92.1 (100%)          |
| 2x G1 + Sweeper         | $81k | 92.2 (78%)                | 88.0 (72%)      | 92.2 (81%)           |
| 2x Rover + Sweeper      | $51k | 92.2 (100%)               | 92.0 (98%)      | 92.2 (100%)          |
| 2x Rover + G1 + Sweeper | $91k | 92.3 (100%)               | 92.0 (98%)      | 91.8 (100%)          |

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

## Urgent requests may interrupt other jobs: on vs off (10 seeds)

| Fleet                | Drinks on time (on / off) | Avg comfort (on / off) | Jobs done (on / off) | Interruptions per day |
| -------------------- | ------------------------- | ---------------------- | -------------------- | --------------------- |
| Rover + Sweeper      | 100% / 98%                | 77.9 / 77.9            | 24.9 / 24.3          | 0.2                   |
| Rover + G1 + Sweeper | 100% / 100%               | 77.9 / 77.9            | 25.0 / 25.0          | 0.2                   |
| 2x Rover + Sweeper   | 100% / 100%               | 77.9 / 77.9            | 25.1 / 25.0          | 0.3                   |
