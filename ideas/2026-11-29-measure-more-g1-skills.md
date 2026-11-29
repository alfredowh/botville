# Measure more G1 skills, and the left hand

**Context.** v0.3 measures two G1 skills (pick a bowl from the table, place it on a shelf) with the right hand; loading the dishwasher, the fridge door, watering and the rest are still assumed.

**Idea.** Add stations for the dishwasher rack, the hinged fridge door and the sink to `measure/g1`, and measure the left hand instead of mirroring the right.

**Why it matters.** Every measured skill turns an assumed number into evidence, and the hinged door is where humanoid hands most often fail.

**Sketch.** One station builder per catalog type in `g1lib.py`; the same bin format in `skills.json`; Botville already looks skills up by id.

**Status.** new
