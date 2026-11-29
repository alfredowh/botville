# Smaller first load

**Context.** The v0.1 bundle is ~1.25 MB (three.js + drei), ~340 kB gzipped.

**Idea.** Import only needed drei pieces, lazy-load the fleet planner and build panel, split vendor chunks.

**Why it matters.** Faster first paint for people clicking a LinkedIn link on mobile.

**Status.** partly done in v0.4: planner, build panel and help load on first use (about 14 kB); three.js still dominates the 375 kB first load
