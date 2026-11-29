# Console error when the fleet is replaced

**Context.** Replacing the fleet (planner "Deploy", build-mode "Reset") logs a React `NotFoundError: Failed to execute 'removeChild'` in the console. Reproduced on the live v0.1.0 page and on v0.2; the page keeps working and robot labels are correct afterwards.

**Idea.** Find which component unmounts out of order (most likely the drei `Html` robot labels when their robot is removed) and fix it, e.g. by keying the robot layer on the simulation instance.

**Why it matters.** No visible effect today, but an uncaught DOM error can turn into a blank page after a library update.

**Sketch.** Headless repro: `__bv.reset(undefined, ["humanoid","sweeper"])` with `?debug`, watch `Runtime.exceptionThrown`.

**Status.** new
