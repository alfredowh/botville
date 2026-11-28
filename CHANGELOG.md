# Changelog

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
