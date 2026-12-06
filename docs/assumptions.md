# Assumptions

Botville models what the G1 can do in a home, not how motors move. Every number below is either measured in physics (and says so) or an assumption chosen to be plausible and shown in the UI; changing one changes the results, so the benchmark is re-run whenever one changes ([evaluation rules](releases.md)).

## Household workload

**Principle:** each skill has the time a **person** needs for it; a robot takes that time multiplied by its work factor.

- **Chores modelled (since v0.6):** dishes (clear the table, run the dishwasher, put dishes away), watering plants, taking out the trash, cleaning the toilet, and bringing drinks on request. Floors and laundry were modelled until v0.5 and removed with the Sweeper; cooking was never modelled.
- **Check:** a reference person (walking 1.3 m/s, two hands, reaching everything) doing all the starter apartment's jobs needs about half an hour a day ([benchmark](results/benchmark-v0.6.0.md#workload-calibration)); a unit test keeps it between 20 and 60 minutes. For scale, the American Time Use Survey 2024 reports 0.62 h of housework and 0.13 h of kitchen and food cleanup per person per day for all chores ([BLS ATUS Table 1](https://www.bls.gov/news.release/atus.t01.htm), [A-1 table](https://www.bls.gov/tus/tables/a1-2024.pdf)); the v0.2 calibration matched about 90 minutes for two adults with floors and laundry included.
- **Person times per attempt** (`src/core/skills.ts`): seconds for quick actions (open the fridge 3 s, take a drink 5 s), half a minute for loading or unloading a dishwasher batch, 2 minutes to take a trash bag outside, 5 minutes to clean the toilet.
- **Frequencies** (`src/core/needs.ts`, unchanged since v0.1): three meals with 4 dishes each, groceries at 17:00, drink requests about every 75 minutes between 09:00 and 22:00 with an 8-minute deadline, plants, toilet and trash building up per hour.

## Robots of earlier versions

Until v0.4 Botville had an archetype humanoid, and until v0.5 a Rover (one-arm mobile manipulator) and a Sweeper (robot vacuum), all with assumed numbers and prices, plus a fleet planner that ranked fleets by price. v0.6 keeps only the G1, whose household skills are measured; the old robots' numbers are in the [v0.5 assumptions](https://github.com/alfredowh/botville/blob/df201d0/docs/assumptions.md) and their results in [`results/`](results/).

## The measured G1 (v0.5)

The G1 is a real robot model (Unitree G1, 29 joints and Dex3 hands, from `unitree_rl_gym`), not an archetype. Eleven of its skills are **measured**; the rest are assumed.

- **Measured, as programs:** each skill is a short Python program (code as policy) on a small robot API with the ANTS palm-down top pinch, run in MuJoCo with 20 seeded rollouts per situation (`measure/g1/README.md`): pick a bowl from the table, put it on a shelf, take a can from the fridge, set it down by the sofa, load and unload the dishwasher rack, lift a trash bag out of a bin. Botville looks up the situation in the home (where the dish is, the shelf, rack or bin height, the bag's weight). The outcome (ok, missed, hit the furniture, out of reach) and the motion time come from those rollouts; an attempt that moves several dishes takes the measured time once per dish.
- **Measured spec:** reach is the highest shelf with any success (1.1 m), payload the heaviest bag lifted clear in at least half the rollouts (3 kg); the arm's motor torque limits decide the payload.
- **Simplifications of the rollouts:** legs kinematic (no balance, no stepping during a skill), weld grasp assist (no slip, no finger forces), right hand only (mirrored for the left side), rigid items (the trash bag is a box with a tie), perception noise 1.5 cm (head camera) or 0.5 cm (wrist camera, assumed), motion time only (no perception or planning time).
- **Assumed for the G1:** walking 0.6 m/s, 2 h battery and 1.5 h charge, 4× a person's time and 90% success for the skills that are not measured (watering, the toilet, the fridge door, the dishwasher button, carrying the bag outside).
- **Work factor.** Autonomous manipulation is still several times slower than a person. Published data points: the SpeedFolding system (UC Berkeley and KIT, 2022) folds 30 to 40 garments an hour, about 90 to 120 s each ([NPR](https://www.npr.org/2022/10/22/1130552239/robot-folding-laundry), [Popular Science](https://www.popsci.com/technology/laundry-folding-robot/)); a humanoid company demo (Figure 02) folded towels at about 22 s each ([AOL](https://www.aol.com/watch-figure-02-humanoid-fold-120000651.html)), while a person needs a few seconds per towel. That spans roughly 3× to 10× slower; Botville uses 4× and the benchmark sweeps 2× to 8×.
- **Battery.** Runtime while active; standing drains a tenth of that. Typical of small humanoids, not a product figure.

## Robot-friendly furniture (v0.5)

Botville's furniture is sized for a person: the cabinet is used up to 1.6 m, the drinks stand on the fridge's 1.2 m shelf, and the kitchen bin is 0.7 m tall with 6 kg bags. Each of these pieces has a robot-friendly variant the player can switch on (its info popup; the popup says which variant a piece is): dishes on the shelves up to 1.1 m, drinks on the 0.75 m shelf (the 1.05 m shelf until v0.8: the G1 succeeds there 7/20, at 0.75 m 18/20), a small 0.45 m bin with 3 kg bags, and (since v0.10.2) plants on a low stand with the pot's rim at 0.5 m, where the G1 waters 20/20 instead of 9/20 on the floor. Since v0.9 homes in the app start robot-friendly. The variants cost nothing in the simulation (storage space and more frequent emptying are not modelled).

## Handing a drink over (v0.8 work)

The resident on the sofa holds out an open palm (9 x 8 cm) at 0.7 m (`PALM_H`, assumed for a seated adult reaching out); the G1 sets the can upright into it and lets go. The person is a static figure in the measurement: they do not grip, move or react, so the handover is measured as "the can stands on the palm within 2.5 cm of its centre". Measured palm heights 0.6, 0.7, 0.85 m.

## Watering, two-handed (v0.8 work)

Water is tracked as quantities, not simulated as fluid (`measure/g1/g1lib.py` `Water`, the same rules in the browser's live physics). All rates and sizes are assumed:

- **Watering can:** 1.5 l, 0.3 kg empty, a handle bar across the top (the grasp feature), a fill opening (2.5 cm radius) in front of it and a spout. Its mass is its own plus the water's (1 kg per litre), so a full can loads the arm.
- **Sink:** a 0.6 x 0.6 m counter at 0.8, 0.9 or 1.0 m (the house's sink is 0.9 m), a gooseneck tap whose outlet hangs 0.26 m over the basin, and a spring-loaded push lever on the counter left of the basin (about 6 N at its tip when fully down). Water runs at up to 0.15 l/s while the lever is pushed down. It goes into the can when the can's opening is under the outlet (within 2.5 cm of the stream's line) and the can is within 30 degrees of upright; otherwise it goes into the sink.
- **Filling** is two-handed: the right hand holds the can under the tap, the closed left hand pushes the lever. It counts when the can holds at least 0.8 l, is held upright, and the tap is off again.
- **Pouring:** the can pours from its spout once tipped toward it past a start angle that grows as it empties (0 degrees full, 70 degrees empty), at 0.015 l/s per degree beyond that (at most 0.3 l/s). Water that falls from the spout tip into the pot (within the pot's 11 cm radius less 1.5 cm, above the soil) counts as poured; anywhere else it is spilled. The leaves are soft (the can may reach in under them). Watering counts when at least 0.5 l went into the pot, at most 0.15 l was spilled, and the can is held upright again. Pot rims at 0.3 m (the house's plant) and 0.5 and 0.7 m (on a stand).
- **Seeing:** the robot sees the tap's outlet, the lever and the pot with the head camera's noise (1.5 cm sideways, 0.5 cm in height), drawn for every attempt, and it feels how much water the can holds.

## Live physics (v0.8 work)

Live attempts in the house run the measured situation in MuJoCo WebAssembly with two simplifications: the pelvis, legs and idle left arm are rigid (the waist on springs), and the hand follows a weld target (no whole-body IK, no motor torque limits). In the two-handed filling, the left arm is simulated too, its closed hand following a second weld target; the left hand "rests" by going back to where it started. Perception noise, the grasp rule, the reach check and the end-state rule are the measured ones, with one difference: the live check looks at where the hand ends up (the measurement checks the IK solution, which contact cannot make unreachable), so a left-hand move that ends pressing on something (the lever at its stop) counts as arrived, and the left hand gets 3 cm instead of 1.5 cm. Where this changes the outcome (the measured IK leans or bends the knees), the measured rollout plays instead ([parity](results/live-parity.md)); at the fridge's 1.05 m shelf live physics is more forgiving than the measurement.

## The resident and the household clock (v0.9)

In the app residents live in the home; the comfort benchmark keeps the household above (fixed meal times, random drink requests) and real time.

- **Two residents (since v0.10):** Miko and Mika live together by default (both prompt engineers at agAIn; names and occupations are the player's to change, and one of them may move out). Each has their own needs, mood and day; the household's mood, the main score, is the mean of theirs. The toilet, the bath, the stove, the counter and the bookshelf are used by one person at a time (the other picks something else, or waits a little); the sofa, the bed and the table are shared. One cooks at a time, one goes shopping at a time, and one drink request waits on the sofa at a time (the other gets their own drink). The night passes quickly only once everyone is asleep, and the house fast-forwards only while everyone is out. Their morning needs differ a little (Miko: hunger 55, thirst 70, energy 90, fun 60, bladder 75, hygiene 70; Mika: 70, 55, 85, 70, 60, 80), so they do not move in lockstep.

- **Clock:** the household runs 32 times faster than physical time by day (a 16-hour day in 30 real minutes at 1x) and 255 times while the resident sleeps (a night in about 2 minutes). Physical motion stays real time: walking, and every measured skill (replayed or in live physics). Assumed skills are timers, so in the app they take their time on the household clock, like the resident's own activities. An unanswered help request times out after 1 real minute in the app (5 minutes in the benchmark).
- **Needs** (0 to 100, `src/core/resident.ts`), points lost per household hour while awake: hunger 11, thirst 16, energy 5.5, fun 9, bladder 14, hygiene 4.5; asleep, energy recovers 14 per hour and the rest run down at 0.3 times; away, at 0.5 times.
- **Activities** and their household durations (since v0.9.1 everything at home takes twice the minutes listed here, `HOME_PACE` in `src/core/resident.ts`, so each activity stays on screen long enough to watch; the needs it restores are the same, spread over the longer time; work and shopping keep their hours): cooking (fridge 2 min, cutting 8 min, stove 14 min, eating 16 min; restores hunger 75; leaves a plate, cup and cutlery on the table, the cutting board and knife on the counter, the pot on the stove), asking for a drink from the sofa (restores thirst 65 when brought; after 45 minutes of waiting they fetch it themselves), sleeping (from 22:30 until morning, or a nap when energy is low), TV (40 min, fun 45; where there is no TV, relaxing on the sofa, 30 min, fun 25), reading (30 min, fun 32), the toilet (4 min; dirties the toilet a little), a bath (20 min, hygiene 100; leaves a towel), work (3 hours from about 09:00), shopping when food or drinks run low (1 hour; groceries left at the door). They choose the activity that best restores their lowest needs, with a little seeded randomness. On the sofa, in bed or in the bath they are on the furniture, so a robot may stand in front of it (to hand over a drink); a robot standing still where they need to walk steps aside.
- **Mood** = 50 + the sum of its reasons, 0 to 100: low needs (-6, or -14 when very low), a messy kitchen (-3 and -1.5 per item, at most -12), overflowing trash (-5), a dirty toilet (-6), wilting plants (-3), a towel lying around (-3), groceries not put away (-2), a tidy home (+10), waiting for a drink (nothing for 10 minutes, then -1 per 4 minutes, at most -12); for a few hours after: a good meal +12, a drink brought within 20 minutes +10 (later +5), having to get it themselves -8, slept well +10, a bath +8, fun +5 or +6.
- **New jobs, assumed skills** (person time; the knife and the board are measured for the G1 since v0.10): pick up the knife (3 s), the board (5 s) and the pot (4 s), wash up at the sink (30 s), hang up a towel (6 s), take the groceries (5 s, 3 kg) and put them into the fridge (25 s).

## The knife and the cutting board (v0.10)

- **What the resident leaves after cooking** is measured for the G1: the knife lying across the cutting board (turned 20 degrees), the board flat on the counter 5 cm in from its front. Sizes: the knife's handle 10 x 2.4 x 2 cm and a 14 cm blade (0.15 kg), the board 30 x 20 x 1.8 cm (0.6 kg).
- **Assumed:** the head camera sees which way a knife or board points within 5 degrees (the wrist camera within 2); the board slides on the counter with a friction of 0.35 (oiled wood on laminate) while the hand grips it with 1.0; a pinch holds an elongated item only when it closes across it, within 30 degrees.
- **Measured** ([measure/g1](../measure/g1/README.md), results): the knife 20/20 at the house's 0.9 m counter, the board 20/20 there (14/20 at 0.8 m, 1/20 at 1.0 m). In live physics the knife reproduces this; the board does not (live, the body is held still and the edge pinch needs the torso to lean), so it plays the recorded rollout.
- The pot, washing up, the towel and the groceries stay assumed.

## Teleop and Drive

- **Teleop** (taking over the hand in live physics) has the live simplifications above: the body is held still. Webcam hand tracking uses a 2D camera, so depth comes from the hand's apparent size. No success rates from human operators are reported yet, and it has not been tried with a real gamepad or a person at a webcam.
- **Drive** poses the model, it does not simulate it: walking moves one floor tile at a time on the grid, the walk-mode arms are a gesture, and Hands mode bends the arm with inverse kinematics on the model (shoulder and elbow within the G1's joint limits from Unitree's MJCF, the wrist within its limits), without contact, dynamics or the measured grasp.

## Policies (not physical facts, design choices)

- Battery: charge below 30%, charge to 95%, free for jobs above 60%, drop a job below 10%.
- Preemption: only for urgent jobs (drink requests); see [architecture](architecture.md).

## What is not modelled

Floors, laundry, tidying clutter, stairs, doors that need opening, the resident's own actions as physics (they are timed animations), and the physics of every skill except the G1's eleven measured ones (and water is quantities, not fluid).
