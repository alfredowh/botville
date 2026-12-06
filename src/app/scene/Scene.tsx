import { MapControls, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BufferGeometry,
  Float32BufferAttribute,
  type PerspectiveCamera as PCam,
  Vector3,
} from "three";
import { CATALOG } from "../../core/catalog";
import { footprintSize } from "../../core/grid";
import { robotPose } from "../../core/sim";
import { CELL_M } from "../../core/slots";
import type { Layout, WallEdge, WorldObject } from "../../core/types";
import { drive } from "../drive";
import { live } from "../live/controller";
import { music } from "../music";
import { isPhone } from "../screen";
import { sfx } from "../sfx";
import { store, useStore } from "../store";
import { eyePoints } from "./G1Mesh";
import { ObjectMesh } from "./ObjectMesh";
import { ResidentMesh } from "./ResidentMesh";
import { RobotMesh } from "./RobotMesh";
import { TagProjector } from "./tags";

const WALL_H = 0.7;

/** The free part of the screen (px, canvas coordinates) between the panels: under the top
 * widgets and above the bottom bar (or its corner button when it is tucked away). */
function freeArea(width: number, height: number) {
  const box = (sel: string) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 ? b : null;
  };
  const brand = box(".hud-brand");
  const home = box(".hud-home");
  const phone = isPhone();
  // on wide screens the house may reach up beside the corner widgets; on phones they span the top
  const top = phone
    ? Math.max(brand?.bottom ?? 0, home?.bottom ?? 0) + 8
    : (brand?.bottom ?? 60) + 4;
  const bar = store.ui.barCollapsed ? box(".bar-open") : box(".hud-bottom");
  const bottom = (bar ? bar.top : height - 140) - 8;
  const side = phone ? 6 : 24;
  return { left: side, right: width - side, top, bottom: Math.max(top + 120, bottom) };
}

/** The home view's direction (from the home's centre to the camera): diagonally from above, the
 * floor plan as a diamond, on every screen. */
const HOME_VIEW = new Vector3(14, 18, 16);

/** Frame the whole home (the floor and the walls' tops) to fill the free part of the screen, on
 * load, on resize and whenever the home view is asked for (Home, the house button), not when the
 * bottom panel opens or closes. */
function CameraFit({ layout }: { layout: Layout }) {
  const { camera, size, controls } = useThree() as unknown as {
    camera: import("three").OrthographicCamera;
    size: { width: number; height: number };
    controls: { target: Vector3; update: () => void } | null;
  };
  const { ui } = useStore();
  const w = layout.width;
  const h = layout.height;
  // biome-ignore lint/correctness/useExhaustiveDependencies: refit on a home-view request too
  useEffect(() => {
    if (camera.type !== "OrthographicCamera" || store.ui.camera !== "overview") return;
    const fit = () => {
      if (!controls) return;
      // the home view's angle: diagonally from above
      const dist = camera.position.distanceTo(controls.target);
      const dir = HOME_VIEW.clone().normalize();
      const offset = dir.multiplyScalar(dist);
      const centre = new Vector3(w / 2, 0, h / 2);
      camera.position.copy(centre).add(offset);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      const e = camera.matrixWorld.elements;
      const right = new Vector3(e[0], e[1], e[2]);
      const up = new Vector3(e[4], e[5], e[6]);
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      // the floor's and walls' corners, and the tops of tall furniture (a fridge)
      const pts: [number, number, number][] = [];
      for (const [x, z] of [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
      ] as const)
        for (const y of [0, WALL_H]) pts.push([x, y, z]);
      for (const o of layout.objects) {
        const top = (CATALOG[o.type]?.h ?? 0) / CELL_M;
        if (top <= WALL_H) continue;
        const { w: ow, d: od } = footprintSize(o.type, o.rot);
        for (const [x, z] of [
          [o.x, o.y],
          [o.x + ow, o.y],
          [o.x, o.y + od],
          [o.x + ow, o.y + od],
        ])
          pts.push([x ?? 0, top, z ?? 0]);
      }
      for (const [x, y, z] of pts) {
        const p = new Vector3(x, y, z).sub(centre);
        const a = p.dot(right);
        const b = p.dot(up);
        x0 = Math.min(x0, a);
        x1 = Math.max(x1, a);
        y0 = Math.min(y0, b);
        y1 = Math.max(y1, b);
      }
      const f = freeArea(size.width, size.height);
      const zoom = Math.min((f.right - f.left) / (x1 - x0), (f.bottom - f.top) / (y1 - y0));
      camera.zoom = Math.max(15, Math.min(120, zoom));
      camera.updateProjectionMatrix();
      // shift so the home's middle sits in the middle of the free area
      const sx = ((f.left + f.right) / 2 - size.width / 2) / camera.zoom - (x0 + x1) / 2;
      const sy = (size.height / 2 - (f.top + f.bottom) / 2) / camera.zoom - (y0 + y1) / 2;
      const shift = right.multiplyScalar(-sx).add(up.multiplyScalar(-sy));
      controls.target.copy(centre).add(shift);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };
    // after the panels have laid out
    const id = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(id);
    // opening or tucking away the bottom panel keeps the view; Home frames the home again
  }, [camera, controls, size.width, size.height, w, h, ui.homeFit, ui.camera]);
  return null;
}

/** Moves the camera when the UI asks to focus on something (keeps the viewing angle). */
function FocusDriver() {
  const { ui } = useStore();
  const { camera, controls } = useThree() as unknown as {
    camera: import("three").OrthographicCamera;
    controls: { target: Vector3; update: () => void } | null;
  };
  const f = ui.focus;
  useEffect(() => {
    if (!f || !controls || camera.type !== "OrthographicCamera") return;
    const offset = camera.position.clone().sub(controls.target);
    if (f.azimuth !== undefined) {
      // view from another side, same elevation and distance
      const flat = Math.hypot(offset.x, offset.z);
      offset.set(Math.sin(f.azimuth) * flat, offset.y, Math.cos(f.azimuth) * flat);
    }
    controls.target.set(f.x, 0, f.y);
    camera.position.copy(controls.target).add(offset);
    camera.zoom = f.zoom;
    camera.updateProjectionMatrix();
    controls.update();
  }, [f, camera, controls]);
  return null;
}

/** Eye height of the G1's head camera (m) and how far ahead of the head centre it sits (m). */
const EYE_H = 1.22;
const EYE_AHEAD = 0.12;
/** where the Eyes camera looks: this far ahead of the eyes (m), at table height */
const LOOK_AHEAD = 0.5;

/** The selected robot, or the first one if nothing (valid) is selected. */
function cameraRobot() {
  const { sim, ui } = store;
  return (ui.selectedRobot ? sim.robot(ui.selectedRobot) : undefined) ?? sim.robots[0];
}

/** Follow mode: keep the robot centred (the user still rotates and zooms). */
function FollowDriver() {
  const { ui } = useStore();
  const { camera, controls } = useThree() as unknown as {
    camera: import("three").OrthographicCamera;
    controls: { target: Vector3; update: () => void } | null;
  };
  useEffect(() => {
    if (ui.camera !== "follow") return;
    camera.zoom = Math.max(camera.zoom, 90);
    camera.updateProjectionMatrix();
  }, [ui.camera, camera]);
  useFrame(() => {
    if (store.ui.camera !== "follow" || !controls || camera.type !== "OrthographicCamera") return;
    const r = cameraRobot();
    if (!r) return;
    const p = robotPose(r, store.renderTick());
    const goal = new Vector3(p.x + 0.5, 0, p.y + 0.5);
    const offset = camera.position.clone().sub(controls.target);
    controls.target.lerp(goal, 0.12);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  });
  return null;
}

/** Robot's-eye view: a perspective camera at the robot's head, looking ahead and down at its
 * hands, turning with the robot. */
function EgoCamera() {
  const { ui } = useStore();
  // smoothed heading, reset when the camera switches to another robot or comes back to ego
  const heading = useMemo(() => ({ h: 0, key: "" }), []);
  useFrame(({ camera }) => {
    if (store.ui.camera !== "ego") {
      heading.key = "";
      return;
    }
    const r = cameraRobot();
    if (!r) return;
    const p = robotPose(r, store.renderTick());
    if (heading.key !== r.id) {
      heading.h = p.heading;
      heading.key = r.id;
    }
    let dh = p.heading - heading.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    heading.h += dh * 0.15;
    const f = { x: Math.sin(heading.h), z: Math.cos(heading.h) };
    const eye = EYE_H / CELL_M;
    const ahead = EYE_AHEAD / CELL_M;
    if (camera.zoom !== 1) {
      camera.zoom = 1;
      camera.updateProjectionMatrix();
    }
    // at the G1's eyes as drawn (it steps in to its stand-off at furniture and leans); before
    // the model has loaded, above the cell
    const at = eyePoints.get(r.id);
    if (at) camera.position.copy(at);
    else camera.position.set(p.x + 0.5 + f.x * ahead, eye, p.y + 0.5 + f.z * ahead);
    // look down at the hands: table height, half a metre ahead
    const look = LOOK_AHEAD / CELL_M;
    camera.lookAt(camera.position.x + f.x * look, 0.75 / CELL_M, camera.position.z + f.z * look);
  });
  return (
    <PerspectiveCamera
      makeDefault={ui.camera === "ego"}
      fov={80}
      near={0.05}
      far={200}
      ref={(c: PCam | null) => c?.updateProjectionMatrix()}
    />
  );
}

/** Side view: a perspective camera close beside the robot's working (right) hand, at the height
 * of the furniture it works at, looking at the space in front of it; turns with the robot. */
function SideCamera() {
  const { ui } = useStore();
  const heading = useMemo(() => ({ h: 0, key: "" }), []);
  useFrame(({ camera }) => {
    if (store.ui.camera !== "side") {
      heading.key = "";
      return;
    }
    const r = cameraRobot();
    if (!r) return;
    const p = robotPose(r, store.renderTick());
    if (heading.key !== r.id) {
      heading.h = p.heading;
      heading.key = r.id;
    }
    let dh = p.heading - heading.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    heading.h += dh * 0.1;
    const f = { x: Math.sin(heading.h), z: Math.cos(heading.h) };
    const right = { x: -f.z, z: f.x }; // the G1 faces +z with its left towards +x
    const u = 1 / CELL_M;
    const cx = p.x + 0.5;
    const cz = p.y + 0.5;
    if (camera.zoom !== 1) {
      camera.zoom = 1;
      camera.updateProjectionMatrix();
    }
    camera.position.set(
      cx + (right.x * 1.9 + f.x * 0.7) * u,
      1.55 * u,
      cz + (right.z * 1.9 + f.z * 0.7) * u,
    );
    camera.lookAt(cx + f.x * 0.5 * u, 0.85 * u, cz + f.z * 0.5 * u);
  });
  return (
    <PerspectiveCamera
      makeDefault={ui.camera === "side"}
      fov={55}
      near={0.05}
      far={200}
      ref={(c: PCam | null) => c?.updateProjectionMatrix()}
    />
  );
}

function Driver() {
  const { camera, size, scene } = useThree();
  useFrame(({ camera: cam }) => {
    store.frame(performance.now());
    live.camera = cam;
    live.frame();
    drive.frame(cam);
    sfx.watch(store.sim.events, store.sim.robots);
  });
  useEffect(() => {
    // `?debug` exposes a projector so end-to-end scripts can click world positions
    if (!new URLSearchParams(window.location.search).has("debug")) return;
    const w = window as unknown as Record<string, unknown>;
    w.__bv = store;
    w.__bvLive = live;
    w.__bvDrive = drive;
    w.__bvMusic = music;
    w.__bvScene = scene;
    w.__bvCamera = camera;
    w.__bvProject = (x: number, y: number, z: number) => {
      const v = new Vector3(x, y, z).project(camera);
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
    };
  }, [camera, size, scene]);
  return null;
}

/** A pointer-up after dragging the camera should not count as a click. */
const dragged = (e: ThreeEvent<MouseEvent>) => e.delta > 4;

function Walls({ layout }: { layout: Layout }) {
  const { width: W, height: H } = layout;
  const segs = useMemo(() => {
    const out: { p: [number, number, number]; s: [number, number, number] }[] = [];
    for (const w of layout.walls) {
      if (w.o === "h") out.push({ p: [w.x + 0.5, WALL_H / 2, w.y + 1], s: [1.06, WALL_H, 0.12] });
      else out.push({ p: [w.x + 1, WALL_H / 2, w.y + 0.5], s: [0.12, WALL_H, 1.06] });
    }
    out.push({ p: [W / 2, WALL_H / 2, -0.06], s: [W + 0.24, WALL_H, 0.12] });
    out.push({ p: [W / 2, WALL_H / 2, H + 0.06], s: [W + 0.24, WALL_H, 0.12] });
    out.push({ p: [-0.06, WALL_H / 2, H / 2], s: [0.12, WALL_H, H + 0.24] });
    out.push({ p: [W + 0.06, WALL_H / 2, H / 2], s: [0.12, WALL_H, H + 0.24] });
    return out;
  }, [layout.walls, W, H]);
  return (
    <>
      {segs.map((s) => (
        <mesh key={s.p.join()} position={s.p} castShadow receiveShadow>
          <boxGeometry args={s.s} />
          <meshStandardMaterial color="#f6f2ea" />
        </mesh>
      ))}
    </>
  );
}

/** The cell edge the wall tool would toggle. */
function WallGhost({ e }: { e: WallEdge }) {
  const p: [number, number, number] =
    e.o === "h" ? [e.x + 0.5, WALL_H / 2, e.y + 1] : [e.x + 1, WALL_H / 2, e.y + 0.5];
  const s: [number, number, number] = e.o === "h" ? [1, WALL_H, 0.2] : [0.2, WALL_H, 1];
  return (
    <mesh position={p}>
      <boxGeometry args={s} />
      <meshBasicMaterial color="#ffd166" transparent opacity={0.55} />
    </mesh>
  );
}

/** Nearest inner cell edge to a floor point, or null on the outer boundary. */
function edgeAt(px: number, pz: number, w: number, h: number): WallEdge | null {
  const x = Math.floor(px);
  const y = Math.floor(pz);
  const fx = px - x;
  const fy = pz - y;
  const d = [fx, 1 - fx, fy, 1 - fy];
  const k = d.indexOf(Math.min(...d));
  const e: WallEdge =
    k === 0
      ? { o: "v", x: x - 1, y }
      : k === 1
        ? { o: "v", x, y }
        : k === 2
          ? { o: "h", x, y: y - 1 }
          : { o: "h", x, y };
  const inside =
    e.o === "h"
      ? e.x >= 0 && e.x < w && e.y >= 0 && e.y < h - 1
      : e.x >= 0 && e.x < w - 1 && e.y >= 0 && e.y < h;
  return inside ? e : null;
}

function BuildGrid({ w, h }: { w: number; h: number }) {
  const geo = useMemo(() => {
    const pts: number[] = [];
    for (let x = 0; x <= w; x++) pts.push(x, 0.02, 0, x, 0.02, h);
    for (let y = 0; y <= h; y++) pts.push(0, 0.02, y, w, 0.02, y);
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pts, 3));
    return g;
  }, [w, h]);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#6b7a8f" transparent opacity={0.35} />
    </lineSegments>
  );
}

export function Scene() {
  const { sim, ui } = useStore();
  const L = sim.layout;
  const t = sim.houseTime;

  const onFloor = (e: ThreeEvent<MouseEvent>) => {
    if (dragged(e)) return;
    e.stopPropagation();
    const cell = { x: Math.floor(e.point.x), y: Math.floor(e.point.z) };
    if (!sim.grid.inBounds(cell)) return;
    const sx = e.nativeEvent.clientX;
    const sy = e.nativeEvent.clientY;
    if (ui.mode === "build") {
      if (ui.wallTool) {
        if (ui.wallHover) toggleWall(ui.wallHover);
        return;
      }
      placeAt(cell.x, cell.y);
      return;
    }
    if (!ui.selectedRobot) {
      store.toast("Select a robot first (click it or its portrait)");
      return;
    }
    store.set({ menu: { kind: "floor", cell, sx, sy } });
  };

  const toggleWall = (edge: WallEdge) => {
    const why = sim.toggleWall(edge);
    if (why) {
      store.toast(why);
      return;
    }
    const lost = sim.unreachable();
    if (lost.length) store.toast(`Robots can't reach: ${lost.slice(0, 4).join(", ")}`);
    store.notify();
  };

  const placeAt = (x: number, y: number) => {
    const p = store.ui.placing;
    if (!p) {
      store.set({ buildSelected: null });
      return;
    }
    const why = p.moving
      ? sim.moveObject(p.moving, x, y, p.rot)
      : (() => {
          const r = sim.placeObject(p.type, x, y, p.rot);
          return typeof r === "string" ? r : null;
        })();
    if (why) store.toast(why);
    else store.set(p.moving ? { placing: null, buildSelected: p.moving } : {});
  };

  const onObject = (o: WorldObject) => (e: ThreeEvent<MouseEvent>) => {
    if (dragged(e)) return;
    e.stopPropagation();
    if (ui.mode === "build") {
      if (ui.placing) {
        placeAt(Math.floor(e.point.x), Math.floor(e.point.z));
        return;
      }
      store.set({ buildSelected: o.id });
      return;
    }
    if (!ui.selectedRobot) {
      store.toast("Select a robot first (click it or its portrait)");
      return;
    }
    store.set({
      menu: { kind: "object", id: o.id, sx: e.nativeEvent.clientX, sy: e.nativeEvent.clientY },
    });
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (ui.mode === "build" && ui.wallTool) {
      const edge = edgeAt(e.point.x, e.point.z, L.width, L.height);
      const h = ui.wallHover;
      if (edge?.o !== h?.o || edge?.x !== h?.x || edge?.y !== h?.y) store.set({ wallHover: edge });
      return;
    }
    if (ui.mode !== "build" || !ui.placing) return;
    const c = { x: Math.floor(e.point.x), y: Math.floor(e.point.z) };
    if (!ui.hover || ui.hover.x !== c.x || ui.hover.y !== c.y) store.set({ hover: c });
  };

  let ghost: WorldObject | null = null;
  let ghostOk = false;
  if (ui.mode === "build" && ui.placing && ui.hover) {
    const src = ui.placing.moving ? sim.obj(ui.placing.moving) : undefined;
    ghost = {
      id: "__ghost",
      type: ui.placing.type,
      x: ui.hover.x,
      y: ui.hover.y,
      rot: ui.placing.rot,
      state: src ? src.state : {},
    };
    ghostOk = sim.canPlace(ghost.type, ghost.x, ghost.y, ghost.rot, ui.placing.moving) === null;
  }

  return (
    <Canvas shadows dpr={[1, 2]} onPointerMissed={() => store.set({ menu: null })}>
      <Driver />
      <TagProjector />
      <CameraFit layout={L} />
      <OrthographicCamera
        makeDefault={ui.camera !== "ego" && ui.camera !== "side"}
        position={[L.width / 2 + 14, 18, L.height / 2 + 16]}
        zoom={44}
        near={-100}
        far={200}
      />
      <FocusDriver />
      <FollowDriver />
      <EgoCamera />
      <SideCamera />
      <MapControls
        makeDefault
        enabled={ui.camera !== "ego" && ui.camera !== "side"}
        enablePan={ui.camera === "overview"}
        target={[L.width / 2, 0, L.height / 2]}
        enableDamping
        maxPolarAngle={1.2}
        minZoom={15}
        maxZoom={120}
      />
      <hemisphereLight args={["#ffffff", "#c9c2b5", 0.9]} />
      <directionalLight
        position={[L.width / 2 - 8, 22, L.height / 2 + 6]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-bias={-0.0005}
      />
      <group>
        <mesh
          position={[L.width / 2, -0.02, L.height / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          onClick={onFloor}
          onPointerMove={onMove}
        >
          <planeGeometry args={[400, 400]} />
          <meshStandardMaterial color="#cfd8c4" />
        </mesh>
        {L.rooms.map((r) => (
          <mesh
            key={r.id}
            position={[r.x + r.w / 2, 0, r.y + r.h / 2]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
            onClick={onFloor}
            onPointerMove={onMove}
          >
            <planeGeometry args={[r.w, r.h]} />
            <meshStandardMaterial color={r.color} />
          </mesh>
        ))}
      </group>
      {ui.mode === "build" && <BuildGrid w={L.width} h={L.height} />}
      {ui.mode === "build" && ui.wallTool && ui.wallHover && <WallGhost e={ui.wallHover} />}
      <Walls layout={L} />
      {L.objects.map((o) =>
        ui.placing?.moving === o.id ? null : (
          <ObjectMesh
            key={o.id}
            o={o}
            t={t}
            highlight={ui.mode === "build" && ui.buildSelected === o.id ? "select" : null}
            onClick={onObject(o)}
          />
        ),
      )}
      {ghost && <ObjectMesh o={ghost} t={t} highlight={ghostOk ? "ghost-ok" : "ghost-bad"} />}
      {ui.mode === "live" && <ResidentMesh />}
      {sim.robots.map((r) => (
        <RobotMesh
          key={r.id}
          r={r}
          selected={ui.selectedRobot === r.id}
          onClick={(e) => {
            if (dragged(e)) return;
            e.stopPropagation();
            store.set({ selectedRobot: r.id, menu: null });
          }}
        />
      ))}
    </Canvas>
  );
}
