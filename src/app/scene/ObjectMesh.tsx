import { Html } from "@react-three/drei";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { type ReactNode, useMemo } from "react";
import { MeshBasicMaterial } from "three";
import { binOf, CATALOG, isFriendly, POT_H, potOf } from "../../core/catalog";
import { footprintSize } from "../../core/grid";
import { REQUEST_DEADLINE } from "../../core/needs";
import { CELL_M, SLOT_INSET_M, slotCounts } from "../../core/slots";
import type { WorldObject } from "../../core/types";
import { store } from "../store";
import { Board, ItemMesh, Knife, Pot } from "./items";

/** A G1 is in a measured attempt of this skill right now (its clip shows the item). */
const picking = (skill: string): boolean =>
  store.sim.robots.some((r) => r.phase === "working" && r.attempt?.skill === skill);

/** Vertical scale (scene units per metre). One grid cell (0.6 m) is one unit, so true scale is
 * 1 / 0.6: furniture and the measured G1 are drawn at their real proportions. */
export const M = 1 / CELL_M;

type V3 = [number, number, number];

function B(props: { p: V3; s: V3; c: string; e?: string; r?: V3; o?: number }) {
  return (
    <mesh position={props.p} rotation={props.r} castShadow receiveShadow>
      <boxGeometry args={props.s} />
      <meshStandardMaterial
        color={props.c}
        emissive={props.e ?? "#000000"}
        emissiveIntensity={props.e ? 0.9 : 0}
        transparent={props.o !== undefined}
        opacity={props.o ?? 1}
      />
    </mesh>
  );
}

function Cyl(props: {
  p: V3;
  r: number;
  h: number;
  c: string;
  e?: string;
  rt?: number;
  seg?: number;
}) {
  return (
    <mesh position={props.p} castShadow receiveShadow>
      <cylinderGeometry args={[props.rt ?? props.r, props.r, props.h, props.seg ?? 20]} />
      <meshStandardMaterial
        color={props.c}
        emissive={props.e ?? "#000000"}
        emissiveIntensity={props.e ? 0.8 : 0}
      />
    </mesh>
  );
}

const num = (o: WorldObject, k: string) => Number(o.state[k] ?? 0);
const lerpColor = (a: string, b: string, t: number) => {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (s: number) => [(s >> 16) & 255, (s >> 8) & 255, s & 255];
  const [ar, ag, ab] = ch(pa) as [number, number, number];
  const [br, bg, bb] = ch(pb) as [number, number, number];
  const m = (x: number, y: number) => Math.round(x + (y - x) * Math.max(0, Math.min(1, t)));
  return `#${((m(ar, br) << 16) | (m(ag, bg) << 8) | m(ab, bb)).toString(16).padStart(6, "0")}`;
};

function Light({ on, p }: { on: boolean; p: V3 }) {
  return (
    <B p={p} s={[0.12, 0.12, 0.04]} c={on ? "#5dff9a" : "#3a3f44"} e={on ? "#2bff7a" : undefined} />
  );
}

/** One dirty dish at a place: a plate with leftovers, a cup or cutlery (metres, scaled). */
function Dish({ kind }: { kind: number }) {
  if (kind === 1)
    return (
      <mesh position={[0.08, 0.045, 0.05]} castShadow>
        <cylinderGeometry args={[0.04, 0.035, 0.09, 16]} />
        <meshStandardMaterial color="#e8eef2" roughness={0.3} />
      </mesh>
    );
  if (kind === 2)
    return (
      <group position={[-0.12, 0, -0.06]} scale={0.7}>
        <Knife />
        <mesh position={[0, 0.003, 0.03]}>
          <boxGeometry args={[0.18, 0.004, 0.015]} />
          <meshStandardMaterial color="#c9ced3" roughness={0.25} metalness={0.8} />
        </mesh>
      </group>
    );
  return (
    <group>
      <mesh position={[0, 0.008, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.09, 0.016, 24]} />
        <meshStandardMaterial color="#f4f1ea" roughness={0.35} />
      </mesh>
      <mesh position={[0.02, 0.02, 0.01]} scale={[1, 0.3, 0.8]}>
        <sphereGeometry args={[0.04, 10, 8]} />
        <meshStandardMaterial color="#b0773c" roughness={0.8} />
      </mesh>
    </group>
  );
}

/** Dirty dishes on the table's four places (one per seat): plates, cups, cutlery. Drawn
 * unrotated, in the table's centred frame, because places are defined in grid space. */
function TableDishes({ o, y, w, d }: { o: WorldObject; y: number; w: number; d: number }) {
  const inset = SLOT_INSET_M / CELL_M;
  const at: [number, number][] = [
    [0, d / 2 - inset],
    [0, -(d / 2 - inset)],
    [-(w / 2 - inset), 0],
    [w / 2 - inset, 0],
  ];
  const out: ReactNode[] = [];
  slotCounts(o).forEach((n, k) => {
    const [x, z] = at[k] ?? [0, 0];
    for (let i = 0; i < Math.min(n, 6); i++) {
      // plate, cup and cutlery side by side; a second meal's plate stacks on the first
      const kind = i % 3;
      out.push(
        <group key={`${k}-${i}`} position={[x, y + Math.floor(i / 3) * 0.03, z]} scale={M}>
          <Dish kind={kind} />
        </group>,
      );
    }
  });
  return <>{out}</>;
}

/** Who uses this piece right now: the skills robots work with at it, and the residents at it
 * (in the middle of a stage there, not walking). Doors, lids and racks open while it is used. */
function usersOf(o: WorldObject): { skills: Set<string>; people: number } {
  const { sim } = store;
  const skills = new Set<string>();
  for (const r of sim.robots)
    if (r.phase === "working" && r.step?.kind === "skill" && r.step.objectId === o.id)
      skills.add(r.step.skill);
  const people = sim.residents.filter(
    (p) => !p.away && !p.path && p.at === o.id && p.stageEnd >= 0,
  ).length;
  return { skills, people };
}

/** Someone is watching TV right now. */
const tvOn = () =>
  store.sim.residents.some((p) => p.activity === "tv" && !p.path && p.stageEnd >= 0);

const RACK_SKILLS = ["loadDishes", "unloadDishes", "returnCleanDishes"];
const TAP_SKILLS = ["washUp", "fillWater", "pourWater"];

function model(o: WorldObject, W: number, D: number, H: number, t: number): ReactNode {
  const c = CATALOG[o.type]?.color ?? "#cccccc";
  const front = D / 2;
  const use = usersOf(o);
  const used = use.skills.size > 0 || use.people > 0;
  switch (o.type) {
    case "fridge": {
      // open while a robot has opened it, or a resident takes something out
      const open = Boolean(o.state.open) || use.people > 0;
      return (
        <>
          <B p={[0, H / 2, -0.04]} s={[W * 0.9, H, D * 0.82]} c={c} />
          {open && <B p={[0, H / 2, 0.2]} s={[W * 0.7, H * 0.9, 0.05]} c="#fffbe6" e="#fff3b0" />}
          <group position={[-W * 0.45, 0, front - 0.03]} rotation={[0, open ? -1.9 : 0, 0]}>
            <B p={[W * 0.45, H / 2, 0]} s={[W * 0.9, H * 0.98, 0.07]} c="#eef2f5" />
            <B p={[W * 0.8, H * 0.55, 0.06]} s={[0.05, H * 0.3, 0.05]} c="#8a949c" />
          </group>
        </>
      );
    }
    case "counter":
      return (
        <>
          <B p={[0, H / 2 - 0.05, 0]} s={[W * 0.98, H - 0.1, D * 0.9]} c="#e9e2d6" />
          <B p={[0, H - 0.04, 0]} s={[W, 0.08, D * 0.95]} c={c} />
          {/* left from cooking: the cutting board and knife (while a G1 picks one up, its
              recorded or live attempt draws it in the hand instead) */}
          {num(o, "board") > 0 && !picking("pickBoard") && (
            <group position={[-0.2, H, 0.05]} scale={M}>
              <Board knife={num(o, "knife") > 0 && !picking("pickKnife")} />
            </group>
          )}
          {(num(o, "board") === 0 || picking("pickBoard")) &&
            num(o, "knife") > 0 &&
            !picking("pickKnife") && (
              <group position={[-0.2, H, 0.05]} scale={M}>
                <Knife />
              </group>
            )}
        </>
      );
    case "sink":
      return (
        <>
          <B p={[0, H / 2 - 0.05, 0]} s={[W * 0.98, H - 0.1, D * 0.9]} c="#e9e2d6" />
          <B p={[0, H - 0.04, 0]} s={[W, 0.08, D * 0.95]} c="#c9b79c" />
          <B p={[0, H - 0.02, 0.05]} s={[W * 0.6, 0.06, D * 0.5]} c={c} />
          <Cyl p={[0, H + 0.2, -0.3]} r={0.04} h={0.4} c="#9aa3aa" />
          <B p={[0, H + 0.38, -0.2]} s={[0.06, 0.05, 0.22]} c="#9aa3aa" />
          {/* the tap runs while a robot washes up or fills the watering can */}
          {TAP_SKILLS.some((k) => use.skills.has(k)) && (
            <mesh position={[0, H + 0.2, -0.1]}>
              <cylinderGeometry args={[0.018, 0.026, 0.36, 10]} />
              <meshStandardMaterial color="#9fd8ff" transparent opacity={0.7} />
            </mesh>
          )}
        </>
      );
    case "stove":
      return (
        <>
          <B p={[0, H / 2, 0]} s={[W * 0.98, H, D * 0.9]} c={c} />
          {[-0.2, 0.2].flatMap((x) =>
            [-0.2, 0.2].map((z) => (
              <Cyl
                key={`${x}${z}`}
                p={[x, H + 0.01, z]}
                r={0.12}
                h={0.02}
                c={o.state.cooking && x < 0 && z > 0 ? "#c2452d" : "#22262a"}
              />
            )),
          )}
          {num(o, "pot") > 0 && (
            <group position={[-0.2, H + 0.02, 0.2]} scale={M}>
              <Pot steam={Boolean(o.state.cooking)} />
            </group>
          )}
        </>
      );
    case "dishwasher": {
      const running = Boolean(o.state.running);
      const clean = num(o, "clean") > 0;
      return (
        <>
          <B p={[0, H / 2, 0]} s={[W * 0.96, H, D * 0.9]} c={c} />
          {RACK_SKILLS.some((k) => use.skills.has(k)) ? (
            // loading or unloading: the door folded down, the rack pulled out onto it
            <>
              <B p={[0, H * 0.5, front - 0.02]} s={[W * 0.84, H * 0.8, 0.01]} c="#3c464d" />
              <B p={[0, H * 0.12, front + H * 0.3]} s={[W * 0.8, 0.03, H * 0.6]} c="#87939c" />
              <B
                p={[0, H * 0.12 + 0.09, front + H * 0.3]}
                s={[W * 0.72, 0.14, H * 0.5]}
                c="#b9c3ca"
                o={0.55}
              />
            </>
          ) : (
            <B p={[0, H * 0.45, front - 0.03]} s={[W * 0.8, H * 0.6, 0.03]} c="#87939c" />
          )}
          <Light on={running} p={[W * 0.3, H - 0.12, front - 0.02]} />
          {clean && !running && (
            <B
              p={[-W * 0.3, H - 0.12, front - 0.02]}
              s={[0.12, 0.12, 0.04]}
              c="#7cc8ff"
              e="#4ab0ff"
            />
          )}
        </>
      );
    }
    case "cabinet":
    case "wardrobe":
      return used ? (
        // in use: both doors swung open, the shelves inside
        <>
          <B p={[0, H / 2, -0.03]} s={[W * 0.96, H, D * 0.84]} c={c} />
          <B p={[0, H / 2, front - 0.08]} s={[W * 0.88, H * 0.94, 0.01]} c="#3b2d22" />
          {[0.3, 0.5, 0.7].map((f) => (
            <B key={f} p={[0, H * f, front - 0.1]} s={[W * 0.88, 0.03, 0.06]} c={c} />
          ))}
          {[-1, 1].map((sd) => (
            <group
              key={sd}
              position={[sd * W * 0.48, 0, front - 0.04]}
              rotation={[0, sd * 1.75, 0]}
            >
              <B p={[-sd * W * 0.24, H / 2, 0]} s={[W * 0.47, H * 0.95, 0.03]} c={c} />
            </group>
          ))}
        </>
      ) : (
        <>
          <B p={[0, H / 2, 0]} s={[W * 0.96, H, D * 0.9]} c={c} />
          <B p={[0, H / 2, front - 0.04]} s={[0.02, H * 0.95, 0.02]} c="#4a3a2c" />
          <B p={[-0.08, H * 0.5, front - 0.02]} s={[0.04, 0.25, 0.04]} c="#d8c7a6" />
          <B p={[0.08, H * 0.5, front - 0.02]} s={[0.04, 0.25, 0.04]} c="#d8c7a6" />
        </>
      );
    case "table": {
      const legs: V3[] = [
        [-W / 2 + 0.15, H / 2, -D / 2 + 0.15],
        [W / 2 - 0.15, H / 2, -D / 2 + 0.15],
        [-W / 2 + 0.15, H / 2, D / 2 - 0.15],
        [W / 2 - 0.15, H / 2, D / 2 - 0.15],
      ];
      return (
        <>
          <B p={[0, H - 0.05, 0]} s={[W * 0.92, 0.1, D * 0.92]} c={c} />
          {legs.map((p) => (
            <B key={p.join()} p={p} s={[0.1, H, 0.1]} c="#7a5c3d" />
          ))}
        </>
      );
    }
    case "trashbin": {
      const fill = num(o, "fill") / 100;
      return (
        <>
          <Cyl p={[0, H / 2, 0]} r={0.3} rt={0.34} h={H} c={c} />
          <Cyl
            p={[0, H * fill * 0.95 + 0.02, 0]}
            r={0.29}
            h={0.04}
            c={fill > 0.6 ? "#3b3b3b" : "#555"}
          />
          {/* the lid tips back while a robot takes the bag out */}
          <group position={[0, H, -0.34]} rotation={[used ? -1.4 : 0, 0, 0]}>
            <Cyl p={[0, 0.015, 0.34]} r={0.35} h={0.03} c={lerpColor(c, "#000000", 0.2)} />
          </group>
        </>
      );
    }
    case "sofa": {
      const req = Boolean(o.state.request);
      const left = Math.max(0, Math.ceil((num(o, "deadline") - t) / 60));
      return (
        <>
          <B p={[0, 0.35, 0.05]} s={[W * 0.95, 0.4, D * 0.8]} c={c} />
          <B p={[0, 0.75, -D / 2 + 0.15]} s={[W * 0.95, 0.75, 0.25]} c={c} />
          <B
            p={[-W / 2 + 0.12, 0.55, 0]}
            s={[0.22, 0.5, D * 0.9]}
            c={lerpColor(c, "#000000", 0.15)}
          />
          <B
            p={[W / 2 - 0.12, 0.55, 0]}
            s={[0.22, 0.5, D * 0.9]}
            c={lerpColor(c, "#000000", 0.15)}
          />

          {/* the classic household's request (residents say it in a speech bubble instead) */}
          {req && !store.sim.lived && (
            <Html zIndexRange={[10, 0]} center position={[0, 2.2, 0]} className="bubble">
              Drink, please! <b>{Math.min(left, REQUEST_DEADLINE / 60)} min</b>
            </Html>
          )}
        </>
      );
    }
    case "tv":
      return (
        <>
          <B p={[0, 0.25, 0]} s={[W * 0.9, 0.5, D * 0.6]} c={c} />
          <B
            p={[0, 1.0, -0.05]}
            s={[W * 0.85, 0.9, 0.06]}
            c="#111418"
            e={
              tvOn()
                ? (["#3a78c2", "#4aa38a", "#b0663c"][Math.floor(t / 90) % 3] ?? "#3a78c2")
                : "#1d3350"
            }
          />
        </>
      );
    case "bookshelf":
      return (
        <>
          <B p={[0, H / 2, -0.05]} s={[W * 0.96, H, D * 0.8]} c={c} />
          {[0.25, 0.5, 0.75].map((f, i) => (
            <B
              key={f}
              p={[0, H * f, front - 0.2]}
              s={[W * 0.8, H * 0.18, 0.12]}
              c={["#b55d4c", "#4c7bb5", "#c9a640"][i] as string}
            />
          ))}
        </>
      );
    case "plant": {
      const water = num(o, "water") / 100;
      const leaf = lerpColor("#9a7b45", "#3f8f45", water * 1.6 - 0.2);
      const s = 0.75 + 0.35 * Math.min(1, water * 1.5);
      // robot-friendly: on a stand that lifts the pot's rim from 0.3 to 0.5 m
      const lift = (potOf(o) - POT_H) * M;
      return (
        <>
          {lift > 0 && (
            <>
              <B p={[0, lift - 0.03, 0]} s={[0.62, 0.06, 0.62]} c="#8a6a4a" />
              {[-1, 1].flatMap((x) =>
                [-1, 1].map((z) => (
                  <B
                    key={`${x}${z}`}
                    p={[x * 0.25, (lift - 0.06) / 2, z * 0.25]}
                    s={[0.05, lift - 0.06, 0.05]}
                    c="#6e5238"
                  />
                )),
              )}
            </>
          )}
          <group position={[0, lift, 0]}>
            <Cyl p={[0, 0.25, 0]} r={0.2} rt={0.26} h={0.5} c="#b5653d" />
            <mesh
              position={[0, 0.5 + 0.45 * s, 0]}
              scale={[s, s * (0.7 + 0.3 * water), s]}
              castShadow
            >
              <icosahedronGeometry args={[0.42, 1]} />
              <meshStandardMaterial color={leaf} flatShading />
            </mesh>
          </group>
        </>
      );
    }
    case "bed":
      return (
        <>
          <B p={[0, 0.2, 0]} s={[W * 0.95, 0.4, D * 0.95]} c="#8a6a4a" />
          <B p={[0, 0.5, 0.05]} s={[W * 0.9, 0.2, D * 0.88]} c={c} />
          <B p={[0, 0.66, -D / 2 + 0.35]} s={[W * 0.7, 0.14, 0.4]} c="#ffffff" />
          <B p={[0, 0.62, 0.35]} s={[W * 0.92, 0.08, D * 0.55]} c="#8fa9c9" />
        </>
      );
    case "toilet": {
      const dirt = num(o, "dirt") / 100;
      const col = lerpColor(c, "#a89a6a", dirt * 0.7);
      return (
        <>
          <B p={[0, 0.3, 0.05]} s={[0.45, 0.6, 0.6]} c={col} />
          <B p={[0, 0.75, -0.3]} s={[0.55, 0.6, 0.25]} c={col} />
          {/* the lid: up while someone uses or cleans it */}
          {used ? (
            <B p={[0, 0.88, -0.15]} s={[0.42, 0.5, 0.03]} c="#f4f6f7" />
          ) : (
            <B p={[0, 0.615, 0.08]} s={[0.42, 0.03, 0.5]} c="#f4f6f7" />
          )}
        </>
      );
    }
    case "bathtub":
      return (
        <>
          <B p={[0, H / 2, 0]} s={[W * 0.96, H, D * 0.9]} c={c} />
          <B p={[0, H - 0.04, 0]} s={[W * 0.8, 0.06, D * 0.65]} c={used ? "#9fd3ea" : "#bfe0ee"} />
          {/* foam while someone bathes */}
          {use.people > 0 &&
            [-0.5, -0.2, 0.15, 0.45, 0.7].map((x, i) => (
              <mesh key={x} position={[x * W * 0.5, H, ((i % 2) - 0.5) * D * 0.3]}>
                <sphereGeometry args={[0.09 + (i % 3) * 0.03, 12, 8]} />
                <meshStandardMaterial color="#ffffff" roughness={0.9} />
              </mesh>
            ))}
          {/* a used towel draped over the edge */}
          {num(o, "towel") > 0 && (
            <B p={[W * 0.3, H - 0.1, D / 2 - 0.02]} s={[0.4, 0.3, 0.06]} c="#e07a8a" />
          )}
        </>
      );
    case "door":
      return (
        <>
          {/* swung open while someone goes out or a robot hands something through it */}
          <group position={[-W * 0.475, 0, D / 2 - 0.1]} rotation={[0, used ? -1.4 : 0, 0]}>
            <B p={[W * 0.475, H / 2, 0]} s={[W * 0.95, H, 0.08]} c={c} o={0.9} />
            <B p={[W * 0.775, H * 0.48, 0.08]} s={[0.06, 0.06, 0.08]} c="#d9b866" />
          </group>
          {num(o, "groceries") > 0 && (
            <group position={[-0.25, 0, D / 2 + 0.25]} scale={M}>
              <ItemMesh kind="groceries" />
            </group>
          )}
          {num(o, "trashOut") > 0 && (
            <Html
              zIndexRange={[10, 0]}
              center
              position={[0, H + 0.4, 0]}
              className="obj-badge muted"
            >
              {num(o, "trashOut")} bag{num(o, "trashOut") > 1 ? "s" : ""} out
            </Html>
          )}
        </>
      );
    case "dock":
      return (
        <>
          <Cyl p={[0, 0.02, 0]} r={0.42} h={0.04} c="#24323a" />
          <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.3, 0.38, 32]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.6} />
          </mesh>
        </>
      );
    default:
      return <B p={[0, H / 2, 0]} s={[W * 0.9, H, D * 0.9]} c={c} />;
  }
}

/** Something needs doing here: a thirsty plant, a full trash bin, a dirty toilet. */
function needsCare(o: WorldObject): boolean {
  if (o.type === "plant") return num(o, "water") < 45;
  if (o.type === "trashbin") return num(o, "fill") > 60;
  if (o.type === "toilet") return num(o, "dirt") >= 50;
  return false;
}

/** A red outline around a piece that needs doing, pulsing softly (no words): bars along the
 * edges of its box, drawn over everything so it shows from any side. */
function NeedOutline({ w, d, h }: { w: number; d: number; h: number }) {
  // one material for every bar, so they pulse together
  const mat = useMemo(
    () =>
      new MeshBasicMaterial({
        color: "#ff3b3b",
        transparent: true,
        opacity: 0.8,
        depthTest: false,
        toneMapped: false,
      }),
    [],
  );
  const bars = useMemo(() => {
    const t = 0.045;
    const W = w + 0.1;
    const D = d + 0.1;
    const H = h + 0.06;
    const out: { p: V3; s: V3 }[] = [];
    for (const y of [0.02, H])
      out.push(
        { p: [0, y, -D / 2], s: [W, t, t] },
        { p: [0, y, D / 2], s: [W, t, t] },
        { p: [-W / 2, y, 0], s: [t, t, D] },
        { p: [W / 2, y, 0], s: [t, t, D] },
      );
    for (const x of [-W / 2, W / 2])
      for (const z of [-D / 2, D / 2]) out.push({ p: [x, H / 2, z], s: [t, H, t] });
    return out;
  }, [w, d, h]);
  useFrame(({ clock }) => {
    mat.opacity = 0.5 + 0.4 * Math.sin(clock.elapsedTime * 3.5);
  });
  return (
    <group>
      {bars.map((b) => (
        <mesh key={b.p.join()} position={b.p} material={mat} renderOrder={3}>
          <boxGeometry args={b.s} />
        </mesh>
      ))}
    </group>
  );
}

export function ObjectMesh(props: {
  o: WorldObject;
  t: number;
  highlight?: "select" | "ghost-ok" | "ghost-bad" | null;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const { o } = props;
  const t = CATALOG[o.type];
  if (!t) return null;
  const { w, d } = footprintSize(o.type, o.rot);
  // a robot-friendly bin is the small one
  const H = (o.type === "trashbin" && isFriendly(o) ? binOf(o).binH : t.h) * M;
  const inner = model(o, t.w, t.d, H, props.t);
  const ghost = props.highlight === "ghost-ok" || props.highlight === "ghost-bad";
  return (
    <group position={[o.x + w / 2, 0, o.y + d / 2]}>
      <group rotation={[0, (o.rot * Math.PI) / 2, 0]} onClick={props.onClick}>
        {inner}
      </group>
      {o.type === "table" && <TableDishes o={o} y={H} w={w} d={d} />}
      {!ghost && needsCare(o) && (
        <NeedOutline
          w={w}
          d={d}
          h={o.type === "plant" ? H + (potOf(o) - POT_H) * M : o.type === "toilet" ? 1.05 : H}
        />
      )}
      {props.highlight && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial
            color={props.highlight === "ghost-bad" ? "#ff5a5a" : ghost ? "#4ade80" : "#ffd166"}
            transparent
            opacity={0.45}
          />
        </mesh>
      )}
    </group>
  );
}
