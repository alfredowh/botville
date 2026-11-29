# Physics-backed skills (MuJoCo) behind the same interface

**Context.** Skills are symbolic: duration + assumed success rate. The interface was designed so a backend can be swapped per skill.

**Idea.** For one skill (e.g. open fridge door, pick dish), run a MuJoCo rollout (WASM in the browser, or server-side) and use its measured success rate and duration instead of the assumption. Show "assumed" vs "measured" badges in the UI.

**Why it matters.** Turns the illustrative numbers into evidence, one skill at a time, and connects to ANTS (adversarially hardened skills).

**Sketch.** `SkillBackend` interface: `estimate(spec, objState) -> {duration, pSuccess, source}`; default symbolic backend; MuJoCo backend fed by twinkit scene exports.

**Status.** done in v0.3 (G1: table picking and shelving measured; other skills still assumed)
