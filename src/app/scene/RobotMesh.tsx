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
  laundryDirty: "#c97a8f",
  laundryClean: "#f2c4d3",
  laundryFolded: "#d77a9a",
};

function Box(props: {
  p: [number, number, number];
  s: [number, number, number];
  c: string;
  e?: string;
}) {
  return (
    <mesh position={props.p} castShadow>
      <boxGeometry args={props.s} />
      <meshStandardMaterial
        color={props.c}
        emissive={props.e ?? "#000"}
        emissiveIntensity={props.e ? 1 : 0}
      />
    </mesh>
  );
}

function Held({ r, y, spread }: { r: RobotState; y: number; spread: number }) {
  return (
    <>
      {r.holding.map((it, i) => (
        <Box
          key={`${it.kind}${i}`}
          p={[(i - (r.holding.length - 1) / 2) * spread, y, 0.42]}
          s={
            it.kind === "trash" || it.kind.startsWith("laundry")
              ? [0.3, 0.3, 0.3]
              : [0.18, 0.18, 0.18]
          }
          c={ITEM_COLOR[it.kind]}
        />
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
  const body = useRef<Group>(null);
  const limbA = useRef<Group>(null);
  const limbB = useRef<Group>(null);

  useFrame((state) => {
    const g = root.current;
    if (!g) return;
    const p = robotPose(r, store.renderTick());
    g.position.set(p.x + 0.5, 0, p.y + 0.5);
    // shortest-arc heading smoothing
    let dh = p.heading - g.rotation.y;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    g.rotation.y += dh * 0.25;
    const t = state.clock.elapsedTime;
    const moving = r.phase === "moving" && store.ui.speed > 0;
    const working = r.phase === "working" && store.ui.speed > 0;
    if (r.spec.id === "humanoid") {
      const swing = moving ? Math.sin(t * 9) * 0.5 : 0;
      if (limbA.current) limbA.current.rotation.x = working ? -1.2 + Math.sin(t * 6) * 0.25 : swing;
      if (limbB.current)
        limbB.current.rotation.x = working ? -1.2 - Math.sin(t * 6) * 0.25 : -swing;
      if (body.current) body.current.position.y = moving ? Math.abs(Math.sin(t * 9)) * 0.05 : 0;
    } else if (r.spec.id === "rover") {
      if (limbA.current) limbA.current.rotation.x = working ? -0.4 + Math.sin(t * 5) * 0.35 : 0;
    } else if (body.current) {
      body.current.rotation.y += working || moving ? 0.25 : 0;
    }
  });

  const c = r.spec.color;
  const progress =
    r.phase === "working" && r.workEnd >= 0
      ? 1 - (r.workEnd - store.sim.tick) / Math.max(1, r.workTotal)
      : null;
  const statusY =
    r.spec.id === "humanoid" ? 3.3 : r.spec.id === "g1" ? 2.7 : r.spec.id === "rover" ? 2.5 : 0.9;

  return (
    <group ref={root} onClick={onClick}>
      {selected && (
        <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, 0.5, 40]} />
          <meshBasicMaterial color="#ffd166" />
        </mesh>
      )}
      {r.spec.id === "rover" && (
        <group ref={body}>
          <Box p={[0, 0.25, 0]} s={[0.7, 0.28, 0.78]} c={c} />
          {[-0.36, 0.36].flatMap((x) =>
            [-0.26, 0.26].map((z) => (
              <mesh key={`${x}${z}`} position={[x, 0.13, z]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.13, 0.13, 0.08, 14]} />
                <meshStandardMaterial color="#2a2d31" />
              </mesh>
            )),
          )}
          <Box p={[0, 0.95, -0.15]} s={[0.14, 1.2, 0.14]} c="#d9dde1" />
          <Box p={[0, 1.55, -0.15]} s={[0.36, 0.22, 0.26]} c="#2c3238" e="#0b1a26" />
          <Box p={[0.1, 1.57, -0.01]} s={[0.06, 0.06, 0.02]} c="#7df9ff" e="#7df9ff" />
          <Box p={[-0.1, 1.57, -0.01]} s={[0.06, 0.06, 0.02]} c="#7df9ff" e="#7df9ff" />
          <group ref={limbA} position={[0, 1.15, -0.1]}>
            <Box p={[0, 0, 0.3]} s={[0.1, 0.1, 0.6]} c={c} />
            <Box p={[0, -0.05, 0.62]} s={[0.18, 0.08, 0.1]} c="#555b61" />
          </group>
          <Held r={r} y={0.95} spread={0.25} />
        </group>
      )}
      {r.spec.id === "humanoid" && (
        <group ref={body}>
          <Box p={[-0.12, 0.42, 0]} s={[0.16, 0.84, 0.18]} c="#4b5363" />
          <Box p={[0.12, 0.42, 0]} s={[0.16, 0.84, 0.18]} c="#4b5363" />
          <Box p={[0, 1.3, 0]} s={[0.56, 0.9, 0.32]} c={c} />
          <Box p={[0, 1.1, 0.17]} s={[0.3, 0.3, 0.02]} c="#2f3a52" />
          <mesh position={[0, 2.05, 0]} castShadow>
            <sphereGeometry args={[0.24, 20, 16]} />
            <meshStandardMaterial color="#e8ebf2" />
          </mesh>
          <Box p={[0, 2.08, 0.18]} s={[0.3, 0.1, 0.1]} c="#151b26" e="#3a6bff" />
          <group ref={limbA} position={[-0.36, 1.68, 0]}>
            <Box p={[0, -0.38, 0]} s={[0.13, 0.76, 0.14]} c="#d0d5de" />
          </group>
          <group ref={limbB} position={[0.36, 1.68, 0]}>
            <Box p={[0, -0.38, 0]} s={[0.13, 0.76, 0.14]} c="#d0d5de" />
          </group>
          <Held r={r} y={1.05} spread={0.4} />
        </group>
      )}
      {r.spec.id === "g1" && (
        <>
          <G1Body r={r} />
          {!r.attempt && <Held r={r} y={1.35} spread={0.4} />}
        </>
      )}
      {r.spec.id === "sweeper" && (
        <group ref={body}>
          <mesh position={[0, 0.1, 0]} castShadow>
            <cylinderGeometry args={[0.36, 0.38, 0.16, 28]} />
            <meshStandardMaterial color={c} />
          </mesh>
          <Box p={[0, 0.2, 0.18]} s={[0.16, 0.04, 0.08]} c="#d8fff5" e="#7affd9" />
          <mesh position={[0, 0.19, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.03, 20]} />
            <meshStandardMaterial color="#1f2a2e" />
          </mesh>
        </group>
      )}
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
