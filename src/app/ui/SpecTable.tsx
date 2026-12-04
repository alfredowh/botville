import type { RobotSpec } from "../../core/types";

export const SPEC_FOOTNOTE =
  "*Assumptions: per-attempt success rate of a skill that is not measured, time for a chore relative to a person, and battery runtime while working. Illustrative, not vendor data.";

/** What the robot can do, as shown in the build panel and the robot info popup. */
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
      </tbody>
    </table>
  );
}
