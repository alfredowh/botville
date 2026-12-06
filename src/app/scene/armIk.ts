// Inverse kinematics for driving a G1 hand to a point you steer (Drive, hands mode): cyclic
// coordinate descent over the arm's joints (shoulder pitch, roll, yaw, elbow), each turned about
// its own axis toward the target and kept in its limits. A pose on the model, not physics.
import { type Object3D, Quaternion, Vector3 } from "three";

export interface IkJoint {
  node: Object3D;
  /** the node's rest rotation; the joint turns it by q about `axis` (in the node's frame) */
  rest: Quaternion;
  axis: Vector3;
  lo: number;
  hi: number;
}

/** G1 arm joint limits (rad), from Unitree's g1_29dof MJCF */
export const ARM_LIMITS: Record<string, [number, number]> = {
  left_shoulder_pitch_joint: [-3.0892, 2.6704],
  left_shoulder_roll_joint: [-1.5882, 2.2515],
  left_shoulder_yaw_joint: [-2.618, 2.618],
  left_elbow_joint: [-1.0472, 2.0944],
  right_shoulder_pitch_joint: [-3.0892, 2.6704],
  right_shoulder_roll_joint: [-2.2515, 1.5882],
  right_shoulder_yaw_joint: [-2.618, 2.618],
  right_elbow_joint: [-1.0472, 2.0944],
};

export const armJoints = (side: "left" | "right"): string[] => [
  `${side}_shoulder_pitch_joint`,
  `${side}_shoulder_roll_joint`,
  `${side}_shoulder_yaw_joint`,
  `${side}_elbow_joint`,
];

const tq = new Quaternion();
const wq = new Quaternion();
const P = new Vector3();
const E = new Vector3();
const A = new Vector3();
const v1 = new Vector3();
const v2 = new Vector3();
const c = new Vector3();

function pose(j: IkJoint, q: number): void {
  j.node.quaternion.copy(j.rest).multiply(tq.setFromAxisAngle(j.axis, q));
  j.node.updateMatrixWorld(true);
}

/**
 * Turn the joints (angles `q`, updated in place) so that `tip` (a point in `effector`'s frame)
 * comes to `target` (world). Returns the distance left, in world units.
 */
export function solveCcd(
  chain: IkJoint[],
  q: number[],
  effector: Object3D,
  tip: Vector3,
  target: Vector3,
  iterations = 10,
): number {
  chain[0]?.node.parent?.updateMatrixWorld(true);
  for (const [i, j] of chain.entries()) pose(j, q[i] ?? 0);
  let err = effector.localToWorld(E.copy(tip)).distanceTo(target);
  for (let it = 0; it < iterations && err > 1e-3; it++) {
    for (let i = chain.length - 1; i >= 0; i--) {
      const j = chain[i];
      if (!j) continue;
      j.node.getWorldPosition(P);
      A.copy(j.axis).applyQuaternion(j.node.getWorldQuaternion(wq)).normalize();
      effector.localToWorld(E.copy(tip));
      v1.subVectors(E, P);
      v2.subVectors(target, P);
      // both onto the plane the joint turns in
      v1.addScaledVector(A, -v1.dot(A));
      v2.addScaledVector(A, -v2.dot(A));
      if (v1.lengthSq() < 1e-10 || v2.lengthSq() < 1e-10) continue;
      const angle = Math.atan2(A.dot(c.crossVectors(v1, v2)), v1.dot(v2));
      const next = Math.max(j.lo, Math.min(j.hi, (q[i] ?? 0) + angle));
      q[i] = next;
      pose(j, next);
    }
    err = effector.localToWorld(E.copy(tip)).distanceTo(target);
  }
  return err;
}

/** arm poses to start again from when the solve from the last pose sticks (CCD can stall) */
const SEEDS = [
  [-1.0, 0, 0, 0],
  [-1.6, 0, 0, -0.6],
  [-0.4, 0, 0, 1.2],
];

/** solveCcd from the current angles, and if that leaves more than `tol`, from a few seed poses
 * too; keeps the best. */
export function solveArm(
  chain: IkJoint[],
  q: number[],
  effector: Object3D,
  tip: Vector3,
  target: Vector3,
  tol = 0.01,
): number {
  let best = solveCcd(chain, q, effector, tip, target);
  if (best <= tol) return best;
  let bestQ = [...q];
  for (const s of SEEDS) {
    const t = [...s];
    const err = solveCcd(chain, t, effector, tip, target, 20);
    if (err < best) {
      best = err;
      bestQ = t;
    }
    if (best <= tol) break;
  }
  bestQ.forEach((v, i) => {
    q[i] = v;
  });
  for (const [i, j] of chain.entries()) pose(j, q[i] ?? 0);
  return best;
}
