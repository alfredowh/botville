import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  type Group,
  type LineBasicMaterial,
  type Mesh,
  type MeshStandardMaterial,
  type Sprite,
  type SpriteMaterial,
  Vector3,
} from "three";
import { LOW_BATTERY, type RobotState, robotPose } from "../../core/sim";
import { store } from "../store";
import { G1Body, headTops } from "./G1Mesh";
import { glowTexture } from "./glow";

/** Height of the hex cell's centre above the floor (scene units): just over the G1's head. */
const CELL_Y = 2.4;
const HEX_R = 0.1;
const HEX_H = 0.2;

/** Status colours of the hex cell: ready or working, waiting, needs help. */
const OK = new Color("#3ee08f");
const WAIT = new Color("#ffb547");
const HELP = new Color("#ff5a5f");

/** What the hex cell's colour says about this robot. */
function statusColor(r: RobotState): Color {
  if (r.help || r.flat) return HELP;
  if (r.phase === "blocked" || (!r.charging && r.battery < LOW_BATTERY)) return WAIT;
  return OK;
}

/** The power cell above a robot's head: a glass hexagonal prism that fills with its battery and
 * glows in its status colour (green ready or working, amber waiting or low, red needs help),
 * turning slowly; faster while it works. */
function HexCell({ r }: { r: RobotState }) {
  const g = useRef<Group>(null);
  const fill = useRef<Mesh>(null);
  const shell = useRef<Mesh>(null);
  const edges = useRef<LineBasicMaterial>(null);
  const halo = useRef<Sprite>(null);
  const edgeGeo = useMemo(
    () => new EdgesGeometry(new CylinderGeometry(HEX_R, HEX_R, HEX_H, 6)),
    [],
  );
  const local = useMemo(() => new Vector3(), []);
  useFrame(({ clock }, dt) => {
    if (!g.current) return;
    const t = clock.elapsedTime;
    const c = statusColor(r);
    g.current.rotation.y += dt * (r.phase === "working" ? 1.6 : 0.5);
    // centred over the head, wherever the body leans or steps
    const top = headTops.get(r.id);
    const parent = g.current.parent;
    if (top && parent) {
      parent.worldToLocal(local.copy(top));
      g.current.position.set(local.x, local.y + HEX_H / 2 + 0.06, local.z);
    } else g.current.position.set(0, CELL_Y, 0);
    g.current.position.y += Math.sin(t * 1.4) * 0.03;
    const f = Math.max(0.04, Math.min(1, r.battery / 100));
    if (fill.current) {
      fill.current.scale.y = f;
      fill.current.position.y = -HEX_H / 2 + 0.01 + ((HEX_H - 0.02) * f) / 2;
      const m = fill.current.material as MeshStandardMaterial;
      m.color.copy(c);
      m.emissive.copy(c);
    }
    if (shell.current) (shell.current.material as MeshStandardMaterial).emissive.copy(c);
    edges.current?.color.copy(c);
    if (halo.current) {
      (halo.current.material as SpriteMaterial).color.copy(c);
      halo.current.scale.setScalar(0.5 + 0.03 * Math.sin(t * 3));
    }
  });
  return (
    <group ref={g} position={[0, CELL_Y, 0]}>
      <mesh ref={shell}>
        <cylinderGeometry args={[HEX_R, HEX_R, HEX_H, 6]} />
        <meshStandardMaterial
          color="#e8fff4"
          emissiveIntensity={0.25}
          transparent
          opacity={0.28}
          roughness={0.1}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={edgeGeo}>
        <lineBasicMaterial ref={edges} toneMapped={false} />
      </lineSegments>
      <mesh ref={fill}>
        <cylinderGeometry args={[HEX_R * 0.72, HEX_R * 0.72, HEX_H - 0.02, 6]} />
        <meshStandardMaterial emissiveIntensity={1.2} toneMapped={false} />
      </mesh>
      <sprite ref={halo}>
        <spriteMaterial
          map={glowTexture()}
          blending={AdditiveBlending}
          depthWrite={false}
          transparent
          opacity={0.5}
          toneMapped={false}
        />
      </sprite>
    </group>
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
      <HexCell r={r} />
    </group>
  );
}
