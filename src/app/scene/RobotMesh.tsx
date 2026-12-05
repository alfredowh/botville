import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  EdgesGeometry,
  type Group,
  IcosahedronGeometry,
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

/** The status orb (scene units, one per 0.6 m): its radius, how far above the head top it floats
 * (level with the residents' orbs, about 1.8 m up), and its height when the model is not loaded. */
const ORB_R = 0.085;
const ORB_ABOVE = 0.62;
const ORB_Y = 2.95;

/** Status colours of the orb: ready or working, waiting, needs help. */
const OK = new Color("#3ee08f");
const WAIT = new Color("#ffb547");
const HELP = new Color("#ff5a5f");

/** What the orb's colour says about this robot. */
function statusColor(r: RobotState): Color {
  if (r.help || r.flat) return HELP;
  if (r.phase === "blocked" || (!r.charging && r.battery < LOW_BATTERY)) return WAIT;
  return OK;
}

/** The status orb above a robot's head: a faceted (angular) sphere, the robots' counterpart of the
 * residents' round mood orbs, floating as high as theirs and turning on two axes (faster while it
 * works); it glows in the robot's status colour: green ready or working, amber waiting or low on
 * battery, red needs help. */
function FacetOrb({ r }: { r: RobotState }) {
  const g = useRef<Group>(null);
  const spin = useRef<Group>(null);
  const core = useRef<Mesh>(null);
  const edges = useRef<LineBasicMaterial>(null);
  const halo = useRef<Sprite>(null);
  const edgeGeo = useMemo(() => new EdgesGeometry(new IcosahedronGeometry(ORB_R * 1.01, 0)), []);
  const local = useMemo(() => new Vector3(), []);
  useFrame(({ clock }, dt) => {
    if (!g.current) return;
    const t = clock.elapsedTime;
    const c = statusColor(r);
    if (spin.current) {
      const k = r.phase === "working" ? 2.2 : 0.8;
      spin.current.rotation.y += dt * k;
      spin.current.rotation.x += dt * k * 0.45;
    }
    // over the head, wherever the body leans or steps, as high as the residents' orbs
    const top = headTops.get(r.id);
    const parent = g.current.parent;
    if (top && parent) {
      parent.worldToLocal(local.copy(top));
      g.current.position.set(local.x, local.y + ORB_ABOVE, local.z);
    } else g.current.position.set(0, ORB_Y, 0);
    g.current.position.y += Math.sin(t * 1.4) * 0.04;
    if (core.current) {
      const m = core.current.material as MeshStandardMaterial;
      m.color.copy(c);
      m.emissive.copy(c);
    }
    edges.current?.color.copy(c).offsetHSL(0, 0, 0.25);
    if (halo.current) {
      (halo.current.material as SpriteMaterial).color.copy(c);
      halo.current.scale.setScalar(0.36 + 0.03 * Math.sin(t * 3));
    }
  });
  return (
    <group ref={g} position={[0, ORB_Y, 0]}>
      <group ref={spin}>
        <mesh ref={core}>
          <icosahedronGeometry args={[ORB_R, 0]} />
          <meshStandardMaterial
            flatShading
            emissiveIntensity={0.6}
            roughness={0.25}
            metalness={0.2}
          />
        </mesh>
        <lineSegments geometry={edgeGeo}>
          <lineBasicMaterial ref={edges} toneMapped={false} />
        </lineSegments>
      </group>
      <sprite ref={halo}>
        <spriteMaterial
          map={glowTexture()}
          blending={AdditiveBlending}
          depthWrite={false}
          transparent
          opacity={0.42}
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
      <FacetOrb r={r} />
    </group>
  );
}
