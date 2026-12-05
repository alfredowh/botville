// The household items, modelled from simple shapes in metres with their origin at the centre of
// the base, at the sizes measure/g1 uses for them (g1lib.add_item), so what is drawn is what the
// G1 grasps in physics: a bowl, a drinks can, a trash bag, a watering can. Used by the G1's
// recorded and live attempts (G1Mesh) and for what a G1 carries between jobs (RobotMesh).
import { useMemo } from "react";
import { LatheGeometry, Vector2 } from "three";
import type { ItemKind } from "../../core/types";

/** The models (measure/g1 item kinds). */
export type ItemModel = "bowl" | "can" | "bag" | "wcan" | "board" | "pot" | "groceries";

/** What each carried item of the house simulation looks like. */
export const HELD_MODEL: Record<ItemKind, ItemModel> = {
  dishDirty: "bowl",
  dishClean: "bowl",
  drink: "can",
  water: "wcan",
  trash: "bag",
  utensil: "board",
  pot: "pot",
  groceries: "groceries",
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

/** A wooden cutting board with a knife on it (30 x 20 cm). */
export function Board({ knife = true }: { knife?: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.009, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.3, 0.018, 0.2]} />
        <meshStandardMaterial color="#c79a62" roughness={0.75} />
      </mesh>
      {knife && <Knife p={[0.01, 0.021, 0.03]} />}
    </group>
  );
}

/** A kitchen knife lying flat: steel blade, dark handle. */
export function Knife({ p = [0, 0.004, 0] as [number, number, number] }) {
  return (
    <group position={p} rotation={[0, 0.3, 0]}>
      <mesh position={[0.05, 0, 0]} castShadow>
        <boxGeometry args={[0.13, 0.003, 0.025]} />
        <meshStandardMaterial color="#c9ced3" roughness={0.25} metalness={0.8} />
      </mesh>
      <mesh position={[-0.06, 0.002, 0]} castShadow>
        <boxGeometry args={[0.09, 0.012, 0.018]} />
        <meshStandardMaterial color="#2e2a27" roughness={0.6} />
      </mesh>
    </group>
  );
}

/** A cooking pot with two handles (22 cm across). */
export function Pot({ steam = false }: { steam?: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.1, 0.12, 24, 1, true]} />
        <meshStandardMaterial color="#8d969d" roughness={0.3} metalness={0.7} side={2} />
      </mesh>
      <mesh position={[0, 0.004, 0]}>
        <cylinderGeometry args={[0.1, 0.1, 0.008, 24]} />
        <meshStandardMaterial color="#6f777d" roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh position={[0, 0.085, 0]}>
        <cylinderGeometry args={[0.105, 0.105, 0.01, 24]} />
        <meshStandardMaterial color="#d08a3c" roughness={0.8} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.13, 0.1, 0]} castShadow>
          <boxGeometry args={[0.04, 0.012, 0.03]} />
          <meshStandardMaterial color="#2e2a27" roughness={0.6} />
        </mesh>
      ))}
      {steam && (
        <mesh position={[0, 0.2, 0]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.35} />
        </mesh>
      )}
    </group>
  );
}

/** A paper bag of groceries with produce on top. */
function Groceries() {
  return (
    <group>
      <mesh position={[0, 0.14, 0]} castShadow>
        <boxGeometry args={[0.28, 0.28, 0.17]} />
        <meshStandardMaterial color="#c8a571" roughness={0.9} />
      </mesh>
      <mesh position={[-0.06, 0.3, 0]} castShadow>
        <sphereGeometry args={[0.05, 12, 8]} />
        <meshStandardMaterial color="#d9442e" roughness={0.6} />
      </mesh>
      <mesh position={[0.05, 0.31, 0.02]} rotation={[0.3, 0, 0.4]} castShadow>
        <cylinderGeometry args={[0.02, 0.03, 0.18, 8]} />
        <meshStandardMaterial color="#5a9a3a" roughness={0.6} />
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
  if (kind === "board") return <Board />;
  if (kind === "pot") return <Pot />;
  if (kind === "groceries") return <Groceries />;
  return <Bowl dirty={dirty} />;
}
