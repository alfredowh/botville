import { MODELS } from "./measured";
import type { RobotSpec } from "./types";

/** Default names for the G1s of a home, in order (original names; the player can rename them). */
export const G1_NAMES = [
  "Tiko",
  "Juno",
  "Pip",
  "Mochi",
  "Lumo",
  "Kiri",
  "Bo",
  "Sumi",
  "Tuck",
  "Wren",
];

/** The robot: the Unitree G1. Its reach, payload and measured skills come from simulated rollouts
 * (measure/g1); its other numbers are assumptions, shown in the UI. Rationale: docs/assumptions.md. */
export const ROBOT_SPECS: Record<string, RobotSpec> = {
  g1: {
    id: "g1",
    name: "G1",
    tagline:
      "Unitree G1 humanoid. Eleven household skills measured as programs in physics; the rest assumed.",
    speed: 1.0,
    hands: 2,
    payload: MODELS.g1?.spec.payloadKg ?? 0,
    reach: MODELS.g1?.spec.maxShelfH ?? 0,
    capabilities: ["manipulate", "bimanual"],
    workFactor: 4,
    successRate: 0.9,
    batteryMin: 120,
    chargeMin: 90,
    color: "#9aa4b1",
    measured: "g1",
  },
};

/** A person doing the same chores: the reference used to calibrate the household workload
 * against time-use data (never deployed in a home). Walking ~1.3 m/s. */
export const REFERENCE_PERSON: RobotSpec = {
  id: "person",
  name: "Person",
  tagline: "Reference: a person doing the chores.",
  speed: 2.2,
  hands: 2,
  payload: 20,
  reach: 2,
  capabilities: ["manipulate", "bimanual"],
  workFactor: 1,
  successRate: 1,
  batteryMin: 1e9,
  chargeMin: 1,
  color: "#888888",
};

/** Robot ids from older saves and share links: the archetype humanoid became the G1 in v0.5. */
const RENAMED: Record<string, string> = { humanoid: "g1" };

/** Robots of older versions that are no longer part of Botville (v0.6 keeps only the G1). */
export const RETIRED_ROBOTS = new Set(["rover", "sweeper"]);

/** A fleet from an older save: renamed robots replaced by their current ids, retired ones dropped. */
export function normalizeFleet(fleet: readonly string[]): string[] {
  return fleet.map((id) => RENAMED[id] ?? id).filter((id) => !RETIRED_ROBOTS.has(id));
}
