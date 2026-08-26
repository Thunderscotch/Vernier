"use client";
import { createBrowserClient } from "@supabase/ssr";

// Client-side only — used for signInWithOAuth's browser redirect to Google.
// Everything else (session reads, signInWithPassword, signUp) goes through
// the server client so the session lives in an httpOnly cookie, not
// client-readable storage.
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase is not configured");
  return createBrowserClient(url, anonKey);
}
