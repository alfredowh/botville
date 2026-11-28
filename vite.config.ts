import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `base` is relative so the build works on GitHub Pages under /<repo>/ and locally.
export default defineConfig({
  base: "./",
  plugins: [react()],
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
