# More robots can make things worse

**Context.** In the v0.2 benchmark, 2x Rover + Humanoid + Sweeper fails about 2 jobs a day (vs 0.1 for Rover + Humanoid + Sweeper) and, when robots are 8× slower than a person, scores 87.4 vs 91.6 for the fleet with one rover less.

**Idea.** Find the cause (likely: the second rover claims jobs it can only half do, such as clearing the table when the dishwasher is full, or congestion in the kitchen) and fix the allocator, e.g. score a job by the robot's expected completion time and let a better-suited robot take over.

**Why it matters.** "Adding a robot never hurts" is what a planner should guarantee; the opposite is a real fleet-ops failure mode worth showing.

**Sketch.** Log per-job failure reasons per fleet in the benchmark; add an allocator test with two rovers and a full dishwasher.

**Status.** new. v0.6 data point (robot-friendly apartment, 10 seeds): 1 G1 serves 72% of drinks on time, 2 G1s 65%, 3 G1s 74%; comfort barely moves (94.9 to 95.2)
