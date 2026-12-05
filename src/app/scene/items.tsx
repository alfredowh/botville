// The household items, modelled from simple shapes in metres with their origin at the centre of
// the base, at the sizes measure/g1 uses for them (g1lib.add_item), so what is drawn is what the
// G1 grasps in physics: a bowl, a drinks can, a trash bag, a watering can. Used by the G1's
// recorded and live attempts (G1Mesh) and for what a G1 carries between jobs (RobotMesh).
import { useMemo } from "react";
import { LatheGeometry, Vector2 } from "three";
import type { ItemKind } from "../../core/types";

/** The models (measure/g1 item kinds). */
export type ItemModel = "bowl" | "can" | "bag" | "wcan";

/** What each carried item of the house simulation looks like. */
export const HELD_MODEL: Record<ItemKind, ItemModel> = {
  dishDirty: "bowl",
  dishClean: "bowl",
  drink: "can",
  water: "wcan",
  trash: "bag",
};

/** A bowl turned on a lathe: 16 cm across, 5.5 cm high, a 9 cm foot (g1lib "bowl"). */
function Bowl({ dirty = false }: { dirty?: boolean }) {
  const geo = useMemo(() => {
    const pts = [
      [0, 0],
      [0.045, 0],
      [0.047, 0.006],
      [0.062, 0.02],
      [0.074, 0.038],
      [0.08, 0.055],
      [0.076, 0.055],
      [0.07, 0.04],
      [0.058, 0.024],
      [0.04, 0.012],
      [0, 0.01],
    ].map(([x, y]) => new Vector2(x, y));
    return new LatheGeometry(pts, 28);
  }, []);
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color="#f4f1ea" roughness={0.35} side={2} />
      </mesh>
      {dirty && (
        // leftovers in the bottom
        <mesh position={[0.01, 0.016, -0.008]} scale={[1, 0.35, 0.8]}>
          <sphereGeometry args={[0.03, 12, 8]} />
          <meshStandardMaterial color="#b9783c" roughness={0.8} />
        </mesh>
      )}
    </group>
  );
}

/** A drinks can: 6.6 cm across, 12.2 cm high, with a rim and a lid. */
function Can() {
  return (
    <group>
      <mesh position={[0, 0.058, 0]} castShadow>
        <cylinderGeometry args={[0.033, 0.033, 0.106, 20]} />
        <meshStandardMaterial color="#cc3b2e" roughness={0.35} metalness={0.4} />
      </mesh>
      {[0.004, 0.115].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.029, 0.031, 0.009, 20]} />
          <meshStandardMaterial color="#c9ced3" roughness={0.3} metalness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** A full trash bag, tied at the top. */
function Bag({ h }: { h: number }) {
  return (
    <group>
      <mesh position={[0, h / 2, 0]} scale={[1, h / 0.26, 0.85]} castShadow>
        <sphereGeometry args={[0.13, 16, 12]} />
        <meshStandardMaterial color="#26272b" roughness={0.55} />
      </mesh>
      <mesh position={[0, h + 0.015, 0]} castShadow>
        <coneGeometry args={[0.03, 0.06, 10]} />
        <meshStandardMaterial color="#26272b" roughness={0.55} />
      </mesh>
    </group>
  );
}

/** The watering can (g1lib "wcan"): 12 cm across and 16 cm high, a handle bar across the top at
 * the back (the grasp feature), a fill opening in front of it and a spout along +z (the robot's
 * forward when held). */
export function WateringCan() {
  const c = "#4d9e8c";
  return (
    <group>
      <mesh position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.062, 0.16, 24]} />
        <meshStandardMaterial color={c} roughness={0.45} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.215, -0.05]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.008, 0.09, 4, 8]} />
        <meshStandardMaterial color={c} roughness={0.45} />
      </mesh>
      {[-0.045, 0.045].map((x) => (
        <mesh key={x} position={[x, 0.1875, -0.05]}>
          <boxGeometry args={[0.012, 0.055, 0.016]} />
          <meshStandardMaterial color={c} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[0, 0.095, 0.095]} rotation={[Math.atan2(0.09, 0.11), 0, 0]} castShadow>
        <cylinderGeometry args={[0.009, 0.012, 0.142, 10]} />
        <meshStandardMaterial color={c} roughness={0.45} />
      </mesh>
      {/* the rose on the spout */}
      <mesh position={[0, 0.15, 0.14]} rotation={[Math.atan2(0.09, 0.11), 0, 0]}>
        <cylinderGeometry args={[0.018, 0.01, 0.014, 14]} />
        <meshStandardMaterial color="#3f8676" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.161, 0.03]}>
        <cylinderGeometry args={[0.025, 0.025, 0.004, 14]} />
        <meshStandardMaterial color="#2c5c52" />
      </mesh>
    </group>
  );
}

/** One item by model, its origin at the centre of its base. */
export function ItemMesh({
  kind,
  bagH = 0.4,
  dirty = false,
}: {
  kind: ItemModel;
  bagH?: number;
  dirty?: boolean;
}) {
  if (kind === "wcan") return <WateringCan />;
  if (kind === "can") return <Can />;
  if (kind === "bag") return <Bag h={bagH} />;
  return <Bowl dirty={dirty} />;
}
