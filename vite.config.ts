import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `base` is relative so the build works on GitHub Pages under /<repo>/ and locally.
export default defineConfig({
  base: "./",
  plugins: [react()],
  // the MuJoCo WebAssembly glue finds its .wasm next to itself; pre-bundling would break that
  optimizeDeps: { exclude: ["@mujoco/mujoco"] },
  worker: { format: "es" },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
