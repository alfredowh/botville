import type { RobotSpec } from "./types";

/** Generic embodiment archetypes. Numbers are illustrative assumptions, not vendor specs;
 * every one is shown in the UI so users can see what the outcome depends on. */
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
    dexterity: 1.2,
    successRate: 0.95,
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
    dexterity: 1.0,
    successRate: 0.9,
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
    dexterity: 1.0,
    successRate: 1,
    color: "#3fb7a0",
  },
};
