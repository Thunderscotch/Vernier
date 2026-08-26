"use client";
import React from "react";
import { sx } from "@/lib/ui";
import { VernierMark } from "@/components/Logo";

export default function ResetPasswordPage() {
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setError("passwords don't match");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "couldn't reset password");
        setBusy(false);
        return;
      }
      window.location.href = "/app";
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
        <h1 style={{ font: "700 20px 'Instrument Sans',sans-serif", margin: "0 0 4px" }}>Set a new password</h1>
        <p style={{ font: "400 12.5px 'Instrument Sans',sans-serif", color: "var(--ink2)", margin: "0 0 20px" }}>
          Your account was just created or invited — pick a password before continuing.
        </p>

        <form onSubmit={submit}>
          <label htmlFor="password" style={sx("display:block;font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3);margin-bottom:5px")}>NEW PASSWORD</label>
          <input id="password" name="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)}
            style={sx("width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--alloy);border-radius:7px;font:500 13px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none;margin-bottom:14px")} />

          <label htmlFor="confirm" style={sx("display:block;font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3);margin-bottom:5px")}>CONFIRM PASSWORD</label>
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)}
            style={sx("width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--alloy);border-radius:7px;font:500 13px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none;margin-bottom:16px")} />

          {error && (
            <div role="alert" aria-live="polite" style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--fail);background:var(--fail-wash);border:1px solid var(--fail);border-radius:6px;padding:8px 10px;margin-bottom:14px")}>{error}</div>
          )}

          <button type="submit" disabled={busy} style={{ width: "100%", border: "none", background: "#F25C05", color: "#fff", font: "600 14px 'Instrument Sans',sans-serif", padding: "10px 12px", borderRadius: 7, cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1 }}>
            {busy ? "Saving…" : "Set password →"}
          </button>
        </form>
      </div>
    </main>
  );
}
