# Changelog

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
