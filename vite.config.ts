import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `base` is relative so the build works on GitHub Pages under /<repo>/ and locally.
export default defineConfig({
  base: "./",
  plugins: [react()],
  // the MuJoCo WebAssembly glue finds its .wasm next to itself; pre-bundling would break that
  // teleop's libraries are pre-bundled up front, so opening teleop in dev does not re-optimize and
  // reload the page mid-session
  optimizeDeps: {
    exclude: ["@mujoco/mujoco"],
    include: [
      "three/examples/jsm/loaders/GLTFLoader.js",
      "three/examples/jsm/controls/OrbitControls.js",
      "@mediapipe/tasks-vision",
    ],
  },
  worker: { format: "es" },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
