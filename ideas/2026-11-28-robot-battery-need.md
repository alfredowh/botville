# Battery as a robot need

**Context.** Robots in v0.1 never run out of energy; docks are just parking spots.

**Idea.** Each embodiment has a battery capacity and consumption per second moving / working; docks recharge. The allocator must plan charging around household demand.

**Why it matters.** Realistic for deployment planning (a humanoid with 2 h runtime changes the fleet answer), and it maps onto the life-sim "needs" mechanic for agents themselves.

**Sketch.** `battery` field in `RobotState`, a `charge` task with high urgency below 20 %, consumption constants in `RobotSpec` (labelled as assumptions).

**Status.** planned for v0.2
