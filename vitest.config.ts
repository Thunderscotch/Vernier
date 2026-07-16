import { defineConfig } from "vitest/config";
import path from "path";

// Unit tests for the pure extraction logic (matcher, symbol folding, word
// clustering). No DOM, no DB — those paths are covered by the manual matrix.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    // Mirror the "@/*" -> "src/*" alias from tsconfig.
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
