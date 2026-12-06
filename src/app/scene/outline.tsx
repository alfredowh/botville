// A thin outline that follows a piece's own shape (no box): every part of it gets a copy drawn
// from the back, pushed out a few pixels along its smoothed normals in screen space, so only a
// rim shows around the silhouette. Used in red, pulsing, for what needs doing.
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo } from "react";
import {
  BackSide,
  type BufferGeometry,
  Color,
  type Group,
  Mesh,
  type Object3D,
  ShaderMaterial,
  Vector2,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const OUTLINE = "careOutline";

/** the same shape with smoothed normals, so the pushed-out copy has no gaps at the corners */
const smoothed = new WeakMap<BufferGeometry, BufferGeometry>();
function smooth(g: BufferGeometry): BufferGeometry {
  let s = smoothed.get(g);
  if (!s) {
    s = toCreasedNormals(g, Math.PI);
    smoothed.set(g, s);
  }
  return s;
}

function outlineMaterial(color: string, px: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      color: { value: new Color(color) },
      opacity: { value: 0.9 },
      px: { value: px },
      size: { value: new Vector2(1, 1) },
    },
    vertexShader: /* glsl */ `
      uniform float px;
      uniform vec2 size;
      void main() {
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec2 n = (projectionMatrix * vec4(normalMatrix * normal, 0.0)).xy;
        float len = length(n);
        if (len > 1e-6) clip.xy += n / len * px * 2.0 / size * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float opacity;
      void main() { gl_FragColor = vec4(color, opacity); }`,
    side: BackSide,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

/** Outline every mesh under `target` while mounted; parts that appear later get one too. */
export function ShapeOutline({
  target,
  color = "#ff3b3b",
  px = 1.6,
  pulse = true,
}: {
  target: RefObject<Group | null>;
  color?: string;
  px?: number;
  pulse?: boolean;
}) {
  const mat = useMemo(() => outlineMaterial(color, px), [color, px]);
  useFrame(({ clock, size, gl }) => {
    const u = mat.uniforms;
    u.size?.value.set(size.width * gl.getPixelRatio(), size.height * gl.getPixelRatio());
    if (pulse && u.opacity) u.opacity.value = 0.6 + 0.35 * Math.sin(clock.elapsedTime * 3.5);
    const root = target.current;
    if (!root) return;
    const parts: Mesh[] = [];
    root.traverse((o: Object3D) => {
      if (!(o instanceof Mesh) || o.userData[OUTLINE]) return;
      const m = o.material as { transparent?: boolean } | undefined;
      if (m?.transparent) return; // water, glass, glow: no rim
      if (!o.children.some((c) => c.userData[OUTLINE])) parts.push(o);
    });
    for (const p of parts) {
      const rim = new Mesh(smooth(p.geometry), mat);
      rim.userData[OUTLINE] = true;
      rim.raycast = () => {}; // not clickable
      rim.renderOrder = 2;
      p.add(rim);
    }
  });
  useEffect(
    () => () => {
      const root = target.current;
      if (!root) return;
      const rims: Object3D[] = [];
      root.traverse((o) => {
        if (o.userData[OUTLINE]) rims.push(o);
      });
      for (const r of rims) r.removeFromParent();
      mat.dispose();
    },
    [target, mat],
  );
  return null;
}
