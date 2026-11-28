# Concept

## One line

Design a home, deploy a robot fleet into it, and supervise it at the level of jobs, in your browser.

## The problem

Robot simulators are built for robot engineers: heavy installs, GPU, Linux, physics first. The questions that people deploying robots actually ask come first in time and are higher level:

- _Will this robot work in my home or factory?_ Can it reach the cabinet, carry the trash bag, fit through the door?
- _How many robots, and which mix?_ Is one humanoid enough, or one humanoid plus a cheap specialist?
- _How do I supervise a fleet?_ Assign jobs, interrupt, re-prioritize, without teleoperating joints.

## The idea

A life-sim-style world where the robots are the residents' helpers.

| Life-sim mechanic                    | Botville                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Click an object, pick an interaction | Click furniture, pick a job; greyed-out options explain _why_ this robot can't (reach, payload, arms) |
| Interaction                          | Skill with preconditions, effects, duration and an assumed success rate                               |
| Needs (hunger, hygiene)              | Household needs: dishes, floors, plants, trash, laundry, bathroom, resident requests                  |
| Autonomous mode                      | Allocator matches jobs to robots; robots pick work when idle                                          |
| Agents walking around each other     | Cooperative space-time A*: robots reserve cells over time, never collide, idle robots step aside      |
| Build mode                           | Place, move, rotate, delete furniture; add and remove robots; import/export the home                  |

On top: the **fleet planner** simulates whole days for different fleets on _your_ layout and ranks them.

## Design principle: assume the low level, make the assumptions visible

The simulation does not model motor control. It assumes skills like "open the fridge" work, with an assumed duration and success rate per embodiment, and shows those numbers in the UI. Every skill sits behind an interface so a physics-backed or real-robot implementation can replace the assumption one skill at a time (see [architecture](architecture.md)).

## Uses

1. **Pre-deployment planning:** test fleets in your floor plan before buying; find reach and payload gaps.
2. **Supervision interface:** the same job-level UI could drive real robots later (sim and real share the skill API).
3. **Planner sandbox:** compare task-allocation and multi-agent planning strategies on user-built worlds.
4. **Data and education:** long-horizon household task plans; robotics concepts anyone can play with.

## Roadmap

Ideas are collected in [`ideas/`](../ideas/). Candidates after v0.1: robot batteries, preemption for urgent requests, moving residents, physics-backed skills (MuJoCo), scanned-room import (twinkit), skills from one demonstration (ANTS), natural-language commands, a factory district, wall editing and shareable links.

## Limitations (v0.1)

- Robot specs and success rates are illustrative archetypes, not vendor data.
- Household dynamics (needs rates, meal times, request frequency) are hand-set assumptions.
- One home, one floor, grid world (one cell ~ 0.6 m), 4-connected motion.
- Jobs are not preempted; robots do not need charging.
