// The resident in the house: walking between activities, standing at the counter or stove,
// sitting on the sofa (reaching out for a drink) or at the table, reading, asleep in bed, in the
// bath; away, they are not drawn. Scene units (one per 0.6 m cell). Original figure (./Person).
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { type Group, Vector3 } from "three";
import { PALM_H } from "../../core/catalog";
import { footprintCells } from "../../core/grid";
import { residentStatus } from "../../core/resident";
import { pathPose } from "../../core/sim";
import type { WorldObject } from "../../core/types";
import { store, useStore } from "../store";
import { ItemMesh } from "./items";
import { M } from "./ObjectMesh";
import { Ball, HAIR, Limb, SeatedPerson, SHIRT, SHOES, SKIN, TROUSERS, type V3 } from "./Person";

// an adult about 1.6 m tall (scene units, one per 0.6 m): hips at 0.82 m, shoulders at 1.33 m
const HIP = 1.36;
const SHOULDER: V3 = [0.21, 2.22, 0];

/** One leg hanging from the hip (pivot at the group origin). */
function Leg() {
  return (
    <>
      <Limb a={[0, 0, 0]} b={[0, -0.64, 0.02]} r={0.08} c={TROUSERS} />
      <Limb a={[0, -0.64, 0.02]} b={[0, -1.27, 0]} r={0.062} c={TROUSERS} />
      <Ball p={[0, -1.31, 0.06]} r={0.065} c={SHOES} s={[0.9, 0.6, 1.5]} />
    </>
  );
}

/** One arm hanging from the shoulder (pivot at the group origin), or reaching forward. */
function Arm({ forward = false }: { forward?: boolean }) {
  const elbow: V3 = forward ? [0, -0.44, 0.18] : [0, -0.5, 0];
  const hand: V3 = forward ? [0, -0.62, 0.55] : [0, -0.93, 0.04];
  return (
    <>
      <Limb a={[0, 0, 0]} b={elbow} r={0.058} c={SHIRT} />
      <Limb a={elbow} b={hand} r={0.046} c={SKIN} />
      <Ball p={hand} r={0.052} c={SKIN} s={[0.9, 1.1, 1]} />
    </>
  );
}

/** Standing or walking: legs and arms swing while walking; arms forward while working. */
function Standing({ walking, working, holding, book }: Props) {
  const legL = useRef<Group>(null);
  const legR = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  useFrame(({ clock }) => {
    const s = walking ? Math.sin(clock.elapsedTime * 9) * 0.5 : 0;
    if (legL.current) legL.current.rotation.x = s;
    if (legR.current) legR.current.rotation.x = -s;
    if (armL.current) armL.current.rotation.x = working ? 0 : -s * 0.7;
    if (armR.current) armR.current.rotation.x = working ? 0 : s * 0.7;
  });
  return (
    <group>
      <group ref={legL} position={[-0.09, HIP, 0]}>
        <Leg />
      </group>
      <group ref={legR} position={[0.09, HIP, 0]}>
        <Leg />
      </group>
      <Ball p={[0, HIP + 0.04, 0]} r={0.17} c={TROUSERS} s={[1.2, 0.75, 0.95]} />
      <Limb a={[0, HIP + 0.16, 0]} b={[0, 2.13, -0.01]} r={0.17} c={SHIRT} />
      <Limb a={[0, 2.26, 0]} b={[0, 2.36, 0]} r={0.055} c={SKIN} />
      <Ball p={[0, 2.52, 0.01]} r={0.155} c={SKIN} />
      <Ball p={[0, 2.56, -0.02]} r={0.16} c={HAIR} s={[1, 0.85, 0.95]} />
      <group ref={armL} position={[-SHOULDER[0], SHOULDER[1], 0]}>
        <Arm forward={working || !!holding || book} />
      </group>
      <group ref={armR} position={[SHOULDER[0], SHOULDER[1], 0]}>
        <Arm forward={working || !!holding || book} />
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
}

/** Asleep: lying on the bed under the blanket (along +z, head at -z). */
function Lying() {
  return (
    <group>
      <Ball p={[0, 0.12, -0.95]} r={0.135} c={SKIN} />
      <Ball p={[0, 0.14, -1.0]} r={0.14} c={HAIR} s={[1, 0.85, 0.95]} />
      <mesh position={[0, 0.1, 0.15]} castShadow>
        <boxGeometry args={[0.62, 0.22, 1.9]} />
        <meshStandardMaterial color="#8fa9c9" roughness={0.85} />
      </mesh>
    </group>
  );
}

/** In the bath: head and shoulders above the water. */
function Bathing() {
  return (
    <group>
      <Limb a={[0, 0.0, 0]} b={[0, 0.25, -0.05]} r={0.15} c={SKIN} />
      <Ball p={[0, 0.48, -0.05]} r={0.135} c={SKIN} />
      <Ball p={[0, 0.52, -0.08]} r={0.14} c={HAIR} s={[1, 0.85, 0.95]} />
    </group>
  );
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

/** The resident's name and what they are doing, above their head: a plain element placed each
 * frame (drei's Html renders through a second React root, which did not commit here). */
function useTag(root: React.RefObject<Group | null>) {
  const { gl, camera, size } = useThree();
  const el = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const d = document.createElement("div");
    d.className = "resident-tag";
    d.style.cssText = "position:absolute;top:0;left:0;z-index:6;transform:translate(-50%,-50%)";
    gl.domElement.parentNode?.appendChild(d);
    el.current = d;
    return () => {
      d.remove();
      el.current = null;
    };
  }, [gl]);
  const v = new Vector3();
  useFrame(() => {
    const d = el.current;
    const g = root.current;
    const p = store.sim.resident;
    if (!d) return;
    if (!g || !p || p.away || store.ui.mode !== "live") {
      d.style.display = "none";
      return;
    }
    v.set(0, 3.0, 0);
    g.localToWorld(v).project(camera);
    if (v.z > 1) {
      d.style.display = "none";
      return;
    }
    d.style.display = "block";
    const x = ((v.x + 1) / 2) * size.width;
    const y = ((1 - v.y) / 2) * size.height;
    d.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    const text = `${p.name} · ${residentStatus(p).toLowerCase()}`;
    if (d.textContent !== text) d.textContent = text;
  });
}

export function ResidentMesh() {
  const { sim } = useStore();
  const r = sim.resident;
  const root = useRef<Group>(null);
  useTag(root);
  const at = r?.at ? sim.obj(r.at) : undefined;
  const pose = r?.pose ?? "stand";
  // where the figure goes for poses on furniture (sofa, bed, bath), else on its cell
  const onFurniture = !r?.path && at && ["sit", "sleep", "bath"].includes(pose);
  useFrame(() => {
    const g = root.current;
    const p = store.sim.resident;
    if (!g || !p) return;
    const o = p.at ? store.sim.obj(p.at) : undefined;
    const q = pathPose(p, store.renderTick());
    let x = q.x + 0.5;
    let z = q.y + 0.5;
    let h = q.heading;
    if (!p.path && o) {
      if (p.pose === "sit" && o.type === "sofa") {
        // on the seat in front of where they stood, facing away from the sofa
        x += Math.sin(h) * 1.0;
        z += Math.cos(h) * 1.0;
        h += Math.PI;
      } else if (p.pose === "eat") {
        x += Math.sin(h) * 0.15;
        z += Math.cos(h) * 0.15;
      } else if (p.pose === "sleep" || p.pose === "bath") {
        // in the bed or tub, turned with it (as ObjectMesh turns the furniture's model)
        const c = centreOf(o);
        x = c.x;
        z = c.z;
        h = (o.rot * Math.PI) / 2;
      }
    }
    g.position.set(x, 0, z);
    let dh = h - g.rotation.y;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    g.rotation.y += p.path ? dh * 0.3 : dh;
  });
  if (!r || r.away) return null;
  const sofa = at?.type === "sofa" ? at : undefined;
  const request = Boolean(sofa?.state.request);
  return (
    <group ref={root}>
      {pose === "sleep" && onFurniture ? (
        <group position={[0, 0.66, 0]}>
          <Lying />
        </group>
      ) : pose === "bath" && onFurniture ? (
        <group position={[0, 0.65, 0]}>
          <Bathing />
        </group>
      ) : pose === "sit" && sofa && !r.path ? (
        <SeatedPerson palmY={request ? PALM_H * M : null} seatFront={0.45} />
      ) : pose === "eat" && !r.path ? (
        <group>
          <Chair />
          <group position={[0, 0.2, 0.1]}>
            <SeatedPerson palmY={null} seatFront={0.25} />
          </group>
        </group>
      ) : (
        <Standing
          walking={!!r.path}
          working={pose === "cut" || pose === "cook"}
          holding={r.holding === "drink" ? null : r.holding}
          book={pose === "read"}
        />
      )}
    </group>
  );
}
