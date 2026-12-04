# Robot cost in the fleet planner

**Context.** The v0.1 planner ranks fleets by comfort only; a three-robot fleet and a two-robot fleet tie at 93.6.

**Idea.** Give each embodiment an assumed purchase price (and later running cost) and rank fleets by "cheapest fleet above a comfort target", with a comfort vs. cost Pareto plot.

**Why it matters.** "Which robots should I buy?" is a cost question; ties on comfort are broken by price.

**Sketch.** `price` in `RobotSpec` (labelled as assumption); `FleetSummary.cost`; planner sorts by target-met then cost.

**Status.** done in v0.2; removed in v0.6 (G1 only: no prices, no fleet ranking)
