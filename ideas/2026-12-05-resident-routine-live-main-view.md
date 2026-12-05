# A resident who lives in the home: needs, mood, activities, and live physics in the main view

**Context.** User requests (2026-12-05), after v0.8.1. The house view should show the G1 really doing its jobs, in live physics, not only when zoomed in. Today dishes appear on the table at fixed meal times with nobody cooking, so between meals there is nothing to clear; the resident is a figure on the sofa who only asks for drinks (8 game minutes to serve); a day is 16 hours at real-time robot speed, so at 1x little happens and the G1 often stands idle. The user wants a lively life-sim: a person with needs and a mood, doing things all day, and a G1 that always has a queue of jobs. Later the player may direct the person; for now they act on their own.

**Idea.** Decisions taken with the user:

1. **A 30-minute day.** In the app a 16-hour day (07:00 to 23:00) lasts 30 real minutes at 1x (about 32 game seconds per real second). The G1's movements and physics stay real-time, so it is visibly doing something at 1x and its jobs queue up. The benchmark keeps today's realistic day for now, so its published numbers stay comparable; moving it to the new household is asked before the release.
2. **Needs and a mood (original names, the mechanic of the genre).** The resident has needs that run down and are restored by activities: hunger, thirst, energy, fun, bladder, hygiene. Their **mood** (from miserable to very happy) is the sum of **mood reasons**, each with a value and a time it fades: a tidy home +, a messy kitchen or full trash -, a dirty toilet -, a good meal +, slept well +, low needs -, waiting for a drink - (growing while they wait), a drink served promptly +, having to fetch it themselves -.
3. **Mood is the main score.** The Home card shows the resident's mood and its reasons, and the needs as bars; tidiness becomes one reason among others.
4. **Activities, chosen by the resident from their needs:** cook and eat (fridge, cutting board and knife at the counter, pot on the stove, plate, cup and cutlery at the table, leaving them all to clean up), drink (asks the G1 from the sofa; fetches it themselves if it takes far too long), sleep (bed at night, naps), TV on the sofa and reading at the bookshelf (fun), toilet and bath (bladder, hygiene; dirty the toilet, leave towels), going out (work or shopping; comes back with groceries for the G1 to put into the fridge). Their own actions are timed animations with real objects, no physics.
5. **Live physics for the selected G1 in any camera** at 1x: every measured job of the selected G1 runs live (MuJoCo WebAssembly); at faster speeds, and for other G1s, the recorded rollouts play.
6. **Real-looking objects modelled in code** (three.js shapes; no downloaded models): watering can, plate, bowl, cup, cutlery, knife, cutting board, pot, pan, food, towel, grocery bag, at the sizes the physics uses.
7. **Order:** v0.8.1 (phone fixes, released), v0.9 the two-handed watering (with real carried items, the resident figure, robot-friendly default homes), then this.

**Why it matters.** The pitch is supervising a robot at the level of jobs; seeing the jobs come from somebody's day, and the person's mood answer how well the G1 keeps up, is the game. It also makes the counter a real benchmark: a knife and a flat board are hard grasps.

**Sketch.**

- _Core (`src/core`, deterministic, tested):_ a game clock scale (app: 32x; benchmark: 1x); a `Resident` with needs, mood reasons and a utility-based choice of the next activity (restore the lowest needs, weighted by distance and time of day); grid paths, the resident a moving obstacle in the robots' space-time plans; typed items on furniture (plate, cup, fork, knife, board, pot, towel, groceries) instead of a dish count; jobs generated from them (clear the table, clear the counter, wash the pot, clean the toilet, take towels, put groceries away, serve a drink).
- _Measured skills (`measure/g1`):_ programs for a knife (thin handle) and a cutting board (flat: slide to the counter edge and grip the overhang, or a side pinch); 20 seeds per situation, perception noise as for watering; live scenes for each. Until measured, those jobs use assumed rates, labelled as such.
- _Live physics:_ start the live attempt for the selected robot at 1x regardless of camera.
- _UI:_ the Home card as the resident's mood with reasons and need bars; a walking resident with poses for cutting, stirring, eating, sleeping, reading, sitting.
- Gates: unit tests for needs, mood and activity choice and for job generation; live tests for new skills; docs; the benchmark question before release.

**Status.** done in v0.9.0 (Mika with needs, mood and activities on the 30-minute day; live physics at 1x; real items; the mood benchmark beside the comfort one), and the knife and the cutting board measured since (v0.10 work: 20/20 each at the house's 0.9 m counter; the knife runs live, the board plays its recorded rollout). The pot and washing up stay assumed.
