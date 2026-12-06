import { Group, Object3D, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type IkJoint, solveArm, solveCcd } from "../../src/app/scene/armIk";

/** A G1-like right arm in MuJoCo axes (x forward, y left, z up): shoulder pitch (y), roll (x),
 * yaw (z), elbow (y), a 0.2 m upper arm and a 0.25 m forearm to the palm. */
function arm() {
  const root = new Group();
  const mk = (parent: Object3D, at: [number, number, number]) => {
    const n = new Object3D();
    n.position.set(...at);
    parent.add(n);
    return n;
  };
  const pitch = mk(root, [0, -0.1, 0.25]);
  const roll = mk(pitch, [0, -0.04, 0]);
  const yaw = mk(roll, [0, 0, -0.1]);
  const elbow = mk(yaw, [0, 0, -0.1]);
  const wrist = mk(elbow, [0.25, 0, 0]);
  const j = (node: Object3D, axis: [number, number, number], lo: number, hi: number): IkJoint => ({
    node,
    rest: new Quaternion(),
    axis: new Vector3(...axis),
    lo,
    hi,
  });
  const chain = [
    j(pitch, [0, 1, 0], -3.09, 2.67),
    j(roll, [1, 0, 0], -2.25, 1.59),
    j(yaw, [0, 0, 1], -2.62, 2.62),
    j(elbow, [0, 1, 0], -1.05, 2.09),
  ];
  root.updateMatrixWorld(true);
  return { root, chain, wrist };
}

describe("arm IK (Drive, hands mode)", () => {
  it("brings the palm to reachable points within a centimetre", () => {
    const targets: [number, number, number][] = [
      [0.3, -0.15, 0.1],
      [0.2, -0.3, 0.2],
      [0.35, -0.05, 0.25],
      [0.15, -0.2, -0.05],
    ];
    for (const t of targets) {
      const { chain, wrist } = arm();
      const q = [0, 0, 0, 0.5];
      const err = solveArm(chain, q, wrist, new Vector3(), new Vector3(...t));
      expect(err, `target ${t}`).toBeLessThan(0.01);
    }
  });

  it("keeps every joint in its limits, also for a point out of reach", () => {
    const { chain, wrist } = arm();
    const q = [0, 0, 0, 0];
    const err = solveCcd(chain, q, wrist, new Vector3(), new Vector3(2, -2, 2), 30);
    expect(err).toBeGreaterThan(1);
    chain.forEach((j, i) => {
      expect(q[i]).toBeGreaterThanOrEqual(j.lo);
      expect(q[i]).toBeLessThanOrEqual(j.hi);
    });
  });
});
