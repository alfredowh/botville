# Design the kitchen for the robot you have

**Context.** Measured, the G1 reaches shelves up to 1.3 m; Botville's tall cabinet is used at 1.6 m, so a G1 fleet can never put dishes away.

**Idea.** Add furniture variants with lower shelves (a low cabinet, open shelves, a drawer dishwasher) to build mode, and let the planner suggest the cheapest home change that lets a fleet meet the targets ("move the dishes to a 1.2 m shelf").

**Why it matters.** The deployment question is often not "which robot" but "what do I change in my home"; that is a strong, practical story.

**Sketch.** Catalog entries with their own `REACH_HEIGHT`; a planner pass that swaps one piece of furniture per run.

**Status.** done in v0.5 as robot-friendly furniture (lower cabinet shelves, drinks on the 1.05 m shelf)
