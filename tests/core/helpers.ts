import { ROBOT_SPECS } from "../../src/core/robots";
import type { RobotSpec } from "../../src/core/types";

/** A test-only robot: the G1's body numbers with assumed skills that always succeed and reach
 * everything, so tests of the simulation's mechanics (paths, batteries, preemption) do not depend
 * on the measured G1 data. Pass `TEST_SPECS` as the Simulation's `specs`. */
export const TEST_ROBOT: RobotSpec = {
  ...(ROBOT_SPECS.g1 as RobotSpec),
  id: "tester",
  name: "Tester",
  reach: 2,
  payload: 10,
  successRate: 1,
  measured: undefined,
};

export const TEST_SPECS: Record<string, RobotSpec> = { tester: TEST_ROBOT };
