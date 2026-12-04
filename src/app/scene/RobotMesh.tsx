import { Html } from "@react-three/drei";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { LOW_BATTERY, type RobotState, robotPose } from "../../core/sim";
import type { ItemKind } from "../../core/types";
import { store } from "../store";
import { G1Body } from "./G1Mesh";

const ITEM_COLOR: Record<ItemKind, string> = {
  dishDirty: "#e9e4d8",
  dishClean: "#ffffff",
  drink: "#ff7a59",
  water: "#4fa3ff",
  trash: "#2b2b2b",
};

/** Items the robot carries between skills, as boxes in front of it. */
function Held({ r, y, spread }: { r: RobotState; y: number; spread: number }) {
  return (
    <>
      {r.holding.map((it, i) => {
        const size = it.kind === "trash" ? 0.3 : 0.18;
        return (
          <mesh
            key={`${it.kind}${i}`}
            position={[(i - (r.holding.length - 1) / 2) * spread, y, 0.42]}
            castShadow
          >
            <boxGeometry args={[size, size, size]} />
            <meshStandardMaterial color={ITEM_COLOR[it.kind]} />
          </mesh>
        );
      })}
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

  const c = r.spec.color;
  const progress =
    r.phase === "working" && r.workEnd >= 0
      ? 1 - (r.workEnd - store.sim.tick) / Math.max(1, r.workTotal)
      : null;
  const statusY = 2.7;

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
      <Html
        zIndexRange={[10, 0]}
        center
        position={[0, statusY, 0]}
        className={`robot-tag${selected ? " sel" : ""}`}
      >
        <span className="dot" style={{ background: c }} />
        {r.label}
        {progress !== null && (
          <span className="bar">
            <span style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }} />
          </span>
        )}
        {r.phase === "blocked" && <span className="warn">waiting</span>}
        {r.flat && <span className="warn">battery empty</span>}
        {!r.flat && r.charging && r.battery < 99.5 && (
          <span className="muted">⚡{Math.floor(r.battery)}%</span>
        )}
        {!r.flat && !r.charging && r.battery < LOW_BATTERY && (
          <span className="warn">{Math.floor(r.battery)}%</span>
        )}
      </Html>
    </group>
  );
}
