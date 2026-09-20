"use client";
import React from "react";
import { sx } from "@/lib/ui";
import { VernierMark } from "@/components/Logo";
import { EyeToggle } from "@/components/EyeToggle";

export default function LoginPage() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function submit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "sign in failed");
        setBusy(false);
        return;
      }
      if (data.forcePasswordReset) {
        window.location.href = "/reset-password";
        return;
      }
      const next = new URLSearchParams(window.location.search).get("next") || "/app";
      window.location.href = next;
    } catch {
      setError("network error");
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--surface)", padding: 20 }}>
      <div style={{ width: 380, maxWidth: "100%", background: "var(--panel)", border: "1px solid var(--alloy)", borderRadius: 12, padding: "28px 26px", boxShadow: "0 18px 50px rgba(16,22,27,0.10)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <VernierMark size={28} />
          <div style={{ fontFamily: "'Archivo',sans-serif", fontStretch: "125%", fontWeight: 800, letterSpacing: "2.5px", fontSize: 14 }}>VERNIER</div>
        </div>
        <h1 style={{ font: "700 20px 'Instrument Sans',sans-serif", margin: "0 0 4px" }}>Sign in</h1>
        <p style={{ font: "400 12.5px 'Instrument Sans',sans-serif", color: "var(--ink2)", margin: "0 0 20px" }}>Access the ballooning workspace.</p>

        <form onSubmit={(e) => submit(e)}>
          <label htmlFor="email" style={sx("display:block;font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3);margin-bottom:5px")}>EMAIL</label>
          <input id="email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@vernier.dev"
            style={sx("width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--alloy);border-radius:7px;font:500 13px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none;margin-bottom:14px")} />

          <label htmlFor="password" style={sx("display:block;font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3);margin-bottom:5px")}>PASSWORD</label>
          <div style={{ position: "relative" }}>
            <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
              style={sx("width:100%;box-sizing:border-box;padding:9px 36px 9px 11px;border:1px solid var(--alloy);border-radius:7px;font:500 13px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none;margin-bottom:16px")} />
            <EyeToggle visible={showPassword} onClick={() => setShowPassword((v) => !v)} />
          </div>

          {error && (
            <div role="alert" aria-live="polite" style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--fail);background:var(--fail-wash);border:1px solid var(--fail);border-radius:6px;padding:8px 10px;margin-bottom:14px")}>{error}</div>
          )}

          <button type="submit" disabled={busy} style={{ width: "100%", border: "none", background: "#F25C05", color: "#fff", font: "600 14px 'Instrument Sans',sans-serif", padding: "10px 12px", borderRadius: 7, cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1 }}>
            {busy ? "Signing in…" : "Sign in →"}
          </button>
        </form>

        <div style={{ marginTop: 18, textAlign: "center" }}>
          <a href="/signup" style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3);text-decoration:none")}>Customer? Sign up / sign in →</a>
        </div>
      </div>
    </main>
  );
}
