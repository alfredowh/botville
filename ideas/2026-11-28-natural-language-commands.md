# Natural-language commands

**Context.** Commands are click menus.

**Idea.** "Make the house ready for guests at 18:00" -> an LLM proposes a job plan over the existing tasks, validated against preconditions and embodiment limits before execution; the user approves.

**Why it matters.** High-level supervision is the product thesis; language is the natural interface for it.

**Sketch.** Tool schema = task defs + targets; planner output is a list of `command()` calls; refuse anything the simulator rejects. Needs an API key decision (ask the user).

**Status.** planned for v0.10
