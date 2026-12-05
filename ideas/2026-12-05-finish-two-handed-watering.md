# Finish the two-handed watering (fill the can, water the plant)

**Context.** The watering tasks are built but not yet committed (working tree on `main` after `509b422`). Filling is two-handed: the right hand holds the watering can under the tap while the left pushes the tap lever down. Watering tips the can over the pot. Both are code-as-policy programs (`measure/g1/programs/fill_watering_can.py`, `water_plant.py`), measured in MuJoCo with perception noise on where the tap, lever and pot are seen (1.5 cm sideways, 0.5 cm in height). They run in live physics with both arms; water is tracked as quantities (litres in the can, poured, spilled) with assumed rates, not simulated as fluid. The measurement (20 seeds per bin, dev run 2026-12-05, written to `src/data/g1/skills.json`, not yet committed) gave:

| Skill      | Bin        | ok  | miss | collision | unreachable |
| ---------- | ---------- | --- | ---- | --------- | ----------- |
| fillWater  | sink 0.8 m | 3   | 7    | 10        | 0           |
| fillWater  | sink 0.9 m | 8   | 3    | 4         | 5           |
| fillWater  | sink 1.0 m | 0   | 0    | 0         | 20          |
| waterPlant | pot 0.3 m  | 9   | 6    | 0         | 5           |
| waterPlant | pot 0.5 m  | 20  | 0    | 0         | 0           |
| waterPlant | pot 0.7 m  | 20  | 0    | 0         | 0           |

A dry re-run of serveDrink and takeDrink reproduced their logged counts exactly, so the shared library changes leave the older skills unchanged.

**Idea.** Make the fill robust and close the release gaps. Three tests fail after `export_live.py`:

1. `the live gate`: `public/live/parity.json` must be regenerated (`npm run bench:live`).
2. `fills the can` (live, sink 0.9 m): the left hand ends 2.5 cm from its lever target, wrist 10 degrees off, at program line 13 (the push).
3. `homes`: with watering on its measured rates the default fleet's day is 70.9 comfort against the test's bar of no robots + 10 (71.0).

**Why it matters.** Filling fails mostly by collision: with the noisy tap position the can hits the tap arm on the way under it. A fill that works 3 to 8 times in 20 drags the whole house down, so it is the next thing to improve, and nothing of the watering ships until it is complete and tested.

**Sketch.**

- Fill program: come in under the tap lower and from further out, with more clearance from the tap arm, then rise to the outlet; give the left hand a target it can reach live at 0.9 m (or a looser live acceptance for the left hand).
- Re-measure (`uv run python measure.py --skills fillWater waterPlant`), format `skills.json`, `uv run python export_live.py`, `npm run bench:live`, `npm test`.
- Re-run `npm run bench`; decide with the user whether the homes test bar stays at +10 if watering is still weak.
- Fill in the numbers: CHANGELOG (`RESULTS_PLACEHOLDER`), `measure/g1/README.md` results tables, `docs/results`.
- Look at a fill and a water attempt in the Side view; commit; then the v0.8.0 release.

**Status.** done in `d98732a` (filling 9/20 and 10/20 at 0.8 and 0.9 m, watering 20/20 at 0.5 and 0.7 m and 9/20 on the floor; tests green); ships with v0.9, which still needs the benchmark re-run (measured watering changes the house's results).
