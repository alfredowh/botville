// The residents in the house: walking between activities, standing at the counter or stove,
// sitting on the sofa (reaching out for a drink) or at the table, reading, asleep in bed (side by
// side), in the bath; away, they are not drawn. Above each one floats a mood orb: its colour is
// their mood, it pulses faster when a need runs low. Scene units (one per 0.6 m cell). Original
// figures (./Person).
import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  type Group,
  type Mesh,
  type MeshStandardMaterial,
  NearestFilter,
  type PointLight,
  RepeatWrapping,
  type Sprite,
  type SpriteMaterial,
  Vector3,
} from "three";
import { PALM_H } from "../../core/catalog";
import { footprintCells } from "../../core/grid";
import { lowNeeds } from "../../core/resident";
import { pathPose } from "../../core/sim";
import type { WorldObject } from "../../core/types";
import { store, useStore } from "../store";
import { glowTexture, moodColor } from "./glow";
import { ItemMesh } from "./items";
import { M } from "./ObjectMesh";
import { Ball, Head, Limb, LOOKS, type Look, SeatedPerson, type V3 } from "./Person";
import { residentHeads } from "./tags";

// an adult about 1.6 m tall (scene units, one per 0.6 m): hips at 0.82 m, shoulders at 1.33 m
const HIP = 1.36;
const SHOULDER: V3 = [0.21, 2.22, 0];

/** One leg hanging from the hip (pivot at the group origin). */
function Leg({ look }: { look: Look }) {
  return (
    <>
      <Limb a={[0, 0, 0]} b={[0, -0.64, 0.02]} r={0.08} c={look.trousers} />
      <Limb a={[0, -0.64, 0.02]} b={[0, -1.27, 0]} r={0.062} c={look.trousers} />
      <Ball p={[0, -1.31, 0.06]} r={0.065} c={look.shoes} s={[0.9, 0.6, 1.5]} />
    </>
  );
}

/** One arm hanging from the shoulder (pivot at the group origin), or reaching forward. */
function Arm({ forward = false, look }: { forward?: boolean; look: Look }) {
  const elbow: V3 = forward ? [0, -0.44, 0.18] : [0, -0.5, 0];
  const hand: V3 = forward ? [0, -0.62, 0.55] : [0, -0.93, 0.04];
  return (
    <>
      <Limb a={[0, 0, 0]} b={elbow} r={0.058} c={look.shirt} />
      <Limb a={elbow} b={hand} r={0.046} c={look.skin} />
      <Ball p={hand} r={0.052} c={look.skin} s={[0.9, 1.1, 1]} />
    </>
  );
}

/** Standing or walking: legs and arms swing while walking; arms forward while working. */
function Standing({ walking, working, holding, book, look, task }: Props) {
  const legL = useRef<Group>(null);
  const legR = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const s = walking ? Math.sin(t * 9) * 0.5 : 0;
    if (legL.current) legL.current.rotation.x = s;
    if (legR.current) legR.current.rotation.x = -s;
    if (armL.current) armL.current.rotation.x = working ? 0 : -s * 0.7;
    if (armR.current) {
      // cutting: the knife hand chops up and down; cooking: it stirs the pot in circles
      armR.current.rotation.x =
        task === "cut"
          ? -0.25 + 0.25 * Math.sin(t * 11)
          : task === "cook"
            ? 0.14 * Math.sin(t * 4)
            : working
              ? 0
              : s * 0.7;
      armR.current.rotation.z = task === "cook" ? 0.16 * Math.cos(t * 4) : 0;
    }
  });
  return (
    <group>
      <group ref={legL} position={[-0.09, HIP, 0]}>
        <Leg look={look} />
      </group>
      <group ref={legR} position={[0.09, HIP, 0]}>
        <Leg look={look} />
      </group>
      <Ball p={[0, HIP + 0.04, 0]} r={0.17} c={look.trousers} s={[1.2, 0.75, 0.95]} />
      <Limb a={[0, HIP + 0.16, 0]} b={[0, 2.13, -0.01]} r={0.17} c={look.shirt} />
      <Limb a={[0, 2.26, 0]} b={[0, 2.36, 0]} r={0.055} c={look.skin} />
      <Head p={[0, 2.52, 0.01]} look={look} />
      <group ref={armL} position={[-SHOULDER[0], SHOULDER[1], 0]}>
        <Arm forward={working || !!holding || book} look={look} />
      </group>
      <group ref={armR} position={[SHOULDER[0], SHOULDER[1], 0]}>
        <Arm forward={working || !!holding || book} look={look} />
      </group>
      {holding && (
        <group position={[0, 1.6, 0.56]} scale={M}>
          {holding === "groceries" ? (
            <ItemMesh kind="groceries" />
          ) : holding === "plate" ? (
            <mesh position={[0, 0.01, 0]}>
              <cylinderGeometry args={[0.12, 0.09, 0.02, 20]} />
              <meshStandardMaterial color="#f4f1ea" />
            </mesh>
          ) : (
            <mesh position={[0, 0.04, 0]}>
              <boxGeometry args={[0.12, 0.08, 0.1]} />
              <meshStandardMaterial color="#7cae5a" />
            </mesh>
          )}
        </group>
      )}
      {book && (
        <mesh position={[0, 1.66, 0.52]} rotation={[-0.5, 0, 0]}>
          <boxGeometry args={[0.28, 0.03, 0.2]} />
          <meshStandardMaterial color="#8a3b3b" />
        </mesh>
      )}
    </group>
  );
}

interface Props {
  walking: boolean;
  working: boolean;
  holding: string | null;
  book: boolean;
  look: Look;
  /** what the hands do at the counter or stove */
  task?: "cut" | "cook" | null;
}

/** Asleep: lying on the bed under the blanket (along +z, head at -z). */
function Lying({ look }: { look: Look }) {
  return (
    <group>
      <Ball p={[0, 0.12, -0.95]} r={0.15} c={look.skin} />
      <Ball p={[0, 0.14, -1.0]} r={0.155} c={look.hair} s={[1, 0.85, 0.95]} />
      <mesh position={[0, 0.1, 0.15]} castShadow>
        <boxGeometry args={[0.62, 0.22, 1.9]} />
        <meshStandardMaterial color="#8fa9c9" roughness={0.85} />
      </mesh>
    </group>
  );
}

/** In the bath: head and shoulders above the water. */
/** In the bath: head and shoulders above the water, the arms washing (one hand on the
 * shoulder, the other on the head, in turn). */
function Bathing({ look }: { look: Look }) {
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 3;
    if (armL.current) armL.current.rotation.x = -1.6 - 0.5 * Math.max(0, Math.sin(t));
    if (armR.current) armR.current.rotation.x = -1.6 - 0.5 * Math.max(0, -Math.sin(t));
  });
  return (
    <group>
      <Limb a={[0, 0.0, 0]} b={[0, 0.25, -0.05]} r={0.15} c={look.skin} />
      <Head p={[0, 0.5, -0.05]} look={look} />
      {[-1, 1].map((sd) => (
        <group key={sd} ref={sd < 0 ? armL : armR} position={[sd * 0.17, 0.27, -0.05]}>
          <Limb a={[0, 0, 0]} b={[sd * 0.04, -0.2, 0.05]} r={0.045} c={look.skin} />
          <Limb a={[sd * 0.04, -0.2, 0.05]} b={[-sd * 0.06, -0.34, 0.18]} r={0.038} c={look.skin} />
          <Ball p={[-sd * 0.07, -0.37, 0.2]} r={0.045} c={look.skin} />
        </group>
      ))}
    </group>
  );
}

/** A mosaic of soft squares over the body (in the bath, on the toilet), shimmering a little; it
 * always faces the camera. */
function Censor({ y, size, skin }: { y: number; size: number; skin: string }) {
  const tex = useMemo(() => mosaicTexture(skin), [skin]);
  const step = useRef(-1);
  useFrame(({ clock }) => {
    const k = Math.floor(clock.elapsedTime * 5);
    if (k === step.current) return;
    step.current = k;
    tex.offset.set(((k * 3) % 8) / 8, ((k * 5) % 8) / 8);
  });
  return (
    <Billboard position={[0, y, 0]}>
      <mesh renderOrder={4}>
        <planeGeometry args={[size, size * 1.1]} />
        <meshBasicMaterial map={tex} transparent opacity={0.94} depthWrite={false} />
      </mesh>
    </Billboard>
  );
}

/** 8 x 8 squares in the person's skin tone, lighter and darker, with a few pale ones. */
function mosaicTexture(skin: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const base = new Color(skin);
  const out = new Color();
  const white = new Color("#f3efe9");
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  if (g)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const v = rnd();
        out.copy(base).offsetHSL(0, -0.1, (v - 0.5) * 0.22);
        if (v > 0.82) out.lerp(white, 0.6);
        g.fillStyle = `#${out.getHexString()}`;
        g.fillRect(x * 8, y * 8, 8, 8);
      }
  const t = new CanvasTexture(c);
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  return t;
}

/** A simple dining chair (seat 0.45 m), the sitter facing +z. */
function Chair() {
  return (
    <group>
      <mesh position={[0, 0.72, -0.1]} castShadow>
        <boxGeometry args={[0.6, 0.06, 0.55]} />
        <meshStandardMaterial color="#7a5c3d" />
      </mesh>
      <mesh position={[0, 1.15, -0.36]} castShadow>
        <boxGeometry args={[0.6, 0.8, 0.06]} />
        <meshStandardMaterial color="#7a5c3d" />
      </mesh>
      {[-0.25, 0.25].flatMap((x) =>
        [-0.33, 0.13].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.36, z]}>
            <boxGeometry args={[0.05, 0.72, 0.05]} />
            <meshStandardMaterial color="#5f4630" />
          </mesh>
        )),
      )}
    </group>
  );
}

/** Centre of an object's footprint in scene units. */
function centreOf(o: WorldObject): { x: number; z: number } {
  const fp = footprintCells(o);
  const xs = fp.map((c) => c.x);
  const ys = fp.map((c) => c.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2 + 0.5,
    z: (Math.min(...ys) + Math.max(...ys)) / 2 + 0.5,
  };
}

/** The mood orb above a resident: a glowing sphere in their mood's colour with a soft halo and a
 * little light of its own; it bobs, and pulses faster while a need runs low. */
function MoodOrb({ id, at }: { id: string; at: V3 }) {
  const g = useRef<Group>(null);
  const core = useRef<Mesh>(null);
  const halo = useRef<Sprite>(null);
  const light = useRef<PointLight>(null);
  const c = useRef(new Color());
  useFrame(({ clock }) => {
    const p = store.sim.residents.find((x) => x.id === id);
    if (!p || !g.current) return;
    const t = clock.elapsedTime;
    const urgent = lowNeeds(p).length > 0;
    const pulse = 1 + (urgent ? 0.14 : 0.06) * Math.sin(t * (urgent ? 6 : 2.2));
    moodColor(p.mood, c.current);
    g.current.position.set(at[0], at[1] + Math.sin(t * 1.6 + id.length) * 0.05, at[2]);
    g.current.rotation.y = t * 0.6;
    if (core.current) {
      core.current.scale.setScalar(pulse);
      const m = core.current.material as MeshStandardMaterial;
      m.color.copy(c.current);
      m.emissive.copy(c.current);
    }
    if (halo.current) {
      halo.current.scale.setScalar(0.36 * pulse);
      (halo.current.material as SpriteMaterial).color.copy(c.current);
    }
    if (light.current) {
      light.current.color.copy(c.current);
      light.current.intensity = 0.3 + 0.15 * (pulse - 1) * 8;
    }
  });
  return (
    <group ref={g} position={at}>
      <mesh ref={core}>
        <sphereGeometry args={[0.075, 48, 32]} />
        <meshStandardMaterial
          emissiveIntensity={0.55}
          roughness={0.2}
          metalness={0.05}
          transparent
          opacity={0.95}
        />
      </mesh>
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
      <pointLight ref={light} distance={1.8} decay={2} intensity={0.3} />
    </group>
  );
}

/** Where the orb floats for each pose: centred over the head (scene units, in the figure's
 * frame; the heads of ./Person and the figures here). */
function orbAt(pose: string, onFurniture: boolean): V3 {
  if (pose === "sleep" && onFurniture) return [0, 1.25, -0.95];
  if (pose === "bath" && onFurniture) return [0, 1.62, -0.05];
  if (pose === "sit" || pose === "toilet") return [0, 2.22, -0.23];
  if (pose === "eat") return [0, 2.42, -0.13];
  return [0, 2.98, 0.01];
}

function ResidentFigure({ id }: { id: string }) {
  const { sim } = useStore();
  const r = sim.residents.find((p) => p.id === id);
  const root = useRef<Group>(null);
  const at = r?.at ? sim.obj(r.at) : undefined;
  const pose = r?.pose ?? "stand";
  // where the figure goes for poses on furniture (sofa, bed, bath), else on its cell
  const onFurniture = !r?.path && !!at && ["sit", "sleep", "bath"].includes(pose);
  useFrame(() => {
    const g = root.current;
    const p = store.sim.residents.find((x) => x.id === id);
    if (!g || !p) return;
    const o = p.at ? store.sim.obj(p.at) : undefined;
    const q = pathPose(p, store.renderTick());
    let x = q.x + 0.5;
    let z = q.y + 0.5;
    let h = q.heading;
    if (!p.path && o) {
      // the furniture's front (grid rot 0 faces +y): they sit straight back from the cell they
      // stood on, facing out
      const fx = [0, 1, 0, -1][o.rot] ?? 0;
      const fz = [1, 0, -1, 0][o.rot] ?? 1;
      if (p.pose === "sit" && o.type === "sofa") {
        x -= fx * 1.0;
        z -= fz * 1.0;
        h = Math.atan2(fx, fz);
      } else if (p.pose === "toilet") {
        x -= fx * 0.8;
        z -= fz * 0.8;
        h = Math.atan2(fx, fz);
      } else if (p.pose === "eat") {
        x += Math.sin(h) * 0.15;
        z += Math.cos(h) * 0.15;
      } else if (p.pose === "sleep" || p.pose === "bath") {
        // in the bed or tub, turned with it (as ObjectMesh turns the furniture's model); two in
        // one bed lie side by side
        const c = centreOf(o);
        x = c.x;
        z = c.z;
        h = (o.rot * Math.PI) / 2;
        const inBed = store.sim.residents.filter(
          (w) => w.pose === "sleep" && w.at === o.id && !w.path,
        );
        if (p.pose === "sleep" && inBed.length > 1) {
          const side = inBed.indexOf(p) === 0 ? -0.45 : 0.45;
          x += Math.cos(h) * side;
          z -= Math.sin(h) * side;
        }
      }
    }
    g.position.set(x, 0, z);
    let dh = h - g.rotation.y;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    g.rotation.y += p.path ? dh * 0.3 : dh;
    // the head's centre, for the speech and thought bubbles beside it
    const o2 = !p.path && o && ["sit", "sleep", "bath"].includes(p.pose);
    const [hx, hy, hz] = orbAt(p.pose, !!o2);
    const head = residentHeads.get(id) ?? new Vector3();
    residentHeads.set(id, g.localToWorld(head.set(hx, hy - 0.45, hz)));
  });
  if (!r || r.away) return null;
  const look = LOOKS[r.look] ?? LOOKS.miko;
  const sofa = at?.type === "sofa" ? at : undefined;
  const request = Boolean(sofa?.state.request) && r.waitingSince !== null;
  return (
    <group ref={root}>
      {pose === "sleep" && onFurniture ? (
        <group position={[0, 0.66, 0]}>
          <Lying look={look} />
        </group>
      ) : pose === "bath" && onFurniture ? (
        <group position={[0, 0.65, 0]}>
          <Bathing look={look} />
          <Censor y={0.12} size={0.55} skin={look.skin} />
        </group>
      ) : pose === "sit" && sofa && !r.path ? (
        <SeatedPerson palmY={request ? PALM_H * M : null} seatFront={0.45} look={look} />
      ) : pose === "eat" && !r.path ? (
        <group>
          <Chair />
          <group position={[0, 0.2, 0.1]}>
            <SeatedPerson palmY={null} seatFront={0.25} look={look} eating />
          </group>
        </group>
      ) : pose === "toilet" && !r.path ? (
        <group>
          <SeatedPerson palmY={null} seatFront={0.3} look={look} />
          <Censor y={0.95} size={0.62} skin={look.skin} />
        </group>
      ) : (
        <Standing
          walking={!!r.path}
          working={pose === "cut" || pose === "cook"}
          holding={r.holding === "drink" ? null : r.holding}
          book={pose === "read"}
          look={look}
          task={r.path ? null : pose === "cut" ? "cut" : pose === "cook" ? "cook" : null}
        />
      )}
      <MoodOrb id={id} at={orbAt(pose, onFurniture)} />
    </group>
  );
}

export function ResidentMesh() {
  const { sim } = useStore();
  return (
    <>
      {sim.residents.map((p) => (
        <ResidentFigure key={p.id} id={p.id} />
      ))}
    </>
  );
}
