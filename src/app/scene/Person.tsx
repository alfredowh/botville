// The resident, a simplified figure of an original design: rounded limbs between joints, a head
// with hair, hands and shoes. Scene units (one per 0.6 m cell), seated on the sofa facing +z.
// When they ask for a drink, the right arm reaches out with the palm open at the measured
// handover height (catalog PALM_H), where the G1's serveDrink program puts the can.
import { useMemo } from "react";
import { Quaternion, Vector3 } from "three";

export type V3 = [number, number, number];

export const SKIN = "#e8b48f";
export const SHIRT = "#d9825b";
export const TROUSERS = "#3d4a63";
export const HAIR = "#4a3527";
export const SHOES = "#2b2b2b";

/** A rounded limb from a to b. */
export function Limb({ a, b, r, c }: { a: V3; b: V3; r: number; c: string }) {
  const { mid, len, q } = useMemo(() => {
    const va = new Vector3(...a);
    const vb = new Vector3(...b);
    const d = vb.clone().sub(va);
    return {
      mid: va.clone().add(vb).multiplyScalar(0.5),
      len: d.length(),
      q: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()),
    };
  }, [a, b]);
  return (
    <mesh position={mid} quaternion={q} castShadow>
      <capsuleGeometry args={[r, Math.max(0.001, len), 4, 10]} />
      <meshStandardMaterial color={c} roughness={0.7} />
    </mesh>
  );
}

export function Ball({ p, r, c, s }: { p: V3; r: number; c: string; s?: V3 }) {
  return (
    <mesh position={p} scale={s} castShadow>
      <sphereGeometry args={[r, 16, 12]} />
      <meshStandardMaterial color={c} roughness={0.7} />
    </mesh>
  );
}

/** Seated on a seat whose top is near y 0.55 and whose front edge is at `seatFront`, back toward
 * -z. `palmY`: the open palm's height when reaching (scene units), or null when resting. */
export function SeatedPerson({ palmY, seatFront }: { palmY: number | null; seatFront: number }) {
  const hipY = 0.66;
  const hipZ = -0.1;
  const knee = seatFront + 0.02;
  const sh: V3 = [0.19, 1.08, -0.12];
  return (
    <group>
      {/* legs: thighs on the seat, shins down to the floor, shoes */}
      {[-0.09, 0.09].map((x) => (
        <group key={x}>
          <Limb a={[x, hipY, hipZ]} b={[x, hipY, knee]} r={0.07} c={TROUSERS} />
          <Limb a={[x, hipY, knee]} b={[x, 0.1, knee + 0.03]} r={0.058} c={TROUSERS} />
          <Ball p={[x, 0.05, knee + 0.1]} r={0.06} c={SHOES} s={[0.9, 0.6, 1.5]} />
        </group>
      ))}
      {/* body: hips, torso, neck */}
      <Ball p={[0, hipY + 0.02, hipZ]} r={0.15} c={TROUSERS} s={[1.2, 0.7, 1]} />
      <Limb a={[0, hipY + 0.12, hipZ - 0.01]} b={[0, 1.06, -0.13]} r={0.15} c={SHIRT} />
      <Limb a={[0, 1.12, -0.13]} b={[0, 1.2, -0.12]} r={0.05} c={SKIN} />
      {/* head with hair */}
      <Ball p={[0, 1.33, -0.11]} r={0.13} c={SKIN} />
      <Ball p={[0, 1.37, -0.14]} r={0.135} c={HAIR} s={[1, 0.85, 0.95]} />
      {/* left arm resting on the lap */}
      <Limb a={[-sh[0], sh[1], sh[2]]} b={[-0.22, 0.8, -0.04]} r={0.05} c={SHIRT} />
      <Limb a={[-0.22, 0.8, -0.04]} b={[-0.13, 0.74, 0.16]} r={0.042} c={SKIN} />
      <Ball p={[-0.12, 0.73, 0.2]} r={0.045} c={SKIN} s={[1, 0.7, 1.3]} />
      {palmY === null ? (
        // right arm resting too
        <>
          <Limb a={sh} b={[0.22, 0.8, -0.04]} r={0.05} c={SHIRT} />
          <Limb a={[0.22, 0.8, -0.04]} b={[0.13, 0.74, 0.16]} r={0.042} c={SKIN} />
          <Ball p={[0.12, 0.73, 0.2]} r={0.045} c={SKIN} s={[1, 0.7, 1.3]} />
        </>
      ) : (
        // reaching out for the drink: the open palm, facing up, at the handover height
        <>
          <Limb a={sh} b={[0.16, palmY + 0.12, 0.14]} r={0.05} c={SHIRT} />
          <Limb a={[0.16, palmY + 0.12, 0.14]} b={[0.12, palmY - 0.01, 0.42]} r={0.042} c={SKIN} />
          <mesh position={[0.12, palmY - 0.03, 0.5]} castShadow>
            <boxGeometry args={[0.15, 0.04, 0.17]} />
            <meshStandardMaterial color={SKIN} roughness={0.7} />
          </mesh>
          <Ball p={[0.2, palmY - 0.015, 0.47]} r={0.025} c={SKIN} s={[1, 0.8, 1.6]} />
        </>
      )}
    </group>
  );
}
