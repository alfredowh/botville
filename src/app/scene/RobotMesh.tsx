import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { type RobotState, robotPose } from "../../core/sim";
import { CELL_M } from "../../core/slots";
import { store } from "../store";
import { G1Body } from "./G1Mesh";
import { HELD_MODEL, ItemMesh } from "./items";

/** What a G1 carries between jobs, in front of it at hand height: dishes stacked, other items
 * side by side, drawn as the real items (./items.tsx). */
function Held({ r, y, spread }: { r: RobotState; y: number; spread: number }) {
  const dishes = r.holding.filter((it) => it.kind === "dishDirty" || it.kind === "dishClean");
  const other = r.holding.filter((it) => it.kind !== "dishDirty" && it.kind !== "dishClean");
  const groups = [...(dishes.length ? [dishes] : []), ...other.map((it) => [it])];
  return (
    <>
      {groups.map((g, i) => (
        <group
          key={`${g[0]?.kind}${i}`}
          position={[(i - (groups.length - 1) / 2) * spread, y, 0.42]}
          scale={1 / CELL_M}
        >
          {g.map((it, k) => (
            <group key={k} position={[0, k * 0.022, 0]}>
              <ItemMesh kind={HELD_MODEL[it.kind]} dirty={it.kind === "dishDirty"} />
            </group>
          ))}
        </group>
      ))}
    </>
  );
}

export function RobotMesh({
  r,
  selected,
  onClick,
}: {
  r: RobotState;
  selected: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const root = useRef<Group>(null);

  useFrame(() => {
    const g = root.current;
    if (!g) return;
    const p = robotPose(r, store.renderTick());
    g.position.set(p.x + 0.5, 0, p.y + 0.5);
    // shortest-arc heading smoothing
    let dh = p.heading - g.rotation.y;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    g.rotation.y += dh * 0.25;
  });

  return (
    <group ref={root} onClick={onClick}>
      {selected && (
        <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, 0.5, 40]} />
          <meshBasicMaterial color="#ffd166" />
        </mesh>
      )}
      <G1Body r={r} />
      {!r.attempt && <Held r={r} y={1.35} spread={0.4} />}
    </group>
  );
}
