# Import a scanned room (twinkit)

**Context.** Build mode only offers catalog furniture.

**Idea.** Import a room scan: floor plan (e.g. RoomPlan-style parametric layout) into rooms/walls, and objects as catalog matches or scanned meshes via `../twinkit` sim-ready assets.

**Why it matters.** "Deploy robots into _your_ home" is the strongest hook; the fleet planner becomes a pre-purchase tool.

**Sketch.** Converter `scan -> Layout` (snap to grid, match object classes to catalog types, keep mesh for rendering). Articulation (doors, drawers) stays the hard part.

**Status.** planned for v0.10
