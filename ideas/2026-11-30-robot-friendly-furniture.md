# Robot-friendly furniture variants

**Context.** v0.5 replaced the assumed humanoid (1.9 m reach, 12 kg payload) with the measured G1. Its palm-down top pinch reaches shelves only up to about 1.1 m, it lifts at most 3 kg clear of a bin, and a full bag cannot come out of Botville's 0.7 m bin at all. So jobs at the 1.6 m cabinet, the 1.2 m drinks shelf and the trash bin have no robot that can do them.

**Idea.** Let the player adapt the home: furniture variants in build mode, such as a low cabinet with shelves at 0.9 and 1.1 m, a fridge with drinks on the middle shelf (1.05 m) and a small 0.45 m bin emptied more often. Each variant has a cost (less storage, more trips), and the fleet planner shows what it unlocks.

**Why it matters.** It turns a measured limit into a design decision people make in their own home, the core loop of the game. "Change the home or buy a different robot" is also the real decision for early home robots.

**Sketch.** Make the shelf, rack or bin height an object property (`state.shelfH`, `state.binH`) instead of a constant per type; `situationFor` reads it, and the build panel offers the variants. The measured bins already cover these heights.

**Status.** done in v0.5 (cabinet, fridge, wardrobe, bin variants); visible green frame in v0.6, wardrobe variant removed with laundry
