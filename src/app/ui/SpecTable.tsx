import { formatUsd } from "../../core/benchmark";
import type { RobotSpec } from "../../core/types";

export const SPEC_FOOTNOTE =
  "*Assumptions: per-attempt success rate of a manipulation skill, time for a chore relative to a person, battery runtime while working, and purchase price. All specs are illustrative archetypes, not vendor data.";

/** What an embodiment can do, as shown in the robot catalog and the robot info popup. */
export function SpecTable({ s }: { s: RobotSpec }) {
  return (
    <table className="spec-table">
      <tbody>
        <tr>
          <td>Speed</td>
          <td>{(s.speed * 0.6).toFixed(1)} m/s</td>
          <td>Reach</td>
          <td>{s.reach ? `${s.reach} m` : "–"}</td>
        </tr>
        <tr>
          <td>Arms</td>
          <td>{s.hands}</td>
          <td>Payload</td>
          <td>{s.payload ? `${s.payload} kg` : "–"}</td>
        </tr>
        <tr>
          <td>Success*</td>
          <td>{Math.round(s.successRate * 100)}%</td>
          <td>Skills</td>
          <td>{s.capabilities.join(", ")}</td>
        </tr>
        <tr>
          <td>Work time*</td>
          <td>{s.workFactor}× a person</td>
          <td>Battery*</td>
          <td>
            {+(s.batteryMin / 60).toFixed(1)} h, charge {Math.round(s.chargeMin)} min
          </td>
        </tr>
        <tr>
          <td>Price*</td>
          <td>{formatUsd(s.price)}</td>
          <td />
          <td />
        </tr>
      </tbody>
    </table>
  );
}
