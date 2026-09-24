import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// CSP: inline styles are pervasive (design port), and Next injects inline
// bootstrap scripts; dev/turbopack also needs eval. Tighten script-src with
// nonces in a later pass if the inline-style port is refactored.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // SUPABASE_URL/SUPABASE_ANON_KEY are deliberately NOT prefixed
  // NEXT_PUBLIC_ (Next's usual mechanism for exposing an env var to the
  // browser) — this `env` block is the explicit, older Next.js mechanism
  // that does the same job: it inlines these two into the client bundle at
  // build time, same as NEXT_PUBLIC_ would, without the var actually being
  // named that. Both values are meant to be public (the anon key is
  // RLS-gated by design — see supabase/migrations/20260802000002_lock_down_
  // rls.sql), so shipping them to the browser is intentional, not a leak.
  // SUPABASE_SERVICE_ROLE_KEY must never appear here.
  env: {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  },
  // Default bottom-left dev route indicator sits on top of the landing
  // page's footer titleblock (same corner). Doesn't ship to users — dev-only
  // — but move it out of the way rather than live with the visual clash.
  devIndicators: { position: "bottom-right" },
  // Native / worker-heavy libs: load at runtime, don't bundle. Both OCR
  // engines are bundled — see src/lib/ocr/ocr.ts — the admin toggle
  // (Admin Portal → MODELS) switches between them at runtime.
  // sharp's linux-x64 .node needs @img/sharp-libvips-linux-x64 next to it
  // (libvips-cpp.so); keep those packages external and in the API trace.
  serverExternalPackages: [
    "onnxruntime-node",
    "ppu-paddle-ocr",
    "tesseract.js",
    "sharp",
    "@img/sharp-linux-x64",
    "@img/sharp-libvips-linux-x64",
    "@img/sharp-win32-x64",
    "@napi-rs/canvas",
    "unpdf",
    "pdf-lib",
    "exceljs",
  ],
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/@img/sharp-linux-x64/**",
      "./node_modules/@img/sharp-libvips-linux-x64/**",
      "./node_modules/sharp/**",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
    ];
  },
};

export default nextConfig;
