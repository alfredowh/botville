# Benchmark: what one G1 does for a home

`npm run bench` simulates whole days for each home and fleet and writes [`results/`](results/). Every number here comes from the latest logged run, [`results/benchmark-v0.10.3.md`](results/benchmark-v0.10.3.md), at commit `13b1e20`: 10 simulated days per setup (5 per home and for the mood). The G1's measured skills come from [`measure/g1`](../measure/g1/README.md); its speed, battery, work time, every unmeasured skill and the residents' needs and mood are assumptions ([assumptions](assumptions.md)). Any change to needs rates, comfort weights or specs invalidates these numbers until the benchmark is re-run.

## The furniture decides

In the starter apartment as furnished for people, a G1 lifts home comfort from **60.2 to 72.7** but serves **no drinks** and leaves clean dishes and the trash: the cabinet (1.6 m), the drinks shelf (1.2 m) and a full 6 kg bag are out of its measured reach (1.1 m) and payload (3 kg).

With robot-friendly furniture (drinks on the 0.75 m shelf, where the G1 takes a can 18 times in 20), the same G1 keeps the home at **95.7** and brings **99%** of drink requests on time.

![The G1 in three homes: average comfort, as furnished vs robot-friendly](images/homes.svg)

## The household's mood

In the two-person household as played in the app, one robot-friendly G1 lifts the household's mood from **45.6 to 55.0** in the starter apartment (two G1s: 60.4). In the family house, 45.9 to 54.6 (two: 59.6); in the small studio, 42.4 to 47.0 ± 5.4 (two: 48.3). It picks up the knife and the cutting board after cooking, both **20/20** in physics at the 0.9 m counter, and waters plants on a stand (pot rim at 0.5 m) 20 times in 20, where a floor pot succeeded 9 times in 20.

Changed since v0.10.1: robot-friendly plants are on a stand; comfort is unchanged; the mood with one robot-friendly G1 rises in the starter apartment (53.9 to 55.0) and the family house (52.5 to 54.6) and in the studio stays within its spread (48.7 to 47.0 ± 5.4). Since v0.9 the mood benchmark has two residents (the household's mood is their mean) whose activities at home take twice as long, so its numbers are not comparable with v0.9's.

## The measured skills

Eleven household skills of the G1 are programs (code as policy) run 20 times per situation in MuJoCo physics. The game looks up the situation in your home (shelf height, bag weight, where the dish is) and draws the outcome from those rollouts.

![Seven G1 skills in MuJoCo, and the limits: a 1.2 m fridge shelf, a full bag in a 0.7 m bin](images/g1-skills-sheet.png)

The full table (situation, rollouts ok, motion time, main failure) is in the [results](results/benchmark-v0.10.3.md#the-g1s-measured-skills-in-botvilles-homes); the method and its simplifications in [`measure/g1`](../measure/g1/README.md).

## Live physics against the measurement

On the same script, the browser physics matched the Python MuJoCo of the measurements (measured in v0.7): wrist within 4.8 mm, bowl within 0.01 mm, at real time. `npm run bench:live` checks every live scene's program in Node; it agrees with the measurement in 37 of 51 situations, and 45 of 51 run live in the house; the others play the recorded rollout ([parity](results/live-parity.md), logged at commit `f52e695`).

Earlier versions compared mixed fleets with assumed robots and prices; their results stay in [`results/`](results/) and the [changelog](../CHANGELOG.md).
