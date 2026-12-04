import { defineConfig } from "vite";

// Lab teleop page. Uses the repo's vite/three from the root node_modules and @mujoco/mujoco from
// lab/teleop/node_modules. `npm run dev` here (port 5174, so it never clashes with the app).
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  publicDir: "public",
  optimizeDeps: { exclude: ["@mujoco/mujoco"] },
  server: { port: 5174, strictPort: true, fs: { allow: ["../.."] } },
  worker: { format: "es" },
});
