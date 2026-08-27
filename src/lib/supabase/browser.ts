"use client";
import { createBrowserClient } from "@supabase/ssr";

// Client-side only — used for signInWithOAuth's browser redirect to Google.
// Everything else (session reads, signInWithPassword, signUp) goes through
// the server client so the session lives in an httpOnly cookie, not
// client-readable storage.
export function createSupabaseBrowserClient() {
  // Not NEXT_PUBLIC_-prefixed — exposed to the browser bundle explicitly via
  // next.config.ts's `env` block instead (same effect, different mechanism).
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase is not configured");
  return createBrowserClient(url, anonKey);
}
