import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Component, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { type Group, type Object3D, Quaternion, Vector3 } from "three";
import { binStandoff, MODELS, measuredId } from "../../core/measured";
import type { RobotState } from "../../core/sim";
import { CELL_M } from "../../core/slots";
import { live } from "../live/controller";
import { store } from "../store";

/** The measured G1, drawn from the exported model (public/g1). Joint angles come from the
 * recorded clip of the attempt in progress, so what plays is the rollout behind the outcome. */

const BASE = import.meta.env.BASE_URL;
const MODEL_URL = `${BASE}g1/g1.gltf.json`;

interface Clip {
  fps: number;
  joints: string[];
  frames: number[][];
  /** pelvis pose per frame in the model's (MuJoCo) frame: x y z qx qy qz qw */
  root?: number[][];
  /** the item's base centre per frame, three.js frame (metres) */
  item?: (number[] | null)[];
  /** the item's rotation per frame: x y z w */
  itemQ?: number[][];
  itemKind?: "bowl" | "can" | "bag";
  bin?: { binH?: number };
  /** walk cycle: the forward speed the cycle was recorded at */
  speedMps?: number;
}

interface Rest {
  joints: string[];
  stand: number[];
  rootStand: number[];
}

const cache = new Map<string, Promise<unknown>>();
function loadJson<T>(path: string): Promise<T | null> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(`${BASE}g1/${path}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    cache.set(path, p);
  }
  return p as Promise<T | null>;
}

function useJson<T>(path: string | undefined): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    setV(null);
    if (path) void loadJson<T>(path).then((d) => live && setV(d));
    return () => {
      live = false;
    };
  }, [path]);
  return v;
}

interface Joint {
  node: Object3D;
  rest: Quaternion;
  axis: Vector3;
}

const tmp = new Quaternion();

function G1Model({ r }: { r: RobotState }) {
  const gltf = useGLTF(MODEL_URL, false, false);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const joints = useMemo(() => {
    const m = new Map<string, Joint>();
    scene.traverse((o) => {
      const j = o.userData?.joint;
      const a = o.userData?.axis;
      if (typeof j === "string" && Array.isArray(a))
        m.set(j, { node: o, rest: o.quaternion.clone(), axis: new Vector3(a[0], a[1], a[2]) });
    });
    return m;
  }, [scene]);
  const rest = useJson<Rest>("joints.json");
  const walk = useJson<Clip>("clips/walk.json");
  const att = r.attempt;
  const clip = useJson<Clip>(att?.clip ? `clips/${att.clip}.json` : undefined);
  const root = useRef<Group>(null);
  const item = useRef<Group>(null);
  const pelvis = useMemo(() => scene.getObjectByName("pelvis") ?? null, [scene]);
  const model = MODELS.g1;
  const standoff =
    model && att ? binStandoff(model, measuredId(model, att.skill) ?? att.skill, att.bin) : 0.3;

  useFrame(() => {
    const t = store.renderTick();
    let names: string[] | undefined;
    let q: number[] | undefined;
    let base: number[] | undefined;
    let itemAt: number[] | null | undefined = null;
    let itemQ: number[] | undefined;
    // an attempt in live physics: the simulated joints from the physics, the rest at the pose the
    // physics holds them in (pelvis fixed at the manipulation stance)
    const lv = live.view?.robotId === r.id ? live.view : null;
    const lst = lv?.state;
    const working = r.phase === "working" && att && (clip || (att.live && lst));
    if (lv && lst && lv.meta && att?.live) {
      const m = lv.meta;
      names = [...Object.keys(m.pose)];
      q = names.map((n) => lst.joints[n] ?? m.pose[n] ?? 0);
      base = [0, 0, m.stand_z, 0, 0, 0, 1];
      // MuJoCo (x forward, y left, z up) to three.js (the model faces +z, its left is +x)
      const [x, y, z] = lst.itemPos;
      itemAt = [y, z, x];
      const [qw, qx, qy, qz] = lst.itemQuat;
      itemQ = [qy, qz, qx, qw];
    } else if (working && clip) {
      const u = Math.max(0, Math.min(1, (t - att.start) / att.ticks));
      const f = Math.min(clip.frames.length - 1, Math.floor(u * (clip.frames.length - 1)));
      names = clip.joints;
      q = clip.frames[f];
      base = clip.root?.[f];
      itemAt = clip.item?.[f];
      itemQ = clip.itemQ?.[f];
    } else if (r.phase === "moving" && walk && walk.frames.length > 0) {
      // play the gait as fast as the robot actually walks
      const rate = (r.spec.speed * CELL_M) / (walk.speedMps ?? 0.6);
      const f = Math.floor((performance.now() / 1000) * walk.fps * rate) % walk.frames.length;
      names = walk.joints;
      q = walk.frames[f];
      base = walk.root?.[f];
    } else if (rest) {
      names = rest.joints;
      q = rest.stand;
      base = rest.rootStand;
    }
    if (pelvis && base && base.length >= 7) {
      pelvis.position.set(base[0] ?? 0, base[1] ?? 0, base[2] ?? 0);
      pelvis.quaternion.set(base[3] ?? 0, base[4] ?? 0, base[5] ?? 0, base[6] ?? 1);
    }
    if (names && q)
      names.forEach((n, i) => {
        const j = joints.get(n);
        if (j) j.node.quaternion.copy(j.rest).multiply(tmp.setFromAxisAngle(j.axis, q[i] ?? 0));
      });
    // while working at furniture the G1 steps from the cell centre to its measured stand-off
    if (root.current) root.current.position.z = working ? CELL_M / 2 - standoff : 0;
    if (item.current) {
      item.current.visible = !!itemAt;
      if (itemAt) item.current.position.set(itemAt[0] ?? 0, itemAt[1] ?? 0, itemAt[2] ?? 0);
      if (itemQ)
        item.current.quaternion.set(itemQ[0] ?? 0, itemQ[1] ?? 0, itemQ[2] ?? 0, itemQ[3] ?? 1);
    }
  });

  return (
    <group ref={root}>
      <primitive object={scene} />
      <group ref={item} visible={false}>
        <ItemMesh
          kind={(att?.live ? live.view?.meta?.item : undefined) ?? clip?.itemKind ?? "bowl"}
          bagH={(clip?.bin?.binH ?? 0.5) - 0.1}
        />
      </group>
    </group>
  );
}

/** The item a clip carries, its origin at the centre of its base (as in measure/g1). */
function ItemMesh({ kind, bagH }: { kind: "bowl" | "can" | "bag"; bagH: number }) {
  if (kind === "can")
    return (
      <mesh position={[0, 0.061, 0]} castShadow>
        <cylinderGeometry args={[0.033, 0.033, 0.122, 18]} />
        <meshStandardMaterial color="#cc3b2e" />
      </mesh>
    );
  if (kind === "bag")
    return (
      <group>
        <mesh position={[0, bagH / 2, 0]} castShadow>
          <boxGeometry args={[0.3, bagH, 0.3]} />
          <meshStandardMaterial color="#26272b" roughness={0.6} />
        </mesh>
        <mesh position={[0, bagH + 0.02, 0]} castShadow>
          <sphereGeometry args={[0.025, 10, 8]} />
          <meshStandardMaterial color="#26272b" />
        </mesh>
      </group>
    );
  return (
    <mesh position={[0, 0.0275, 0]} castShadow>
      <cylinderGeometry args={[0.08, 0.045, 0.055, 20]} />
      <meshStandardMaterial color="#f4f1ea" />
    </mesh>
  );
}

/** Stand-in while the model loads, or if it cannot load. */
function Placeholder() {
  return (
    <mesh position={[0, 0.66, 0]} castShadow>
      <capsuleGeometry args={[0.16, 0.9, 6, 12]} />
      <meshStandardMaterial color="#9aa4b1" />
    </mesh>
  );
}

class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Placeholder /> : this.props.children;
  }
}

/** The G1 in metres, scaled into scene units (one unit per 0.6 m cell). */
export function G1Body({ r }: { r: RobotState }) {
  return (
    <group scale={1 / CELL_M}>
      <Fallback>
        <Suspense fallback={<Placeholder />}>
          <G1Model r={r} />
        </Suspense>
      </Fallback>
    </group>
  );
}
