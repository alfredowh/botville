import { MODELS } from "./measured";
import type { RobotSpec } from "./types";

/** The robots. The rover and sweeper are generic archetypes with illustrative numbers; the G1's
 * reach, payload and measured skills come from simulated rollouts (measure/g1), its other
 * numbers are assumptions. Every one is shown in the UI. Rationale: docs/assumptions.md. */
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
  g1: {
    id: "g1",
    name: "G1",
    tagline:
      "Unitree G1 humanoid. Seven household skills measured as programs in physics; the rest assumed.",
    speed: 1.0,
    hands: 2,
    payload: MODELS.g1?.spec.payloadKg ?? 0,
    reach: MODELS.g1?.spec.maxShelfH ?? 0,
    capabilities: ["manipulate", "bimanual"],
    workFactor: 4,
    successRate: 0.9,
    batteryMin: 120,
    chargeMin: 90,
    price: 40000,
    color: "#9aa4b1",
    measured: "g1",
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

/** Robot ids from older saves and share links: the archetype humanoid became the G1 in v0.5. */
const RENAMED: Record<string, string> = { humanoid: "g1" };

/** A fleet with renamed robots replaced by their current ids. */
export function normalizeFleet(fleet: readonly string[]): string[] {
  return fleet.map((id) => RENAMED[id] ?? id);
}
