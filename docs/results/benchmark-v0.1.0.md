# Fleet benchmark, v0.1.0

Starter apartment, one simulated day (07:00 to 23:00) per run, robots fully autonomous, 10 seeds per fleet. Commit `d5de517`, 2026-11-28. Raw runs: [`benchmark-v0.1.0.json`](benchmark-v0.1.0.json). Reproduce: `npm run bench`.

| Fleet                      | Avg comfort | Worst comfort | Drinks served | Robot busy | Failed jobs | Jobs no robot can do                                                                                                                               |
| -------------------------- | ----------- | ------------- | ------------- | ---------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rover + Humanoid + Sweeper | 93.6 ± 0.0  | 71 ± 2        | 100%          | 1.6%       | 0.1 ± 0.3   | none                                                                                                                                               |
| 2x Humanoid + Sweeper      | 93.6 ± 0.1  | 71 ± 1        | 100%          | 1.6%       | 0.2 ± 0.4   | none                                                                                                                                               |
| Humanoid + Sweeper         | 93.6 ± 0.1  | 71 ± 1        | 100%          | 2.4%       | 0.2 ± 0.4   | none                                                                                                                                               |
| Rover + Humanoid           | 87.3 ± 0.0  | 64 ± 1        | 100%          | 1.4%       | 0.1 ± 0.3   | vacuum floors                                                                                                                                      |
| Humanoid                   | 87.2 ± 0.1  | 63 ± 2        | 100%          | 2.6%       | 0.2 ± 0.4   | vacuum floors                                                                                                                                      |
| Rover + Sweeper            | 78.2 ± 0.1  | 44 ± 6        | 100%          | 1.8%       | 0.1 ± 0.3   | put dishes away, take out trash, fold laundry                                                                                                      |
| Rover                      | 71.9 ± 0.1  | 35 ± 6        | 100%          | 1.6%       | 0.1 ± 0.3   | put dishes away, take out trash, fold laundry, vacuum floors                                                                                       |
| Sweeper                    | 63.1 ± 0.4  | 27 ± 3        | 0%            | 2.1%       | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet                |
| No robots                  | 56.8 ± 0.4  | 17 ± 3        | –             | –          | 0.0 ± 0.0   | clear table, run dishwasher, put dishes away, water plants, serve drinks, take out trash, start laundry, fold laundry, clean toilet, vacuum floors |

Comfort = 100 minus a weighted mess index (dishes, floors, plants, trash, laundry, bathroom, open requests), sampled every simulated minute. Robot specs and skill success rates are illustrative assumptions (see `src/core/robots.ts`).
