# Residents as moving agents

**Context.** The resident in v0.1 is a static figure on the sofa that issues requests.

**Idea.** Residents walk a daily schedule (kitchen at meals, bathroom, bed), occupy cells in the reservation table, create needs where they are, and robots must avoid and yield to them.

**Why it matters.** Human-aware navigation and "don't vacuum where someone sleeps" constraints are core to home robots; it also makes the scene feel alive.

**Sketch.** Residents are agents with highest priority in cooperative A*; rooms get quiet hours; needs spawn at the resident's location.

**Status.** planned for v0.8
