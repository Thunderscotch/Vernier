"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { E, Svg, sx } from "@/lib/ui";

const toolBtns: { key: string; title: string; sw: number; extra: string; icon: string }[] = [
  { key: "select", title: "Select (Esc)", sw: 1.5, extra: "stroke-linejoin:round", icon: '<path d="M5,3 L13.2,9.4 L9.6,10.3 L11.6,14.6 L9.8,15.4 L7.8,11.2 L5,13.2 Z"></path>' },
  { key: "pan", title: "Pan (drag)", sw: 1.4, extra: "stroke-linecap:round;stroke-linejoin:round", icon: '<path d="M9,2.5 v13 M2.5,9 h13 M9,2.5 l-1.8,1.8 M9,2.5 l1.8,1.8 M9,15.5 l-1.8,-1.8 M9,15.5 l1.8,-1.8 M2.5,9 l1.8,-1.8 M2.5,9 l1.8,1.8 M15.5,9 l-1.8,-1.8 M15.5,9 l-1.8,1.8"></path>' },
  { key: "add", title: "Add balloon — drag a box over a dimension (B)", sw: 1.5, extra: "stroke-linecap:round", icon: '<circle cx="9" cy="9" r="5.6"></circle><path d="M9,6.8 v4.4 M6.8,9 h4.4"></path>' },
  { key: "lasso", title: "Lasso select", sw: 1.4, extra: "stroke-linecap:round", icon: '<ellipse cx="9" cy="7.6" rx="6" ry="4.4" stroke-dasharray="3 2.4"></ellipse><path d="M4.6,11.2 q-1.4,2.6 1.6,3.6"></path>' },
  { key: "renum", title: "Renumber — reading order (R)", sw: 1.4, extra: "stroke-linecap:round", icon: '<circle cx="4.6" cy="9" r="2.7"></circle><circle cx="13.4" cy="9" r="2.7"></circle><path d="M8.2,9 h1.6 M9.8,9 l-1.2,-1.2 M9.8,9 l-1.2,1.2"></path>' },
  { key: "measure", title: "Measure", sw: 1.4, extra: "stroke-linejoin:round", icon: '<path d="M3,12.6 L12.6,3 L15,5.4 L5.4,15 Z"></path><path d="M6.1,12 l1.1,1.1 M8.5,9.6 l1.1,1.1 M10.9,7.2 l1.1,1.1"></path>' },
];

// Display labels for titleblock.ts's TitleFields keys, in the title region
// panel below.
const TITLE_FIELD_LABEL: Record<string, string> = {
  client: "CLIENT",
  licensor: "LICENSOR",
  project: "PROJECT",
  title: "TITLE",
  projectNo: "PROJECT NO.",
  drawingNo: "DRAWING NO.",
  scale: "SCALE",
  sheet: "SHEET",
  rev: "REV",
};

export function renderWorkspace(v: any) {
  // The workspace only shows a drawing once one is selected from Documents.
  if (!v.hasDoc && v.docLoading) {
    return (
      <div className="vn-screen" style={sx("flex:1;min-width:0;display:flex;align-items:center;justify-content:center;background:var(--surface)")}>
        <div className="vn-spinner" />
      </div>
    );
  }
  if (!v.hasDoc) {
    return (
      <div className="vn-screen" style={sx("flex:1;min-width:0;display:flex;align-items:center;justify-content:center;background:var(--surface);padding:24px")}>
        <div style={{ textAlign: "center", maxWidth: 380 }}>
          <div style={sx("width:54px;height:54px;margin:0 auto 16px;border:1.5px dashed var(--alloy2);border-radius:11px;display:grid;place-items:center")}>
            <Svg width={24} height={24} viewBox="0 0 18 18" fill="none" stroke="#5A6672" strokeWidth={1.4} strokeLinejoin="round" html='<path d="M4.5,2.5 h6 l3,3 v10 h-9 z"></path><path d="M10.5,2.5 v3 h3"></path>' />
          </div>
          <div style={sx("font-family:'Archivo',sans-serif;font-stretch:125%;font-weight:700;font-size:20px;letter-spacing:0.5px;color:var(--ink)")}>No drawing open</div>
          <div style={sx("font:400 13px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5;margin-top:8px")}>Select a drawing from Documents to balloon and review it — or upload a new one.</div>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 20, flexWrap: "wrap" }}>
            <E as="button" onClick={v.nav.documents} s="border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 13px 'Instrument Sans',sans-serif;padding:9px 16px;border-radius:7px;cursor:pointer" h="background:var(--wash)">Go to Documents →</E>
            <E as="button" onClick={v.openUpload} s="border:none;background:#F25C05;color:#fff;font:600 13px 'Instrument Sans',sans-serif;padding:9px 16px;border-radius:7px;cursor:pointer" h="background:#D94F00">Upload drawing</E>
          </div>
        </div>
      </div>
    );
  }

  const narrow = v.isNarrow as boolean;
  const basePanel = "flex:0 0 auto;display:flex;flex-direction:column;background:var(--panel);border-left:1px solid var(--alloy);min-height:0";
  const panelStyle: React.CSSProperties = narrow
    ? { ...sx(basePanel), position: "absolute", top: 0, right: 0, height: "100%", width: "min(360px, 88vw)", zIndex: 40, transform: v.panelOpen ? "none" : "translateX(101%)", boxShadow: "-8px 0 24px rgba(16,22,27,0.18)" }
    : { ...sx(basePanel), width: "360px" };
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;display:flex;flex-direction:column;background:var(--surface)")}>
      {/* top bar */}
      <div style={sx("height:46px;flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:0 14px;background:var(--panel);border-bottom:1px solid var(--alloy)")}>
        <E as="button" onClick={v.nav.documents} title="Back to documents" s="border:none;background:transparent;cursor:pointer;color:var(--ink2);font-size:16px;padding:4px 6px;border-radius:5px" h="background:var(--wash);color:var(--ink)">←</E>
        <span style={sx("font:600 13.5px 'IBM Plex Mono',monospace;color:var(--ink);white-space:nowrap")}>{v.workDrg}</span>
        {!v.isMobile && <span style={sx("font:500 13px 'Instrument Sans',sans-serif;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{v.workTitle}</span>}
        {!narrow && v.workRev && <span style={sx("font:600 9.5px 'IBM Plex Mono',monospace;color:var(--ink2);background:var(--wash);padding:2.5px 7px;border-radius:4px")}>{v.workRev}</span>}
        {!narrow && <span style={sx("font:600 9.5px 'IBM Plex Mono',monospace;color:var(--ink2);background:var(--wash);padding:2.5px 7px;border-radius:4px")}>{v.workSheets} {v.workSheets === 1 ? "SHEET" : "SHEETS"}</span>}
        <div style={{ flex: 1 }} />
        {!narrow && <span style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3);white-space:nowrap")}>SAVED {v.saved}</span>}
        {!v.isMobile && <span style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink2);white-space:nowrap")}>{v.vDone}/{v.vTotal} ✓</span>}
        {v.canRecheck && (
          <>
            <E as="button" onClick={v.openSearch} aria-label="Find and balloon callouts" title="Find callouts and balloon them (F)" s="display:flex;align-items:center;gap:6px;border:1.5px solid var(--alloy);background:var(--panel);color:var(--ink2);cursor:pointer;padding:6px 10px;border-radius:5px;font:600 10px 'IBM Plex Mono',monospace;letter-spacing:0.6px;flex:0 0 auto" h="background:var(--wash);color:var(--ink)" f="outline:2px solid var(--blue);outline-offset:1px" style={{ background: v.searchOpen ? "var(--wash)" : "var(--panel)", color: v.searchOpen ? "var(--ink)" : "var(--ink2)" }}>
              <Svg width={14} height={14} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" html='<circle cx="8" cy="8" r="5.2"></circle><path d="M12 12 L15.5 15.5"></path>' />
              FIND
            </E>
            <E as="button" onClick={v.recheckMissed} title="Recheck — find and add missed callouts" aria-label="Recheck for missed callouts" s="border:1.5px solid var(--alloy);background:var(--panel);color:var(--ink2);cursor:pointer;padding:6px 9px;border-radius:5px;display:grid;place-items:center;flex:0 0 auto" h="background:var(--wash);color:var(--ink)" f="outline:2px solid var(--blue);outline-offset:1px" style={{ opacity: v.rechecking ? 0.55 : 1 }}>
              <Svg width={16} height={16} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" html='<circle cx="7.6" cy="7.6" r="4.8"></circle><path d="M11.2,11.2 L15.5,15.5 M7.6,5.4 v4.4 M5.4,7.6 h4.4"></path>' />
            </E>
            <E as="button" onClick={v.recheckFull} title="Re-recognize — redo detection (keeps verified + manual)" s="border:1.5px solid var(--alloy);background:var(--panel);color:var(--ink2);cursor:pointer;padding:6px 9px;border-radius:5px;display:grid;place-items:center;flex:0 0 auto" h="background:var(--wash);color:var(--ink)" f="outline:2px solid var(--blue);outline-offset:1px" style={{ opacity: v.rechecking ? 0.55 : 1 }}>
              <Svg width={16} height={16} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" html='<path d="M15,9 a6,6 0 1 1 -1.7,-4.2"></path><path d="M13.4,2.4 v3.2 h-3.2"></path>' />
            </E>
          </>
        )}
        <E as="button" onClick={v.nav.exports} s="display:flex;align-items:center;gap:7px;border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 12.5px 'Instrument Sans',sans-serif;padding:6px 12px;border-radius:5px;cursor:pointer;flex:0 0 auto" h="background:var(--wash)" f="outline:2px solid var(--blue);outline-offset:1px">
          Export<span style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3)")}>⌘E</span>
        </E>
        {narrow && (
          <E as="button" onClick={v.togglePanel} title="Toggle characteristics panel" s="border:1px solid var(--alloy);background:var(--panel);color:var(--ink2);cursor:pointer;padding:6px 9px;border-radius:5px;font-size:14px;line-height:1;flex:0 0 auto" h="background:var(--wash);color:var(--ink)" style={{ background: v.panelOpen ? "var(--wash)" : "var(--panel)" }}>≣</E>
        )}
      </div>

      {/* find bar — a persistent strip, not a popover: search is iterative, so
          it must survive clicking onto the drawing to inspect a match */}
      {v.searchOpen && (
        <div style={sx("flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:8px 14px;background:var(--panel);border-bottom:1px solid var(--alloy);flex-wrap:wrap")}>
          <E
            as="input"
            autoFocus
            value={v.searchQ}
            onChange={v.onSearchQ}
            onKeyDown={v.searchKey}
            aria-label="Search the drawing"
            placeholder={v.searchWarming ? "Reading the sheet…" : "Find on the drawing — Ø20, M8, R5, ±0.2, * wildcard"}
            disabled={v.searchWarming}
            s="width:290px;box-sizing:border-box;padding:6px 10px;border:1px solid var(--alloy);border-radius:5px;font:500 11.5px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--surface);outline:none"
            f="outline:2px solid var(--blue);outline-offset:0"
          />

          {/* The one-time cost is explained, so a slow first read reads as
              progress rather than as a hang. */}
          {v.searchWarming && (
            <span style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.4px")} aria-live="polite">
              READING THE SHEET ONCE · NEXT SEARCH IS INSTANT
            </span>
          )}

          {/* The count is the decision, so it leads and it announces itself. */}
          {!v.searchWarming && v.searchHasQuery && (
            <span aria-live="polite" style={sx("display:flex;align-items:baseline;gap:6px")}>
              <span style={{ font: "600 17px 'IBM Plex Mono',monospace", color: v.searchHitCount ? "var(--ink)" : "var(--ink3)" }}>{v.searchHitCount}</span>
              <span style={sx("font:600 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.6px")}>
                {v.searchHitCount === 1 ? "MATCH" : "MATCHES"}
                {v.searchHitCount > 0 && v.searchTxtCount > 0 ? ` · ${v.searchDimCount} DIM + ${v.searchTxtCount} TEXT` : ""}
                {v.searchHitCount > 0 ? ` · ${v.searchNewCount} NEW` : ""}
              </span>
            </span>
          )}

          <div style={{ flex: 1 }} />

          <label style={sx("display:flex;align-items:center;gap:6px;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;color:var(--ink2);letter-spacing:0.5px")} title="Also match notes, part marks and other non-dimensional text">
            <input type="checkbox" checked={v.searchScope === "all"} onChange={v.searchScope === "all" ? v.setSearchScope.dims : v.setSearchScope.all} style={{ accentColor: "#2456A6" }} />
            ALL TEXT
          </label>

          <E as="button" onClick={v.toggleSearchOnly} aria-pressed={v.searchOnly} title="Show only the balloons matching this query (a view filter — nothing is deleted)" s="border:1px solid var(--alloy);border-radius:5px;cursor:pointer;padding:5px 9px;font:600 10px 'IBM Plex Mono',monospace;letter-spacing:0.5px" f="outline:2px solid var(--blue);outline-offset:1px" style={{ background: v.searchOnly ? "var(--ink)" : "var(--panel)", color: v.searchOnly ? "var(--panel)" : "var(--ink2)" }}>
            MATCHES ONLY
          </E>

          <E as="button" onClick={v.runSearch} disabled={!v.searchNewCount || v.rechecking || v.searchWarming} title="Balloon the matches that aren't ballooned yet" s="border:none;background:#F25C05;color:#FFFFFF;font:600 12px 'Instrument Sans',sans-serif;padding:6px 13px;border-radius:5px;cursor:pointer" h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px" style={{ opacity: !v.searchNewCount || v.rechecking || v.searchWarming ? 0.45 : 1 }}>
            {v.searchNewCount ? `Balloon ${v.searchNewCount}` : "Balloon"}
          </E>

          <E as="button" onClick={v.closeSearch} aria-label="Close find" title="Close (Esc)" s="border:none;background:transparent;cursor:pointer;color:var(--ink3);font-size:15px;line-height:1;padding:4px 6px;border-radius:4px" h="background:var(--wash);color:var(--ink)">×</E>
        </div>
      )}

      <div style={{ ...sx("flex:1;min-height:0;display:flex"), position: "relative" }}>
        {/* tool rail — reorder mode owns the canvas exclusively while active
            (see onSvgDown/resolveCanvasAction), so this rail visually steps
            back rather than staying interactive alongside the TOOL sub-rail */}
        <div style={{ ...sx("width:46px;flex:0 0 auto;background:var(--panel);border-right:1px solid var(--alloy);display:flex;flex-direction:column;align-items:center;padding:8px 0;gap:3px"), opacity: v.reorderMode ? 0.35 : 1, pointerEvents: v.reorderMode ? "none" : "auto" }}>
          {toolBtns.map((t) => (
            <button key={t.key} onClick={v.tools[t.key]} title={t.title} style={{ width: "34px", height: "34px", border: "none", borderRadius: "6px", cursor: "pointer", display: "grid", placeItems: "center", background: v.toolBg[t.key], color: v.toolC[t.key] }}>
              <Svg width={17} height={17} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={t.sw} style={sx(t.extra)} html={t.icon} />
            </button>
          ))}
          <div style={{ width: "22px", height: "1px", background: "var(--divider)", margin: "5px 0" }} />
          <E as="button" onClick={v.doUndo} title="Undo (⌘Z)" s="width:34px;height:34px;border:none;border-radius:6px;cursor:pointer;display:grid;place-items:center;background:transparent;color:var(--ink2)" h="background:var(--wash);color:var(--ink)">
            <Svg width={17} height={17} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" html='<path d="M4,7.5 h7 a3.5,3.5 0 0 1 0,7 H8"></path><path d="M6.8,4.7 L4,7.5 L6.8,10.3"></path>' />
          </E>
        </div>

        {/* canvas column — the drawing + its own status bar (both contained to the preview area) */}
        <div style={sx("flex:1;min-width:0;display:flex;flex-direction:column;min-height:0")}>
          <div ref={v.wrapRef} style={sx("flex:1;min-width:0;min-height:0;overflow:auto;background:var(--desk)")}>
            <div style={{ width: v.cw, height: v.ch, position: "relative" }}>
              <div style={{ position: "absolute", left: "40px", top: "40px", width: `${v.docW}px`, height: `${v.docH}px`, transform: v.zoomT, transformOrigin: "0 0", background: "#FFFFFF", boxShadow: "0 0 0 1px #D6DCE1,0 4px 18px rgba(16,22,27,0.10)" }}>
                <svg ref={v.svgRef} viewBox={`0 0 ${v.docW} ${v.docH}`} width={v.docW} height={v.docH} style={{ display: "block", cursor: v.canvasCursor }} onMouseDown={v.onSvgDown}>
                  {v.canvasImageUrl && <image href={v.canvasImageUrl} x={0} y={0} width={v.docW} height={v.docH} preserveAspectRatio="none" onLoad={v.onImageLoad} onError={v.onImageError} />}
                  {v.sheet1Show && <use href="#sheet-1" />}
                  {v.sheet2Show && <use href="#sheet-2" />}
                  {v.overlay}
                </svg>
                {/* The drawing image loads over the network (a real PNG, can be
                    several MB) — without this, the canvas is a blank white
                    rect until it pops in, reading as broken rather than loading. */}
                {v.imgLoading && (
                  <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "#FFFFFF" }}>
                    <div className="vn-spinner" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* bottom status bar — contained to the preview (canvas) area only */}
          <div style={sx("height:36px;flex:0 0 auto;display:flex;align-items:center;gap:12px;padding:0 12px;background:var(--panel);border-top:1px solid var(--alloy);font:500 11px 'IBM Plex Mono',monospace;color:var(--ink2)")}>
            {v.workSheets > 1 && (
              <>
                <div style={sx("display:flex;align-items:center;gap:4px;flex:0 0 auto")}>
                  <E as="button" onClick={v.prevSheet} s="border:none;background:transparent;cursor:pointer;color:var(--ink2);font-size:14px;padding:2px 6px;border-radius:4px" h="background:var(--wash);color:var(--ink)">‹</E>
                  <span>{v.sheetLabel}</span>
                  <E as="button" onClick={v.nextSheet} s="border:none;background:transparent;cursor:pointer;color:var(--ink2);font-size:14px;padding:2px 6px;border-radius:4px" h="background:var(--wash);color:var(--ink)">›</E>
                </div>
                <div style={{ width: "1px", height: "16px", background: "var(--divider)", flex: "0 0 auto" }} />
              </>
            )}
            {/* view toggle never shrinks — only the hints text below absorbs overflow */}
            <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden;flex:0 0 auto")}>
              <button onClick={v.setView.balloons} style={{ padding: "3.5px 10px", border: "none", cursor: "pointer", font: "600 10px 'IBM Plex Mono',monospace", whiteSpace: "nowrap", background: v.viewBg.balloons, color: v.viewC.balloons }}>BALLOONS</button>
              <button onClick={v.setView.boxes} style={{ padding: "3.5px 10px", border: "none", cursor: "pointer", font: "600 10px 'IBM Plex Mono',monospace", whiteSpace: "nowrap", borderLeft: "1px solid var(--alloy)", background: v.viewBg.boxes, color: v.viewC.boxes }}>BOXES</button>
              <button onClick={v.setView.raw} style={{ padding: "3.5px 10px", border: "none", cursor: "pointer", font: "600 10px 'IBM Plex Mono',monospace", whiteSpace: "nowrap", borderLeft: "1px solid var(--alloy)", background: v.viewBg.raw, color: v.viewC.raw }}>RAW OCR</button>
            </div>
            <span style={sx("flex:1 1 auto;min-width:0;color:var(--ink4);letter-spacing:0.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>J/K NAV · N NEXT ⚠ · V VERIFY · F FIND · B BALLOON (DRAG) · DEL REMOVE · R RENUMBER · ⌘Z UNDO</span>
            <div style={{ width: "1px", height: "16px", background: "var(--divider)", flex: "0 0 auto" }} />
            <div style={sx("display:flex;align-items:center;gap:2px;flex:0 0 auto")}>
              <E as="button" onClick={v.zoomOut} title="Zoom out (⌃ + scroll)" s="border:none;background:transparent;cursor:pointer;color:var(--ink2);font-size:14px;padding:2px 7px;border-radius:4px" h="background:var(--wash);color:var(--ink)">−</E>
              <span style={{ minWidth: "38px", textAlign: "center" }} title="⌃ + scroll to zoom">{v.zoomPct}</span>
              <E as="button" onClick={v.zoomIn} s="border:none;background:transparent;cursor:pointer;color:var(--ink2);font-size:14px;padding:2px 7px;border-radius:4px" h="background:var(--wash);color:var(--ink)">+</E>
              <E as="button" onClick={v.zoomFitBtn} title="Fit to window" s="border:none;background:transparent;cursor:pointer;color:var(--ink2);font-size:12px;padding:2px 7px;border-radius:4px" h="background:var(--wash);color:var(--ink)">⊡</E>
            </div>
          </div>
        </div>

        {/* characteristics panel — slide-in drawer on narrow screens */}
        {narrow && v.panelOpen && <div onClick={v.closePanel} style={{ position: "absolute", inset: 0, background: "rgba(16,22,27,0.28)", zIndex: 39 }} />}
        <div className={narrow ? "vn-drawer" : undefined} style={panelStyle}>
          {/* tab strip — MATERIALS only shown once a table is actually
              detected on this drawing; most drawings won't have one */}
          <div style={sx("display:flex;align-items:center;gap:14px;padding:11px 12px 0 14px;border-bottom:1px solid var(--hairline)")}>
            <E as="button" onClick={v.setPanelTab.chars} s="border:none;background:transparent;cursor:pointer;padding:0 0 8px 0;font:600 11px 'IBM Plex Mono',monospace;letter-spacing:1.2px" style={{ color: !v.reorderMode && v.panelTab === "chars" ? "var(--ink)" : "var(--ink3)", borderBottom: !v.reorderMode && v.panelTab === "chars" ? "2px solid var(--ink)" : "2px solid transparent" }}>
              CHARACTERISTICS <span style={{ color: "var(--ink)" }}>{v.cAll}</span>
            </E>
            {v.tableCount > 0 && (
              <E as="button" onClick={v.setPanelTab.materials} s="border:none;background:transparent;cursor:pointer;padding:0 0 8px 0;font:600 11px 'IBM Plex Mono',monospace;letter-spacing:1.2px" style={{ color: !v.reorderMode && v.panelTab === "materials" ? "var(--ink)" : "var(--ink3)", borderBottom: !v.reorderMode && v.panelTab === "materials" ? "2px solid var(--ink)" : "2px solid transparent" }}>
                MATERIALS <span style={{ color: "var(--ink)" }}>{v.tableCount}</span>
              </E>
            )}
            {/* A real tab like CHARACTERISTICS/MATERIALS — clicking it opens
                Reorder, the only surface that actually lists/lets you act on
                views. (Previously a non-interactive ambient span; that read
                as broken rather than as a deliberate status-only display.) */}
            {v.viewCount > 1 && (
              <E as="button" onClick={v.toggleReorderMode} aria-pressed={v.reorderMode} title={v.viewTooltip} s="border:none;background:transparent;cursor:pointer;padding:0 0 8px 0;font:600 11px 'IBM Plex Mono',monospace;letter-spacing:1.2px" style={{ color: v.reorderMode ? "var(--ink)" : "var(--ink3)", borderBottom: v.reorderMode ? "2px solid var(--ink)" : "2px solid transparent" }}>
                VIEWS <span style={{ color: v.reorderMode ? "var(--ink)" : "var(--ink3)" }}>{v.viewCount}</span>
              </E>
            )}
          </div>

          {/* scope selector — what the canvas highlights and this panel lists:
              the normal balloon set, the detected table region, or the title block */}
          <div style={sx("display:flex;align-items:center;gap:6px;padding:9px 12px 0 14px")}>
            <span style={sx("font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3)")}>SCOPE</span>
            <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")}>
              {(["balloon", "table", "title"] as const).map((sc, i) => (
                <button
                  key={sc}
                  onClick={v.setRegionScope[sc]}
                  aria-pressed={v.regionScope === sc}
                  style={{ padding: "3.5px 10px", border: "none", borderLeft: i ? "1px solid var(--alloy)" : "none", cursor: "pointer", font: "600 10px 'IBM Plex Mono',monospace", letterSpacing: "0.4px", background: v.regionScopeBg[sc], color: v.regionScopeC[sc] }}
                >
                  {sc.toUpperCase()}
                </button>
              ))}
            </div>
            {/* Reorder is a mode, not a scope: it doesn't replace BALLOON/TABLE/TITLE,
                it temporarily takes over the canvas + this panel to let the user
                click diagram-view containers into a numbering order. */}
            <E
              as="button"
              onClick={v.toggleReorderMode}
              aria-pressed={v.reorderMode}
              title="Show separate diagram views on this sheet as selectable containers, and choose the order balloons should number in"
              s="margin-left:auto;border:1px solid var(--alloy);border-radius:5px;cursor:pointer;padding:3.5px 9px;font:600 10px 'IBM Plex Mono',monospace;letter-spacing:0.4px"
              h="border:1px solid var(--alloy2)"
              style={{ background: v.reorderMode ? "var(--ink)" : "var(--panel)", color: v.reorderMode ? "var(--panel)" : "var(--ink2)" }}
            >
              REORDER
            </E>
          </div>

          {/* "Choose what to extract" — multi-select category filter over the
              canvas + panel (both, and both only, never a static export —
              see buildOverlay's own comment on why a view preference must
              never silently shrink what's actually delivered). All four
              checked = no filter, the default. */}
          {!v.reorderMode && v.panelTab === "chars" && v.regionScope === "balloon" && (
            <div style={sx("display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:8px 12px 0 14px")}>
              <span style={sx("font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3)")}>EXTRACT</span>
              {v.extractCategories.map((cat: string) => (
                <label key={cat} style={sx("display:flex;align-items:center;gap:4px;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;color:var(--ink2);letter-spacing:0.3px")}>
                  <input type="checkbox" checked={v.extractCatOn[cat]} onChange={() => v.toggleExtractCat(cat)} style={{ accentColor: "#2456A6" }} />
                  {cat}
                </label>
              ))}
            </div>
          )}

          {v.reorderMode && (
            <div style={sx("display:flex;align-items:center;gap:6px;padding:8px 12px 0 14px")}>
              <span style={sx("font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3)")}>TOOL</span>
              <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")}>
                {(["draw", "resize", "split", "delete"] as const).map((t, i) => (
                  <button
                    key={t}
                    onClick={v.setReorderTool[t]}
                    aria-pressed={v.reorderTool === t}
                    title={
                      t === "draw" ? "Drag on empty canvas to create a new view container" : t === "resize" ? "Drag inside an existing container to redraw its bounds" : t === "split" ? "Drag a line through a container to split it in two" : "Click a container to remove it"
                    }
                    style={{
                      padding: "3.5px 10px",
                      border: "none",
                      borderLeft: i ? "1px solid var(--alloy)" : "none",
                      cursor: "pointer",
                      font: "600 10px 'IBM Plex Mono',monospace",
                      letterSpacing: "0.4px",
                      background: v.reorderTool === t ? "var(--ink)" : "var(--panel)",
                      color: v.reorderTool === t ? "var(--panel)" : "var(--ink2)",
                    }}
                  >
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}

          {v.reorderMode ? (
            <div style={sx("flex:1;min-height:0;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px")} aria-live="polite">
              <div style={sx("font:400 11.5px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>Click containers in the order balloons should number, or use DRAW/RESIZE/SPLIT/DELETE to correct detection first. Views you don&apos;t click keep their existing order, after the ones you pick.</div>
              {v.reorderWarming && <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>READING THE SHEET…</div>}
              {!v.reorderWarming && !v.reorderViews.length && <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>NO SEPARATE VIEWS DETECTED ON THIS SHEET</div>}
              {v.orphanCount > 0 &&
                (v.orphanCount <= 2 ? (
                  <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.orphanCount} callout{v.orphanCount === 1 ? "" : "s"} not assigned to a view</div>
                ) : (
                  <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--warn-text);background:var(--warn-wash);padding:6px 9px;border-radius:5px;letter-spacing:0.3px")}>
                    {v.orphanCount} callouts outside any view — drag a box with DRAW to group them, or leave them out of view-based numbering (that&apos;s a valid choice too).
                  </div>
                ))}
              {v.reorderViews.map((rv: any) => (
                <div
                  key={rv.id}
                  onClick={() => v.toggleViewSelect(rv.id)}
                  style={sx("display:flex;align-items:center;gap:9px;padding:8px 10px;border:1px solid var(--alloy);border-radius:6px;cursor:pointer;background:var(--panel)")}
                >
                  <span
                    style={{
                      ...sx("width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font:600 11px 'IBM Plex Mono',monospace;flex:0 0 auto"),
                      background: rv.order >= 0 ? "#2456A6" : "var(--wash)",
                      color: rv.order >= 0 ? "#FFFFFF" : "var(--ink3)",
                    }}
                  >
                    {rv.order >= 0 ? rv.order + 1 : "—"}
                  </span>
                  <span style={sx("font:500 12.5px 'IBM Plex Mono',monospace;color:var(--ink)")}>{rv.label}</span>
                </div>
              ))}
              <div style={sx("display:flex;gap:8px;margin-top:4px")}>
                <E as="button" onClick={v.clearViewSel} s="border:1px solid var(--alloy);background:var(--panel);color:var(--ink2);font:600 11.5px 'Instrument Sans',sans-serif;padding:7px 12px;border-radius:5px;cursor:pointer" h="background:var(--wash)">
                  Clear
                </E>
                <E
                  as="button"
                  onClick={v.applyViewOrder}
                  disabled={!v.canApplyOrder}
                  s="flex:1;border:none;background:#F25C05;color:#FFFFFF;font:600 12.5px 'Instrument Sans',sans-serif;padding:8px 12px;border-radius:6px;cursor:pointer"
                  h="background:#D94F00"
                  style={{ opacity: v.canApplyOrder ? 1 : 0.45 }}
                >
                  Apply Order &amp; Renumber
                </E>
              </div>
            </div>
          ) : v.panelTab === "materials" ? (
            <div style={sx("flex:1;min-height:0;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:16px")}>
              {!v.tables.length && <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>NO TABLE DETECTED ON THIS SHEET</div>}
              {v.partNotFound && (
                <div style={sx("display:flex;align-items:center;gap:10px;font:500 11px 'IBM Plex Mono',monospace;color:var(--warn-text);background:var(--warn-wash);padding:8px 10px;border-radius:5px;letter-spacing:0.3px")}>
                  <span style={sx("flex:1")}>&ldquo;{v.partNotFound}&rdquo; NOT FOUND ON THE DRAWING</span>
                  <E as="button" onClick={v.dismissPartNotFound} title="Dismiss" s="border:none;background:transparent;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:2px 4px">×</E>
                </div>
              )}
              {v.tables.map((t: any, ti: number) => (
                <div key={ti} style={sx("border:1px solid var(--alloy);border-radius:6px;overflow:hidden")}>
                  <div style={sx("font:600 10px 'IBM Plex Mono',monospace;letter-spacing:0.6px;color:var(--ink2);background:var(--wash);padding:7px 10px;border-bottom:1px solid var(--alloy)")}>{t.title}</div>
                  <div style={sx("overflow-x:auto")}>
                    <table style={{ borderCollapse: "collapse", width: "100%", minWidth: "max-content" }}>
                      <thead>
                        <tr>
                          {t.headers.map((h: string, hi: number) => (
                            <th key={hi} style={sx("font:600 8.5px 'IBM Plex Mono',monospace;letter-spacing:0.4px;color:var(--ink3);text-align:left;padding:6px 10px;white-space:nowrap;border-bottom:1px solid var(--hairline)")}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {t.rows.map((row: any[], ri: number) => (
                          <tr key={ri}>
                            {row.map((cell: any, ci: number) => (
                              <td
                                key={ci}
                                onClick={cell.clickable ? cell.go : undefined}
                                title={cell.clickable ? `Find ${cell.text} on the drawing` : undefined}
                                style={{
                                  ...sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink);padding:6px 10px;white-space:nowrap;border-bottom:1px solid var(--hairline)"),
                                  cursor: cell.clickable ? "pointer" : "default",
                                  color: cell.clickable ? "#2456A6" : "var(--ink)",
                                  textDecoration: cell.clickable ? "underline" : "none",
                                }}
                              >
                                {cell.text || "—"}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : v.regionScope === "title" ? (
            <div style={sx("flex:1;min-height:0;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:8px")} aria-live="polite">
              {v.titleWarming && <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>READING THE SHEET…</div>}
              {!v.titleWarming && !v.titleLines.length && <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>NO TITLE BLOCK DETECTED ON THIS SHEET</div>}
              {!!v.titleFieldEntries.length && (
                <div style={sx("display:flex;flex-direction:column;gap:1px;border:1px solid var(--hairline);border-radius:5px;overflow:hidden")}>
                  {v.titleFieldEntries.map(([key, value]: [string, string]) => (
                    <div key={key} style={sx("display:grid;grid-template-columns:104px 1fr;gap:8px;padding:7px 9px;background:var(--wash-soft)")}>
                      <span style={sx("font:600 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.04em")}>{TITLE_FIELD_LABEL[key] || key.toUpperCase()}</span>
                      <span style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink)")}>{value}</span>
                    </div>
                  ))}
                </div>
              )}
              {(!!v.titleFields.drawingNo || !!v.titleFields.title || !!v.titleFields.rev) && (
                <E as="button" onClick={v.applyTitleFields} title="Write drawing no. / title / revision onto this document" s="align-self:flex-start;border:none;border-radius:6px;cursor:pointer;font:600 11px 'Instrument Sans',sans-serif;padding:7px 13px" f="outline:2px solid var(--blue);outline-offset:1px" style={{ background: "#F25C05", color: "#FFFFFF" }}>
                  APPLY TO DOCUMENT
                </E>
              )}
              {!!v.titleLines.length && (
                <details style={sx("margin-top:4px")}>
                  <summary style={sx("font:600 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.06em;cursor:pointer")}>RAW OCR ({v.titleLines.length})</summary>
                  <div style={sx("display:flex;flex-direction:column;gap:6px;margin-top:6px")}>
                    {v.titleLines.map((t: string, i: number) => (
                      <div key={i} style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink);padding:6px 9px;border:1px solid var(--hairline);border-radius:5px;background:var(--wash-soft)")}>{t}</div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          ) : (
            <>
              <div style={sx("display:flex;gap:5px;padding:9px 12px 9px 14px;flex-wrap:wrap")}>
                {(["all", "needs", "edited", "verified"] as const).map((f) => (
                  <button key={f} onClick={v.setFilter[f]} style={{ border: "none", borderRadius: "11px", cursor: "pointer", font: "600 10px 'IBM Plex Mono',monospace", padding: "4px 9px", background: v.chipBg[f], color: v.chipC[f] }}>
                    {f === "all" ? `ALL ${v.cAll}` : f === "needs" ? `NEEDS REVIEW ${v.cNeeds}` : f === "edited" ? `EDITED ${v.cEdited}` : `VERIFIED ${v.cVerified}`}
                  </button>
                ))}
                <E as="button" onClick={v.toggleSort} title="Sort by confidence — burn down review fastest" s="margin-left:auto;border:1px solid var(--alloy);border-radius:4px;cursor:pointer;font:600 9.5px 'IBM Plex Mono',monospace;padding:3.5px 7px" f="outline:2px solid var(--blue);outline-offset:1px" style={{ background: v.sortBg, color: v.sortC }}>CONF ↑</E>
                <E as="button" onClick={v.toggleCompact} title="Toggle compact rows" s="border:1px solid var(--alloy);border-radius:4px;cursor:pointer;font:600 9.5px 'IBM Plex Mono',monospace;padding:3.5px 7px" f="outline:2px solid var(--blue);outline-offset:1px" style={{ background: v.compactBg, color: v.compactC }}>≣</E>
              </div>

              <div style={sx("display:grid;grid-template-columns:34px 40px 1fr 50px 26px 24px;padding:0 8px 5px 14px;border-bottom:1px solid var(--alloy);font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3)")}>
                <span>#</span>
                <span>TYPE</span>
                <span>VALUE</span>
                <span>CONF</span>
                <span>ST</span>
                <span></span>
              </div>

              <E as="div" ref={v.listRef} tabIndex={0} s="flex:1;min-height:0;overflow-y:auto;outline:none" f="box-shadow:inset 0 0 0 2px #2456A6">
                {v.rows.map((r: any) => (
              <div key={r.id} style={{ borderBottom: "1px solid var(--hairline)" }}>
                <div
                  className="vn-hover"
                  onClick={r.select}
                  onDoubleClick={r.edit}
                  onMouseEnter={r.over}
                  onMouseLeave={r.out}
                  style={{ ...sx("display:grid;grid-template-columns:34px 40px 1fr 50px 26px 24px;align-items:center;padding-left:11px;padding-right:6px;cursor:default"), minHeight: r.h + "px", borderLeft: `3px solid ${r.border}`, background: r.bg }}
                >
                  <div>
                    <div style={sx("width:21px;height:21px;border:1.5px solid #F25C05;border-radius:50%;display:grid;place-items:center;font:600 10px 'IBM Plex Mono',monospace;color:#10161B;background:#FFFFFF")}>{r.nn}</div>
                  </div>
                  <div style={sx("font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.5px")}>{r.type}</div>
                  <div style={sx("display:flex;align-items:baseline;gap:6px;min-width:0;padding-right:6px")}>
                    <span style={{ ...sx("font:500 12.5px 'IBM Plex Mono',monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"), color: r.valColor }}>{r.val}</span>
                    <span style={sx("font:400 10px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{r.unit}</span>
                    {r.s2 && <span style={sx("font:600 8.5px 'IBM Plex Mono',monospace;color:var(--ink2);background:var(--wash);padding:1px 5px;border-radius:3px;flex:0 0 auto")}>S2</span>}
                  </div>
                  <div>
                    <div style={{ ...sx("font:500 11.5px 'IBM Plex Mono',monospace"), color: r.confColor }}>{r.conf}</div>
                    <div style={sx("width:30px;height:2px;background:var(--track);margin-top:2.5px")}>
                      <div style={{ height: "2px", background: r.confColor, width: r.confW + "%" }} />
                    </div>
                  </div>
                  <E as="button" onClick={r.verify} title={`${r.stT} — click to toggle verify (V)`} s="border:none;background:transparent;cursor:pointer;font-size:13px;padding:4px 2px;line-height:1" h="opacity:0.65" style={{ color: r.stC }}>{r.stG}</E>
                  <E as="button" onClick={r.remove} title="Remove balloon (Del)" s="border:none;background:transparent;cursor:pointer;color:var(--ink4);font-size:15px;line-height:1;padding:4px 2px" h="color:var(--fail)">×</E>
                </div>

                {r.isEdit && (
                  <div style={sx("padding:9px 12px 11px 14px;background:var(--edit-wash);border-left:3px solid var(--blue);display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap")}>
                    <div>
                      <div style={sx("font:600 8.5px 'IBM Plex Mono',monospace;color:var(--ink3);margin-bottom:3px")}>VALUE</div>
                      <E as="input" ref={v.eRef} value={v.eNom} onChange={v.onENom} onKeyDown={v.onEditKey} s="width:108px;box-sizing:border-box;font:500 13px 'IBM Plex Mono',monospace;padding:5px 7px;border:1px solid var(--alloy2);border-radius:4px;color:var(--ink);background:var(--panel)" f="outline:2px solid var(--blue);outline-offset:0" />
                    </div>
                    {v.editShowTols && (
                      <>
                        <div>
                          <div style={sx("font:600 8.5px 'IBM Plex Mono',monospace;color:var(--ink3);margin-bottom:3px")}>+TOL</div>
                          <E as="input" value={v.eTp} onChange={v.onETp} onKeyDown={v.onEditKey} s="width:58px;box-sizing:border-box;font:500 13px 'IBM Plex Mono',monospace;padding:5px 7px;border:1px solid var(--alloy2);border-radius:4px;color:var(--ink);background:var(--panel)" f="outline:2px solid var(--blue);outline-offset:0" />
                        </div>
                        <div>
                          <div style={sx("font:600 8.5px 'IBM Plex Mono',monospace;color:var(--ink3);margin-bottom:3px")}>−TOL</div>
                          <E as="input" value={v.eTm} onChange={v.onETm} onKeyDown={v.onEditKey} s="width:58px;box-sizing:border-box;font:500 13px 'IBM Plex Mono',monospace;padding:5px 7px;border:1px solid var(--alloy2);border-radius:4px;color:var(--ink);background:var(--panel)" f="outline:2px solid var(--blue);outline-offset:0" />
                        </div>
                      </>
                    )}
                    <button onClick={v.commitEdit} style={sx("border:none;background:var(--ink);color:var(--panel);font:600 11.5px 'Instrument Sans',sans-serif;padding:6px 12px;border-radius:4px;cursor:pointer")}>Save ↵</button>
                    <E as="button" onClick={v.cancelEdit} s="border:none;background:transparent;color:var(--ink2);font:500 11.5px 'Instrument Sans',sans-serif;padding:6px 6px;cursor:pointer" h="color:var(--ink)">Cancel</E>
                  </div>
                )}
              </div>
            ))}
              </E>
            </>
          )}

          {!v.reorderMode && v.panelTab === "chars" && v.regionScope === "balloon" && (
            <div style={sx("flex:0 0 auto;border-top:1px solid var(--alloy);padding:10px 14px 12px 14px;display:flex;flex-direction:column;gap:8px")}>
              <div style={sx("display:flex;justify-content:space-between;align-items:baseline")}>
                <span style={sx("font:600 11px 'IBM Plex Mono',monospace;color:var(--ink2)")}>{v.vDone}/{v.vTotal} VERIFIED</span>
                <span style={{ ...sx("font:500 10px 'IBM Plex Mono',monospace"), color: v.needsLabelC }}>{v.needsLabel}</span>
              </div>
              <div style={sx("height:3px;background:var(--track);border-radius:2px")}>
                <div style={{ height: "3px", borderRadius: "2px", background: "#1E8A5A", width: v.vPct + "%" }} />
              </div>
              {v.notAllDone && (
                <E as="button" onClick={v.verifyAll} s="width:100%;box-sizing:border-box;font:600 13px 'Instrument Sans',sans-serif;padding:9px 12px;border-radius:6px;cursor:pointer" f="outline:2px solid var(--blue);outline-offset:1px" style={{ border: v.vaBorder, background: v.vaBg, color: v.vaC }}>{v.verifyLabel}</E>
              )}
              {v.allDone && (
                <>
                  <div style={sx("font:500 11.5px 'IBM Plex Mono',monospace;color:var(--pass)")}>ALL {v.vTotal} VERIFIED — EXPORT IS READY.</div>
                  <E as="button" onClick={v.nav.exports} s="width:100%;box-sizing:border-box;border:none;background:#F25C05;color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:9px 12px;border-radius:6px;cursor:pointer" h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px">Export ⌘E</E>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
