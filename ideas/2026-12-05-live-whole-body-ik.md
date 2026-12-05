# Whole-body IK in live physics

**Context.** Since live physics in the house (v0.8 work), a measured skill runs in MuJoCo WebAssembly when you look closely at the G1. The live robot holds its pelvis and legs still and its hand follows a weld target (the user asked to fix the body and control only the hand for now). The measurement (`measure/g1`) instead solves whole-body IK (mink: feet fixed, the pelvis may lower and pitch, the waist is free, the centre of mass stays over the feet, arms keep clear of furniture) and PD-tracks it with motor torque limits. The parity run (`npm run bench:live`, `docs/results/live-parity.md`) shows where this matters: putting a bowl on a 0.9 or 1.1 m shelf and loading the lowest dishwasher rack (0.25 m) succeed 20/20 measured but fail live (the arm ends at its joint limits; the measured IK leans or bends the knees). Those situations play the measured rollout instead of running live. The other way round, the fridge's 1.05 m shelf is easier live (no torque limits, no whole-body sway) than measured (7/20).

**Idea.** Port the measurement's robot to the browser: the full model (free pelvis, legs kinematic), a damped-least-squares whole-body IK per move keyframe (pad position and orientation, both ankles fixed, centre of mass over the feet, posture regularisation, joint limits), and the measured PD tracking with torque limits. Operator moves would solve a few IK iterations per frame.

**Why it matters.** Live and measured would be the same physics, so every situation could run live, a person could drive the whole reach (leaning into a shelf), and teleop rates would compare one to one with the program's.

**Sketch.** `src/app/live/ik.ts` on `mj_jacSite` / `mj_jacBody` / `mj_jacSubtreeCom` (check they are in the `@mujoco/mujoco` bindings), weighted DLS with about 28 dofs (pelvis 6, legs 12, waist 3, right arm 7), no QP; collision avoidance as a distance penalty or left to the physics' collision rule. Export the measurement model instead of the baked one. Accept when `npm run bench:live` agrees on all bins and stays real time in the browser.

**Status.** new
