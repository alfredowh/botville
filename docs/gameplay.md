# Gameplay

Botville plays like a life sim: two people live in a home, their needs run down, and what they do leaves work behind. A Unitree G1 humanoid, Simi, picks up that work. You watch, steer, redesign the home, and take over the robot when you want to. Everything the robot can or can't do comes from measurements in physics ([how](architecture.md), [assumptions](assumptions.md)).

![The starter apartment: Miko cooks, Mika asks for a drink from the sofa, Simi by the TV](images/readme/home.jpg)

## The day

- **Miko and Mika** cook, eat, watch TV, read, bathe, use the toilet, go to work and shopping, and sleep. Each has hunger, thirst, energy, fun, bladder and hygiene, which run down over a day of about 30 minutes. They choose what to do next by need.
- **Mood.** Each one's mood is a number with reasons: a tidy home and drinks brought on time raise it, mess and waiting lower it. A glowing orb above each head shows it (rose to coral, butter, mint and aqua), pulsing faster when a need runs low. The household's mood (their mean) is the main score, top right.
- **Pictures, not words.** A speech bubble with a glass of water means a drink request. A thought bubble shows what someone is about to do: a suitcase for work, a fork and spoon for cooking, a moon for sleep.
- **What needs doing** gets a thin red outline that pulses: a thirsty plant, a full bin, a dirty toilet.
- **The furniture moves when used:** the dishwasher door and rack, cabinet doors, the fridge, the toilet lid, the bin lid, the front door, the TV, the tap. Chopping, stirring, eating and washing are gestures. A soft mosaic covers the toilet and the bath.
- **Time.** The night passes quickly once everyone sleeps. When the last resident leaves for work or shopping, the speed switches to Fastest (×100; a chip says so). Press Normal to slow it down; when someone comes home your speed from before returns (switch it off in Settings, Time). Space pauses, keys 1 to 5 set the speed.
- **People.** Rename them and change their occupations in their details (click a face at the bottom). One can move out and back in (Settings, People).

![Mika's details: her mood, its reasons, her needs, her name and occupation](images/readme/mood.jpg)

## The robot

- **It works on its own** (Auto on): household needs create jobs (clear the table, run and unload the dishwasher, put the knife and the board away, bring a drink to the sofa, water the plants, take out the trash, clean the toilet), and the robot picks the most urgent one it can do. A drink request may interrupt a less urgent job.
- **Jobs are multi-step** ("bring a drink": open the fridge, take a can, close it, hand it over) and re-planned after every step. After three failed measured attempts it asks you for help (try again or skip).
- **Status at a glance:** a faceted orb above its head (green all well, amber waiting or low battery, red needs you), a thin green line while it works, and its portrait at the bottom. What it carries is in its bag (the bag button, top or bottom).
- **Battery:** it charges at its dock and goes there on its own when low.
- **Name:** Simi by default; rename it in its ⓘ details, which also list its measured skills, each with its program and result.

![Simi's details: specs, the measured skills, their programs](images/readme/robot.jpg)

## Commanding, and why it can't

Select the G1 at the bottom (or Tab), click a piece of furniture or the floor, and pick from the ring of actions. A command replaces what it was doing; Shift+click queues it. A greyed-out action says why on hover, and the reason is a measured limit, not a rule: _"Drinks shelf at 1.2 m: out of reach for the palm-down pinch (measured 0/20)"_.

**Robot-friendly furniture** changes that: in a piece's ⓘ popup, switch it between how it is furnished for people and a robot-friendly variant (lower shelves, drinks on the middle shelf, a small bin with lighter bags, plants on a stand). Homes start robot-friendly, so the G1 can do every chore; switch a piece back and see which chores it loses.

![The fridge furnished for people: Take a drink is out of the G1's measured reach](images/readme/why-not.jpg)

## Live physics, through its eyes

When Simi starts a measured chore at normal speed, or while you look closely at it (Side or Eyes camera), that attempt runs in live MuJoCo physics in your browser: its code-as-policy program drives the hand line by line, highlighted in the live panel. Eyes is its head camera. A small pill at the left side says what runs (Live: waiting, Live, Done, Not done) and opens into the panel. Live physics covers ten measured skills; where it can't reproduce the measurement (it holds the body still), the recorded rollout plays instead.

![Through Simi's eyes: the program closes the hand on a bowl rim in live physics](images/readme/eyes.jpg)

## Take over the hand

Press **T** (or Take over) during a live attempt and the right hand is yours; T again gives it back, and the program carries on from where the hand is. A success monitor judges your attempt with the same end-state rule as the measurement and puts your success rate next to the program's.

| Input       | Controls                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Keys        | W/S A/D R/F move the hand · hold Space to close · Shift fine · Q/E tip · left hand (watering) I/K J/L U/O                            |
| Gamepad     | left stick moves · right stick up and down · right trigger closes                                                                    |
| Touch       | drag on the scene moves the hand · Reach slider for depth · Open / Grip / Close · a second finger drives the left hand when watering |
| Webcam hand | your hand steers, a pinch closes, closer to the camera reaches forward; MediaPipe runs locally, frames never leave the browser       |

![Taking over with touch: the hand above the bowl, Open / Grip / Close at the right](images/readme/takeover.jpg)

## Drive it yourself

Drive (above the bottom panel) works any time, also when the robot has nothing to do. It takes no jobs while you drive; the stop button gives it back. Two modes:

- **Walk:** it walks one floor tile at a time where you push (away from the camera is up), around furniture and people, and raises and reaches its arms as a gesture.
- **Hands:** it stands, and you steer one hand to a point in front of it in 3D and turn it at the wrist (twist, tilt, turn). Inverse kinematics on the model bends the arm (shoulder and elbow, within the G1's joint limits) to keep the hand's centre on the point. Pick the left or the right hand.

Each hand grips on its own. Like the walk gesture, the arm pose is drawn on the model, not simulated in physics.

| Input   | Walk                                                          | Hands                                                                                                                          |
| ------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Keys    | W A S D walk · R / F arms up, down · Q / E reach · Z / C grip | W / S forward, back · A / D left, right · R / F up, down · Q / E twist · I / K tilt · J / L turn · X switch hands · Z / C grip |
| Gamepad | left stick walks · right stick arms · triggers grip           | left stick moves · right stick up, down, sideways twists · d-pad tilts and turns · LB / RB hand · triggers grip                |
| Touch   | Walk and Arms joysticks · GL / GR                             | Hand and Up / down joysticks · Turn makes the left one tilt and turn · L / R · GL / GR                                         |

![Driving in Hands mode on touch: the right hand raised and gripping, the joysticks at the bottom](images/readme/drive.jpg)

## Build and share

Build mode (B) pauses time: place, move, rotate (R) and delete furniture, draw inner walls, add or remove G1s (each gets its own dock), and switch between three preset homes. Export and import a home as JSON, or share it as a link: the layout travels in the URL, nothing is uploaded. Build mode warns about furniture or rooms the robots can no longer reach.

![Build mode: the furniture catalogue by room](images/readme/build.jpg)

## Several robots

Add more G1s in Build. They split the jobs between them and plan collision-free paths in space and time (cooperative space-time A*); an idle robot steps aside for one that needs to pass. The [benchmark](benchmark.md) compares one and two G1s in each home.

## Sound and feel

Four original background tracks, generated from code, loop with a seamless crossfade; short synthesised sounds mark a job done, a drink request, a low battery. Phones vibrate as the hand nears the grip, presses on furniture or catches the item. Each can be switched off in Settings; the speaker button (or M) mutes everything.

## Keys

| Key    | Does                              |
| ------ | --------------------------------- |
| Space  | pause                             |
| 1 to 5 | speed                             |
| Tab    | next robot                        |
| C      | camera: Home, Follow, Side, Eyes  |
| T      | take over the hand / give it back |
| B      | build mode                        |
| R      | rotate the piece being placed     |
| M      | mute                              |
| Esc    | close                             |

Drag to pan, scroll to zoom, right-drag to rotate. The house button frames the whole home again.
