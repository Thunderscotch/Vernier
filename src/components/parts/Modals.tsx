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
        <div onClick={v.upLocked ? v.stopClick : v.cancelUpload} style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:70;display:flex;align-items:center;justify-content:center;padding:24px;overflow-y:auto;animation:fadeIn 0.15s ease")}>
          {/* max-height + inner scroll: a 50-page grid used to grow the modal
              past the viewport with no way to reach the confirm button */}
          <div onClick={v.stopClick} role="dialog" aria-modal="true" aria-label="Upload drawings" style={sx("width:640px;max-width:90vw;max-height:min(78vh,760px);display:flex;flex-direction:column;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);border:1px solid var(--alloy);padding:20px 22px 22px 22px")}>
            <div style={sx("display:flex;align-items:baseline;gap:10px;margin-bottom:14px;flex:0 0 auto")}>
              <span style={sx("font-family:'Archivo',sans-serif;font-stretch:125%;font-weight:700;font-size:16px;letter-spacing:0.6px;color:var(--ink)")}>UPLOAD DRAWINGS</span>
              <span style={sx("font:500 11px 'IBM Plex Mono',monospace;color:var(--ink3)")}>PDF · PNG · JPG · TIFF</span>
              <E as="button" onClick={v.cancelUpload} aria-label="Close" s="margin-left:auto;border:none;background:transparent;cursor:pointer;color:var(--ink3);font-size:15px;padding:2px 6px" h="color:var(--ink)">✕</E>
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

            {/* analyzing — reading the PDF's structure, no extraction yet */}
            {v.upIsAnalyzing && (
              <div style={sx("border:1.5px dashed var(--alloy2);border-radius:8px;padding:30px;display:grid;place-items:center;gap:8px")} aria-live="polite">
                <div style={sx("font:500 13px 'Instrument Sans',sans-serif;color:var(--ink)")}>Reading the file…</div>
                <div style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.6px")}>COUNTING SHEETS · CHECKING FOR TEXT</div>
              </div>
            )}

            {/* failed — analyze or extraction. Used to render as 87% and still working. */}
            {v.upIsFailed && (
              <div style={sx("border:1.5px solid var(--fail);border-radius:8px;padding:20px;display:flex;flex-direction:column;gap:10px")} role="alert">
                <div style={sx("font:600 13px 'Instrument Sans',sans-serif;color:var(--ink)")}>Couldn&apos;t read this drawing</div>
                <div style={sx("font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>{v.upErr || "The file could not be processed."} It may be password-protected or damaged.</div>
                <div style={sx("display:flex;gap:8px;margin-top:2px")}>
                  <E as="button" onClick={v.openUpload} s="border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 12.5px 'Instrument Sans',sans-serif;padding:7px 14px;border-radius:6px;cursor:pointer" h="background:var(--wash)">Choose another file</E>
                </div>
              </div>
            )}

            {/* paywall — free docs used up, subscriptions toggle is on, no active subscription */}
            {v.upIsPaywalled && (
              <div style={sx("border:1.5px solid var(--alloy2);border-radius:8px;padding:20px;display:flex;flex-direction:column;gap:10px")} role="alert">
                <div style={sx("font:600 13px 'Instrument Sans',sans-serif;color:var(--ink)")}>Subscribe to keep extracting</div>
                <div style={sx("font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>{v.paywallMsg || "Your free documents are used up."}</div>
                <div style={sx("display:flex;gap:8px;margin-top:2px")}>
                  <E as="button" onClick={v.startCheckout} s="border:none;background:#F25C05;color:#fff;font:600 12.5px 'Instrument Sans',sans-serif;padding:7px 14px;border-radius:6px;cursor:pointer" h="opacity:0.9">Subscribe →</E>
                  <E as="button" onClick={v.openUpload} s="border:1.5px solid var(--ink);background:var(--panel);color:var(--ink);font:600 12.5px 'Instrument Sans',sans-serif;padding:7px 14px;border-radius:6px;cursor:pointer" h="background:var(--wash)">Not now</E>
                </div>
              </div>
            )}

            {/* review — pages found + how to read them. The decision point. */}
            {v.upIsReview && (
              <div style={sx("display:flex;flex-direction:column;gap:14px;min-height:0;flex:1 1 auto")}>
                {v.upExtraFiles > 0 && (
                  <div style={sx("font:500 10px 'IBM Plex Mono',monospace;color:var(--warn-text);background:var(--warn-wash);padding:6px 9px;border-radius:5px;letter-spacing:0.4px")}>
                    ONE DRAWING AT A TIME · {v.upExtraFiles} OTHER FILE{v.upExtraFiles === 1 ? "" : "S"} IGNORED
                  </div>
                )}

                {v.upMultiPage && (
                  <div style={sx("display:flex;flex-direction:column;gap:8px;min-height:0")}>
                    <div style={sx("font:600 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:1.2px;flex:0 0 auto")}>{v.upPageCount} SHEETS FOUND</div>
                    <div style={sx("display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px;overflow-y:auto;min-height:0;padding-right:2px")}>
                      {v.upPages.map((p: any) => (
                        <div key={p.index} style={sx("border:1px solid var(--alloy);border-radius:6px;overflow:hidden;background:#FFFFFF")}>
                          {p.thumb ? (
                            <img src={p.thumb} alt={`Sheet ${p.index}`} style={{ display: "block", width: "100%", height: "auto" }} />
                          ) : (
                            <div style={sx("height:74px;display:grid;place-items:center;border-bottom:1px dashed var(--alloy);font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink4)")}>PREVIEW PENDING</div>
                          )}
                          <div style={sx("display:flex;align-items:center;gap:5px;padding:5px 6px;background:var(--panel);border-top:1px solid var(--hairline)")}>
                            <span style={sx("font:600 9px 'IBM Plex Mono',monospace;color:var(--ink2)")}>S{p.index}</span>
                            {/* text, not colour: this is the only per-page carrier of the split */}
                            <span style={sx("margin-left:auto;font:600 8px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.3px")}>{p.kind === "vector" ? "CAD" : "IMAGE"}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    {v.upHiddenPages > 0 && (
                      <div style={sx("font:500 9.5px 'IBM Plex Mono',monospace;color:var(--ink4);flex:0 0 auto")}>+{v.upHiddenPages} MORE SHEET{v.upHiddenPages === 1 ? "" : "S"}</div>
                    )}
                    <div style={sx("font:500 9.5px 'IBM Plex Mono',monospace;color:var(--warn-text);background:var(--warn-wash);padding:6px 9px;border-radius:5px;letter-spacing:0.3px;flex:0 0 auto")}>
                      SHEET 1 IS EXTRACTED · OTHER SHEETS ARE NOT BALLOONED YET
                    </div>
                  </div>
                )}

                <div style={sx("display:flex;flex-direction:column;gap:7px;flex:0 0 auto")}>
                  <div style={sx("display:flex;align-items:center;gap:5px")}>
                    <div style={sx("font:600 10px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:1.2px")}>HOW SHOULD VERNIER READ IT?</div>
                    <E
                      as="button"
                      onClick={v.openHowReadInfo}
                      aria-label="Compare EXACT TEXT and IMAGE RECOGNITION"
                      title="Compare EXACT TEXT and IMAGE RECOGNITION"
                      s="border:1px solid var(--alloy2);background:var(--panel);color:var(--ink3);width:15px;height:15px;border-radius:50%;padding:0;cursor:pointer;font:600 9.5px 'IBM Plex Mono',monospace;line-height:13px;display:grid;place-items:center"
                      h="background:var(--wash);color:var(--ink)"
                    >
                      i
                    </E>
                  </div>
                  <div style={sx("display:flex;border:1px solid var(--alloy);border-radius:5px;overflow:hidden")} role="group" aria-label="Reading method">
                    <E as="button" onClick={v.setUpMethod.vector} disabled={!v.upCanVector} aria-pressed={v.upMethod === "vector"} title={v.upCanVector ? "Read the text already inside the PDF" : "This file carries no text to read"} s="flex:1;padding:7px 10px;border:none;cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;letter-spacing:0.5px" f="outline:2px solid var(--blue);outline-offset:-2px" style={{ background: v.upMethodBg.vector, color: v.upMethodC.vector, opacity: v.upCanVector ? 1 : 0.4 }}>EXACT TEXT</E>
                    <E as="button" onClick={v.setUpMethod.ocr} aria-pressed={v.upMethod === "ocr"} title="Re-read the drawing as a picture" s="flex:1;padding:7px 10px;border:none;border-left:1px solid var(--alloy);cursor:pointer;font:600 10px 'IBM Plex Mono',monospace;letter-spacing:0.5px" f="outline:2px solid var(--blue);outline-offset:-2px" style={{ background: v.upMethodBg.ocr, color: v.upMethodC.ocr }}>IMAGE RECOGNITION</E>
                  </div>
                  <div aria-live="polite" style={{ ...sx("font:500 9.5px 'IBM Plex Mono',monospace;letter-spacing:0.3px"), color: v.upUnsure ? "var(--warn-text)" : "var(--ink3)" }}>{v.upEvidence}</div>
                </div>

                <div style={sx("display:flex;align-items:center;gap:10px;flex:0 0 auto")}>
                  <E as="button" onClick={v.cancelUpload} s="border:none;background:transparent;color:var(--ink2);font:600 12.5px 'Instrument Sans',sans-serif;padding:8px 10px;cursor:pointer;border-radius:5px" h="background:var(--wash);color:var(--ink)">Cancel</E>
                  <E as="button" onClick={v.runExtract} s="margin-left:auto;border:none;background:#F25C05;color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:9px 18px;border-radius:6px;cursor:pointer" h="background:#D94F00" f="outline:2px solid var(--blue);outline-offset:1px">{v.upConfirmLabel}</E>
                </div>
              </div>
            )}

            {v.upHasFiles && (
              <>
                <div style={sx("display:flex;flex-direction:column;gap:6px;margin-bottom:14px")}>
                  {v.upFiles.map((f: any, i: number) => (
                    <div key={i} style={sx("display:flex;align-items:center;gap:10px;padding:8px 11px;border:1px solid #E4E9EC;border-radius:6px")}>
                      <span style={sx("font:500 12px 'IBM Plex Mono',monospace;color:var(--ink)")}>{f.name}</span>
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

      {/* documents list's ⋯ → Remove — real extracted documents are
          irreversibly deletable now (2026-08-26, see PLAN.md), so this is
          the actual safety gate, not the button being hidden. */}
      {v.docDeleteOpen && (
        <div style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:87;display:flex;align-items:center;justify-content:center;animation:fadeIn 0.15s ease")}>
          <div role="dialog" aria-modal="true" style={sx("width:400px;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);border:1px solid var(--alloy);padding:20px 22px")}>
            <div style={sx("font:600 15px 'Instrument Sans',sans-serif;color:var(--ink);margin-bottom:8px")}>Delete {v.docDeleteLabel}?</div>
            <div style={sx("font:400 13px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5;margin-bottom:16px")}>
              This removes the document, its characteristics, views, and uploaded files for good. There is no undo.
            </div>
            <div style={sx("display:flex;justify-content:flex-end;gap:10px")}>
              <E as="button" onClick={v.closeDeleteDocument} s="border:none;background:transparent;color:var(--ink2);font:600 13px 'Instrument Sans',sans-serif;padding:8px 12px;cursor:pointer;border-radius:5px" h="background:var(--wash);color:var(--ink)">Cancel</E>
              <E as="button" onClick={v.confirmDeleteDocumentGo} s="border:none;background:var(--fail);color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:8px 14px;border-radius:6px;cursor:pointer" h="opacity:0.88">Delete</E>
            </div>
          </div>
        </div>
      )}

      {/* override: image recognition on a PDF that already carries its text.
          Same idiom as the verify-all override — this is a downgrade with a
          real cost, not a preference, so it names the consequence. */}
      {v.confirmOcrOpen && (
        <div style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:86;display:flex;align-items:center;justify-content:center;animation:fadeIn 0.15s ease")}>
          <div role="dialog" aria-modal="true" style={sx("width:400px;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);border:1px solid var(--alloy);padding:20px 22px")}>
            <div style={sx("font:600 15px 'Instrument Sans',sans-serif;color:var(--ink);margin-bottom:8px")}>Image recognition on a digital PDF?</div>
            <div style={sx("font:400 13px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5;margin-bottom:16px")}>
              This PDF already carries its text — {v.confirmOcrItems} items Vernier can read exactly. Image recognition re-reads the drawing as a picture instead: about 5 seconds a sheet, and some callouts come back misread. You&apos;ll clear those by hand in the review queue.
            </div>
            <div style={sx("display:flex;justify-content:flex-end;gap:10px")}>
              <E as="button" onClick={v.closeConfirmOcr} s="border:none;background:transparent;color:var(--ink2);font:600 13px 'Instrument Sans',sans-serif;padding:8px 12px;cursor:pointer;border-radius:5px" h="background:var(--wash);color:var(--ink)">Cancel — read the text</E>
              <E as="button" onClick={v.overrideOcr} s="border:none;background:#F25C05;color:#FFFFFF;font:600 13px 'Instrument Sans',sans-serif;padding:8px 14px;border-radius:6px;cursor:pointer" h="background:#D94F00">Use image recognition</E>
            </div>
          </div>
        </div>
      )}

      {/* EXACT TEXT vs IMAGE RECOGNITION — grounded in what the pipeline
          actually does (pipeline.ts: vector path reads the PDF's own text
          layer, exact + instant; OCR path is ~5s/sheet via Tesseract and
          probabilistic, see conf score on each characteristic), not generic
          textbook claims. */}
      {v.howReadInfoOpen && (
        <div onClick={v.closeHowReadInfo} style={sx("position:fixed;inset:0;background:rgba(16,22,27,0.38);z-index:87;display:flex;align-items:center;justify-content:center;padding:24px;animation:fadeIn 0.15s ease")}>
          <div onClick={v.stopClick} role="dialog" aria-modal="true" aria-label="Reading method comparison" style={sx("width:560px;max-width:92vw;background:var(--panel);border-radius:10px;box-shadow:0 18px 50px rgba(16,22,27,0.32);border:1px solid var(--alloy);padding:20px 22px")}>
            <div style={sx("display:flex;align-items:center;margin-bottom:14px")}>
              <span style={sx("font:600 15px 'Instrument Sans',sans-serif;color:var(--ink)")}>EXACT TEXT vs IMAGE RECOGNITION</span>
              <E as="button" onClick={v.closeHowReadInfo} aria-label="Close" s="margin-left:auto;border:none;background:transparent;cursor:pointer;color:var(--ink3);font-size:15px;padding:2px 6px" h="color:var(--ink)">✕</E>
            </div>
            <div style={sx("display:grid;grid-template-columns:1fr 1fr;gap:14px")}>
              <div style={sx("border:1px solid var(--alloy);border-radius:8px;padding:13px 14px")}>
                <div style={sx("font:600 11px 'IBM Plex Mono',monospace;color:var(--ink);letter-spacing:0.6px;margin-bottom:9px")}>EXACT TEXT</div>
                <div style={sx("font:600 9.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.4px;margin-bottom:4px")}>PROS</div>
                <ul style={sx("margin:0 0 11px 0;padding-left:16px;font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>
                  <li>Reads the PDF&apos;s own embedded text — exact values, no misreads</li>
                  <li>Instant — no OCR pass to wait for</li>
                  <li>Every characteristic comes back high-confidence</li>
                </ul>
                <div style={sx("font:600 9.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.4px;margin-bottom:4px")}>CONS</div>
                <ul style={sx("margin:0;padding-left:16px;font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>
                  <li>Only works on a digital CAD PDF that carries a real text layer</li>
                  <li>Unavailable on a scan, photo, or flattened/rasterized PDF</li>
                </ul>
              </div>
              <div style={sx("border:1px solid var(--alloy);border-radius:8px;padding:13px 14px")}>
                <div style={sx("font:600 11px 'IBM Plex Mono',monospace;color:var(--ink);letter-spacing:0.6px;margin-bottom:9px")}>IMAGE RECOGNITION</div>
                <div style={sx("font:600 9.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.4px;margin-bottom:4px")}>PROS</div>
                <ul style={sx("margin:0 0 11px 0;padding-left:16px;font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>
                  <li>Works on anything — scans, photos, PDFs with no text layer</li>
                  <li>The only option when there&apos;s no digital source file</li>
                </ul>
                <div style={sx("font:600 9.5px 'IBM Plex Mono',monospace;color:var(--ink3);letter-spacing:0.4px;margin-bottom:4px")}>CONS</div>
                <ul style={sx("margin:0;padding-left:16px;font:400 12px 'Instrument Sans',sans-serif;color:var(--ink2);line-height:1.5")}>
                  <li>About 5 seconds a sheet to read</li>
                  <li>Probabilistic — some callouts come back misread</li>
                  <li>Misreads land in the review queue for you to correct by hand</li>
                </ul>
              </div>
            </div>
            <div style={sx("font:400 11px 'IBM Plex Mono',monospace;color:var(--ink3);margin-top:12px;line-height:1.5")}>
              Vernier recommends EXACT TEXT whenever a file carries readable text, and falls back to IMAGE RECOGNITION automatically when it doesn&apos;t.
            </div>
          </div>
        </div>
      )}

      {/* lasso: Select (existing balloons in the box) vs. Research & Balloon
          (recheck just this box's OCR text for anything new). A transparent
          full-screen click-catcher dismisses on outside-click without
          darkening the canvas — the lasso box itself stays visible behind
          it (frozen, not cleared, until a choice is made — see Vernier.tsx's
          lassoChoice comment). Rendered here, NOT inside the canvas tree in
          Workspace.tsx: the canvas's zoom scale is applied via a `transform`
          on an ancestor div, and `position:fixed` resolves against the
          nearest transformed ancestor, not the viewport, if nested inside
          one — this sits alongside the toast/palette instead, which are
          already proven to position correctly off the raw clientX/clientY. */}
      {v.lassoChoice && (
        <>
          <div onClick={v.dismissLassoChoice} style={sx("position:fixed;inset:0;z-index:88")} />
          <div
            style={{
              position: "fixed",
              left: v.lassoChoice.clientX + 10,
              top: v.lassoChoice.clientY + 10,
              zIndex: 89,
              background: "var(--panel)",
              border: "1px solid var(--alloy)",
              borderRadius: 8,
              boxShadow: "0 12px 32px rgba(16,22,27,0.28)",
              padding: 6,
              display: "flex",
              flexDirection: "column",
              gap: 2,
              minWidth: 200,
            }}
          >
            <E
              as="button"
              onClick={v.commitLassoSelect}
              disabled={!v.lassoChoice.ids.length}
              s="display:flex;align-items:center;justify-content:space-between;gap:14px;border:none;background:transparent;border-radius:6px;padding:8px 10px;cursor:pointer;text-align:left;font:500 13px 'Instrument Sans',sans-serif;color:var(--ink)"
              h="background:var(--wash)"
              style={{ opacity: v.lassoChoice.ids.length ? 1 : 0.4, cursor: v.lassoChoice.ids.length ? "pointer" : "default" }}
            >
              <span>Select</span>
              <span style={sx("font:600 10.5px 'IBM Plex Mono',monospace;color:var(--ink3)")}>{v.lassoChoice.ids.length}</span>
            </E>
            <E
              as="button"
              onClick={v.commitLassoResearch}
              s="display:flex;align-items:center;gap:10px;border:none;background:transparent;border-radius:6px;padding:8px 10px;cursor:pointer;text-align:left;font:500 13px 'Instrument Sans',sans-serif;color:var(--ink)"
              h="background:var(--wash)"
            >
              Research &amp; Balloon
            </E>
          </div>
        </>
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
