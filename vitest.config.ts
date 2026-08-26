import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import path from "path";

// Unit tests for the pure extraction logic (matcher, symbol folding, word
// clustering). No DOM, no DB — those paths are covered by the manual matrix.
// Some of these files still import src/lib/supabase/admin.ts transitively
// (e.g. credits.ts, external-auth.ts) purely for its type/module surface —
// that module constructs its client eagerly at import time, so it throws if
// NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY aren't set. Next.js
// loads .env automatically; vitest doesn't, so load it explicitly here (same
// mechanism Vite itself uses) rather than weakening that module's fail-fast
// guard.
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    test: {
      include: ["src/**/*.test.ts"],
      environment: "node",
    },
    resolve: {
      // Mirror the "@/*" -> "src/*" alias from tsconfig.
      alias: { "@": path.resolve(__dirname, "src") },
    },
  };
});
