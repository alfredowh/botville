# Teach a new skill from an egocentric video (ANTS)

**Context.** The skill library is hand-written.

**Idea.** Record yourself doing a task, convert it with ANTS into a policy, harden it in simulation, and register it as a new affordance on an object type.

**Why it matters.** Closes the loop of the original vision: skills from one demonstration, shared through the library.

**Sketch.** Skill registry loaded from data; a skill entry points to a backend (symbolic, physics, learned policy) and declares preconditions/effects.

**Status.** planned for v0.12
