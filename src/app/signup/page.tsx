"use client";
import React from "react";
import { sx } from "@/lib/ui";
import { VernierMark } from "@/components/Logo";
import { EyeToggle } from "@/components/EyeToggle";

const seg: React.CSSProperties = { flex: 1, padding: "8px 0", border: "none", cursor: "pointer", font: "600 11px 'IBM Plex Mono',monospace", letterSpacing: "0.5px" };
const inputStyle = sx(
  "width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--alloy);border-radius:7px;font:500 13px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none;margin-bottom:14px"
);
const labelStyle = sx("display:block;font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3);margin-bottom:5px");

export default function SignupPage() {
  const [mode, setMode] = React.useState<"signup" | "signin">("signup");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (mode === "signup" && password !== confirmPassword) {
      setError("passwords don't match");
      return;
    }

    setBusy(true);
    try {
      const body: Record<string, string> = { action: mode, email, password };
      if (mode === "signup") body.name = name;
      const res = await fetch("/api/auth/self-serve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "something went wrong");
        setBusy(false);
        return;
      }
      // Signup account-provisions and signs the customer straight in server-side
      // (src/app/api/auth/self-serve/route.ts) — no confirmation-email detour.
      const next = new URLSearchParams(window.location.search).get("next") || "/app";
      window.location.href = next;
    } catch {
      setError("network error");
      setBusy(false);
    }
  }

  const activeBg = "#F25C05";
  const activeC = "#fff";

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--surface)", padding: 20 }}>
      <div style={{ width: 380, maxWidth: "100%", background: "var(--panel)", border: "1px solid var(--alloy)", borderRadius: 12, padding: "28px 26px", boxShadow: "0 18px 50px rgba(16,22,27,0.10)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <VernierMark size={28} />
          <div style={{ fontFamily: "'Archivo',sans-serif", fontStretch: "125%", fontWeight: 800, letterSpacing: "2.5px", fontSize: 14 }}>VERNIER</div>
        </div>

        <div style={{ display: "flex", border: "1px solid var(--alloy)", borderRadius: 7, overflow: "hidden", marginBottom: 20 }}>
          <button type="button" onClick={() => setMode("signup")} style={{ ...seg, background: mode === "signup" ? activeBg : "var(--surface)", color: mode === "signup" ? activeC : "var(--ink2)" }}>
            SIGN UP
          </button>
          <button type="button" onClick={() => setMode("signin")} style={{ ...seg, borderLeft: "1px solid var(--alloy)", background: mode === "signin" ? activeBg : "var(--surface)", color: mode === "signin" ? activeC : "var(--ink2)" }}>
            SIGN IN
          </button>
        </div>

        <h1 style={{ font: "700 20px 'Instrument Sans',sans-serif", margin: "0 0 4px" }}>{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
        <p style={{ font: "400 12.5px 'Instrument Sans',sans-serif", color: "var(--ink2)", margin: "0 0 20px" }}>
          {mode === "signup" ? "3 free documents to start — no card required." : "Sign in to your Vernier account."}
        </p>

        <form onSubmit={submit}>
          {mode === "signup" && (
            <>
              <label htmlFor="name" style={labelStyle}>NAME</label>
              <input id="name" name="name" type="text" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" style={inputStyle} />
            </>
          )}

          <label htmlFor="email" style={labelStyle}>EMAIL</label>
          <input id="email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" style={inputStyle} />

          <label htmlFor="password" style={labelStyle}>PASSWORD</label>
          <div style={{ position: "relative", marginBottom: 14 }}>
            <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} style={{ ...inputStyle, marginBottom: 0, paddingRight: 36 }} />
            <EyeToggle visible={showPassword} onClick={() => setShowPassword((v) => !v)} />
          </div>

          {mode === "signup" && (
            <>
              <label htmlFor="confirmPassword" style={labelStyle}>CONFIRM PASSWORD</label>
              <div style={{ position: "relative", marginBottom: 16 }}>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={{ ...inputStyle, marginBottom: 0, paddingRight: 36, borderColor: confirmPassword && confirmPassword !== password ? "var(--fail)" : "var(--alloy)" }}
                />
                <EyeToggle visible={showConfirmPassword} onClick={() => setShowConfirmPassword((v) => !v)} />
              </div>
            </>
          )}

          {error && (
            <div role="alert" aria-live="polite" style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--fail);background:var(--fail-wash);border:1px solid var(--fail);border-radius:6px;padding:8px 10px;margin-bottom:14px")}>{error}</div>
          )}

          <button type="submit" disabled={busy} style={{ width: "100%", border: "none", background: activeBg, color: "#fff", font: "600 14px 'Instrument Sans',sans-serif", padding: "10px 12px", borderRadius: 7, cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1 }}>
            {busy ? "One moment…" : mode === "signup" ? "Create account →" : "Sign in →"}
          </button>
        </form>

        <div style={{ marginTop: 18, textAlign: "center" }}>
          <a href="/login" style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3);text-decoration:none")}>Staff? Sign in →</a>
        </div>
      </div>
    </main>
  );
}
