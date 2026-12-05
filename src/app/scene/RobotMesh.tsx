import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { type RobotState, robotPose } from "../../core/sim";
import { store } from "../store";
import { G1Body } from "./G1Mesh";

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
    </group>
  );
}
