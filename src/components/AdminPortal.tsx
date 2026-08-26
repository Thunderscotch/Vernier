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

const TABS = ["JOBS", "MODELS", "QUALITY", "API", "BILLING", "AUDIT"] as const;
type Tab = (typeof TABS)[number];

const statusColor: Record<string, string> = { running: C.blue, done: C.green, failed: C.red, prod: C.green, staged: C.amber, eval: C.ink3, ok: C.green, review: C.amber, proc: C.blue, fail: C.red, queue: C.ink3 };

export default function AdminPortal() {
  const [tab, setTab] = React.useState<Tab>("JOBS");
  const [jobs, setJobs] = React.useState<any[]>([]);
  const [models, setModels] = React.useState<any[]>([]);
  const [metrics, setMetrics] = React.useState<any>(null);
  const [audit, setAudit] = React.useState<any[]>([]);
  const [orgs, setOrgs] = React.useState<any[]>([]);
  const [packs, setPacks] = React.useState<any[]>([]);
  const [subscriptionsEnabled, setSubscriptionsEnabled] = React.useState(false);
  const [ocrEngine, setOcrEngine] = React.useState<"tesseract" | "paddle">("paddle");
  const [subPlans, setSubPlans] = React.useState<any[]>([]);
  const [subs, setSubs] = React.useState<any[]>([]);
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | null>(null);
  const [orgKeys, setOrgKeys] = React.useState<any[]>([]);
  const [orgCredits, setOrgCredits] = React.useState<{ balances: any[]; transactions: any[] } | null>(null);
  const [newRawKey, setNewRawKey] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ type: string; msg: string } | null>(null);
  const [tick, setTick] = React.useState(0);

  const orgNameRef = React.useRef<HTMLInputElement>(null);
  const orgSlugRef = React.useRef<HTMLInputElement>(null);
  const keyNameRef = React.useRef<HTMLInputElement>(null);
  const grantAmountRef = React.useRef<HTMLInputElement>(null);
  const packNameRef = React.useRef<HTMLInputElement>(null);
  const packCreditsRef = React.useRef<HTMLInputElement>(null);
  const packPriceRef = React.useRef<HTMLInputElement>(null);
  const planNameRef = React.useRef<HTMLInputElement>(null);
  const planPriceRef = React.useRef<HTMLInputElement>(null);
  const planIntervalRef = React.useRef<HTMLSelectElement>(null);

  const j = (u: string) => fetch(u).then((r) => r.json());
  const loadJobs = React.useCallback(() => j("/api/admin/jobs").then(setJobs).catch(() => {}), []);
  const loadModels = React.useCallback(() => j("/api/admin/models").then(setModels).catch(() => {}), []);
  const loadMetrics = React.useCallback(() => j("/api/admin/metrics").then(setMetrics).catch(() => {}), []);
  const loadAudit = React.useCallback(() => j("/api/admin/audit").then(setAudit).catch(() => {}), []);
  const loadOrgs = React.useCallback(() => j("/api/admin/orgs").then(setOrgs).catch(() => {}), []);
  const loadPacks = React.useCallback(() => j("/api/admin/credit-packs").then(setPacks).catch(() => {}), []);
  const loadBillingToggle = React.useCallback(() => j("/api/admin/billing").then((d) => setSubscriptionsEnabled(!!d.enabled)).catch(() => {}), []);
  const loadOcrEngine = React.useCallback(() => j("/api/admin/ocr-engine").then((d) => setOcrEngine(d.engine === "tesseract" ? "tesseract" : "paddle")).catch(() => {}), []);
  const loadSubPlans = React.useCallback(() => j("/api/admin/billing/plans").then(setSubPlans).catch(() => {}), []);
  const loadSubs = React.useCallback(() => j("/api/admin/billing/subscriptions").then(setSubs).catch(() => {}), []);
  const loadOrgDetail = React.useCallback((id: string) => {
    j(`/api/admin/orgs/${id}/keys`).then(setOrgKeys).catch(() => {});
    j(`/api/admin/orgs/${id}/credits`).then(setOrgCredits).catch(() => {});
  }, []);

  React.useEffect(() => {
    loadJobs();
    loadModels();
    loadMetrics();
    loadAudit();
    loadOrgs();
    loadPacks();
    loadBillingToggle();
    loadOcrEngine();
    loadSubPlans();
    loadSubs();
    const t = setInterval(() => {
      loadJobs();
      loadMetrics();
      setTick((n) => n + 1);
    }, 2500);
    return () => clearInterval(t);
  }, [loadJobs, loadModels, loadMetrics, loadAudit, loadOrgs, loadPacks, loadBillingToggle, loadOcrEngine, loadSubPlans, loadSubs]);

  React.useEffect(() => {
    if (selectedOrgId) loadOrgDetail(selectedOrgId);
  }, [selectedOrgId, loadOrgDetail]);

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

  async function post(url: string, body: any) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "request failed");
    return data;
  }

  async function createOrg(name: string, slug: string) {
    try {
      await post("/api/admin/orgs", { name, slug });
      setNotice({ type: "ok", msg: "organization created" });
      loadOrgs();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function issueKey(orgId: string, name: string, env: string, scopes: string[]) {
    try {
      const data = await post(`/api/admin/orgs/${orgId}/keys`, { name, env, scopes });
      setNewRawKey(data.raw);
      setNotice({ type: "ok", msg: "key issued — copy it now, it won't be shown again" });
      loadOrgDetail(orgId);
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function revokeKey(orgId: string, keyId: string) {
    try {
      await post(`/api/admin/orgs/${orgId}/keys/${keyId}`, { action: "revoke" });
      setNotice({ type: "ok", msg: "key revoked" });
      loadOrgDetail(orgId);
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function grantCredit(orgId: string, env: string, amount: number) {
    try {
      await post(`/api/admin/orgs/${orgId}/credits`, { env, amount });
      setNotice({ type: "ok", msg: `granted ${amount} ${env} credits` });
      loadOrgDetail(orgId);
      loadOrgs();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function createPack(name: string, credits: number, priceCents: number) {
    try {
      await post("/api/admin/credit-packs", { name, credits, priceCents });
      setNotice({ type: "ok", msg: "credit pack created" });
      loadPacks();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function toggleSubscriptions(enabled: boolean) {
    try {
      const res = await fetch("/api/admin/billing", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "failed");
      setSubscriptionsEnabled(enabled);
      setNotice({ type: "ok", msg: enabled ? "subscriptions ON — beta is closed" : "subscriptions OFF — beta is open" });
      loadAudit();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function setOcrEngineSetting(engine: "tesseract" | "paddle") {
    try {
      const res = await fetch("/api/admin/ocr-engine", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ engine }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "failed");
      setOcrEngine(engine);
      setNotice({ type: "ok", msg: `OCR engine set to ${engine === "tesseract" ? "Tesseract" : "PaddleOCR"} — takes effect on the next extraction` });
      loadAudit();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function createSubPlan(name: string, priceCents: number, interval: string) {
    try {
      await post("/api/admin/billing/plans", { name, priceCents, interval });
      setNotice({ type: "ok", msg: "subscription plan created" });
      loadSubPlans();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  async function toggleSubPlanActive(id: string, active: boolean) {
    try {
      const res = await fetch(`/api/admin/billing/plans/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "failed");
      setNotice({ type: "ok", msg: active ? "plan activated" : "plan deactivated" });
      loadSubPlans();
    } catch (e) {
      setNotice({ type: "error", msg: e instanceof Error ? e.message : "failed" });
    }
  }

  const card: React.CSSProperties = { background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8 };
  const th: React.CSSProperties = { font: `600 9px ${MONO}`, letterSpacing: "0.8px", color: C.ink3, padding: "8px 12px", textAlign: "left" };
  const td: React.CSSProperties = { font: `500 12px ${MONO}`, color: C.ink, padding: "9px 12px", borderTop: `1px solid ${C.hair}` };

  const pill = (text: string, color: string) => (
    <span style={{ font: `600 9px ${MONO}`, color, background: color + "22", padding: "2px 7px", borderRadius: 4, whiteSpace: "nowrap" }}>{text}</span>
  );
  const input: React.CSSProperties = { background: C.bg, border: `1px solid ${C.border}`, color: C.ink, font: `500 11px ${MONO}`, padding: "6px 9px", borderRadius: 5, outline: "none" };
  const btn: React.CSSProperties = { border: `1px solid ${C.border}`, background: "transparent", color: C.blue, cursor: "pointer", font: `600 10px ${MONO}`, padding: "6px 12px", borderRadius: 4 };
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
            {t === "API" && orgs.length > 0 ? ` · ${orgs.length}` : ""}
            {t === "BILLING" && subscriptionsEnabled ? " · ON" : ""}
            {t === "MODELS" ? ` · ${ocrEngine === "tesseract" ? "TESSERACT" : "PADDLE"}` : ""}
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
            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>OCR ENGINE</div>
              <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ display: "flex", border: `1px solid ${C.border}`, borderRadius: 6, overflow: "hidden" }}>
                    <button
                      onClick={() => setOcrEngineSetting("tesseract")}
                      style={{ border: "none", cursor: "pointer", padding: "7px 16px", font: `600 11px ${MONO}`, background: ocrEngine === "tesseract" ? C.orange : "transparent", color: ocrEngine === "tesseract" ? "#fff" : C.ink2 }}
                    >
                      TESSERACT
                    </button>
                    <button
                      onClick={() => setOcrEngineSetting("paddle")}
                      style={{ border: "none", borderLeft: `1px solid ${C.border}`, cursor: "pointer", padding: "7px 16px", font: `600 11px ${MONO}`, background: ocrEngine === "paddle" ? C.green : "transparent", color: ocrEngine === "paddle" ? "#0A0E12" : C.ink2 }}
                    >
                      PADDLEOCR
                    </button>
                  </div>
                  {pill(ocrEngine === "paddle" ? "HIGHER RECALL, SLOWER" : "FASTER, ORIGINAL", ocrEngine === "paddle" ? C.green : C.amber)}
                </div>
                <div style={{ font: `500 11px ${MONO}`, color: C.ink3, lineHeight: 1.6 }}>
                  TESSERACT: ~5s/sheet, the original engine. PADDLEOCR: ~80-100s/sheet, measurably better recall on
                  dense drawings (104 vs 86 real characteristics on a real test sheet — see PLAN.md). Takes effect on
                  the next extraction or full recheck; does not re-run any already-extracted document.
                </div>
              </div>
            </div>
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

        {/* PARTNER API — orgs, keys, credits, catalog */}
        {tab === "API" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {newRawKey && (
              <div style={{ ...card, padding: "12px 16px", borderLeft: `3px solid ${C.orange}` }}>
                <div style={{ font: `600 10px ${MONO}`, color: C.ink2, marginBottom: 6 }}>NEW KEY — COPY NOW, IT WILL NEVER BE SHOWN AGAIN</div>
                <div style={{ font: `600 13px ${MONO}`, color: C.green, wordBreak: "break-all" }}>{newRawKey}</div>
                <button onClick={() => setNewRawKey(null)} style={{ ...btn, marginTop: 8 }}>DISMISS</button>
              </div>
            )}

            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>ORGANIZATIONS</div>
              <div style={{ padding: 12, display: "flex", gap: 8, borderBottom: `1px solid ${C.hair}` }}>
                <input ref={orgNameRef} placeholder="name" style={input} />
                <input ref={orgSlugRef} placeholder="slug (acme-fab)" style={input} />
                <button onClick={() => createOrg(orgNameRef.current?.value || "", orgSlugRef.current?.value || "")} style={btn}>CREATE ORG</button>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
                  <thead><tr>{["ORG", "SLUG", "STATUS", "KEYS", "DOCS", "LIVE BAL", "SANDBOX BAL", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {orgs.length === 0 && <tr><td style={{ ...td, color: C.ink3 }} colSpan={8}>No organizations yet.</td></tr>}
                    {orgs.map((o) => {
                      const live = o.balances?.find((b: any) => b.env === "live");
                      const sandbox = o.balances?.find((b: any) => b.env === "sandbox");
                      return (
                        <tr key={o.id}>
                          <td style={{ ...td, fontFamily: SANS, fontWeight: 600 }}>{o.name}</td>
                          <td style={{ ...td, color: C.ink2 }}>{o.slug}</td>
                          <td style={td}>{pill(String(o.status).toUpperCase(), o.status === "active" ? C.green : C.red)}</td>
                          <td style={{ ...td, color: C.ink2 }}>{o._count?.apiKeys ?? 0}</td>
                          <td style={{ ...td, color: C.ink2 }}>{o._count?.documents ?? 0}</td>
                          <td style={{ ...td, color: C.ink2 }}>{live?.available ?? 0}</td>
                          <td style={{ ...td, color: C.ink2 }}>{sandbox?.available ?? 0}</td>
                          <td style={td}>
                            <button onClick={() => setSelectedOrgId(o.id === selectedOrgId ? null : o.id)} style={btn}>{o.id === selectedOrgId ? "CLOSE" : "MANAGE"}</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedOrgId && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={card}>
                  <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>API KEYS</div>
                  <div style={{ padding: 12, display: "flex", gap: 8, alignItems: "center", borderBottom: `1px solid ${C.hair}` }}>
                    <input ref={keyNameRef} placeholder="key name (e.g. prod-server-1)" style={input} />
                    <button onClick={() => issueKey(selectedOrgId, keyNameRef.current?.value || "unnamed", "live", ["extract", "read", "export"])} style={btn}>ISSUE LIVE KEY</button>
                    <button onClick={() => issueKey(selectedOrgId, keyNameRef.current?.value || "unnamed", "sandbox", ["extract", "read", "export"])} style={btn}>ISSUE SANDBOX KEY</button>
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
                      <thead><tr>{["NAME", "ENV", "KEY", "STATUS", "LAST USED", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                      <tbody>
                        {orgKeys.length === 0 && <tr><td style={{ ...td, color: C.ink3 }} colSpan={6}>No keys issued.</td></tr>}
                        {orgKeys.map((k) => (
                          <tr key={k.id}>
                            <td style={{ ...td, fontFamily: SANS }}>{k.name}</td>
                            <td style={td}>{pill(k.env.toUpperCase(), k.env === "live" ? C.orange : C.blue)}</td>
                            <td style={{ ...td, color: C.ink2 }}>{k.prefix}…{k.last4}</td>
                            <td style={td}>{pill(String(k.status).toUpperCase(), k.status === "active" ? C.green : C.red)}</td>
                            <td style={{ ...td, color: C.ink3 }}>{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "never"}</td>
                            <td style={td}>{k.status === "active" && <button onClick={() => revokeKey(selectedOrgId, k.id)} style={{ ...btn, color: C.red }}>REVOKE</button>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={card}>
                  <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>CREDITS</div>
                  <div style={{ padding: 12, display: "flex", gap: 8, alignItems: "center", borderBottom: `1px solid ${C.hair}` }}>
                    <input ref={grantAmountRef} type="number" min={1} placeholder="amount" style={{ ...input, width: 100 }} />
                    <button onClick={() => grantCredit(selectedOrgId, "live", Number(grantAmountRef.current?.value) || 0)} style={btn}>GRANT LIVE</button>
                    <button onClick={() => grantCredit(selectedOrgId, "sandbox", Number(grantAmountRef.current?.value) || 0)} style={btn}>GRANT SANDBOX</button>
                  </div>
                  {orgCredits?.balances.map((b: any) => (
                    <div key={b.id} style={{ display: "flex", gap: 18, padding: "9px 14px", borderTop: `1px solid ${C.hair}`, font: `500 11px ${MONO}` }}>
                      <span style={{ width: 70 }}>{pill(b.env.toUpperCase(), b.env === "live" ? C.orange : C.blue)}</span>
                      <span style={{ color: C.ink2 }}>available <b style={{ color: C.ink }}>{b.available}</b></span>
                      <span style={{ color: C.ink2 }}>reserved <b style={{ color: C.ink }}>{b.reserved}</b></span>
                      <span style={{ color: C.ink2 }}>lifetime spent <b style={{ color: C.ink }}>{b.lifetimeSpent}</b></span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>CREDIT PACK CATALOG</div>
              <div style={{ padding: 12, display: "flex", gap: 8, borderBottom: `1px solid ${C.hair}` }}>
                <input ref={packNameRef} placeholder="name (Starter)" style={input} />
                <input ref={packCreditsRef} type="number" min={1} placeholder="credits" style={{ ...input, width: 100 }} />
                <input ref={packPriceRef} type="number" min={1} placeholder="price (cents)" style={{ ...input, width: 120 }} />
                <button onClick={() => createPack(packNameRef.current?.value || "", Number(packCreditsRef.current?.value) || 0, Number(packPriceRef.current?.value) || 0)} style={btn}>CREATE PACK (real Stripe product)</button>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 560, borderCollapse: "collapse" }}>
                  <thead><tr>{["NAME", "CREDITS", "PRICE", "ACTIVE", "STRIPE"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {packs.length === 0 && <tr><td style={{ ...td, color: C.ink3 }} colSpan={5}>No credit packs yet.</td></tr>}
                    {packs.map((p) => (
                      <tr key={p.id}>
                        <td style={{ ...td, fontFamily: SANS, fontWeight: 600 }}>{p.name}</td>
                        <td style={{ ...td, color: C.ink2 }}>{p.credits}</td>
                        <td style={{ ...td, color: C.ink2 }}>{(p.priceCents / 100).toFixed(2)} {p.currency.toUpperCase()}</td>
                        <td style={td}>{pill(p.active ? "ACTIVE" : "OFF", p.active ? C.green : C.ink3)}</td>
                        <td style={{ ...td, color: C.ink3, fontSize: 10 }}>{p.stripePriceId || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* BILLING — beta/subscription toggle, plan catalog, active subscriptions */}
        {tab === "BILLING" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>SELF-SERVE SUBSCRIPTIONS</div>
              <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ display: "flex", border: `1px solid ${C.border}`, borderRadius: 6, overflow: "hidden" }}>
                    <button
                      onClick={() => toggleSubscriptions(false)}
                      style={{ border: "none", cursor: "pointer", padding: "7px 16px", font: `600 11px ${MONO}`, background: !subscriptionsEnabled ? C.orange : "transparent", color: !subscriptionsEnabled ? "#fff" : C.ink2 }}
                    >
                      BETA — OFF
                    </button>
                    <button
                      onClick={() => toggleSubscriptions(true)}
                      style={{ border: "none", borderLeft: `1px solid ${C.border}`, cursor: "pointer", padding: "7px 16px", font: `600 11px ${MONO}`, background: subscriptionsEnabled ? C.green : "transparent", color: subscriptionsEnabled ? "#0A0E12" : C.ink2 }}
                    >
                      SUBSCRIPTIONS — ON
                    </button>
                  </div>
                  {pill(subscriptionsEnabled ? "GATING LIVE" : "UNRESTRICTED", subscriptionsEnabled ? C.green : C.ink3)}
                </div>
                <div style={{ font: `500 11px ${MONO}`, color: C.ink3, lineHeight: 1.6 }}>
                  OFF (beta): self-serve customers get unlimited free extractions, no paywall. ON: a customer is asked to
                  subscribe once their 3 free documents are used up. Turning this off does not cancel or refund existing
                  subscriptions — customers keep being billed until they cancel via the billing portal.
                </div>
              </div>
            </div>

            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>PLAN CATALOG</div>
              <div style={{ padding: 12, display: "flex", gap: 8, alignItems: "center", borderBottom: `1px solid ${C.hair}` }}>
                <input ref={planNameRef} placeholder="name (Pro)" style={input} />
                <input ref={planPriceRef} type="number" min={1} placeholder="price (cents)" style={{ ...input, width: 120 }} />
                <select ref={planIntervalRef} defaultValue="month" style={{ ...input, width: 100 }}>
                  <option value="month">MONTHLY</option>
                  <option value="year">YEARLY</option>
                </select>
                <button
                  onClick={() => createSubPlan(planNameRef.current?.value || "", Number(planPriceRef.current?.value) || 0, planIntervalRef.current?.value || "month")}
                  style={btn}
                >
                  CREATE PLAN (real Stripe product)
                </button>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 600, borderCollapse: "collapse" }}>
                  <thead><tr>{["NAME", "PRICE", "INTERVAL", "ACTIVE", "STRIPE", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {subPlans.length === 0 && <tr><td style={{ ...td, color: C.ink3 }} colSpan={6}>No subscription plans yet — customers can&apos;t subscribe until one exists.</td></tr>}
                    {subPlans.map((p) => (
                      <tr key={p.id}>
                        <td style={{ ...td, fontFamily: SANS, fontWeight: 600 }}>{p.name}</td>
                        <td style={{ ...td, color: C.ink2 }}>{(p.priceCents / 100).toFixed(2)} {String(p.currency).toUpperCase()}</td>
                        <td style={{ ...td, color: C.ink2 }}>{p.intervalCount > 1 ? `every ${p.intervalCount} ${p.interval}s` : p.interval}</td>
                        <td style={td}>{pill(p.active ? "ACTIVE" : "OFF", p.active ? C.green : C.ink3)}</td>
                        <td style={{ ...td, color: C.ink3, fontSize: 10 }}>{p.stripePriceId || "—"}</td>
                        <td style={td}>
                          <button onClick={() => toggleSubPlanActive(p.id, !p.active)} style={{ ...btn, color: p.active ? C.red : C.green }}>
                            {p.active ? "DEACTIVATE" : "ACTIVATE"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={card}>
              <div style={{ padding: "11px 14px", borderBottom: `1px solid ${C.border}`, font: `600 10px ${MONO}`, letterSpacing: "1px", color: C.ink2 }}>ACTIVE SUBSCRIPTIONS</div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
                  <thead><tr>{["ACCOUNT", "PLAN", "STATUS", "PERIOD END", "CANCELS"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {subs.length === 0 && <tr><td style={{ ...td, color: C.ink3 }} colSpan={5}>No subscriptions yet.</td></tr>}
                    {subs.map((s) => (
                      <tr key={s.id}>
                        <td style={{ ...td, fontFamily: SANS }}>{s.account?.email || "—"}</td>
                        <td style={{ ...td, color: C.ink2 }}>{s.plan?.name || "—"}</td>
                        <td style={td}>{pill(String(s.status).toUpperCase(), s.status === "active" ? C.green : s.status === "past_due" ? C.amber : C.red)}</td>
                        <td style={{ ...td, color: C.ink3 }}>{s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString() : "—"}</td>
                        <td style={td}>{s.cancelAtPeriodEnd ? pill("AT PERIOD END", C.amber) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
