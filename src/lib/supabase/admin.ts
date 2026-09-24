import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// The server-only, privileged data-access client — the direct replacement
// for Prisma's `prisma` singleton (src/lib/db.ts, being removed). Uses the
// service_role key, which bypasses Row Level Security entirely (every table
// has RLS enabled with zero policies, see supabase/migrations/
// 20260802000002_lock_down_rls.sql) — this is deliberate: this app's whole
// authz model lives in the Next.js route/proxy layer (src/proxy.ts,
// getIdentity, docScope), exactly as it did when Prisma had direct,
// unrestricted SQLite file access. Never import this client, or leak this
// key, into anything that ships to the browser.
function requireServiceRoleConfig(): { url: string; key: string } {
  // trim(): a value pasted into a host's env UI with a trailing newline made
  // every call fail with an opaque "fetch failed" (a real production outage).
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Supabase is not configured (SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY)");
  return { url, key };
}

// Reuse across HMR reloads in dev, same reasoning db.ts's own singleton had.
const globalForSupabase = globalThis as unknown as { supabaseAdmin?: ReturnType<typeof createClient<Database>> };

export const supabaseAdmin =
  globalForSupabase.supabaseAdmin ??
  (() => {
    const { url, key } = requireServiceRoleConfig();
    return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  })();

if (process.env.NODE_ENV !== "production") globalForSupabase.supabaseAdmin = supabaseAdmin;
