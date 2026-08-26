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
  // Default bottom-left dev route indicator sits on top of the landing
  // page's footer titleblock (same corner). Doesn't ship to users — dev-only
  // — but move it out of the way rather than live with the visual clash.
  devIndicators: { position: "bottom-right" },
  // Native / worker-heavy libs: load at runtime, don't bundle. Both OCR
  // engines are bundled — see src/lib/ocr/ocr.ts — the admin toggle
  // (Admin Portal → MODELS) switches between them at runtime.
  serverExternalPackages: ["onnxruntime-node", "ppu-paddle-ocr", "tesseract.js", "sharp", "@napi-rs/canvas", "unpdf", "pdf-lib", "exceljs"],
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
