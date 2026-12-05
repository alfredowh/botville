// The residents, simplified figures of an original design: rounded limbs between joints, a head
// with hair, hands and shoes; Miko with short hair, Mika with her hair tied back. Scene units
// (one per 0.6 m cell), seated on the sofa facing +z. When they ask for a drink, the right arm
// reaches out with the palm open at the measured handover height (catalog PALM_H), where the G1's
// serveDrink program puts the can.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { type Group, Quaternion, Vector3 } from "three";

export type V3 = [number, number, number];

/** How a resident looks. */
export interface Look {
  skin: string;
  shirt: string;
  trousers: string;
  hair: string;
  shoes: string;
  /** hair tied back in a bun (Mika) or short (Miko) */
  longHair: boolean;
}

export const LOOKS: Record<"miko" | "mika", Look> = {
  miko: {
    skin: "#e2ac86",
    shirt: "#4f7cac",
    trousers: "#33405a",
    hair: "#2f2620",
    shoes: "#2b2b2b",
    longHair: false,
  },
  mika: {
    skin: "#f0c4a0",
    shirt: "#d9825b",
    trousers: "#5a4a6b",
    hair: "#5a3a26",
    shoes: "#3a2a2a",
    longHair: true,
  },
};

/** A head with hair, centred at `p` (radius 0.155): short hair, or tied back in a bun. */
export function Head({ p, look }: { p: V3; look: Look }) {
  const [x, y, z] = p;
  return (
    <>
      <Ball p={[x, y, z]} r={0.155} c={look.skin} />
      <Ball p={[x, y + 0.04, z - 0.03]} r={0.16} c={look.hair} s={[1, 0.85, 0.95]} />
      {look.longHair && (
        <>
          {/* hair down to the neck at the back, and a bun */}
          <Ball p={[x, y - 0.06, z - 0.08]} r={0.15} c={look.hair} s={[1, 1.05, 0.8]} />
          <Ball p={[x, y + 0.1, z - 0.2]} r={0.075} c={look.hair} />
        </>
      )}
    </>
  );
}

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

/** An open hand, palm up, fingers forward (+z): the palm's top centre at the origin. */
export function OpenHand({ skin }: { skin: string }) {
  const SKIN = skin;
  return (
    <group>
      <Ball p={[0, -0.02, 0]} r={0.065} c={SKIN} s={[1, 0.38, 1.15]} />
      {[-0.042, -0.014, 0.014, 0.04].map((x, i) => (
        <Limb
          key={x}
          a={[x, -0.015, 0.06]}
          b={[x * 1.1, 0.0, i === 0 || i === 3 ? 0.12 : 0.135]}
          r={0.013}
          c={SKIN}
        />
      ))}
      {/* the thumb, out to the side */}
      <Limb a={[0.055, -0.02, 0.0]} b={[0.095, 0.0, 0.05]} r={0.015} c={SKIN} />
    </group>
  );
}

/** Seated on a seat whose top is near y 0.6 and whose front edge is at `seatFront`, back toward
 * -z. `palmY`: the open palm's height when reaching (scene units), or null when resting. Body
 * proportions of an adult about 1.6 m tall (one scene unit is 0.6 m). */
export function SeatedPerson({
  palmY,
  seatFront,
  look,
  eating = false,
}: {
  palmY: number | null;
  seatFront: number;
  look: Look;
  /** at the table: the right hand goes from the plate to the mouth and back */
  eating?: boolean;
}) {
  const { skin: SKIN, shirt: SHIRT, trousers: TROUSERS, shoes: SHOES } = look;
  const fork = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!fork.current) return;
    // a bite every two seconds or so: lift, hold at the mouth, back down
    const u = Math.max(0, Math.sin(clock.elapsedTime * 2.8));
    fork.current.rotation.x = -1.05 * u;
  });
  const hipY = 0.66;
  const hipZ = -0.22;
  const knee = seatFront + 0.02;
  const shY = 1.47;
  const shZ = -0.27;
  const sh: V3 = [0.21, shY, shZ];
  return (
    <group>
      {/* legs: thighs on the seat, shins down to the floor, shoes */}
      {[-0.1, 0.1].map((x) => (
        <group key={x}>
          <Limb a={[x, hipY, hipZ]} b={[x, hipY + 0.02, knee]} r={0.075} c={TROUSERS} />
          <Limb a={[x, hipY + 0.02, knee]} b={[x, 0.1, knee + 0.04]} r={0.06} c={TROUSERS} />
          <Ball p={[x, 0.05, knee + 0.11]} r={0.062} c={SHOES} s={[0.9, 0.6, 1.5]} />
        </group>
      ))}
      {/* body: hips, torso leaning back a little, neck */}
      <Ball p={[0, hipY + 0.04, hipZ]} r={0.17} c={TROUSERS} s={[1.15, 0.75, 1]} />
      <Limb a={[0, hipY + 0.16, hipZ - 0.01]} b={[0, shY - 0.08, shZ + 0.01]} r={0.17} c={SHIRT} />
      <Limb a={[0, shY + 0.04, shZ + 0.01]} b={[0, shY + 0.13, shZ + 0.02]} r={0.055} c={SKIN} />
      <Head p={[0, shY + 0.3, shZ + 0.04]} look={look} />
      {/* left arm resting on the lap */}
      <Limb a={[-sh[0], sh[1], sh[2]]} b={[-0.24, 1.0, -0.16]} r={0.055} c={SHIRT} />
      <Limb a={[-0.24, 1.0, -0.16]} b={[-0.15, 0.8, 0.12]} r={0.045} c={SKIN} />
      <Ball p={[-0.13, 0.79, 0.17]} r={0.05} c={SKIN} s={[1, 0.6, 1.3]} />
      {eating ? (
        // eating: the forearm reaches to the plate; the whole arm turns up to bring the fork
        // to the mouth
        <group ref={fork} position={sh}>
          <Limb a={[0, 0, 0]} b={[0.03, -0.4, 0.14]} r={0.055} c={SHIRT} />
          <Limb a={[0.03, -0.4, 0.14]} b={[-0.06, -0.38, 0.5]} r={0.045} c={SKIN} />
          <Ball p={[-0.07, -0.37, 0.55]} r={0.05} c={SKIN} s={[1, 0.7, 1.3]} />
          <Limb a={[-0.08, -0.36, 0.56]} b={[-0.1, -0.3, 0.68]} r={0.008} c="#c9ced3" />
        </group>
      ) : palmY === null ? (
        // right arm resting too
        <>
          <Limb a={sh} b={[0.24, 1.0, -0.16]} r={0.055} c={SHIRT} />
          <Limb a={[0.24, 1.0, -0.16]} b={[0.15, 0.8, 0.12]} r={0.045} c={SKIN} />
          <Ball p={[0.13, 0.79, 0.17]} r={0.05} c={SKIN} s={[1, 0.6, 1.3]} />
        </>
      ) : (
        // asking for the drink: the elbow forward and down, the forearm out, the hand open and
        // palm up at the handover height (where the G1 sets the can down)
        <>
          <Limb a={sh} b={[0.23, palmY + 0.1, 0.02]} r={0.055} c={SHIRT} />
          <Limb a={[0.23, palmY + 0.1, 0.02]} b={[0.14, palmY - 0.015, 0.42]} r={0.045} c={SKIN} />
          <group position={[0.12, palmY - 0.01, 0.48]}>
            <OpenHand skin={SKIN} />
          </group>
        </>
      )}
    </group>
  );
}
