# A better can grasp from the fridge

**Context.** v0.6 benchmark ([results](../docs/results/benchmark-v0.6.0.md)): in the robot-friendly apartment one G1 keeps comfort at 94.9 but serves only 72% of drink requests on time, and a second or third G1 does not help (65%, 74%). The measured program takes a can from the 1.05 m fridge shelf 7 times in 20; the shelves in the measurement are 30 cm apart, so the palm-down pinch has little room above the can.

**Idea.** Measure a second grasp for the fridge: a side grasp around the can, or the palm-down pinch with the drinks on a pull-out tray (a robot-friendly variant), and keep whichever the rollouts favour per situation.

**Why it matters.** It is the one number that limits the headline: drinks on time. It also shows the point of Botville in one picture: the grasp, not the fleet size, decides.

**Sketch.** New program in `measure/g1/programs` (side grasp with the Dex3 hand, or a tray at 1.05 m), 20 rollouts per shelf height; export to `src/data/g1/skills.json`; if a tray is used, a second fridge variant in `catalog.ts` `FRIENDLY`. Re-run the benchmark.

**Status.** new
