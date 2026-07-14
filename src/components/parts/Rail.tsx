"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { E, Svg } from "@/lib/ui";
import { VernierMark } from "@/components/Logo";

const navItems: { key: string; label: string; icon: string; svgW?: number; extra?: string }[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    icon: '<rect x="2.5" y="2.5" width="5.2" height="5.2" rx="1"></rect><rect x="10.3" y="2.5" width="5.2" height="5.2" rx="1"></rect><rect x="2.5" y="10.3" width="5.2" height="5.2" rx="1"></rect><rect x="10.3" y="10.3" width="5.2" height="5.2" rx="1"></rect>',
    extra: "stroke-linejoin:round",
  },
  {
    key: "documents",
    label: "Documents",
    icon: '<path d="M4.5,2.5 h6 l3,3 v10 h-9 z"></path><path d="M10.5,2.5 v3 h3"></path>',
    extra: "stroke-linejoin:round",
  },
  {
    key: "workspace",
    label: "Workspace",
    icon: '<circle cx="7" cy="7" r="4.2"></circle><path d="M10 10 L14.5 14.5" stroke-linecap="round"></path><path d="M7 5.2 v3.6 M5.2 7 h3.6" stroke-linecap="round"></path>',
  },
  {
    key: "review",
    label: "Review Queue",
    icon: '<circle cx="9" cy="9" r="6.5"></circle><path d="M6.3,9.2 l1.9,1.9 l3.5,-4.2"></path>',
    extra: "stroke-linecap:round;stroke-linejoin:round",
  },
  {
    key: "exports",
    label: "Exports",
    icon: '<path d="M9,3 v7.5"></path><path d="M5.8,7.5 L9,10.7 L12.2,7.5"></path><path d="M3.5,14.5 h11"></path>',
    extra: "stroke-linecap:round;stroke-linejoin:round",
  },
  {
    key: "projects",
    label: "Projects / RFQs",
    icon: '<path d="M2.5,5 h5 l1.5,2 h6.5 v7.5 h-13 z"></path>',
    extra: "stroke-linejoin:round",
  },
  {
    key: "settings",
    label: "Settings",
    icon: '<circle cx="9" cy="9" r="2.6"></circle><path d="M9,2.2 v2.4 M9,13.4 v2.4 M2.2,9 h2.4 M13.4,9 h2.4 M4.2,4.2 l1.7,1.7 M12.1,12.1 l1.7,1.7 M13.8,4.2 l-1.7,1.7 M5.9,12.1 l-1.7,1.7"></path>',
    extra: "stroke-linecap:round",
  },
];

export function renderRail(v: any) {
  const disp = v.railLabelDisp;
  return (
    <div style={{ width: v.railW + "px", flex: "0 0 auto", background: "var(--panel)", borderRight: "1px solid var(--alloy)", display: "flex", flexDirection: "column", padding: "10px 8px", gap: "2px", overflow: "hidden", transition: "width 0.15s ease" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "9px", padding: "6px 4px 14px 4px" }}>
        <VernierMark size={27} />
        <div style={{ display: disp, fontFamily: "'Archivo',sans-serif", fontStretch: "125%", fontWeight: 700, fontSize: "13px", letterSpacing: "2.5px", color: "var(--ink)" }}>VERNIER</div>
      </div>

      <E
        as="button"
        onClick={v.openPalette}
        s="display:flex;align-items:center;gap:8px;padding:7px 8px;background:var(--surface);border:1px solid var(--alloy);border-radius:6px;cursor:pointer;color:var(--ink2);font:500 12px 'Instrument Sans',sans-serif;margin-bottom:10px"
        h="border-color:var(--alloy2)"
        f="outline:2px solid var(--blue);outline-offset:1px"
      >
        <Svg width={15} height={15} viewBox="0 0 18 18" fill="none" stroke="#5A6672" strokeWidth={1.5} strokeLinecap="round" style={{ flex: "0 0 auto" }} html='<circle cx="8" cy="8" r="5.2"></circle><path d="M12 12 L15.5 15.5"></path>' />
        <span style={{ display: disp }}>Search</span>
        <span style={{ display: disp, marginLeft: "auto", font: "500 10.5px 'IBM Plex Mono',monospace", color: "var(--ink3)" }}>⌘K</span>
      </E>

      {navItems.map((it) => (
        <E
          as="button"
          key={it.key}
          onClick={v.nav[it.key]}
          s="display:flex;align-items:center;gap:9px;padding:8px 8px;border:none;border-radius:6px;cursor:pointer;text-align:left;color:var(--ink);font:500 13px 'Instrument Sans',sans-serif"
          h="background:var(--wash)"
          f="outline:2px solid var(--blue);outline-offset:-2px"
          style={{ background: v.railBg[it.key] }}
        >
          <Svg width={17} height={17} viewBox="0 0 18 18" fill="none" stroke="#5A6672" strokeWidth={1.5} style={{ flex: "0 0 auto", ...(it.extra ? styleFrom(it.extra) : null) }} html={it.icon} />
          <span style={{ display: disp }}>{it.label}</span>
          {it.key === "review" && (
            <span style={{ display: disp, marginLeft: "auto", font: "600 10.5px 'IBM Plex Mono',monospace", color: "var(--warn-text)", background: "var(--warn-wash)", padding: "2px 7px", borderRadius: "9px" }}>{v.queueBadge}</span>
          )}
        </E>
      ))}

      <div style={{ flex: 1 }} />

      <div style={{ display: "flex", alignItems: "center", gap: "9px", padding: "6px 4px", borderTop: "1px solid var(--hairline)", paddingTop: "12px" }}>
        <div style={{ width: "27px", height: "27px", flex: "0 0 auto", borderRadius: "50%", background: "#2456A6", color: "#FFFFFF", display: "grid", placeItems: "center", font: "600 10.5px 'Instrument Sans',sans-serif" }}>{v.userInitials}</div>
        <div style={{ display: disp, minWidth: 0 }}>
          <div style={{ font: "600 12px 'Instrument Sans',sans-serif", color: "var(--ink)", whiteSpace: "nowrap" }}>{v.userName}</div>
          <div style={{ font: "400 10.5px 'Instrument Sans',sans-serif", color: "var(--ink3)", whiteSpace: "nowrap" }}>{v.userRole}</div>
        </div>
        <E as="button" onClick={v.toggleTheme} title="Toggle dark / light mode" s="margin-left:auto;border:none;background:transparent;cursor:pointer;color:var(--ink3);font-size:13px;padding:4px;line-height:1" h="color:var(--ink)">
          {v.themeGlyph}
        </E>
        <E as="button" onClick={v.collapseRail} title="Collapse rail" s="border:none;background:transparent;cursor:pointer;color:var(--ink3);font-size:12px;padding:4px" h="color:var(--ink)">
          {v.collapseGlyph}
        </E>
      </div>
    </div>
  );
}

function styleFrom(css: string): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const d of css.split(";")) {
    const i = d.indexOf(":");
    if (i < 0) continue;
    let p = d.slice(0, i).trim();
    const val = d.slice(i + 1).trim();
    p = p.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
    out[p] = val;
  }
  return out as React.CSSProperties;
}
