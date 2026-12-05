# Live physics vs measurement

Generated 2026-12-05 at commit `9cbc461` + uncommitted changes (the v0.8 work in progress) by `npm run bench:live` (8 seeds per scene, 671 s).

Live: the skill programs in MuJoCo WebAssembly with the live simplifications (pelvis and legs rigid, waist on springs, the hand follows a weld target without motor torque limits), judged by the measurement's rule. Measured: 20 rollouts per bin with whole-body IK and motor limits (measure/g1). Simulation results, not a real robot.

**30 of 39 bins agree** (live and measured both succeed in at least half the runs, or both do not). **35 of 39 run live in the house**: all but those where live physics fails what the measurement mostly does; there the measured rollout plays.

| Skill         | Situation                                   | Live ok | Measured ok | Live in the house | Live failures                                                                                             |
| ------------- | ------------------------------------------- | ------- | ----------- | ----------------- | --------------------------------------------------------------------------------------------------------- |
| pickDishes    | forwardM 0.25, lateralM 0, surfaceH 0.75    | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.25, lateralM 0.15, surfaceH 0.75 | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.25, lateralM 0.3, surfaceH 0.75  | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.35, lateralM 0, surfaceH 0.75    | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.35, lateralM 0.15, surfaceH 0.75 | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.35, lateralM 0.3, surfaceH 0.75  | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.45, lateralM 0, surfaceH 0.75    | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.45, lateralM 0.15, surfaceH 0.75 | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.45, lateralM 0.3, surfaceH 0.75  | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.55, lateralM 0, surfaceH 0.75    | 8/8     | 19/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.55, lateralM 0.15, surfaceH 0.75 | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.55, lateralM 0.3, surfaceH 0.75  | 8/8     | 20/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.65, lateralM 0, surfaceH 0.75    | 8/8     | 8/20        | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.65, lateralM 0.15, surfaceH 0.75 | 8/8     | 12/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.65, lateralM 0.3, surfaceH 0.75  | 8/8     | 17/20       | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.75, lateralM 0, surfaceH 0.75    | 8/8     | 1/20        | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.75, lateralM 0.15, surfaceH 0.75 | 8/8     | 0/20        | yes               | –                                                                                                         |
| pickDishes    | forwardM 0.75, lateralM 0.3, surfaceH 0.75  | 8/8     | 0/20        | yes               | –                                                                                                         |
| putAwayDishes | shelfH 0.9, standoffM 0.28                  | 0/8     | 20/20       | no                | line 10: unreachable: pad from its target, wrist off                                                      |
| putAwayDishes | shelfH 1.1, standoffM 0.2                   | 0/8     | 20/20       | no                | line 5: unreachable: pad from its target, wrist off                                                       |
| putAwayDishes | shelfH 1.3, standoffM 0.2                   | 0/8     | 0/20        | yes               | line 5: unreachable: pad from its target, wrist off                                                       |
| putAwayDishes | shelfH 1.5, standoffM 0.2                   | 0/8     | 0/20        | yes               | line 5: unreachable: pad from its target, wrist off                                                       |
| putAwayDishes | shelfH 1.6, standoffM 0.2                   | 0/8     | 0/20        | yes               | line 5: unreachable: pad from its target, wrist off                                                       |
| putAwayDishes | shelfH 1.8, standoffM 0.2                   | 0/8     | 0/20        | yes               | line 5: unreachable: pad from its target, wrist off                                                       |
| takeDrink     | shelfH 0.45, standoffM 0.28                 | 0/8     | 0/20        | yes               | line 7: unreachable: pad from its target, wrist off; line 10: unreachable: pad from its target, wrist off |
| takeDrink     | shelfH 0.75, standoffM 0.2                  | 8/8     | 18/20       | yes               | –                                                                                                         |
| takeDrink     | shelfH 1.05, standoffM 0.2                  | 8/8     | 7/20        | yes               | –                                                                                                         |
| takeDrink     | shelfH 1.2, standoffM 0.28                  | 0/8     | 0/20        | yes               | line 6: unreachable: pad from its target, wrist off; line 7: unreachable: pad from its target, wrist off  |
| takeDrink     | shelfH 1.35, standoffM 0.2                  | 0/8     | 0/20        | yes               | line 6: unreachable: pad from its target, wrist off                                                       |
| takeDrink     | shelfH 1.5, standoffM 0.2                   | 0/8     | 0/20        | yes               | line 6: unreachable: pad from its target, wrist off                                                       |
| serveDrink    | handH 0.6                                   | 8/8     | 20/20       | yes               | –                                                                                                         |
| serveDrink    | handH 0.7                                   | 8/8     | 20/20       | yes               | –                                                                                                         |
| serveDrink    | handH 0.85                                  | 8/8     | 20/20       | yes               | –                                                                                                         |
| loadDishes    | rackH 0.25                                  | 0/8     | 20/20       | no                | line 6: unreachable: pad from its target, wrist off                                                       |
| loadDishes    | rackH 0.4                                   | 8/8     | 20/20       | yes               | –                                                                                                         |
| loadDishes    | rackH 0.55                                  | 8/8     | 20/20       | yes               | –                                                                                                         |
| unloadDishes  | rackH 0.25                                  | 0/8     | 18/20       | no                | line 7: unreachable: pad from its target, wrist off                                                       |
| unloadDishes  | rackH 0.4                                   | 6/8     | 20/20       | yes               | line 11: unreachable: pad from its target, wrist off                                                      |
| unloadDishes  | rackH 0.55                                  | 6/8     | 16/20       | yes               | no grasp: the bowl was not picked up; line 11: unreachable: pad from its target, wrist off                |
