"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { E, sx } from "@/lib/ui";

const H1 = "font-family:'Archivo',sans-serif;font-stretch:125%;font-weight:700;font-size:20px;letter-spacing:1px;color:var(--ink)";
const SECTION = "font:600 10px 'IBM Plex Mono',monospace;letter-spacing:1.2px;color:var(--ink3)";
const CARD = "background:var(--panel);border:1px solid var(--alloy);border-radius:8px";
const ORANGE = "border:none;background:#F25C05;color:#FFFFFF;font:600 13.5px 'Instrument Sans',sans-serif;padding:9px 18px;border-radius:6px;cursor:pointer";
const STATUS_LABEL: Record<string, string> = { review: "Needs Review", proc: "Processing", ok: "Verified", fail: "Failed", queue: "Queued" };

/* ------------------------------------------------------------------ Dashboard */
export function renderDashboard(v: any) {
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;overflow-y:auto")}>
      <div style={sx("max-width:1040px;margin:0 auto;padding:32px 36px 56px 36px")}>
        <div style={sx("display:flex;align-items:baseline;gap:14px;flex-wrap:wrap")}>
          <div style={sx(H1)}>DASHBOARD</div>
          <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.today}</div>
          <E as="button" onClick={v.openUpload} s={"margin-left:auto;flex:0 0 auto;white-space:nowrap;display:flex;align-items:center;gap:8px;" + ORANGE} h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px">
            <span style={{ fontSize: "15px", lineHeight: 1 }}>↑</span>Upload drawings
          </E>
        </div>

        {!v.onboarded && !v.hasUploads && (
          <div style={{ ...sx(CARD + ";padding:14px 18px;margin-top:16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap"), borderLeft: "3px solid #F25C05" }}>
            <div style={{ minWidth: 0 }}>
              <div style={sx("font:600 13px 'Instrument Sans',sans-serif;color:var(--ink)")}>Welcome to Vernier 👋</div>
              <div style={sx("font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);margin-top:2px")}>New here? Run the bundled sample drawing to watch the whole flow — upload → balloon → verify → export.</div>
            </div>
            <E as="button" onClick={v.openUpload} s={"margin-left:auto;flex:0 0 auto;white-space:nowrap;" + ORANGE} h="background:#D94F00">Run the sample →</E>
            <E as="button" onClick={v.dismissOnboard} title="Dismiss" s="border:none;background:transparent;color:var(--ink3);cursor:pointer;font-size:14px;padding:4px 8px;flex:0 0 auto" h="color:var(--ink)">✕</E>
          </div>
        )}

        <div style={{ ...sx("display:grid;gap:14px;margin-top:24px"), gridTemplateColumns: v.dashCols }}>
          <div style={sx(CARD + ";padding:18px 20px;display:flex;flex-direction:column")}>
            <div style={sx(SECTION)}>REVIEW QUEUE — THE REAL TO-DO</div>
            <div style={sx("display:flex;align-items:baseline;gap:12px;margin-top:10px")}>
              <span style={sx("font:600 52px 'IBM Plex Mono',monospace;color:var(--ink);line-height:1")}>{v.queueCount}</span>
              <span style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--warn-text)")}>{v.queueMeta}</span>
            </div>
            <div style={sx("font:400 12.5px 'Instrument Sans',sans-serif;color:var(--ink2);margin-top:8px")}>Low-confidence reads across all documents. Clearing these wins the {"<10"} min target.</div>
            <E as="button" onClick={v.nav.review} s="margin-top:16px;align-self:flex-start;border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 12.5px 'Instrument Sans',sans-serif;padding:8px 14px;border-radius:5px;cursor:pointer" h="background:var(--wash)" f="outline:2px solid var(--blue);outline-offset:1px">Open review queue →</E>
          </div>

          <div style={sx(CARD + ";padding:18px 20px")}>
            <div style={sx(SECTION)}>IN PROGRESS</div>
            {v.jobs.length === 0 && (
              <div style={sx("font:400 12.5px 'Instrument Sans',sans-serif;color:var(--ink3);margin-top:14px")}>No documents processing. Uploads appear here while they extract.</div>
            )}
            <div style={sx("display:flex;flex-direction:column;gap:16px;margin-top:14px")}>
              {v.jobs.map((j: any, i: number) => (
                <div key={i}>
                  <div style={sx("display:flex;align-items:baseline;gap:10px;min-width:0")}>
                    <span style={sx("font:600 13px 'IBM Plex Mono',monospace;color:var(--ink);white-space:nowrap")}>{j.doc}</span>
                    <span style={sx("flex:1;min-width:0;font:400 11.5px 'Instrument Sans',sans-serif;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{j.vendor}</span>
                    <span style={sx("flex:0 0 auto;font:600 10.5px 'IBM Plex Mono',monospace;color:var(--blue);white-space:nowrap")}>{j.cur}</span>
                  </div>
                  <div style={sx("display:flex;gap:4px;margin-top:8px")}>
                    {[j.s1, j.s2, j.s3, j.s4].map((c: string, k: number) => (
                      <div key={k} style={{ flex: 1, height: "3px", borderRadius: "2px", background: c }} />
                    ))}
                  </div>
                  <div style={sx("display:flex;justify-content:space-between;margin-top:4px;font:500 8.5px 'IBM Plex Mono',monospace;color:var(--ink4)")}>
                    <span>LOCATE</span><span>READ</span><span>PARSE</span><span>BALLOON</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={sx(CARD + ";padding:18px 20px")}>
            <div style={sx(SECTION)}>EXTRACTION ACCURACY{v.accuracy.docNo ? " — " + v.accuracy.docNo : ""}</div>
            {v.accuracy.hasData ? (
              <>
                <div style={sx("display:flex;gap:26px;margin-top:14px")}>
                  <div><div style={sx("font:600 26px 'IBM Plex Mono',monospace;color:var(--pass)")}>{v.accuracy.verified}/{v.accuracy.total}</div><div style={sx("font:500 9px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:3px")}>VERIFIED</div></div>
                  <div><div style={sx("font:600 26px 'IBM Plex Mono',monospace;color:var(--ink)")}>{v.accuracy.avgConf}%</div><div style={sx("font:500 9px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:3px")}>AVG CONFIDENCE</div></div>
                  <div><div style={sx("font:600 26px 'IBM Plex Mono',monospace;color:var(--ink)")}>{v.accuracy.edited}</div><div style={sx("font:500 9px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:3px")}>CORRECTIONS</div></div>
                </div>
                <div style={sx("font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink4);margin-top:14px")}>EVERY CORRECTION FEEDS MODEL TRAINING</div>
              </>
            ) : (
              <div style={sx("font:400 12.5px 'Instrument Sans',sans-serif;color:var(--ink3);margin-top:14px")}>No document loaded yet. Upload a drawing to see extraction accuracy.</div>
            )}
          </div>

          <div style={sx(CARD + ";padding:18px 20px")}>
            <div style={sx(SECTION)}>RECENTLY VERIFIED</div>
            {v.recents.length === 0 && (
              <div style={sx("font:400 12.5px 'Instrument Sans',sans-serif;color:var(--ink3);margin-top:8px")}>Nothing verified yet. Fully-verified drawings show up here.</div>
            )}
            <div style={sx("display:flex;flex-direction:column;margin-top:8px")}>
              {v.recents.map((rc: any, i: number) => (
                <div key={i} style={sx("display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--hairline)")}>
                  <span style={sx("font:600 12.5px 'IBM Plex Mono',monospace;color:var(--ink);white-space:nowrap")}>{rc.doc}</span>
                  <span style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0")}>{rc.meta}</span>
                  <span style={sx("margin-left:auto;flex:0 1 auto;min-width:0;font:400 11px 'Instrument Sans',sans-serif;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{rc.by}</span>
                  <E as="button" onClick={v.nav.exports} s="border:none;background:transparent;cursor:pointer;font:600 10.5px 'IBM Plex Mono',monospace;color:var(--blue);padding:3px 4px" h="text-decoration:underline">↓ PDF</E>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Documents */
export function renderDocuments(v: any) {
  const filterBtn = "border:1px solid var(--alloy);background:var(--panel);color:var(--ink2);font:500 12px 'Instrument Sans',sans-serif;padding:7px 11px;border-radius:6px;cursor:pointer";
  const gridCols = "display:grid;grid-template-columns:100px 1.4fr 1.1fr 52px 52px 128px 100px 84px;gap:10px;min-width:900px;box-sizing:border-box";
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;overflow-y:auto")}>
      <div style={sx("max-width:1120px;margin:0 auto;padding:32px 36px 56px 36px")}>
        <div style={sx("display:flex;align-items:baseline;gap:14px;flex-wrap:wrap")}>
          <div style={sx(H1)}>DOCUMENTS</div>
          <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.docCount} DRAWINGS</div>
          <E as="button" onClick={v.openUpload} s={"margin-left:auto;flex:0 0 auto;white-space:nowrap;" + ORANGE} h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px">↑ Upload drawings</E>
        </div>

        <div style={sx("display:flex;gap:8px;margin-top:20px;align-items:center")}>
          <E as="input" value={v.docQuery} onChange={v.onDocQuery} placeholder="Search drawing no, title, vendor…" s="width:250px;box-sizing:border-box;padding:7px 11px;border:1px solid var(--alloy);border-radius:6px;font:500 12px 'IBM Plex Mono',monospace;color:var(--ink);background:var(--panel);outline:none" f="outline:2px solid var(--blue);outline-offset:0" />
          <select value={v.docFStatus} onChange={v.onDocFStatus} style={sx(filterBtn + ";appearance:none")}>
            <option value="">Status ▾</option>
            {v.docFilterOptions.status.map((st: string) => (
              <option key={st} value={st}>{STATUS_LABEL[st] || st.toUpperCase()}</option>
            ))}
          </select>
          <select value={v.docFVendor} onChange={v.onDocFVendor} style={sx(filterBtn + ";appearance:none")}>
            <option value="">Vendor ▾</option>
            {v.docFilterOptions.vendor.map((vn: string) => (
              <option key={vn} value={vn}>{vn}</option>
            ))}
          </select>
          <select value={v.docFReviewer} onChange={v.onDocFReviewer} style={sx(filterBtn + ";appearance:none")}>
            <option value="">Reviewer ▾</option>
            {v.docFilterOptions.reviewer.map((rv: string) => (
              <option key={rv} value={rv}>{rv}</option>
            ))}
          </select>
          {(v.docFStatus || v.docFVendor || v.docFReviewer) && (
            <E as="button" onClick={v.clearDocFilters} s="border:none;background:transparent;color:var(--ink3);font:500 11px 'IBM Plex Mono',monospace;cursor:pointer;padding:4px 6px" h="color:var(--ink)">Clear filters</E>
          )}
        </div>

        <div style={sx("margin-top:14px;" + CARD + ";overflow-x:auto")}>
          <div style={sx(gridCols + ";padding:9px 16px;border-bottom:1px solid var(--alloy);font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.8px;color:var(--ink3)")}>
            <span>DRG NO</span><span>TITLE</span><span>VENDOR</span><span>SHEETS</span><span>CHARS</span><span>STATUS</span><span>REVIEWER</span><span>UPDATED</span>
          </div>
          {v.docs.map((d: any) => (
            <E as="div" className="vn-hover" key={d.no} onClick={d.open} s={gridCols + ";padding:0 16px;height:52px;align-items:center;border-bottom:1px solid var(--hairline);cursor:pointer;background:var(--panel)"} h="background:var(--wash)">
              <span style={sx("font:600 12px 'IBM Plex Mono',monospace;color:var(--ink)")}>{d.no}</span>
              <span style={sx("font:500 12.5px 'Instrument Sans',sans-serif;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{d.t}</span>
              <span style={sx("font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{d.v}</span>
              <span style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink2)")}>{d.sh}</span>
              <span style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink2)")}>{d.ch}</span>
              <span style={sx("display:flex;align-items:center;gap:6px;min-width:0")}>
                <span style={{ ...sx("font:600 9.5px 'IBM Plex Mono',monospace;padding:3px 8px;border-radius:9px;white-space:nowrap"), background: d.pillBg, color: d.pillC }}>{d.stTxt}</span>
                {d.st === "fail" && (
                  <E as="button" onClick={d.retry} title="Retry extraction" s="border:1px solid var(--alloy);background:var(--panel);color:var(--ink2);font:600 9px 'IBM Plex Mono',monospace;letter-spacing:0.4px;padding:2.5px 7px;border-radius:5px;cursor:pointer;white-space:nowrap" h="border:1px solid var(--alloy2);color:var(--ink)">
                    RETRY
                  </E>
                )}
              </span>
              <span style={sx("font:400 11.5px 'Instrument Sans',sans-serif;color:var(--ink2)")}>{d.rev}</span>
              <span style={sx("font:400 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{d.up}</span>
            </E>
          ))}
        </div>
        <div style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink4);margin-top:10px")}>CLICK A ROW TO OPEN THE BALLOONING WORKSPACE</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Review Queue */
export function renderReview(v: any) {
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;overflow-y:auto")}>
      <div style={sx("max-width:860px;margin:0 auto;padding:32px 36px 64px 36px")}>
        <div style={sx("display:flex;align-items:baseline;gap:14px;flex-wrap:wrap")}>
          <div style={sx(H1)}>REVIEW QUEUE</div>
          <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.qTotal} ITEMS · LOWEST CONFIDENCE FIRST</div>
          <div style={sx("margin-left:auto;font:500 11px 'IBM Plex Mono',monospace;color:var(--pass)")}>{v.qCleared} CLEARED THIS SESSION</div>
        </div>

        {v.qEmpty && (
          <div style={sx("margin-top:60px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center")}>
            <div style={sx("width:56px;height:56px;border-radius:50%;background:var(--pass-wash);display:grid;place-items:center;color:var(--pass);font-size:24px")}>✓</div>
            <div style={sx("font-family:'Archivo',sans-serif;font-stretch:125%;font-weight:700;font-size:24px;color:var(--ink)")}>All clear.</div>
            <div style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink2)")}>{v.qCleared} CORRECTIONS CAPTURED FOR MODEL TRAINING</div>
            <E as="button" onClick={v.nav.exports} s={"margin-top:8px;" + ORANGE} h="background:#D94F00">Export is ready →</E>
          </div>
        )}

        <div style={sx("display:flex;flex-direction:column;gap:10px;margin-top:18px")}>
          {v.qRows.map((q: any) => (
            <div key={q.key} onClick={q.sel} style={{ ...sx("display:flex;gap:16px;align-items:center;padding:12px 14px;border-radius:8px"), background: q.bg, boxShadow: q.ring }}>
              {q.isPh ? (
                <div style={sx("width:200px;height:92px;flex:0 0 auto;border:1.5px dashed var(--alloy);border-radius:5px;display:grid;place-items:center;font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink4);text-align:center;line-height:1.7")}>
                  SHEET STILL PROCESSING<br />CROP PENDING
                </div>
              ) : (
                <div style={sx("width:200px;height:92px;flex:0 0 auto;border:1px solid #D6DCE1;border-radius:5px;overflow:hidden;background:#FFFFFF")}>
                  <svg viewBox={q.vb} width={200} height={92} preserveAspectRatio="xMidYMid meet" style={{ display: "block" }}>
                    {q.isSample ? <use href={q.ref} /> : <image href={q.imgHref} x={0} y={0} width={q.imgW} height={q.imgH} preserveAspectRatio="none" />}
                  </svg>
                </div>
              )}
              <div style={sx("width:118px;flex:0 0 auto")}>
                <div style={sx("font:600 12px 'IBM Plex Mono',monospace;color:var(--ink)")}>{q.doc}</div>
                <div style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:4px")}>ZONE {q.zone}</div>
                <div style={sx("font:500 9px 'IBM Plex Mono',monospace;color:var(--ink3);background:var(--wash);display:inline-block;padding:2px 6px;border-radius:3px;margin-top:6px")}>{q.type}</div>
              </div>
              <div style={sx("flex:1;min-width:0")}>
                <div style={sx("font:600 8.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.8px")}>OCR READ</div>
                {q.notEdit && <div style={{ ...sx("font:500 16.5px 'IBM Plex Mono',monospace;margin-top:4px"), color: q.valColor }}>{q.val}</div>}
                {q.isEdit && (
                  <div style={sx("display:flex;gap:8px;margin-top:4px;align-items:center")}>
                    <E as="input" value={v.qVal} onChange={v.onQVal} onKeyDown={v.onQKey} s="width:170px;box-sizing:border-box;font:500 14px 'IBM Plex Mono',monospace;padding:5px 8px;border:1px solid var(--blue);border-radius:4px;color:var(--ink)" f="outline:2px solid var(--blue);outline-offset:0" />
                    <button onClick={v.qCommit} style={sx("border:none;background:var(--ink);color:var(--panel);font:600 11px 'Instrument Sans',sans-serif;padding:6px 10px;border-radius:4px;cursor:pointer")}>Save ↵</button>
                    <button onClick={v.qCancel} style={sx("border:none;background:transparent;color:var(--ink2);font:500 11px 'Instrument Sans',sans-serif;cursor:pointer")}>Esc</button>
                  </div>
                )}
                <div style={sx("display:flex;align-items:center;gap:7px;margin-top:7px")}>
                  <span style={{ ...sx("font:500 11px 'IBM Plex Mono',monospace"), color: q.confColor }}>{q.conf}</span>
                  <div style={sx("width:44px;height:2.5px;background:var(--track)")}>
                    <div style={{ height: "2.5px", background: q.confColor, width: q.confW + "%" }} />
                  </div>
                </div>
              </div>
              <div style={sx("display:flex;gap:8px;flex:0 0 auto")}>
                <E as="button" onClick={q.verify} s="border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 12px 'Instrument Sans',sans-serif;padding:7px 13px;border-radius:5px;cursor:pointer" h="background:var(--wash)" f="outline:2px solid var(--blue);outline-offset:1px">Verify <span style={sx("font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>V</span></E>
                <E as="button" onClick={q.fix} s="border:none;background:transparent;color:var(--blue);font:600 12px 'Instrument Sans',sans-serif;padding:7px 9px;border-radius:5px;cursor:pointer" h="background:rgba(36,86,166,0.07)">Fix <span style={sx("font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>↵</span></E>
              </div>
            </div>
          ))}
        </div>

        {v.qNotEmpty && <div style={sx("margin-top:18px;font:500 10px 'IBM Plex Mono',monospace;color:var(--ink4)")}>J/K MOVE · V VERIFY · ↵ FIX · ⌘Z UNDO — EVERY CORRECTION SILENTLY BECOMES TRAINING DATA</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Exports */
export function renderExports(v: any) {
  const tplBtn = (key: string, title: string, ext: string, sub: string) => (
    <button onClick={v.setTpl[key]} style={{ ...sx("text-align:left;border-radius:8px;padding:12px 14px;cursor:pointer"), background: v.tplBg[key], border: v.tplBd[key] }}>
      <div style={sx("display:flex;align-items:center;gap:8px")}>
        <span style={sx("font:600 13px 'Instrument Sans',sans-serif;color:var(--ink)")}>{title}</span>
        <span style={sx("margin-left:auto;font:600 9px 'IBM Plex Mono',monospace;color:var(--ink2);background:var(--wash);padding:2px 6px;border-radius:3px")}>{ext}</span>
      </div>
      <div style={sx("font:400 10.5px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:5px")}>{sub}</div>
    </button>
  );
  const cell = "padding:7px 12px;border-right:1px solid var(--alloy)";
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;overflow-y:auto")}>
      <div style={sx("max-width:1080px;margin:0 auto;padding:32px 36px 64px 36px")}>
        <div style={sx("display:flex;align-items:baseline;gap:14px;flex-wrap:wrap")}>
          {v.backToDoc && (
            <E as="button" onClick={v.backToDoc.run} title={"Back to " + v.backToDoc.drgNo} s="align-self:center;border:1px solid var(--alloy);background:var(--panel);color:var(--ink2);font:600 11px 'IBM Plex Mono',monospace;padding:6px 11px;border-radius:6px;cursor:pointer" h="border:1px solid var(--alloy2);color:var(--ink)" f="outline:2px solid var(--blue);outline-offset:1px">← {v.backToDoc.drgNo}</E>
          )}
          <div style={sx(H1)}>EXPORTS</div>
          <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.workDrg} · {String(v.workTitle).toUpperCase()}</div>
        </div>

        <div style={{ ...sx("display:grid;gap:16px;margin-top:22px;align-items:start"), gridTemplateColumns: v.expCols }}>
          <div style={sx("display:flex;flex-direction:column;gap:8px")}>
            {tplBtn("pdf", "Drawing PDF", ".PDF", "DRAWING AS RENDERED · BALLOONS OPTIONAL")}
            {v.expShowBalloonToggle && (
              <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")} role="group" aria-label="Balloon overlay">
                <E as="button" onClick={v.setBalloons.on} aria-pressed={v.expBalloonsOn} title="Export with balloon overlay" s="flex:1;padding:6px 10px;border:none;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;white-space:nowrap" f="outline:2px solid var(--blue);outline-offset:-2px" style={{ background: v.balBg.with, color: v.balC.with }}>WITH BALLOONS</E>
                <E as="button" onClick={v.setBalloons.off} aria-pressed={!v.expBalloonsOn} title="Export the clean drawing, no balloons" s="flex:1;padding:6px 10px;border:none;border-left:1px solid var(--alloy);cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;white-space:nowrap" f="outline:2px solid var(--blue);outline-offset:-2px" style={{ background: v.balBg.without, color: v.balC.without }}>WITHOUT</E>
              </div>
            )}
            {tplBtn("xls", "Excel characteristics table", ".XLSX", "# · NOMINAL · ±TOL · UNIT · METHOD")}
            {tplBtn("fai", "FAI Form 3 style", ".XLSX", "AS9102-STYLE CHARACTERISTIC ACCOUNTABILITY")}
            {tplBtn("custom", "Custom inspection sheet", ".PDF", "YOUR COMPANY TEMPLATE · MAP IN SETTINGS")}
            <E as="button" onClick={v.exportNow} s="margin-top:8px;border:none;background:#F25C05;color:#FFFFFF;font:600 13.5px 'Instrument Sans',sans-serif;padding:10px 16px;border-radius:6px;cursor:pointer" h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px">Export ⌘E</E>
          </div>

          <div style={sx(CARD + ";overflow:hidden")}>
            <div style={sx("display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid var(--hairline)")}>
              <span style={sx("font:600 10px 'IBM Plex Mono',monospace;letter-spacing:1.2px;color:var(--ink3)")}>PREVIEW — EXACTLY AS IT WILL RENDER</span>
              {v.hasLowConfViews && (
                <span style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--warn-text);background:var(--warn-wash);padding:3px 8px;border-radius:5px;letter-spacing:0.3px;white-space:nowrap")} title={`${v.lowConfViewCount} view group${v.lowConfViewCount === 1 ? "" : "s"} on this sheet ${v.lowConfViewCount === 1 ? "was" : "were"} auto-detected, not labeled — check grouping in Reorder before relying on it`}>
                  ⚠ {v.lowConfViewCount} VIEW GROUP{v.lowConfViewCount === 1 ? "" : "S"} UNVERIFIED
                </span>
              )}
            </div>

            {v.prevPdf && (
              <div style={sx("padding:22px;background:var(--desk);display:flex;justify-content:center")}>
                <div style={{ background: "#FFFFFF", boxShadow: "0 0 0 1px #D6DCE1,0 3px 12px rgba(16,22,27,0.10)", maxWidth: "660px", width: "100%" }}>
                  <svg viewBox={`0 0 ${v.docW} ${v.docH}`} style={{ display: "block", width: "100%", height: "auto" }}>
                    {v.canvasImageUrl ? <image href={v.canvasImageUrl} x={0} y={0} width={v.docW} height={v.docH} preserveAspectRatio="none" /> : <use href="#sheet-1" />}
                    {v.exportOverlay}
                  </svg>
                </div>
              </div>
            )}

            {v.prevXls && (
              <div style={sx("padding:22px")}>
                <div style={sx("border:1px solid var(--alloy);border-radius:4px;overflow:hidden")}>
                  <div style={sx("display:grid;grid-template-columns:44px 60px 1fr 74px 74px 54px;background:var(--wash);padding:7px 12px;font:600 9px 'IBM Plex Mono',monospace;color:var(--ink2)")}><span>#</span><span>TYPE</span><span>NOMINAL</span><span>+TOL</span><span>−TOL</span><span>UNIT</span></div>
                  {[
                    ["01", "DIA", "Ø120.0", "+0.5", "−0.5", "mm"],
                    ["02", "DIA", "Ø95.0 B.C.", "+0.2", "−0.2", "mm"],
                    ["03", "DIA", "6× Ø9.0", "+0.2", "0", "mm"],
                    ["04", "DIA", "Ø45.0 H7", "+0.025", "0", "mm"],
                  ].map((r, i) => (
                    <div key={i} style={sx("display:grid;grid-template-columns:44px 60px 1fr 74px 74px 54px;padding:7px 12px;border-top:1px solid var(--hairline);font:500 11.5px 'IBM Plex Mono',monospace;color:var(--ink)")}>{r.map((c, k) => <span key={k}>{c}</span>)}</div>
                  ))}
                  <div style={sx("display:grid;grid-template-columns:44px 60px 1fr 74px 74px 54px;padding:7px 12px;border-top:1px solid var(--hairline);font:500 11.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}><span>…</span><span></span><span>12 MORE ROWS</span><span></span><span></span><span></span></div>
                </div>
              </div>
            )}

            {v.prevFai && (
              <div style={sx("padding:22px")}>
                <div style={sx("border:1.5px solid var(--ink);border-radius:2px;overflow:hidden")}>
                  <div style={sx("padding:8px 12px;border-bottom:1.5px solid var(--ink);font:600 11px 'IBM Plex Mono',monospace;color:var(--ink)")}>FORM 3 — CHARACTERISTIC ACCOUNTABILITY · SPW-2214-A REV C</div>
                  <div style={sx("display:grid;grid-template-columns:56px 1fr 1fr 1fr 84px;font:600 8.5px 'IBM Plex Mono',monospace;color:var(--ink2);border-bottom:1px solid var(--ink)")}>
                    <span style={sx("padding:6px 10px;border-right:1px solid var(--alloy)")}>CHAR NO</span><span style={sx("padding:6px 10px;border-right:1px solid var(--alloy)")}>REFERENCE LOCATION</span><span style={sx("padding:6px 10px;border-right:1px solid var(--alloy)")}>REQUIREMENT</span><span style={sx("padding:6px 10px;border-right:1px solid var(--alloy)")}>RESULTS</span><span style={sx("padding:6px 10px")}>TOOLING</span>
                  </div>
                  <div style={sx("display:grid;grid-template-columns:56px 1fr 1fr 1fr 84px;font:500 11px 'IBM Plex Mono',monospace;color:var(--ink)")}>
                    <span style={sx(cell)}>1</span><span style={sx(cell)}>SHEET 1 · B2</span><span style={sx(cell)}>Ø120.0 ±0.5</span><span style={sx(cell + ";color:var(--ink4)")}>—</span><span style={sx("padding:7px 10px;color:var(--ink4)")}>—</span>
                  </div>
                  <div style={sx("display:grid;grid-template-columns:56px 1fr 1fr 1fr 84px;font:500 11px 'IBM Plex Mono',monospace;color:var(--ink);border-top:1px solid var(--hairline)")}>
                    <span style={sx(cell)}>2</span><span style={sx(cell)}>SHEET 1 · B3</span><span style={sx(cell)}>Ø95.0 ±0.2 B.C.</span><span style={sx(cell + ";color:var(--ink4)")}>—</span><span style={sx("padding:7px 10px;color:var(--ink4)")}>—</span>
                  </div>
                  <div style={sx("display:grid;grid-template-columns:56px 1fr 1fr 1fr 84px;font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3);border-top:1px solid var(--hairline)")}>
                    <span style={sx(cell)}>…</span><span style={sx(cell)}>14 MORE</span><span style={sx(cell)}></span><span style={sx(cell)}></span><span style={sx("padding:7px 10px")}></span>
                  </div>
                </div>
              </div>
            )}

            {v.prevCustom && (
              <div style={sx("padding:60px 22px;display:flex;flex-direction:column;align-items:center;gap:10px")}>
                <div style={sx("font:500 13px 'Instrument Sans',sans-serif;color:var(--ink2)")}>No custom template mapped yet.</div>
                <div style={sx("font:500 10.5px 'IBM Plex Mono',monospace;color:var(--ink4)")}>SETTINGS → TEMPLATES → MAP COLUMNS</div>
              </div>
            )}

            <div style={sx("display:flex;align-items:center;gap:10px;padding:9px 16px;border-top:1.5px solid var(--ink);background:var(--wash-soft)")}>
              <div style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#F25C05" }} />
              <span style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink2)")}>{v.exportStamp}</span>
            </div>
          </div>
        </div>

        <div style={sx("margin-top:26px")}>
          <div style={sx(SECTION)}>EXPORT HISTORY</div>
          <div style={sx("margin-top:10px;" + CARD + ";overflow:hidden")}>
            {v.hist.map((h: any, i: number) => (
              <div key={i} style={sx("display:grid;grid-template-columns:1.6fr 110px 110px 110px 110px 70px 34px;gap:10px;padding:0 16px;height:40px;align-items:center;border-bottom:1px solid var(--hairline)")}>
                <span style={sx("font:600 11.5px 'IBM Plex Mono',monospace;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{h.file}</span>
                <span style={sx("font:400 11px 'Instrument Sans',sans-serif;color:var(--ink2)")}>{h.tpl}</span>
                <span style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink2)")}>{h.doc}</span>
                <span style={sx("font:400 11px 'Instrument Sans',sans-serif;color:var(--ink2)")}>{h.by}</span>
                <span style={sx("font:500 10.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{h.at}</span>
                <span style={sx("font:500 10.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{h.size}</span>
                <E as="button" title={h.url ? "Download" : "File not stored"} onClick={() => h.url && window.open(h.url, "_blank")} s="border:none;background:transparent;cursor:pointer;color:var(--blue);font-size:13px;padding:4px" h="opacity:0.7" style={{ opacity: h.url ? 1 : 0.35, cursor: h.url ? "pointer" : "default" }}>↓</E>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Projects */
export function renderProjects(v: any) {
  const rfq = (no: string, title: string, meta: string) => (
    <div style={sx(CARD + ";padding:18px 20px")}>
      <div style={sx("font:600 13px 'IBM Plex Mono',monospace;color:var(--ink)")}>{no}</div>
      <div style={sx("font:500 13px 'Instrument Sans',sans-serif;color:var(--ink);margin-top:4px")}>{title}</div>
      <div style={sx("font:500 10.5px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:8px")}>{meta}</div>
      <E as="button" onClick={v.openRfq} s="margin-top:14px;border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 12px 'Instrument Sans',sans-serif;padding:7px 12px;border-radius:5px;cursor:pointer" h="background:var(--wash)">Open in RFQ ↗</E>
    </div>
  );
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;overflow-y:auto")}>
      <div style={sx("max-width:860px;margin:0 auto;padding:32px 36px 56px 36px")}>
        <div style={sx("display:flex;align-items:baseline;gap:14px;flex-wrap:wrap")}>
          <div style={sx(H1)}>PROJECTS / RFQs</div>
          <div style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>LINKED FROM THE VERNIER RFQ MODULE</div>
        </div>
        <div style={{ ...sx("display:grid;gap:14px;margin-top:22px"), gridTemplateColumns: v.projCols }}>
          {rfq("RFQ-2026-041", "Pump Skid Retrofit", "8 DRAWINGS · 3 VERIFIED · KAVERI VALVES")}
          {rfq("RFQ-2026-055", "Gearbox Rebuild — Line 4", "12 DRAWINGS · 1 PROCESSING · RAGHAV GEAR WORKS")}
        </div>
        <div style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink4);margin-top:14px")}>BALLOONED SHEETS ATTACH TO THEIR RFQ AUTOMATICALLY ON EXPORT</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Settings */
export function renderSettings(v: any) {
  const seg = "padding:6px 16px;border:none;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;white-space:nowrap";
  const numRow = (key: string, title: string, sub: string) => (
    <button onClick={v.setNum[key]} style={{ ...sx("display:flex;align-items:center;gap:12px;text-align:left;border:1px solid var(--alloy);border-radius:8px;padding:12px 14px;cursor:pointer"), background: v.numBg[key] }}>
      <span style={sx("width:16px;height:16px;flex:0 0 auto;border-radius:50%;border:1.5px solid #AEB9C1;background:var(--panel);display:grid;place-items:center")}>
        <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: v.numDot[key] }} />
      </span>
      <span><span style={sx("font:600 12.5px 'Instrument Sans',sans-serif;color:var(--ink)")}>{title}</span><span style={sx("font:500 10.5px 'IBM Plex Mono',monospace;color:var(--ink3);margin-left:10px")}>{sub}</span></span>
    </button>
  );
  const tolRow = (a: string, b: string, last?: boolean) => (
    <div style={sx("display:grid;grid-template-columns:1fr 1fr;padding:8px 16px;font:500 12px 'IBM Plex Mono',monospace;color:var(--ink)" + (last ? "" : ";border-bottom:1px solid var(--hairline)"))}><span>{a}</span><span>{b}</span></div>
  );
  const member = (init: string, bg: string, name: string, role: string, last?: boolean) => (
    <div style={sx("display:flex;align-items:center;gap:12px;padding:10px 16px" + (last ? "" : ";border-bottom:1px solid var(--hairline)"))}>
      <span style={{ ...sx("width:26px;height:26px;border-radius:50%;color:#FFFFFF;display:grid;place-items:center;font:600 10px 'Instrument Sans',sans-serif"), background: bg }}>{init}</span>
      <span style={sx("font:500 12.5px 'Instrument Sans',sans-serif;color:var(--ink)")}>{name}</span>
      <span style={sx("margin-left:auto;font:600 9px 'IBM Plex Mono',monospace;color:var(--ink2);background:var(--wash);padding:3px 8px;border-radius:9px")}>{role}</span>
    </div>
  );
  return (
    <div className="vn-screen" style={sx("flex:1;min-width:0;overflow-y:auto")}>
      <div style={sx("max-width:720px;margin:0 auto;padding:32px 36px 64px 36px")}>
        <div style={sx(H1)}>SETTINGS</div>

        <div style={sx(SECTION + ";margin-top:26px")}>APPEARANCE</div>
        <div style={sx("display:flex;align-items:center;gap:14px;margin-top:10px;" + CARD + ";padding:14px 16px;flex-wrap:wrap")}>
          <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")}>
            <button onClick={v.setTheme.light} style={{ ...sx(seg), background: v.themeBg.light, color: v.themeC.light }}>☀ LIGHT</button>
            <button onClick={v.setTheme.dark} style={{ ...sx(seg + ";border-left:1px solid var(--alloy)"), background: v.themeBg.dark, color: v.themeC.dark }}>☾ DARK</button>
          </div>
          <span style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3)")}>DRAWING SHEETS STAY PAPER-WHITE IN BOTH MODES</span>
        </div>

        <div style={sx(SECTION + ";margin-top:28px")}>NUMBERING SCHEME</div>
        <div style={sx("display:flex;flex-direction:column;gap:8px;margin-top:10px")}>
          {numRow("raster", "Raster scan", "LEFT→RIGHT, TOP→BOTTOM · DEFAULT")}
          {numRow("view", "Per view", "GROUP BY DRAWING VIEW")}
          {numRow("manual", "Manual", "START EMPTY, NUMBER AS YOU BALLOON")}
        </div>

        <div style={sx(SECTION + ";margin-top:28px")}>BALLOON STYLE — APPLIES TO THE CANVAS IMMEDIATELY</div>
        <div style={sx("display:flex;gap:18px;margin-top:10px;align-items:center;" + CARD + ";padding:14px 16px")}>
          <div style={sx("width:64px;height:64px;flex:0 0 auto;border:1px dashed var(--alloy);border-radius:6px;display:grid;place-items:center")}>{v.sampleBalloon}</div>
          <div style={sx("display:flex;flex-direction:column;gap:10px")}>
            <div style={sx("display:flex;align-items:center;gap:10px")}>
              <span style={sx("font:600 9px 'IBM Plex Mono',monospace;color:var(--ink3);width:44px")}>SHAPE</span>
              <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")}>
                <button onClick={v.setShape.circle} style={{ ...sx("padding:5px 12px;border:none;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace"), background: v.shapeBg.circle, color: v.shapeC.circle }}>CIRCLE</button>
                <button onClick={v.setShape.hex} style={{ ...sx("padding:5px 12px;border:none;border-left:1px solid var(--alloy);cursor:pointer;font:600 10px 'IBM Plex Mono',monospace"), background: v.shapeBg.hex, color: v.shapeC.hex }}>HEXAGON</button>
              </div>
            </div>
            <div style={sx("display:flex;align-items:center;gap:10px")}>
              <span style={sx("font:600 9px 'IBM Plex Mono',monospace;color:var(--ink3);width:44px")}>SIZE</span>
              <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")}>
                {(["S", "M", "L"] as const).map((k, i) => (
                  <button key={k} onClick={v.setSize[k]} style={{ ...sx("padding:5px 12px;border:none;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace" + (i ? ";border-left:1px solid var(--alloy)" : "")), background: v.sizeBg[k], color: v.sizeC[k] }}>{k}</button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div style={sx(SECTION + ";margin-top:28px")}>GENERAL TOLERANCE DEFAULTS — READ FROM TITLE BLOCK · IS 2102-1 (m)</div>
        <div style={sx("margin-top:10px;" + CARD + ";overflow:hidden")}>
          <div style={sx("display:grid;grid-template-columns:1fr 1fr;padding:8px 16px;border-bottom:1px solid var(--hairline);font:600 9px 'IBM Plex Mono',monospace;color:var(--ink3)")}><span>NOMINAL RANGE (mm)</span><span>DEFAULT TOL</span></div>
          {tolRow("0.5 – 3", "±0.1")}
          {tolRow("3 – 6", "±0.1")}
          {tolRow("6 – 30", "±0.2")}
          {tolRow("30 – 120", "±0.3")}
          {tolRow("120 – 400", "±0.5", true)}
        </div>

        <div style={sx(SECTION + ";margin-top:28px")}>TEAM</div>
        <div style={sx("margin-top:10px;" + CARD + ";overflow:hidden")}>
          {(v.team as any[]).map((m, i) => member(m.initials, m.color, m.name, m.role, i === v.team.length - 1))}
        </div>
      </div>
    </div>
  );
}
