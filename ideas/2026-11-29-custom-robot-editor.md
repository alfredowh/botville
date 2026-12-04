# Custom robot editor

**Context.** The three embodiments are hard-coded in `src/core/robots.ts`.

**Idea.** Create a robot from a spec sheet (speed, reach, payload, arms, capabilities, battery, price) in the UI; import/export as JSON; use it in play and in the planner.

**Why it matters.** Lets people test the robot they are considering (or building) in their own home.

**Sketch.** `RobotSpec` validated from JSON; fleet stores spec ids plus custom specs in the layout/save; source badge "from spec sheet".

**Status.** planned for v0.8 (open robot & skill library; Botville is G1-only since v0.6)
