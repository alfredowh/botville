import type { RobotSpec } from "./types";

/** Generic embodiment archetypes. Numbers are illustrative assumptions, not vendor specs;
 * every one is shown in the UI so users can see what the outcome depends on.
 * Rationale for the v0.2 numbers is in docs/assumptions.md. */
export const ROBOT_SPECS: Record<string, RobotSpec> = {
  rover: {
    id: "rover",
    name: "Rover",
    tagline: "Wheeled base + one arm. Fast, low reach, light loads.",
    speed: 1.6,
    hands: 1,
    payload: 3.5,
    reach: 1.3,
    capabilities: ["manipulate"],
    workFactor: 4,
    successRate: 0.95,
    batteryMin: 240,
    chargeMin: 120,
    price: 25000,
    color: "#f2a541",
  },
  humanoid: {
    id: "humanoid",
    name: "Humanoid",
    tagline: "Two arms, tall reach, heavy loads. Slower on its feet.",
    speed: 1.0,
    hands: 2,
    payload: 12,
    reach: 1.9,
    capabilities: ["manipulate", "bimanual"],
    workFactor: 4,
    successRate: 0.9,
    batteryMin: 120,
    chargeMin: 90,
    price: 60000,
    color: "#7b8cde",
  },
  sweeper: {
    id: "sweeper",
    name: "Sweeper",
    tagline: "Floor-cleaning base. Vacuums, nothing else.",
    speed: 0.8,
    hands: 0,
    payload: 0,
    reach: 0,
    capabilities: ["vacuum"],
    workFactor: 3.5,
    successRate: 1,
    batteryMin: 150,
    chargeMin: 240,
    price: 600,
    color: "#3fb7a0",
  },
};

/** A person doing the same chores: the reference used to calibrate the household workload
 * against time-use data (never part of a fleet). Walking ~1.3 m/s. */
export const REFERENCE_PERSON: RobotSpec = {
  id: "person",
  name: "Person",
  tagline: "Reference: a person doing the chores.",
  speed: 2.2,
  hands: 2,
  payload: 20,
  reach: 2,
  capabilities: ["manipulate", "bimanual", "vacuum"],
  workFactor: 1,
  successRate: 1,
  batteryMin: 1e9,
  chargeMin: 1,
  price: 0,
  color: "#888888",
};
