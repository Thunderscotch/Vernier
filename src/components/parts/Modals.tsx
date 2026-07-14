"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { E, Svg, sx } from "@/lib/ui";

export function renderModals(v: any) {
  return (
    <>
      {/* command palette */}
      {v.palOpen && (
        <div onClick={v.closePalette} style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:80;display:flex;align-items:flex-start;justify-content:center;padding-top:13vh;animation:fadeIn 0.15s ease")}>
          <div onClick={v.stopClick} style={sx("width:560px;max-width:88vw;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);overflow:hidden;border:1px solid var(--alloy)")}>
            <input ref={v.palRef} value={v.pq} onChange={v.onPq} placeholder="Type a command… verify, export, go to…" style={sx("width:100%;box-sizing:border-box;padding:13px 16px;border:none;border-bottom:1px solid var(--hairline);font:500 13.5px 'IBM Plex Mono',monospace;color:var(--ink);outline:none;background:var(--panel)")} />
            <div style={sx("max-height:318px;overflow-y:auto;padding:6px")}>
              {v.pItems.map((p: any, i: number) => (
                <div key={i} onClick={p.run} onMouseEnter={p.over} style={{ ...sx("display:flex;align-items:center;justify-content:space-between;padding:9px 11px;border-radius:6px;cursor:pointer"), background: p.bg }}>
                  <span style={sx("font:500 13px 'Instrument Sans',sans-serif;color:var(--ink)")}>{p.t}</span>
                  <span style={sx("font:500 10.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{p.k}</span>
                </div>
              ))}
            </div>
            <div style={sx("padding:8px 16px;border-top:1px solid var(--hairline);font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3)")}>↑↓ NAVIGATE · ↵ RUN · ESC CLOSE</div>
          </div>
        </div>
      )}

      {/* upload modal */}
      {v.upOpen && (
        <div onClick={v.closeUpload} style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:70;display:flex;align-items:center;justify-content:center;animation:fadeIn 0.15s ease")}>
          <div onClick={v.stopClick} style={sx("width:640px;max-width:90vw;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);border:1px solid var(--alloy);padding:20px 22px 22px 22px")}>
            <div style={sx("display:flex;align-items:baseline;gap:10px;margin-bottom:14px")}>
              <span style={sx("font-family:'Archivo',sans-serif;font-stretch:125%;font-weight:700;font-size:16px;letter-spacing:0.6px;color:var(--ink)")}>UPLOAD DRAWINGS</span>
              <span style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>PDF · PNG · JPG · TIFF</span>
              <E as="button" onClick={v.closeUpload} s="margin-left:auto;border:none;background:transparent;cursor:pointer;color:var(--ink3);font-size:15px;padding:2px 6px" h="color:var(--ink)">✕</E>
            </div>

            {v.upEmpty && (
              <div onDrop={v.onDrop} onDragOver={v.onDragOver} style={sx("border:1.5px dashed var(--alloy2);border-radius:8px;padding:34px 20px;display:flex;flex-direction:column;align-items:center;gap:10px;background:var(--wash-soft)")}>
                <Svg width={34} height={34} viewBox="0 0 34 34" fill="none" stroke="#5A6672" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" html='<path d="M8,4.5 h12 l6,6 v19 h-18 z"></path><path d="M20,4.5 v6 h6"></path><path d="M17,14 v9 M13.5,17.5 L17,14 L20.5,17.5"></path>' />
                <div style={sx("font:500 13.5px 'Instrument Sans',sans-serif;color:var(--ink)")}>Drag drawings here, or browse</div>
                <div style={sx("font:400 11.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>DIGITAL CAD PDFs EXTRACT WITH EXACT VALUES</div>
                <div style={sx("display:flex;gap:10px;margin-top:6px")}>
                  <E as="button" onClick={v.pickFiles} s="border:none;background:#F25C05;color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:8px 16px;border-radius:6px;cursor:pointer" h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px">Browse files</E>
                  {!v.hasUploads && (
                    <E as="button" onClick={v.useSample} s="border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 13px 'Instrument Sans',sans-serif;padding:8px 16px;border-radius:6px;cursor:pointer" h="background:var(--wash)">Use a sample drawing</E>
                  )}
                </div>
                <input ref={v.fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif" onChange={v.onFilePick} style={{ display: "none" }} />
              </div>
            )}

            {v.upHasFiles && (
              <>
                <div style={sx("display:flex;flex-direction:column;gap:6px;margin-bottom:14px")}>
                  {v.upFiles.map((f: any, i: number) => (
                    <div key={i} style={sx("display:flex;align-items:center;gap:10px;padding:8px 11px;border:1px solid #E4E9EC;border-radius:6px")}>
                      <span style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink)")}>{f.name}</span>
                      <span style={sx("margin-left:auto;font:500 11px 'IBM Plex Mono',monospace;color:var(--blue)")}>{f.path}</span>
                    </div>
                  ))}
                </div>
                <div style={sx("border:1.5px solid var(--ink);border-radius:4px;overflow:hidden")}>
                  <div style={sx("display:grid;grid-template-columns:1fr 1fr 1.6fr")}>
                    <div style={sx("padding:8px 12px;border-right:1px solid var(--ink)")}>
                      <div style={sx("font:500 7.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.8px")}>PROJECT NO</div>
                      <div style={sx("font:600 13px 'IBM Plex Mono',monospace;color:var(--ink);margin-top:3px")}>{v.upProj}</div>
                    </div>
                    <div style={sx("padding:8px 12px;border-right:1px solid var(--ink)")}>
                      <div style={sx("font:500 7.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.8px")}>SHEETS</div>
                      <div style={sx("font:600 13px 'IBM Plex Mono',monospace;color:var(--ink);margin-top:3px")}>{v.upSheets}</div>
                    </div>
                    <div style={sx("padding:8px 12px")}>
                      <div style={sx("font:500 7.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.8px")}>STAGE</div>
                      <div style={sx("font:600 13px 'IBM Plex Mono',monospace;margin-top:3px;display:flex;gap:8px")}>
                        <span style={{ color: v.upSt.a }}>LOCATE</span><span style={{ color: "var(--alloy)" }}>▸</span>
                        <span style={{ color: v.upSt.b }}>READ</span><span style={{ color: "var(--alloy)" }}>▸</span>
                        <span style={{ color: v.upSt.c }}>PARSE</span><span style={{ color: "var(--alloy)" }}>▸</span>
                        <span style={{ color: v.upSt.d }}>BALLOON</span>
                      </div>
                    </div>
                  </div>
                  <div style={sx("height:4px;background:var(--track)")}>
                    <div style={{ height: "4px", background: "#F25C05", width: v.upBarW + "%", transition: "width 0.5s ease" }} />
                  </div>
                </div>
                <div style={sx("display:flex;align-items:center;gap:10px;margin-top:14px")}>
                  <span style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.upStatus}</span>
                  {v.upDone && (
                    <E as="button" onClick={v.fromUpload} s="margin-left:auto;border:none;background:#F25C05;color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:8px 16px;border-radius:6px;cursor:pointer" h="background:#D94F00">Open in workspace →</E>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* confirm dialog */}
      {v.confirmOpen && (
        <div style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:85;display:flex;align-items:center;justify-content:center;animation:fadeIn 0.15s ease")}>
          <div style={sx("width:400px;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);border:1px solid var(--alloy);padding:20px 22px")}>
            <div style={sx("font:600 15px 'Instrument Sans',sans-serif;color:var(--ink);margin-bottom:8px")}>{v.confirmNeeds} characteristics still need review</div>
            <div style={sx("font:400 13px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5;margin-bottom:16px")}>Verifying anyway marks them verified without a human check. The override is stamped into the audit log with your name.</div>
            <div style={sx("display:flex;justify-content:flex-end;gap:10px")}>
              <E as="button" onClick={v.closeConfirm} s="border:none;background:transparent;color:var(--ink2);font:600 13px 'Instrument Sans',sans-serif;padding:8px 12px;cursor:pointer;border-radius:5px" h="background:var(--wash);color:var(--ink)">Cancel — review first</E>
              <E as="button" onClick={v.overrideVerify} s="border:none;background:#F25C05;color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:8px 14px;border-radius:6px;cursor:pointer" h="background:#D94F00">Verify anyway</E>
            </div>
          </div>
        </div>
      )}

      {/* toast */}
      {v.toastShow && (
        <div style={sx("position:fixed;left:18px;bottom:18px;z-index:90;background:var(--ink);color:var(--panel);font:500 12px 'IBM Plex Mono',monospace;padding:11px 15px;border-radius:6px;box-shadow:0 8px 24px rgba(16,22,27,0.35);display:flex;align-items:center;gap:10px;animation:toastIn 0.22s ease")}>
          <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#F25C05", flex: "0 0 auto" }} />
          <span>{v.toastMsg}</span>
        </div>
      )}
    </>
  );
}
