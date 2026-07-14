"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { VernierMark } from "@/components/Logo";

// Machine-dark operator palette (fixed — this is the internal ops surface,
// deliberately distinct from the sheet-white customer platform).
const C = {
  bg: "#0A0E12",
  panel: "#12181E",
  panel2: "#161D24",
  border: "#222C35",
  hair: "#1B232B",
  ink: "#D7E0E8",
  ink2: "#8A97A2",
  ink3: "#5C6875",
  green: "#41B98A",
  amber: "#DBA92F",
  red: "#E66A5E",
  blue: "#6FA8F0",
  orange: "#F25C05",
};
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const SANS = "'Instrument Sans', system-ui, sans-serif";
const ARCH = "'Archivo', sans-serif";

const TABS = ["JOBS", "MODELS", "QUALITY", "AUDIT"] as const;
type Tab = (typeof TABS)[number];

const statusColor: Record<string, string> = { running: C.blue, done: C.green, failed: C.red, prod: C.green, staged: C.amber, eval: C.ink3, ok: C.green, review: C.amber, proc: C.blue, fail: C.red, queue: C.ink3 };

export default function AdminPortal() {
  const [tab, setTab] = React.useState<Tab>("JOBS");
  const [jobs, setJobs] = React.useState<any[]>([]);
  const [models, setModels] = React.useState<any[]>([]);
  const [metrics, setMetrics] = React.useState<any>(null);
  const [audit, setAudit] = React.useState<any[]>([]);
  const [notice, setNotice] = React.useState<{ type: string; msg: string } | null>(null);
  const [tick, setTick] = React.useState(0);

  const j = (u: string) => fetch(u).then((r) => r.json());
  const loadJobs = React.useCallback(() => j("/api/admin/jobs").then(setJobs).catch(() => {}), []);
  const loadModels = React.useCallback(() => j("/api/admin/models").then(setModels).catch(() => {}), []);
  const loadMetrics = React.useCallback(() => j("/api/admin/metrics").then(setMetrics).catch(() => {}), []);
  const loadAudit = React.useCallback(() => j("/api/admin/audit").then(setAudit).catch(() => {}), []);

  React.useEffect(() => {
    loadJobs();
    loadModels();
    loadMetrics();
    loadAudit();
    const t = setInterval(() => {
      loadJobs();
      loadMetrics();
      setTick((n) => n + 1);
    }, 2500);
    return () => clearInterval(t);
  }, [loadJobs, loadModels, loadMetrics, loadAudit]);

  React.useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  async function modelAction(id: string, action: "promote" | "rollback") {
    try {
      const res = await fetch(`/api/admin/models/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const data = await res.json();
      if (!res.ok) setNotice({ type: "error", msg: data.error || "action failed" });
      else setNotice({ type: "ok", msg: action === "promote" ? "Model promoted" : "Model rolled back" });
    } catch {
      setNotice({ type: "error", msg: "network error" });
    }
    loadModels();
    loadAudit();
  }

  const card: React.CSSProperties = { background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8 };
  const th: React.CSSProperties = { font: `600 9px ${MONO}`, letterSpacing: "0.8px", color: C.ink3, padding: "8px 12px", textAlign: "left" };
  const td: React.CSSProperties = { font: `500 12px ${MONO}`, color: C.ink, padding: "9px 12px", borderTop: `1px solid ${C.hair}` };

  const pill = (text: string, color: string) => (
    <span style={{ font: `600 9px ${MONO}`, color, background: color + "22", padding: "2px 7px", borderRadius: 4, whiteSpace: "nowrap" }}>{text}</span>
  );
  const bar = (pct: number, color: string) => (
    <div style={{ width: 70, height: 4, background: C.border, borderRadius: 3 }}>
      <div style={{ width: `${pct}%`, height: 4, background: color, borderRadius: 3, transition: "width 0.4s ease" }} />
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.ink, fontFamily: SANS, display: "flex", flexDirection: "column" }}>
      {/* top bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 20px", borderBottom: `1px solid ${C.border}`, background: C.panel2 }}>
        <VernierMark size={26} ink={C.ink} sub={C.ink2} />
        <div style={{ fontFamily: ARCH, fontStretch: "125%", fontWeight: 800, letterSpacing: "2px", fontSize: 14 }}>VERNIER · OPS</div>
        {pill("DEV", C.amber)}
        <span style={{ font: `500 10px ${MONO}`, color: C.ink3 }}>INTERNAL — OPERATOR ONLY</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, font: `500 10px ${MONO}`, color: C.ink3 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: C.green, animation: "pulse 2s infinite" }} />
          LIVE · {new Date().toLocaleTimeString()}
        </div>
        <button onClick={() => fetch("/api/auth/logout", { method: "POST" }).finally(() => (window.location.href = "/login"))} style={{ border: `1px solid ${C.border}`, background: "transparent", color: C.ink2, cursor: "pointer", font: `600 10px ${MONO}`, padding: "5px 10px", borderRadius: 5 }}>SIGN OUT</button>
      </div>

      {/* tabs */}
      <div style={{ display: "flex", gap: 2, padding: "0 20px", borderBottom: `1px solid ${C.border}`, background: C.panel2 }}>
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{ border: "none", background: "transparent", cursor: "pointer", padding: "11px 14px", font: `600 11px ${MONO}`, letterSpacing: "0.6px", color: tab === t ? C.ink : C.ink3, borderBottom: `2px solid ${tab === t ? C.orange : "transparent"}` }}
          >
            {t}
            {t === "JOBS" && jobs.filter((x) => x.status === "running").length > 0 ? ` · ${jobs.filter((x) => x.status === "running").length}` : ""}
          </button>
        ))}
      </div>

      {notice && (
        <div style={{ margin: "12px 20px 0", padding: "10px 14px", borderRadius: 6, font: `500 12px ${MONO}`, background: (notice.type === "error" ? C.red : C.green) + "1e", color: notice.type === "error" ? C.red : C.green, border: `1px solid ${(notice.type === "error" ? C.red : C.green) + "55"}` }}>
          {notice.type === "error" ? "⛔ " : "✓ "}
          {notice.msg}
        </div>
      )}

      <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
        {/* JOBS MONITOR */}
        {tab === "JOBS" && (
          <div style={card}>
            <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>EXTRACTION QUEUE — LIVE</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {["DOC", "VENDOR", "STAGE", "PROGRESS", "STATUS", "ERROR"].map((h) => (
                      <th key={h} style={th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {jobs.length === 0 && (
                    <tr><td style={{ ...td, color: C.ink3 }} colSpan={6}>No jobs in the last window.</td></tr>
                  )}
                  {jobs.map((jb) => {
                    const stages = ["LOCATE", "READ", "PARSE", "BALLOON"];
                    return (
                      <tr key={jb.id}>
                        <td style={td}>{jb.drgNo || jb.doc}</td>
                        <td style={{ ...td, color: C.ink2, fontFamily: SANS }}>{jb.vendor}</td>
                        <td style={{ ...td, color: C.ink2 }}>{stages[jb.stage] || "—"}</td>
                        <td style={td}><div style={{ display: "flex", alignItems: "center", gap: 8 }}>{bar(jb.pct, statusColor[jb.status] || C.blue)}<span style={{ font: `500 10px ${MONO}`, color: C.ink3 }}>{jb.pct}%</span></div></td>
                        <td style={td}>{pill(String(jb.status).toUpperCase(), statusColor[jb.status] || C.ink3)}</td>
                        <td style={{ ...td, color: C.red, fontSize: 10 }}>{jb.error || ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MODEL REGISTRY */}
        {tab === "MODELS" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ ...card, padding: "12px 16px", font: `500 11px ${MONO}`, color: C.ink2, borderLeft: `3px solid ${C.orange}` }}>
              LICENSE GOVERNANCE — a <span style={{ color: C.red }}>RESEARCH</span>-licensed model can never reach production. Promotion is blocked server-side until the commercial swap.
            </div>
            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>MODEL REGISTRY</div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 820, borderCollapse: "collapse" }}>
                  <thead>
                    <tr>{["MODEL", "STAGE", "VERSION", "LICENSE", "STATUS", "ROLLOUT", "RECALL", "ACTIONS"].map((h) => <th key={h} style={th}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {models.map((m) => (
                      <tr key={m.id}>
                        <td style={{ ...td, fontFamily: SANS, fontWeight: 600 }}>{m.name}</td>
                        <td style={{ ...td, color: C.ink2 }}>{m.stage}</td>
                        <td style={{ ...td, color: C.ink2 }}>{m.version}</td>
                        <td style={td}>{pill(m.license, m.license === "COMMERCIAL" ? C.green : C.red)}</td>
                        <td style={td}>{pill(String(m.status).toUpperCase(), statusColor[m.status] || C.ink3)}</td>
                        <td style={td}><div style={{ display: "flex", alignItems: "center", gap: 8 }}>{bar(m.rollout, m.status === "prod" ? C.green : C.amber)}<span style={{ font: `500 10px ${MONO}`, color: C.ink3 }}>{m.rollout}%</span></div></td>
                        <td style={{ ...td, color: m.recall >= 0.95 ? C.green : C.amber }}>{m.recall ? (m.recall * 100).toFixed(1) + "%" : "—"}</td>
                        <td style={td}>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button onClick={() => modelAction(m.id, "promote")} style={{ border: `1px solid ${C.border}`, background: "transparent", color: m.license === "RESEARCH" ? C.ink3 : C.green, cursor: "pointer", font: `600 10px ${MONO}`, padding: "4px 9px", borderRadius: 4 }}>PROMOTE</button>
                            <button onClick={() => modelAction(m.id, "rollback")} style={{ border: `1px solid ${C.border}`, background: "transparent", color: C.ink2, cursor: "pointer", font: `600 10px ${MONO}`, padding: "4px 9px", borderRadius: 4 }}>ROLLBACK</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* QUALITY DASHBOARD */}
        {tab === "QUALITY" && metrics && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
              {[
                { label: "EXTRACTION RECALL", value: (metrics.recall * 100).toFixed(1) + "%", color: C.green },
                { label: "CORRECTION RATE", value: (metrics.correctionRate * 100).toFixed(1) + "%", color: C.ink },
                { label: "TRAINING-DATA HARVEST", value: String(metrics.corrections), color: C.blue, sub: "corrections captured" },
                { label: "VERIFIED / TOTAL", value: `${metrics.verified}/${metrics.chars}`, color: C.ink },
              ].map((s) => (
                <div key={s.label} style={{ ...card, padding: "16px 18px" }}>
                  <div style={{ font: `600 9px ${MONO}`, letterSpacing: "1px", color: C.ink3 }}>{s.label}</div>
                  <div style={{ font: `600 30px ${MONO}`, color: s.color, marginTop: 8 }}>{s.value}</div>
                  <div style={{ font: `500 9px ${MONO}`, color: C.ink3, marginTop: 4 }}>{s.sub || " "}</div>
                </div>
              ))}
            </div>
            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>PER-DOCUMENT ACCOUNTABILITY</div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{["DRG NO", "TITLE", "STATUS", "VERIFIED / CHARS"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>
                  {metrics.docs.map((d: any) => (
                    <tr key={d.drgNo}>
                      <td style={td}>{d.drgNo}</td>
                      <td style={{ ...td, color: C.ink2, fontFamily: SANS }}>{d.title}</td>
                      <td style={td}>{pill(String(d.status).toUpperCase(), statusColor[d.status] || C.ink3)}</td>
                      <td style={{ ...td, color: C.ink2 }}>{d.chars ? `${d.verified} / ${d.chars}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>ACTIVATION FUNNEL — THIS WEEK</div>
              <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                {([["app_open", "App opened"], ["upload_started", "Upload started"], ["extraction_complete", "Extraction complete"], ["verify", "Characteristic verified"], ["export", "Export downloaded"]] as [string, string][]).map(([k, label]) => {
                  const f = metrics.funnel || {};
                  const n = f[k] || 0;
                  const max = Math.max(1, ...(Object.values(f) as number[]));
                  return (
                    <div key={k} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ width: 176, flex: "0 0 auto", font: `500 11px ${MONO}`, color: C.ink2 }}>{label}</span>
                      <div style={{ flex: 1, height: 16, background: C.border, borderRadius: 4, overflow: "hidden" }}>
                        <div style={{ width: `${(n / max) * 100}%`, height: 16, background: C.blue, transition: "width 0.4s ease" }} />
                      </div>
                      <span style={{ width: 46, textAlign: "right", font: `600 12px ${MONO}`, color: C.ink }}>{n}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* AUDIT LOG */}
        {tab === "AUDIT" && (
          <div style={card}>
            <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>AUDIT LOG — APPEND-ONLY</div>
            {audit.length === 0 && <div style={{ padding: 14, font: `500 12px ${MONO}`, color: C.ink3 }}>No events.</div>}
            {audit.map((e) => (
              <div key={e.id} style={{ display: "flex", gap: 14, alignItems: "baseline", padding: "10px 14px", borderTop: `1px solid ${C.hair}` }}>
                <span style={{ font: `500 10px ${MONO}`, color: C.ink3, whiteSpace: "nowrap", width: 130 }}>{new Date(e.createdAt).toLocaleString()}</span>
                <span style={{ font: `600 10px ${MONO}`, color: C.ink2, width: 90 }}>{e.actor}</span>
                <span style={{ font: `600 10px ${MONO}`, color: e.action.includes("FAIL") ? C.red : e.action.includes("OVERRIDE") ? C.amber : C.blue, width: 150 }}>{e.action}</span>
                <span style={{ font: `500 11px ${MONO}`, color: C.ink }}>{e.target}</span>
                <span style={{ font: `400 11px ${SANS}`, color: C.ink3, marginLeft: "auto" }}>{e.detail}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.35}}`}</style>
    </div>
  );
}
