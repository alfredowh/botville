import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Component, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { type Group, type Mesh, type Object3D, Quaternion, Vector3 } from "three";
import { binStandoff, MODELS, measuredId } from "../../core/measured";
import type { RobotState } from "../../core/sim";
import { CELL_M } from "../../core/slots";
import { drive } from "../drive";
import { live } from "../live/controller";
import { store } from "../store";
import { ItemMesh, type ItemModel } from "./items";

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
  itemKind?: ItemModel;
  bin?: { binH?: number };
  /** watering: litres in the can, tap flow (l/s), pour rate (l/s) per frame */
  water?: number[][];
  /** watering: where the water runs, three.js frame (the spout in the can's frame) */
  waterAt?: {
    outlet: number[] | null;
    pivot: number[] | null;
    pot: number[] | null;
    spout: number[];
    potR: number;
    soilDz: number;
  };
  /** walk cycle: the forward speed the cycle was recorded at */
  speedMps?: number;
}

/** MuJoCo robot frame (x forward, y left, z up) to three.js (y up, the robot faces +z). */
const mjToThree = (v: number[] | null | undefined): number[] | null =>
  v ? [v[1] ?? 0, v[2] ?? 0, v[0] ?? 0] : null;

/** What the water does this frame, three.js frame: streams from the tap and the spout. */
interface WaterNow {
  outlet: number[] | null;
  pivot: number[] | null;
  /** the tap runs; the stream ends at this height (the can's opening, or the basin) */
  tap: number | null;
  /** the spout pours from `tip` down to height `to` */
  pour: { tip: number[]; to: number } | null;
  lever: number | null;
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

/** robot id -> the world position just above its head, updated every frame (the status orb
 * floats over it, following a lean or a step forward) */
export const headTops = new Map<string, Vector3>();
/** above the head, in the torso link's frame (MuJoCo axes: z up), metres */
const HEAD_TOP = new Vector3(0, 0, 0.6);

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
  const fx = useRef<WaterFxRefs>({ tapRig: null, lever: null, tap: null, pour: null });
  const pelvis = useMemo(() => scene.getObjectByName("pelvis") ?? null, [scene]);
  const torso = useMemo(() => scene.getObjectByName("torso_link") ?? null, [scene]);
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
    let water: WaterNow | null = null;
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
      const w = m.water;
      const ws = lst.water;
      if (w && ws) {
        const outlet = mjToThree(w.outlet);
        const tip = spoutTip(itemAt, itemQ, mjToThree(w.spout) ?? [0, 0, 0]);
        const pot = mjToThree(w.pot);
        water = {
          outlet,
          pivot: mjToThree(w.pivot),
          tap: ws.flow > 0 && outlet ? tapEnd(outlet, itemAt, ws.into) : null,
          pour: ws.pour > 0 ? { tip, to: ws.inPot && pot ? (pot[1] ?? 0) - w.soil_dz : 0 } : null,
          lever: lst.lever,
        };
      }
    } else if (working && clip) {
      const u = Math.max(0, Math.min(1, (t - att.start) / att.ticks));
      const f = Math.min(clip.frames.length - 1, Math.floor(u * (clip.frames.length - 1)));
      names = clip.joints;
      q = clip.frames[f];
      base = clip.root?.[f];
      itemAt = clip.item?.[f];
      itemQ = clip.itemQ?.[f];
      const wa = clip.waterAt;
      const wf = clip.water?.[Math.min(f, (clip.water?.length ?? 1) - 1)];
      if (wa && wf && itemAt && itemQ) {
        const li = clip.joints.indexOf("tap_lever_joint");
        const tip = spoutTip(itemAt, itemQ, wa.spout);
        const pot = wa.pot;
        const inPot =
          !!pot &&
          Math.hypot((tip[0] ?? 0) - (pot[0] ?? 0), (tip[2] ?? 0) - (pot[2] ?? 0)) <
            wa.potR - 0.015;
        water = {
          outlet: wa.outlet,
          pivot: wa.pivot,
          tap: (wf[1] ?? 0) > 0 && wa.outlet ? tapEnd(wa.outlet, itemAt, null) : null,
          pour: (wf[2] ?? 0) > 0 ? { tip, to: inPot && pot ? (pot[1] ?? 0) - wa.soilDz : 0 } : null,
          lever: li >= 0 ? (q?.[li] ?? null) : null,
        };
      }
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
    // driven by the player: the arms as they hold them (a gesture, not physics)
    if (r.drive && names && q) {
      const a = drive.arm;
      q = [...q];
      const set = (n: string, v: number) => {
        const i = names?.indexOf(n) ?? -1;
        if (i >= 0 && q) q[i] = v;
      };
      for (const side of ["right", "left"] as const) {
        const sg = side === "right" ? 1 : -1;
        set(`${side}_shoulder_pitch_joint`, 0.3 - 1.9 * a.lift);
        set(`${side}_elbow_joint`, 1.0 - 0.95 * a.reach);
        set(`${side}_wrist_pitch_joint`, 0.4 * a.lift);
        for (const f of ["index_0", "index_1", "middle_0", "middle_1"])
          set(`${side}_hand_${f}_joint`, sg * (0.3 + 1.1 * a.grip));
        set(`${side}_hand_thumb_2_joint`, sg * -1.1 * a.grip);
      }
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
    updateWaterFx(fx.current, working ? water : null);
    if (torso) {
      const top = headTops.get(r.id) ?? new Vector3();
      headTops.set(r.id, torso.localToWorld(top.copy(HEAD_TOP)));
    }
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
      <WaterFx refs={fx.current} />
    </group>
  );
}

/** the spout tip: the item's position plus its rotation applied to the spout (three.js frame) */
function spoutTip(at: number[], q: number[], spout: number[]): number[] {
  const v = new Vector3(spout[0], spout[1], spout[2]).applyQuaternion(
    new Quaternion(q[0], q[1], q[2], q[3]),
  );
  return [(at[0] ?? 0) + v.x, (at[1] ?? 0) + v.y, (at[2] ?? 0) + v.z];
}

/** Where the tap's stream ends: in the can's opening (about its top) when it goes in, else in the
 * basin (0.44 m below the outlet: 0.26 m above the counter plus the 0.18 m basin). With `into`
 * unknown (a recorded clip), the stream ends at the can when the can is under the outlet. */
function tapEnd(outlet: number[], itemAt: number[], into: boolean | null): number {
  const under =
    into ??
    Math.hypot((outlet[0] ?? 0) - (itemAt[0] ?? 0), (outlet[2] ?? 0) - (itemAt[2] ?? 0) - 0.03) <
      0.05;
  return under ? (itemAt[1] ?? 0) + 0.16 : (outlet[1] ?? 0) - 0.44;
}

interface WaterFxRefs {
  tapRig: Group | null;
  lever: Group | null;
  tap: Mesh | null;
  pour: Mesh | null;
}

/** Point a unit-height cylinder from (x, top, z) straight down to height `to`. */
function stream(m: Mesh | null, p: number[] | null, to: number) {
  if (!m) return;
  m.visible = !!p && (p[1] ?? 0) > to;
  if (!p || !m.visible) return;
  const h = (p[1] ?? 0) - to;
  m.position.set(p[0] ?? 0, to + h / 2, p[2] ?? 0);
  m.scale.set(1, h, 1);
}

function updateWaterFx(r: WaterFxRefs, w: WaterNow | null) {
  if (r.tapRig) {
    r.tapRig.visible = !!w?.outlet;
    if (w?.outlet) r.tapRig.position.set(w.outlet[0] ?? 0, w.outlet[1] ?? 0, w.outlet[2] ?? 0);
  }
  if (r.lever) {
    r.lever.visible = !!w?.pivot;
    if (w?.pivot) {
      r.lever.position.set(w.pivot[0] ?? 0, w.pivot[1] ?? 0, w.pivot[2] ?? 0);
      r.lever.rotation.x = w.lever ?? 0.25;
    }
  }
  stream(r.tap, w?.tap != null ? w.outlet : null, w?.tap ?? 0);
  stream(r.pour, w?.pour ? w.pour.tip : null, w?.pour?.to ?? 0);
}

const WATER = "#7fb8e6";
const STEEL = "#9aa3aa";

/** The measured sink's tap and push lever (measure/g1 g1lib.add_sink), drawn in the robot's
 * frame so they sit where the rollout had them, and the two water streams. */
function WaterFx({ refs }: { refs: WaterFxRefs }) {
  return (
    <>
      {/* gooseneck: the outlet at the origin, the arm back to the column 0.25 m behind it */}
      <group
        ref={(g) => {
          refs.tapRig = g;
        }}
        visible={false}
      >
        <mesh position={[0, 0.02, 0.012]}>
          <boxGeometry args={[0.024, 0.04, 0.024]} />
          <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.028, 0.125]}>
          <boxGeometry args={[0.024, 0.024, 0.28]} />
          <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.11, 0.25]}>
          <boxGeometry args={[0.03, 0.3, 0.03]} />
          <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.3} />
        </mesh>
      </group>
      <group
        ref={(g) => {
          refs.lever = g;
        }}
        visible={false}
      >
        <mesh position={[0, 0, -0.05]}>
          <boxGeometry args={[0.05, 0.012, 0.1]} />
          <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.3} />
        </mesh>
      </group>
      <mesh
        ref={(m) => {
          refs.tap = m;
        }}
        visible={false}
      >
        <cylinderGeometry args={[0.006, 0.006, 1, 8]} />
        <meshStandardMaterial color={WATER} transparent opacity={0.75} />
      </mesh>
      <mesh
        ref={(m) => {
          refs.pour = m;
        }}
        visible={false}
      >
        <cylinderGeometry args={[0.005, 0.007, 1, 8]} />
        <meshStandardMaterial color={WATER} transparent opacity={0.75} />
      </mesh>
    </>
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
