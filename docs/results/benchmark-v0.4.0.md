# Fleet benchmark, v0.4.0

Starter apartment, one simulated day (07:00 to 23:00) per run, robots fully autonomous. Commit `c98bd0e`, 2026-11-29. Raw runs: [`benchmark-v0.4.0.json`](benchmark-v0.4.0.json). Reproduce: `npm run bench`. Robot specs, prices and the household workload are assumptions, see [assumptions](../assumptions.md).

## Workload calibration

A person doing every chore in this home needs **81 minutes a day** (mean of 10 seeds, min 71, max 87). Reference: the American Time Use Survey 2024 reports 0.62 h of housework plus 0.13 h of kitchen cleanup per person per day, about 90 minutes for a two-adult home.

## Fleets at the default specs (10 seeds)

Ranked by the cheapest fleet that keeps average comfort at or above 90 and serves at least 95% of drink requests on time (bold), then by comfort.

| Fleet                         | Cost  | Avg comfort | Worst comfort | Drinks on time | Busiest robot | Charging, unavailable | Low-battery aborts | Failed jobs | Jobs no robot can do                                                                                                                               |
| ----------------------------- | ----- | ----------- | ------------- | -------------- | ------------- | --------------------- | ------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Humanoid + Sweeper**        | $61k  | 91.8 ± 0.9  | 66 ± 4        | 96%            | 21%           | 77 min                | 0.0                | 0.2 ± 0.4   | none                                                                                                                                               |
| Rover + Humanoid + Sweeper    | $86k  | 92.8 ± 0.1  | 69 ± 1        | 100%           | 17%           | 23 min                | 0.0                | 0.1 ± 0.3   | none                                                                                                                                               |
| 2x Rover + Humanoid + Sweeper | $111k | 92.8 ± 0.1  | 69 ± 1        | 100%           | 16%           | 20 min                | 0.0                | 2.0 ± 0.8   | none                                                                                                                                               |
| 2x Humanoid + Sweeper         | $121k | 93.0 ± 0.2  | 69 ± 2        | 99%            | 22%           | 24 min                | 0.0                | 0.4 ± 0.5   | none                                                                                                                                               |
| 2x Humanoid                   | $120k | 86.7 ± 0.2  | 62 ± 2        | 99%            | 22%           | 24 min                | 0.0                | 0.4 ± 0.5   | vacuum floors                                                                                                                                      |
| Rover + Humanoid              | $85k  | 86.5 ± 0.1  | 61 ± 3        | 100%           | 17%           | 23 min                | 0.0                | 0.1 ± 0.3   | vacuum floors                                                                                                                                      |
| Humanoid                      | $60k  | 85.5 ± 0.9  | 57 ± 4        | 96%            | 21%           | 77 min                | 0.0                | 0.2 ± 0.4   | vacuum floors                                                                                                                                      |
| Rover + G1 + Sweeper          | $66k  | 77.9 ± 0.1  | 42 ± 2        | 100%           | 8%            | 0 min                 | 0.0                | 1.0 ± 0.5   | put dishes away, take out trash, fold laundry                                                                                                      |
| 2x Rover + Sweeper            | $51k  | 77.9 ± 0.1  | 42 ± 2        | 100%           | 8%            | 0 min                 | 0.0                | 1.0 ± 0.5   | put dishes away, take out trash, fold laundry                                                                                                      |
| Rover + Sweeper               | $26k  | 77.9 ± 0.1  | 43 ± 5        | 100%           | 9%            | 0 min                 | 0.0                | 0.1 ± 0.3   | put dishes away, take out trash, fold laundry                                                                                                      |
| 2x G1 + Sweeper               | $81k  | 77.8 ± 0.1  | 49 ± 7        | 100%           | 8%            | 0 min                 | 0.0                | 1.0 ± 0.7   | put dishes away, take out trash, fold laundry                                                                                                      |
| G1 + Sweeper                  | $41k  | 77.8 ± 0.2  | 45 ± 6        | 99%            | 10%           | 2 min                 | 0.0                | 0.8 ± 1.9   | put dishes away, take out trash, fold laundry                                                                                                      |
| Rover                         | $25k  | 71.5 ± 0.1  | 34 ± 5        | 100%           | 9%            | 0 min                 | 0.0                | 0.1 ± 0.3   | put dishes away, take out trash, fold laundry, vacuum floors                                                                                       |
| G1                            | $40k  | 71.5 ± 0.2  | 36 ± 6        | 99%            | 10%           | 2 min                 | 0.0                | 0.8 ± 1.9   | put dishes away, take out trash, fold laundry, vacuum floors                                                                                       |
| Sweeper                       | $600  | 63.1 ± 0.4  | 27 ± 3        | 0%             | 8%            | 0 min                 | 0.0                | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet                |
| No robots                     | $0    | 56.8 ± 0.4  | 17 ± 3        | –              | –             | –                     | 0.0                | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet, vacuum floors |

_Busiest robot_: share of the day the busiest robot spent on jobs. _Charging, unavailable_: minutes robots charged below the resume level (60%), fleet total. Comfort = 100 minus a weighted mess index (dishes, floors, plants, trash, laundry, bathroom, open requests), sampled every simulated minute.

## How fast must robots be? (5 seeds)

Every robot's work factor scaled together; the column names the humanoid's and rover's time for a skill relative to a person.

| Fleet                                 | Cost  | 2× slower          | 4× slower          | 6× slower                  | 8× slower                  |
| ------------------------------------- | ----- | ------------------ | ------------------ | -------------------------- | -------------------------- |
| Sweeper                               | $600  | 63.1               | 63.1               | 63.1                       | 63.0                       |
| Rover                                 | $25k  | 71.8               | 71.6               | 71.4                       | 71.3                       |
| Humanoid                              | $60k  | 86.8               | 85.4               | 78.5                       | 73.8                       |
| Rover + Sweeper                       | $26k  | 78.1               | 77.9               | 77.7                       | 77.6                       |
| Humanoid + Sweeper                    | $61k  | **93.2**           | **91.7**           | 84.8                       | 80.1                       |
| Rover + Humanoid                      | $85k  | 86.9               | 86.5               | 85.8                       | 85.3                       |
| 2x Humanoid                           | $120k | 87.0               | 86.7               | 86.0                       | 85.7                       |
| 2x Rover + Sweeper                    | $51k  | 78.1               | 77.9               | 77.7                       | 77.6                       |
| Rover + Humanoid + Sweeper            | $86k  | 93.2               | 92.8               | **92.1**                   | **91.6**                   |
| 2x Humanoid + Sweeper                 | $121k | 93.4               | 93.1               | 92.3                       | 92.0                       |
| 2x Rover + Humanoid + Sweeper         | $111k | 93.2               | 92.8               | 91.9                       | 87.4                       |
| G1                                    | $40k  | 71.7               | 71.4               | 71.3                       | 70.6                       |
| G1 + Sweeper                          | $41k  | 78.0               | 77.8               | 77.6                       | 76.9                       |
| Rover + G1 + Sweeper                  | $66k  | 78.1               | 77.9               | 77.7                       | 77.6                       |
| 2x G1 + Sweeper                       | $81k  | 78.0               | 77.8               | 77.6                       | 77.5                       |
| _Cheapest fleet meeting both targets_ |       | Humanoid + Sweeper | Humanoid + Sweeper | Rover + Humanoid + Sweeper | Rover + Humanoid + Sweeper |

Average comfort; bold = cheapest fleet meeting both targets (comfort ≥ 90, drinks on time ≥ 95%) at that speed.

## The same fleets in three homes (5 seeds)

Average comfort (drinks on time). Bold: the cheapest fleet meeting both targets in that home.

| Fleet                         | Cost  | Starter apartment (16x12) | Studio (10x8)   | Family house (20x14) |
| ----------------------------- | ----- | ------------------------- | --------------- | -------------------- |
| Humanoid + Sweeper            | $61k  | **91.7 (96%)**            | **91.4 (100%)** | **92.0 (100%)**      |
| Rover + Humanoid + Sweeper    | $86k  | 92.8 (100%)               | 92.5 (100%)     | 92.7 (100%)          |
| 2x Humanoid + Sweeper         | $121k | 93.1 (100%)               | 92.8 (100%)     | 93.0 (100%)          |
| 2x Rover + Humanoid + Sweeper | $111k | 92.8 (100%)               | 92.5 (100%)     | 92.4 (100%)          |
| G1 + Sweeper                  | $41k  | 77.8 (100%)               | 80.4 (100%)     | 77.7 (100%)          |
| Rover + G1 + Sweeper          | $66k  | 77.9 (100%)               | 77.7 (100%)     | 77.8 (100%)          |

## Measured G1 vs the assumed humanoid

Same fleets with the archetype humanoid (every skill assumed) or the G1, whose table picking and shelving come from simulated rollouts (`src/data/g1/skills.json`); its other skills are assumed. Help requests: the G1 failed a measured skill three times and asked; unanswered requests are skipped after 5 minutes.

| Fleet                      | Cost | Avg comfort | Drinks on time | Help requests per day | Jobs no robot can do                          |
| -------------------------- | ---- | ----------- | -------------- | --------------------- | --------------------------------------------- |
| Humanoid + Sweeper         | $61k | 91.8 ± 0.9  | 96%            | 0.0                   | none                                          |
| G1 + Sweeper               | $41k | 77.8 ± 0.2  | 99%            | 0.2                   | put dishes away, take out trash, fold laundry |
| Rover + Humanoid + Sweeper | $86k | 92.8 ± 0.1  | 100%           | 0.0                   | none                                          |
| Rover + G1 + Sweeper       | $66k | 77.9 ± 0.1  | 100%           | 0.0                   | put dishes away, take out trash, fold laundry |

## Urgent requests may interrupt other jobs: on vs off (10 seeds)

| Fleet                      | Drinks on time (on / off) | Avg comfort (on / off) | Jobs done (on / off) | Interruptions per day |
| -------------------------- | ------------------------- | ---------------------- | -------------------- | --------------------- |
| Humanoid                   | 96% / 77%                 | 85.5 / 85.8            | 25.8 / 25.7          | 3.2                   |
| Humanoid + Sweeper         | 96% / 77%                 | 91.8 / 92.2            | 32.8 / 32.7          | 3.2                   |
| Rover + Humanoid + Sweeper | 100% / 99%                | 92.8 / 92.8            | 36.4 / 36.9          | 0.2                   |
