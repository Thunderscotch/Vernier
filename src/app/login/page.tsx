"use client";
import React from "react";
import { sx } from "@/lib/ui";
import { VernierMark } from "@/components/Logo";

const DEMO = [
  { name: "Ananya Iyer", role: "QC ENGINEER", email: "ananya@vernier.dev" },
  { name: "Mihir Kulkarni", role: "REVIEWER", email: "mihir@vernier.dev" },
  { name: "Rohan Sharma", role: "ADMIN", email: "rohan@vernier.dev" },
];

export default function LoginPage() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("vernier1234");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function submit(e?: React.FormEvent, creds?: { email: string; password: string }) {
    if (e) e.preventDefault();
    const body = creds || { email, password };
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "sign in failed");
        setBusy(false);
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
          <input id="password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
            style={sx("width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--alloy);border-radius:7px;font:500 13px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none;margin-bottom:16px")} />

          {error && (
            <div role="alert" aria-live="polite" style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--fail);background:var(--fail-wash);border:1px solid var(--fail);border-radius:6px;padding:8px 10px;margin-bottom:14px")}>{error}</div>
          )}

          <button type="submit" disabled={busy} style={{ width: "100%", border: "none", background: "#F25C05", color: "#fff", font: "600 14px 'Instrument Sans',sans-serif", padding: "10px 12px", borderRadius: 7, cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1 }}>
            {busy ? "Signing in…" : "Sign in →"}
          </button>
        </form>

        <div style={{ marginTop: 22, paddingTop: 16, borderTop: "1px solid var(--hairline)" }}>
          <div style={sx("font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3);margin-bottom:9px")}>DEMO — SIGN IN AS</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {DEMO.map((d) => (
              <button key={d.email} type="button" onClick={() => { setEmail(d.email); submit(undefined, { email: d.email, password: "vernier1234" }); }}
                style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--alloy)", background: "var(--surface)", borderRadius: 7, padding: "8px 11px", cursor: "pointer", textAlign: "left" }}>
                <span style={{ font: "600 12px 'Instrument Sans',sans-serif", color: "var(--ink)" }}>{d.name}</span>
                <span style={{ marginLeft: "auto", font: "600 8.5px 'IBM Plex Mono',monospace", color: "var(--ink2)", background: "var(--wash)", padding: "2px 7px", borderRadius: 9 }}>{d.role}</span>
              </button>
            ))}
          </div>
          <div style={sx("font:400 10px 'IBM Plex Mono',monospace;color:var(--ink4);margin-top:10px")}>demo password · vernier1234</div>
        </div>
      </div>
    </main>
  );
}
