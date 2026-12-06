# Changelog

## [Unreleased]

## [0.10.5] - 2026-12-06

When everyone leaves, the speed buttons switch to Fastest, and you can slow it down. Benchmark ([v0.10.5](docs/results/benchmark-v0.10.5.md), commit `fac46fe`): identical to v0.10.4 (app-only change).

- **Speed up while everyone is out, under your control:** when the last resident leaves for work or shopping, the speed switches to Fastest (×100, the button lights up; it was a fixed ×10 the speed buttons could not change). Press Normal or Fast to slow it down. When someone comes home, your speed from before returns, unless you changed it meanwhile. The chip under the mood shows while it runs at Fastest; switch it off in Settings, Time.

## [0.10.4] - 2026-12-06

The drink request is centred over the person asking. Benchmark ([v0.10.4](docs/results/benchmark-v0.10.4.md), commit `1e27135`): identical to v0.10.3 (app-only change).

- **The drink request, centred:** the speech bubble with the glass now sits centred above the person asking, over their mood orb, with its tail straight down (it sat up and to the right, like the thought bubbles, and looked off centre). Thought bubbles stay beside the head.

## [0.10.3] - 2026-12-06

Drive the hands in 3D, a living logo, a loading screen only when needed, and a layout checked on 15 screen sizes. Benchmark ([v0.10.3](docs/results/benchmark-v0.10.3.md), commit `13b1e20`): identical to v0.10.2 (app-only changes; the simulation is untouched).

- **A living logo that tucks the toolbar away:** the Botville logo (a house whose window is a robot face, no antenna any more) sits in the toolbar box; its face looks around and its eyes blink, here and on the loading screen (one seamless 7-second loop). Click it to tuck help, settings, sound and the bag away, and again to bring them back; phones start with them tucked away (the Home card needs the room), wide screens with them out, and your choice is kept.
- **Fits every screen (checked):** the toolbar and the Home card share one row with a gap and the card shrinks to fit (a more compact card under 380 px); where both cannot fit, the card moves under the toolbar instead of touching it. Phones held sideways count as phones (the bottom panel tucks away and starts tucked away there; smaller joysticks, which step aside while the drive settings are open). On phones the bottom panel scrolls when there is not enough room instead of covering the indicators. An end-to-end check of 15 screen sizes (320 x 568 to 1920 x 1080, portrait and landscape, tablets) in ten states found no overlapping or touching panels, no button off the screen or out of its panel, and no sideways scrolling.

- **A loading screen, only when loading takes a while:** if the home is not ready within half a second, a white screen shows the Botville logo beating like a heart and a short tip (at most five words, shuffled on every load: "Press T to take over", "Greyed actions tell you why"...); it goes by itself once the home is loaded. The G1 model now starts downloading as soon as the code runs (before, only when the first G1 was drawn, two seconds later), so a cached reload is ready in about a second and shows no screen. The first music track is downloaded and decoded meanwhile, so the music starts the moment you first tap or press a key (browsers play sound only after that; before, the track was fetched only then, so the music came seconds late or seemed not to play).

- **Drive, hands mode:** besides walking, Drive has a Hands mode: Simi stands and you steer one hand to a point in front of it, forward and back, left and right, up and down; inverse kinematics on the model bends the arm (shoulder and elbow, within the G1's joint limits) to get the palm there, and keeps the point within its reach. Pick the left or the right hand (L / R, X, or LB / RB). Each hand grips on its own (GL / GR, Z / C, the left and right triggers). Still a pose on the model, not physics.
- **Drive, turn the hand:** in Hands mode the hand also turns at the wrist: twist, tilt and turn (Q / E, I / K, J / L; on a gamepad the right stick sideways and the d-pad; on touch the right joystick sideways, and Turn makes the left joystick tilt and turn the hand). The arm keeps the hand's centre on its point while it turns.
- **One indicator style at the side:** live physics (waiting, running, done) and driving show the same small pill at the left side; its first button opens it into its panel and stays where it was. When more than one is up they stack instead of overlapping, and open panels shrink to the space above the bottom panel.
- **Nothing on top of anything (checked):** the touch joysticks and the live-physics touch controls sit above the bottom panel and its buttons; on phones the joysticks wait while the panel is open. An end-to-end check of desktop and phone, panel open and tucked away, every indicator and drive mode, found no overlapping controls.
- **Drive settings, compact, with icons:** two lines as wide as their buttons: the first with stop and the controls ⓘ, the second with the modes and inputs as simple icons (footsteps for Walk, an open hand for Hands; a keyboard, a gamepad, a tapping finger), their names as tooltips and for screen readers; no full-width panel on wide or sideways screens.
- **Drive, simpler on screen:** while you drive, a small pill at the side (name, Walk / Hands, stop, settings) instead of a bar across the screen; the joysticks' outer rings are faint, the grip buttons sit above the right one.
- **A red outline that follows the shape:** what needs doing (a thirsty plant, a full bin, a dirty toilet) gets a thin red outline around its own shape instead of a box.
- **Phones, bottom panel:** the tab that tucks the panel away sits at its right, clear of the robot's buttons; tucked away, the robot's buttons (eyes, drive, what it carries) stay at the bottom left.
- **Eyes camera (fix):** while a G1 worked at furniture, the Eyes camera stayed at the middle of its floor tile while the model stepped forward to its stand-off, so the view was from inside its own head. The camera now sits at the model's eyes, looks down at its hands, and its own torso and head are hidden.

## [0.10.2] - 2026-12-06

Drive a G1 yourself, watering that sticks, red outlines for what needs care, and phone fixes; the G1 is called Simi. Benchmark ([v0.10.2](docs/results/benchmark-v0.10.2.md), commit `d9e7b86`): comfort unchanged (one robot-friendly G1 95.7, now 99% of drinks on time); with the plants on a stand the household's mood with one robot-friendly G1 rises from 53.9 to 55.0 in the starter apartment and from 52.5 to 54.6 in the family house, and in the studio stays within its spread (48.7 to 47.0 ± 5.4); two G1s reach 60.4, 48.3 and 59.6.

- **Drive a G1 yourself:** any time, also when it has nothing to do. Drive (on top of the bottom panel) opens a small panel: pick keys, a gamepad or touch, the controls behind its ⓘ, and start. It walks one floor tile at a time where you push (away from the camera is "up"), around furniture and people, and raises its arms, reaches and grips as you steer them; on touch, two joysticks (walk, arms) and a Grip button. It takes no jobs while you drive; Stop gives it back. The arms are a gesture on the model, not physics.
- **The G1 is called Simi** (was Tiko; a saved Tiko becomes Simi).

- **Watering that sticks (fix):** the plants stood on the floor, where the G1's measured watering succeeds 9 times in 20; a watering job often failed three times, asked for help, and with nobody answering was skipped, so the plant kept drying out. Robot-friendly plants now stand on a low stand (the pot's rim at 0.5 m, measured 20/20); new homes start so, and a saved robot-friendly home switches its plants once.
- **A red outline instead of labels:** a thirsty plant, a full trash bin or a dirty toilet pulses with a red outline; the "Thirsty" and "Full" labels are gone.
- **Smaller bubbles:** the speech and thought bubbles are about a third smaller.
- **Phones:** the live-physics panel sits under the top-right card instead of over it; open or minimized, its arrow stays in the same place; how to drive is behind an ⓘ.
- **The home view:** opening or tucking away the bottom panel keeps the view; Home frames the home diagonally from above on every screen (phones too, no longer straight along the house).

## [0.10.1] - 2026-12-06

The G1 has a name, less clutter over its head, one dock per robot, and music that loops without a seam. Benchmark ([v0.10.1](docs/results/benchmark-v0.10.1.md), commit `3c7cd6a`): results identical to v0.10.0.

- **One dock per robot:** with one G1 the home has one docking station (the homes came with three); adding a G1 in Build places a dock for it beside the others. The benchmark keeps the homes' docks as built, so its numbers do not change.
- **Name your G1:** a G1 now has a name, Tiko by default (then Juno, Pip, Mochi, Lumo, Kiri, Bo, Sumi, Tuck, Wren for more); rename it in its ⓘ popup. Names are saved with the home.
- **Less over the robot's head:** while it works, only a thin green line that fills as the job goes; no text. The faceted status orb floats just over its head (it was too high). The buttons to look through its eyes (a red Live while its job runs live) and to see what it carries sit on top of the bottom panel.
- **Music without a seam:** each play of a track crossfades into the next over four seconds (Web Audio, timed on the audio clock), so the loop is not heard; the eight-second pause between plays is gone.

## [0.10.0] - 2026-12-06

Miko and Mika live together, the knife and the cutting board are measured, and the house shows what everyone is doing: furniture that moves, gestures, bubbles with pictures, mood orbs, an inventory, a live panel that minimizes and a home view that fills the screen.

Benchmark ([v0.10.0](docs/results/benchmark-v0.10.0.md), commit `f52e695`): comfort unchanged (one robot-friendly G1 95.7, 97% of drinks on time). The household's mood (now the mean of two residents, with activities at home twice as long) rises with one robot-friendly G1 from 45.6 to 53.9 in the starter apartment, 42.4 to 48.7 in the studio and 45.9 to 52.5 in the family house; two G1s reach 60.1 and 58.5, but in the small studio 44.5, less than one (four bodies crowd it). Live physics agrees with the measurement in 37 of 51 situations.

- **Furniture moves when used:** the dishwasher's door folds down and the rack slides out while a G1 loads or unloads it; the cabinet's doors swing open while it puts dishes away; the fridge opens for the residents too; the toilet lid goes up, the trash bin's lid tips back, the front door swings open when someone goes out; the TV is on while someone watches; the tap runs while a G1 washes up; foam in the bath.
- **What the residents do, in gestures:** chopping at the counter, stirring the pot, bringing the fork to the mouth at the table, sitting on the toilet, washing in the bath; on the toilet and in the bath a soft mosaic covers them.
- **Side by side on the sofa:** each sits straight back from where they stood, facing out (before, from the sofa's end they slid toward its middle, onto the other).
- **Pictures instead of words:** while Miko or Mika asks for a drink, a speech bubble with a glass of water (no text, no minutes; the wait still counts for their mood, and after 45 household minutes they get it themselves); when they decide what to do next, a thought bubble for a moment: a suitcase for work, a fork and spoon for cooking, a moon for sleep, a TV, a book, a drop for the bathroom, a tub for a bath, a bag for shopping.
- **Two residents in a narrow home (fix):** in the Studio they jammed each other (each waiting on the cell the other stood on, the only way to the sofa or the bathroom), and the household's mood fell below no robot at all. Now the second in the household steps aside when both are stuck, a stuck resident squeezes past the other (never past a robot), and nobody picks a piece whose every spot someone else is on.
- **No more green frames** around robot-friendly furniture (the ⓘ popup still says which variant a piece is).
- **Sharper, smaller symbols, over the head:** the symbols are smaller and finer, and float centred over the head in every pose (seated, at the table, in bed, in the bath; the G1's orb follows its head as it leans or steps in).

- **Miko and Mika live together:** two residents by default, each with their own needs, mood and day: Miko and Mika, both prompt engineers at agAIn. Rename them and change their occupations in their details; one of them can move out (Settings, People) and back in. The home's mood, the main score, is the mean of theirs; the Home card shows both. The bath, the toilet, the stove, the counter and the bookshelf are one person at a time; the sofa, the bed (side by side) and the table are shared; one cooks, one shops, one waits for a drink at a time. The night passes quickly once everyone sleeps; the house fast-forwards while everyone is out. Miko has short hair and a blue shirt, Mika her hair in a bun. This changes the mood benchmark (now the household's mean with both): re-run for the release.
- **Faces at the bottom:** beside the G1's portrait, a portrait for each resident, ringed in their mood's colour; a click shows their mood, its reasons, their needs and who they are.
- **Symbols over the heads:** above each G1 a faceted (angular) status orb that glows green (all well), amber (waiting, low battery) or red (needs help), turning on two axes, faster while it works, level with the residents' orbs; above each resident a glowing mood orb (rose to coral, butter, mint and aqua with their mood) that pulses faster while a need runs low. The status text above the resident is gone.

- **The knife and the cutting board are measured (v0.10 work):** tidying up after cooking now starts with two programs run in physics. The knife: a palm-down pinch turned across the middle of its handle (it lies across the board as left after cutting); 20/20 at the house's 0.9 m counter (and at 0.8 m), 0/20 at 1.0 m. The board, the hard one: fingers cannot get under a board lying flat, so the G1 presses on it with the closed hand and pulls it toward itself until its edge overhangs the counter (the hand slips, so it looks again and pulls again), then pinches the overhang with the thumb under it; 20/20 at 0.9 m, 14/20 at 0.8 m, 1/20 at 1.0 m (20 rollouts each). "Pick up the board and knife" is now two skills, knife first; the inventory lists them apart. The knife runs in live physics; the board plays its recorded rollout (live, the body is held still, and the edge pinch needs the torso to lean). The pot and washing up stay assumed.

- **Live physics, smaller:** the live panel minimizes to one line (a pulsing dot, the job, who drives) and opens again with its arrow; on phones it starts minimized. The box that said "the house waits for it" is gone. Looking closely with no job running shows a one-line indicator; its ⓘ explains.
- **Watch through its eyes:** the selected G1's tag above its head has an eye button (a red "Live" button while a job runs live): it switches to the Eyes camera with the live panel open. A house button at the top left goes back to the whole home. The robot tags show again (they had stopped rendering).
- **The home fills the screen:** Home (and the house button, and opening the page) frames the whole home in the space between the panels; on a tall phone screen it looks along the home's long side from higher up, so the plan stands upright.
- **Fast forward while Mika is out:** at work or shopping the house runs at ×10 until they come back (a message when it starts and ends, and a chip under their mood); live physics waits until then. Switch it off in Settings, Time.
- **Mika's proportions:** shorter legs, a longer torso, longer arms and a slightly bigger head; asking for a drink, the elbow bends and the hand opens palm up with fingers and thumb.
- **Mika takes their time:** everything they do at home (cooking, eating, TV, reading, the bathroom, a bath) takes twice as long, so you can watch it; the needs each activity restores are unchanged, spread over the longer time. Work and shopping keep their hours. This changes the mood benchmark: re-run for the release.
- **An inventory instead of items in the hands:** a G1 no longer shows what it carries between jobs (the item still shows in its hand while it picks or places it). A bag button with the count on its tag, and a bag button at the top left (all robots, with a badge), open what it carries: hands in use, the weight against its payload, each item.

## [0.9.0] - 2026-12-05

Mika lives in the home: needs, a mood and a day of cooking, drinks, baths and sleep, on a 30-minute day; what they leave is the G1's queue, and the G1's measured jobs run live at 1x. Watering is measured, two-handed.

- **A resident lives in the home:** Mika has needs (hunger, thirst, energy, fun, bladder, hygiene) that run down over the day and chooses what to do from them: cooking (fridge, cutting board, stove) and eating at the table, asking for a drink from the sofa, TV, reading, the toilet, a bath, going to work and shopping, sleeping. They walk the home on reserved paths like the robots (a robot standing in their way steps aside), drawn as a figure that walks, cuts, cooks, sits, reads, bathes and sleeps.
- **Mood is the main score:** the Home card shows Mika's mood (miserable to very happy) and their low needs; its ⓘ lists the reasons (tidy home +, messy kitchen -, waiting for a drink -, a drink brought quickly +, a good meal +, slept well +) and the need bars. The benchmark keeps the comfort score.
- **A 30-minute day:** in the app a 16-hour day lasts 30 real minutes at 1x and a night about 2 minutes; the G1 still moves and works at real speed, so it always has a queue. Assumed skills (timers) count on the household clock. The benchmark keeps real time.
- **What Mika leaves becomes the G1's jobs:** dishes on the table (plates, cups, cutlery), the cutting board, knife and pot ("Tidy up after cooking": to the sink, washed up), a towel ("Hang up the towel"), groceries at the door ("Put the groceries away"); the new skills are assumed, marked as such. Drinks: their mood drains while they wait; after 45 household minutes they fetch it themselves.
- **Live physics at 1x from any camera:** the selected G1's measured jobs run live in MuJoCo whenever the house runs at 1x, not only in the Side and Eyes cameras.
- **Robot-friendly fridge: drinks on the 0.75 m shelf** (was 1.05 m, where the G1 succeeds 7/20; at 0.75 m 18/20). An earlier note in this changelog wrongly said 0.75 m already.
- **In the app, an unanswered help request times out after a minute** (was 5), so a G1 does not stand idle for hours of household time.
- **Every task possible from the start:** new homes (and Reset, and the homes in Build) start with robot-friendly furniture: drinks on the fridge's lower shelf, the cabinet's lower shelf, a lighter trash bag, so the G1 can open the fridge, take drinks, put dishes away and take the trash out. A saved copy of the old default home is switched once, with a message; any piece can be switched back in its ⓘ popup. The benchmark still compares both.
- **The resident looks like a person:** a simplified figure with legs, arms, hands and hair sits on the sofa and reaches out with an open palm when asking for a drink.
- **Real items, not boxes:** what a G1 carries between jobs is drawn as the item itself (the watering can, a stack of bowls with leftovers, the drinks can, a tied trash bag), at the sizes the physics uses; the bowl is a turned shape now.
- **Watering, two-handed (measured):** filling the watering can is now a program run in physics with both arms: the right hand holds the can under the tap while the closed left hand pushes a spring-loaded tap lever down until the can is full, then lets it spring back. Watering the plant tips the can over the pot until most of the water has run out. Water is tracked as quantities (litres in the can, poured, spilled, assumed rates); the robot sees the tap, the lever and the pot with the head camera's noise. Measured, 20 rollouts per situation: filling succeeds 9/20 at a 0.8 m sink and 10/20 at 0.9 m (the house's sink; misses come from seeing the tap 1.5 cm off), not at 1.0 m (the left arm cannot get over the counter); watering succeeds 20/20 at pot rims of 0.5 and 0.7 m and 9/20 for a plant on the floor (0.3 m, the house's plants). In the house these replace the assumed watering rates.
- **Both hands live:** in the filling the left arm runs in live physics too; take over and drive both hands (one finger per hand on touch, I/K J/L U/O for the left hand on the keyboard), tip the can with Pour (touch) or Q/E. You see the tap's stream and the pour; vibration ripples while water runs where it should and pulses while it spills.

## [0.8.1] - 2026-12-05

Phone fixes.

- **Music from the start (fix):** the music tries to start as soon as the page opens; where the browser refuses sound before the first interaction (phones, most first visits) it starts with the first tap, such as the welcome card's Start, which now stays in view on phones. Before, phones refused the start (sound only from a finished tap, not from the touch starting) and it never retried; the sound effects had the same problem.
- **Tuck the robot panel away (phones):** a tab on the bottom panel hides it, a round button in the corner brings it back; the Home card no longer cuts off its log button.
## [0.8.0] - 2026-12-05

The G1 runs live in the house: look closely and its measured programs run in physics, take over its hand at any moment, on a phone too; with music, sound effects and settings.

- **Live physics in the house, no separate teleop mode:** switch to the Side camera (new, beside the G1 at its hands) or Eyes while a G1 starts a measured skill, and that attempt runs in MuJoCo (WebAssembly) on the furniture it stands at: the measured situation's own scene, the measured start posture, judged by the measurement's rule. The skill's program drives the hand, and the panel shows its source with the line being executed. The result goes back into the house (done, or a retry with the cause). The house runs at real time meanwhile.
- **Take over and give back (T):** take the G1's right hand at any moment (keyboard, gamepad, webcam hand or touch), give it back and the program carries on from where the hand is: the programs are now re-entrant (they skip what is already done). The re-measurement reproduces every bin exactly.
- **Touch control:** drag on the scene to move the hand the way it looks on screen, a Reach slider for depth, Open / Grip / Close buttons.
- **Hand the drink to the resident:** serving a drink is now a handover into the open palm of the resident on the sofa (who reaches out while waiting), measured 20/20 at palm heights 0.6, 0.7 and 0.85 m (was: set down on a side table).
- **Take over without dropping:** taking the hand keeps its grip until your input changes the pinch (keys, touch and the webcam start at "open"); the touch buttons start at Grip when the hand holds something.
- **Vibration while you drive (phones):** ticks that speed up as the hand nears the grip and buzz within grasp range, a buzz that grows with the pressure on furniture, taps when the grasp catches or lets go, and a pattern for done or not done. Android browsers; iPhone browsers do not allow vibration.
- **Settings (⚙), general:** a Sound group (mute all, music on or off, which track, music volume, sound effects) and a Vibration group; all on by default, kept in the browser.
- **Mute:** one switch for music and effects together, without losing their own settings: in Settings > Sound, as a small speaker button in the top-left corner beside ⚙, or with M.
- **Background music:** four original instrumental tracks in the cosy life-sim style, generated from code (`npm run music`, no samples): "Tidy Morning" (playful light orchestral-pop), "Sofa Bossa" (light bossa lounge), "Watering Waltz" (a gentle 3/4 garden waltz: flute, harp, music box) and "Night Charge" (slow lo-fi jazz-hop: electric piano, kalimba, brushed swing, worn tape). Night Charge plays by default; pick another track in Settings, or all four in turn, with a pause between plays; starts on your first click or tap.
- **Sound effects:** soft synthesised cues for the moments that matter: a chime when a job is done, a gentle falling third when one fails, a doorbell for a drink request, warm descending notes when a battery runs low, a rising arpeggio when it is charged, two pulses when a robot needs help, and in live physics a tick when the grasp catches and blips when you take over or give back. Made in the browser with Web Audio (no sound files); a burst of the same moment plays once; on by default, switch off in Settings.
- **Phone layout:** thumb-sized buttons (40 px and more), a compact bottom bar, the live panel as a strip with the program folded away, and the bottom bar steps aside while you drive by touch.
- **Honest about live vs measured:** the live robot holds its body still, so reaches the measured whole-body IK makes by leaning or bending the knees fail live; `npm run bench:live` compares every situation and those play the measured rollout, with the reason in the panel ([parity](docs/results/live-parity.md)).

## [0.7.0] - 2026-12-04

- **Cameras:** Home (overview), Follow (keeps the selected G1 centred) and Eyes (the view from the G1's head, looking at its hands), in the bottom bar or with C.
- **Teleop in live physics:** the Teleop button of a G1 opens MuJoCo (WebAssembly) running the G1 in one of three tasks, with the measured programs' physics settings and grasp rule: pick up a bowl at the table, take a can from the robot-friendly fridge's 1.05 m shelf (a tight corridor under the shelf above; the measured program manages 7 of 20), or unload a bowl from the dishwasher rack (the program: 16 of 20). Every attempt starts with the hand at a ready point in front of the furniture. Drive it with the keyboard, a gamepad, or your hand in front of the webcam (MediaPipe hand tracking, self-hosted, frames stay in the browser). The house pauses meanwhile.
- **Success monitor:** every attempt gets a verdict (done, dropped, knocked over, collision, timed out) with the cause and the missed closes; the session's success rate with a 95% interval is shown next to the G1 program's measured rate for the same bowl position, and exports as JSON, with every attempt's trajectory at 10 Hz (hand target, pad, closure, grasp, item pose) so a session can serve as demonstrations.
- **Same physics as the measurements:** the browser build and the Python MuJoCo used for the measured skills agree on the same teleop script (wrist within 4.8 mm, mean 0.2 mm; bowl within 0.01 mm; `lab/teleop/parity`). The teleop G1 stands still with a compliant waist (springs toward the home pose), so reaching far leans the torso as the measured programs' whole-body IK does.

## [0.6.0] - 2026-12-04

Only the measured G1: the assumed Rover and Sweeper, the fleet planner and prices are gone, and the furniture decides what the G1 can do.

- **G1 only:** the Rover and Sweeper are removed; new homes start with one G1, and build mode adds or removes G1s.
- **No fleet planner:** the planner, its cost ranking and targets, and all robot prices are removed.
- **Floors and laundry removed:** with the Sweeper gone nobody vacuums, and the G1 cannot fold (two arms, 3.5 kg); room dirt, vacuuming, the laundry basket, the washing machine and the laundry jobs leave the simulation and the comfort score (the remaining weights are unchanged).
- **Older homes still open:** saves, share links and imported files drop retired robots and furniture and say what was removed.
- **A G1 stays where you send it:** after "Go here" it waits at that spot when idle (and walks back to it after a job) instead of returning to its dock; click its dock and choose "Return to dock" to dock it again.
- **Robot-friendly furniture you can see:** a green frame on the floor and around the top; the v0.5 floor ring was hidden under tall pieces.
- **Benchmark:** a G1 report: 0 to 3 G1s as furnished vs robot-friendly, three homes, speed sensitivity, measured skills, interruptions on and off. Headline: robot-friendly, one G1 keeps the starter apartment at 94.9 comfort (72.8 as furnished) and serves 72% of drinks on time; more G1s do not help the drinks.

## [0.5.0] - 2026-11-30

The assumed humanoid is gone: the measured Unitree G1 takes its place, its household skills are programs run in physics, and furniture can be made robot-friendly.

- **Seven G1 skills as programs** (code as policy, `measure/g1/programs`): pick and shelve a bowl, take a can from the fridge, set it down by the sofa, load and unload the dishwasher rack, lift the trash bag. They use the ANTS palm-down top pinch and look again with the wrist camera before grasping; each runs 20 times per situation in MuJoCo physics, with the motors' torque limits and the carried load not compensated.
- **Measured spec:** reach 1.1 m, payload 3 kg (was 1.3 m measured and 3 kg assumed). Picking bowls: 20/20 up to 0.55 m in front.
- **No assumed humanoid:** the archetype humanoid is removed; fleets, saves and share links with it load the G1.
- **Robot-friendly furniture:** cabinet, fridge, wardrobe and trash bin each have a variant (lower shelves, drinks on the middle shelf, a small bin with lighter bags), switched in the piece's info popup and shown with a green outline. Whether a robot can do a job now depends on the actual furniture.
- **Robot info:** every measured skill with its result in your home and the program it runs.
- **Replays:** the recorded rollouts show the bowl, can or trash bag being handled, with its rotation.
- **Fix:** the kinematic base no longer absorbs arm torques in the measurement (a steady 1 to 2 cm hand offset before).
- **Benchmark:** the G1 instead of the humanoid in every fleet, a robot-friendly apartment section, the three homes robot-friendly, and a table of the measured skills.

## [0.4.0] - 2026-11-29

Your home, shareable: draw walls, start from a preset home, and share a home as a link.

- **Wall editing:** a Walls tool in build mode; click a line between two cells to build or remove a wall (never the outer walls or through furniture). Botville warns when furniture or rooms become unreachable.
- **Preset homes:** starter apartment, studio and family house, in a new Homes tab; loading one keeps your robots.
- **Share links:** "Copy share link" puts the floor plan, furniture and robots into the URL (deflated in the hash, nothing uploaded); opening it loads that home.
- **Fix:** the measured G1 no longer retries a table it cannot reach from any side; jobs can now say whether a robot can make progress.
- **Lighter first load:** the planner, build panel and help load on first use.
- **Benchmark:** the same six fleets in all three homes, with a chart.

## [0.3.0] - 2026-11-29

A real robot, measured: the Unitree G1 model does Botville's own chores with outcomes from physics rollouts.

- **Measured G1:** a new robot whose table picking and shelving come from MuJoCo rollouts (`measure/g1`, 20 per situation, 1.5 cm perception noise; legs kinematic, weld grasp, right hand). Its other skills are assumed like the archetypes. Measured reach: shelves up to 1.3 m, so it cannot use the 1.6 m tall cabinet.
- **Failures with causes:** a G1 attempt can miss the bowl rim or press its wrist into the table, with the rate measured for that spot; the log says which.
- **Replay in the home:** the recorded joint motion of a rollout with the same outcome plays on the G1 model; a walk cycle plays while it moves.
- **Help requests:** after three failed measured attempts the robot asks you to try again or skip the job (skipped after 5 minutes without an answer); the benchmark counts them.
- **Dish places:** the table has four places, one per seat; the G1 only picks dishes it reaches and walks to the side nearest them.
- **True scale:** furniture is drawn at its real height, matching the G1.
- **Camera:** click the selected robot's portrait again to zoom to it; `?seed=` replays the same day.
- **Benchmark:** G1 fleets and a G1 vs assumed humanoid comparison.

## [0.2.0] - 2026-11-29

Realistic fleet operations: robot speed, batteries and urgent requests now decide which fleet a home needs.

- **Calibrated workload:** every skill takes the time a person needs for it (household chores calibrated to the American Time Use Survey 2024), multiplied by the robot's assumed work factor (4× a person for the rover and humanoid). Sources in `docs/assumptions.md`.
- **Batteries:** robots drain while moving and working, charge at their dock, go to charge below 30%, drop a job below 10%, and stop if the battery runs flat away from a dock. Battery rings on the robot portraits and charge levels on the robots.
- **Urgent requests can interrupt jobs:** a drink request nobody idle can take may interrupt a lower-priority job (including stowing or charging); the job is picked up again later. Switch in the home details (ⓘ).
- **Robot prices and a recommendation:** the fleet planner ranks 12 fleets by the cheapest one that keeps comfort at 90+ and serves 95% of drinks on time, and shows cost, the busiest robot and charging time.
- **Benchmark:** adds the workload check, a robot-speed sweep (2× to 8× slower than a person), a preemption on/off comparison, and a comfort vs. cost chart.
- **New controls:** one bar at the bottom with robot portraits (battery ring, Tab to switch), what the selected robot is doing and its job queue, time controls and Live/Build. Clicking furniture opens a ring of actions around it; greyed actions say why not. ⓘ buttons open short explanations of a robot, an object or the home; the activity log and home details moved into popups.

## [0.1.0] - 2026-11-28

First complete release: design a home, deploy a fleet, supervise it, compare fleets.

- **Simulation core:** grid home with walls and rooms, 20 furniture types, 3 robot embodiments (wheeled one-arm rover, humanoid, floor sweeper) with reach, payload, arms, speed and assumed skill success rates.
- **Skills and jobs:** 27 object affordances and 11 household jobs that re-plan after every step; failed attempts retry; held items get stowed.
- **Autonomy:** household needs over a 07:00–23:00 day (meals, dust, plants, laundry, toilet, trash, drink requests with deadlines) feed a greedy job allocator with claims and cool-downs.
- **Multi-robot motion:** cooperative space-time A* with reservations; idle robots step aside.
- **Supervision UI:** click furniture or floor for a job menu with reasons for disabled options; interrupt or queue (Shift); per-robot autonomy; task queues with cancel; comfort meter and activity log.
- **Build mode:** place, move, rotate and delete furniture; add and remove robots; import/export the home as JSON; autosave in the browser.
- **Fleet planner:** simulates full days for 9+ fleets on your layout in a Web Worker and ranks them.
- **Benchmark:** `npm run bench` writes logged results and the chart in `docs/`.
