// Ballooning-engine grammar: turn a raw callout string into a typed
// characteristic (type, nominal, tolerances, unit). Best-effort, regex-driven.
// This is the PARSE stage of the extraction pipeline.

export type ParsedChar = {
  type: string; // DIA | RAD | ANG | THD | SRF | GDT | CHM | LIN | HOL | CBORE | CSK | DEP | TAG | SEC | THK | TXT
  pre?: string;
  nom?: string;
  sym: string; // ± | +/- | lim | none | fcf
  tp?: string;
  tm?: string;
  suf?: string;
  unit: string; // mm | deg | ''
  disp?: string;
  raw: string;
  conf: number;
};

const NUM = "[\\d.]+";

export function parseCharacteristic(raw: string): ParsedChar | null {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s || !/\d/.test(s)) return null;

  // GD&T feature control frame
  if (/[⌖⏥◎⌭∠⟂⌒]/.test(s) || /\bGD&?T\b/i.test(s)) {
    return { type: "GDT", sym: "fcf", unit: "", disp: s, raw: s, conf: 0.72 };
  }

  // Surface finish: Ra <n>
  let m = s.match(new RegExp(`Ra\\s*(${NUM})`, "i"));
  if (m) return { type: "SRF", pre: "Ra ", nom: m[1], sym: "none", unit: "", raw: s, conf: 0.8 };

  // Thread: (N× )?M<dia>×<pitch>( - class)?
  m = s.match(new RegExp(`^(?:(\\d+)\\s*[×x]\\s*)?M\\s*(${NUM})\\s*[×x]\\s*(${NUM})\\s*(?:-\\s*(\\w+))?`, "i"));
  if (m) {
    const pre = m[1] ? `${m[1]}× M` : "M";
    const suf = `×${m[3]}${m[4] ? ` - ${m[4]}` : ""}`;
    return { type: "THD", pre, nom: m[2], sym: "none", suf, unit: "mm", raw: s, conf: 0.9 };
  }

  // Chamfer: <a> × 45°
  m = s.match(new RegExp(`^(${NUM})\\s*[×x]\\s*45°?`));
  if (m) return { type: "CHM", nom: m[1], sym: "none", suf: " × 45°", unit: "mm", raw: s, conf: 0.85 };

  // Radius: R<n> (MAX)?
  m = s.match(new RegExp(`^R\\s*(${NUM})\\s*(MAX)?`, "i"));
  if (m) return { type: "RAD", pre: "R", nom: m[1], sym: "none", suf: m[2] ? " MAX" : undefined, unit: "mm", raw: s, conf: 0.9 };

  // Counterbore: ⌴ Ø<dia> × <depth>
  m = s.match(new RegExp(`⌴\\s*(?:Ø|⌀)?\\s*(${NUM})\\s*[×x]\\s*(${NUM})`, "i"));
  if (m) return { type: "CBORE", pre: "⌴ Ø", nom: m[1], sym: "none", suf: ` × ${m[2]}`, unit: "mm", raw: s, conf: 0.85 };

  // Countersink: ⌵ Ø<dia> × <angle>°
  m = s.match(new RegExp(`⌵\\s*(?:Ø|⌀)?\\s*(${NUM})\\s*[×x]\\s*(${NUM})\\s*°`, "i"));
  if (m) return { type: "CSK", pre: "⌵ Ø", nom: m[1], sym: "none", suf: ` × ${m[2]}°`, unit: "mm", raw: s, conf: 0.85 };

  // Depth: <n> DEEP | <n> DP
  m = s.match(new RegExp(`^(${NUM})\\s*(?:DEEP|DP)\\b`, "i"));
  if (m) return { type: "DEP", nom: m[1], sym: "none", suf: " DEEP", unit: "mm", raw: s, conf: 0.85 };

  // Angle: <n>° (± <n>°)?
  m = s.match(new RegExp(`^(${NUM})\\s*°\\s*(?:±\\s*(${NUM}))?`));
  if (m) return { type: "ANG", nom: m[1], sym: m[2] ? "±" : "none", tp: m[2], tm: m[2], suf: "°", unit: "deg", raw: s, conf: 0.9 };

  // Linear / diameter with optional count, diameter mark, tolerance, fit, B.C.
  const isDia = /Ø|⌀|φ|Φ/.test(s);
  let core = s;
  let pre = "";
  const countM = core.match(new RegExp(`^(\\d+)\\s*[×x]\\s*`));
  if (countM) {
    pre += `${countM[1]}× `;
    core = core.slice(countM[0].length);
  }
  if (isDia) {
    pre += "Ø";
    core = core.replace(/Ø|⌀|φ|Φ/g, "").trim();
  }

  const nom = (core.match(new RegExp(`(${NUM})`)) || [])[1];
  if (!nom) return null;

  let sym = "none";
  let tp: string | undefined;
  let tm: string | undefined;
  let suf: string | undefined;

  let tol = s.match(new RegExp(`±\\s*(${NUM})`));
  if (tol) {
    sym = "±";
    tp = tol[1];
    tm = tol[1];
  } else {
    tol = s.match(new RegExp(`\\+\\s*(${NUM})\\s*/\\s*-\\s*(${NUM})`));
    if (tol) {
      sym = "+/-";
      tp = tol[1];
      tm = tol[2];
    }
  }

  const fit = core.match(/\b([A-Za-z]\d{1,2})\b/);
  if (fit) {
    suf = (suf || "") + " " + fit[1];
    if (sym === "none") sym = "lim";
  }
  if (/B\.?\s?C\.?/i.test(s)) suf = (suf || "") + " B.C.";

  const type = isDia ? "DIA" : "LIN";
  return { type, pre: pre || undefined, nom, sym, tp, tm, suf: suf || undefined, unit: "mm", raw: s, conf: 0.88 };
}

// Parse a single OCR'd drawing line. Broader than the mechanical grammar:
// handles hole patterns ("5 - 22 Ø HOLES"), plain drawing dimensions,
// part-mark tags, and Indian Standard structural section callouts
// (ISMB300, ISMC75) — see SEC below. Still rejects generic BOM/title text.
export function parseDrawingCallout(raw: string): ParsedChar | null {
  const s = raw.replace(/[|]/g, " ").replace(/\s+/g, " ").trim();
  if (!s || !/\d/.test(s)) return null;

  // Hole pattern: N - D (Ø) HOLES  (OCR often drops the Ø glyph, or misreads
  // it — verified on a real drawing, STR12: "2-22 Ø HOLES" OCR'd as "2 @
  // HOLES" for one occurrence and clean elsewhere on the same sheet, "@"
  // being a common OCR confusion for a small "Ø" — "@" added as a tolerated
  // glyph substitute. Note: this only recovers a mangled GLYPH; when OCR
  // drops the diameter DIGITS themselves (also observed on that same sheet,
  // e.g. "-14 @ HOLES" with no diameter left at all), no regex can recover
  // information that was never extracted — that's an OCR-quality gap, not a
  // grammar gap, see TODOS.md.
  const hole = s.match(new RegExp(`(\\d+)\\s*[-x×]\\s*(${NUM})\\s*(?:Ø|O|φ|Ã˜|@)?\\s*(?:DIA\\.?|HOLES?|HOLE)`, "i"));
  if (hole) {
    return { type: "HOL", pre: `${hole[1]}× Ø`, nom: hole[2], sym: "none", suf: " HOLES", unit: "mm", raw: s, conf: 0.72 };
  }

  // Only run the mechanical grammar when a real symbol is present — otherwise
  // "ISMB400" / "PLT10*206" would be misread as bare dimensions.
  const hasSymbol = /[Ø±°φ⌖⌴⌵]|(^|\s)R\s*\d|(^|\s)M\s*\d+\s*[×x]|Ra\s*\d|B\.?\s?C\.?|\+\s*[\d.]+\s*\/\s*-|\d\s*(?:DEEP|DP)\b/i.test(s);
  if (hasSymbol) {
    const mech = parseCharacteristic(s);
    if (mech) return mech;
  }

  // Part-mark / component leader tag (p1110, m411, B281, CHQD343) — a SINGLE-
  // letter prefix immediately followed by digits, optionally OCR-wrapped in
  // one or both parens (verified on real drawings: the same tag reads as
  // "(m319)", "(m319", and bare "m319" across different occurrences on one
  // sheet). Case is intentionally not a filter (was lowercase-only until
  // 2026-08-15; a real structural GA drawing — 9740-00-ESF-000-0005-8 — uses
  // uppercase member tags "B152", "B281", "B389" etc., 13 of them on one
  // sheet, every one immediately followed by a section-spec line — see SEC
  // below). What actually keeps this from swallowing a profile/section
  // designation (ISMB400, CHL100) is the SINGLE-char prefix requirement —
  // those are always multi-char, so they never match here regardless of
  // case. "CHQD" (chequered-plate panel mark) is a deliberate, narrow
  // exception to that same-char rule, whitelisted 2026-08-15: real evidence
  // is 150+ occurrences on one sheet (9740-00-ESF-000-0005-25, a chequered-
  // plate schedule), every one immediately followed by "PLT<n> THK." — see
  // THK below. Not opened up to any multi-char prefix — that would start
  // swallowing real profile designations again.
  // Checked AFTER the mechanical grammar above, not before: an OCR'd radius
  // ("r50"/"R50") or thread ("m20×2.5") must still resolve to RAD/THD via the
  // established symbol grammar first — this only catches what that grammar
  // found nothing in (e.g. a bare "m314" has no × pitch, so THD never
  // matches it, and it was silently dropped before this branch existed).
  const tag = s.match(/^\(?([a-zA-Z]|CHQD)(\d{2,5})\)?$/);
  if (tag) {
    return { type: "TAG", pre: tag[1], nom: tag[2], sym: "none", unit: "", disp: `${tag[1]}${tag[2]}`, raw: s, conf: 0.85 };
  }

  // Second whitelisted multi-char prefix, "ag" — real gap found 2026-08-20
  // (STR2-STRINGER): "ag4" appears 4x (once in the BOM's Part Mark column,
  // 3x as real leader-tag callouts in the drawing body), unmatched by
  // anything above. Different digit floor than the branch above (1-5, not
  // 2-5): a real occurrence is a single digit ("ag4"), and "ag" is a
  // distinctive enough two-letter lowercase prefix that a 1-digit floor
  // doesn't reopen the grid/zone-ref collision the 2-digit floor guards
  // against elsewhere (those are always a single UPPERCASE letter + digit —
  // "ag" never matches that shape regardless of digit count).
  const tagAg = s.match(/^\(?(ag)(\d{1,5})\)?$/);
  if (tagAg) {
    return { type: "TAG", pre: tagAg[1], nom: tagAg[2], sym: "none", unit: "", disp: `${tagAg[1]}${tagAg[2]}`, raw: s, conf: 0.85 };
  }

  // Indian Standard structural steel section designation (ISMB300, ISMC75,
  // ISLB, ISWB, ISHB, ISJB/ISJC channels, ISA angle, IST tee — IS 808
  // nomenclature). Real gap found 2026-08-15 on the same structural GA sheet:
  // every one of the 13 member tags above is immediately followed by one of
  // these (e.g. "B281" / "ISMC75") and neither was ballooned. Whitelisted to
  // the real IS 808 prefixes rather than a generic "IS[A-Z]+\d+" — a generic
  // pattern would also swallow "ISO9001" if OCR ever drops the space before
  // the digits, which is not a structural section and must never balloon.
  const sec = s.match(/^IS(?:JB|LB|MB|WB|HB|MC|LC|JC|A|T)\d{2,4}$/);
  if (sec) {
    return { type: "SEC", sym: "none", unit: "", nom: s, disp: s, raw: s, conf: 0.85 };
  }

  // IS 808 angle, compound leg×leg×thickness form (ISA50X50X6) — unlike
  // beam/channel sections, an angle inherently has two legs + a thickness,
  // so the plain "prefix+one number" pattern above never matches it. Real
  // gap found 2026-08-20 on a real structural sheet (STR2-STRINGER): a real
  // BOM's "Profile Size" column reads "ISA50X50X6" twice (once in the BOM
  // table, once again next to the callout in the drawing body), previously
  // unmatched by any branch. Scoped to ISA only — the one prefix actually
  // observed in compound form; extend to IST (tee) the same way if a real
  // drawing turns one up, same discipline as every other whitelist here.
  const secAngle = s.match(/^ISA\d{2,3}X\d{2,3}X\d{1,2}$/);
  if (secAngle) {
    return { type: "SEC", sym: "none", unit: "", nom: s, disp: s, raw: s, conf: 0.85 };
  }

  // British/European Universal Column/Beam section designation
  // (UC152X152X30, UB305X165X40 — depth×width×weight). Same real sheet mixes
  // this with IS 808 sections above (a Tekla Structures export, "C10"/"C11"
  // column tags each followed by "UC254X254X73") — same SEC category, just a
  // different national standard's naming convention.
  const ucb = s.match(/^U[BC]\d{2,4}X\d{2,4}X\d{1,3}$/i);
  if (ucb) {
    return { type: "SEC", sym: "none", unit: "", nom: s, disp: s, raw: s, conf: 0.85 };
  }

  // Plate thickness spec ("PLT6 THK.") — pairs 1:1 with a CHQD tag directly
  // above it on the same real sheet (150+ occurrences, every "PLT6 THK." in
  // the sheet immediately below a "CHQD<n>" — see TAG above), currently the
  // single most common unrecognized real string on that document. Only the
  // "PLT<n> THK." shape is covered here — a bare "PLT<n>*<n>" plate-mark
  // shorthand (different real doc, SC4-STUB-COLUMN) is a distinct format not
  // yet handled, logged in TODOS.md rather than guessed at from one example.
  const thk = s.match(/^PLT\.?\s*(\d+(?:\.\d+)?)\s*THK\.?$/i);
  if (thk) {
    return { type: "THK", pre: "PLT", nom: thk[1], sym: "none", suf: " THK.", unit: "mm", raw: s, conf: 0.85 };
  }

  // Plain drawing dimension: a standalone millimetre value.
  const dim = s.match(new RegExp(`^(${NUM})$`));
  if (dim && /^\d{2,5}(\.\d+)?$/.test(dim[1])) {
    return { type: "LIN", nom: dim[1], sym: "none", unit: "mm", raw: s, conf: 0.74 };
  }
  return null;
}

// Parse many callout lines; drop noise (title-block text, notes, page refs).
export function parseLines(lines: string[]): ParsedChar[] {
  const out: ParsedChar[] = [];
  for (const line of lines) {
    for (const seg of line.split(/\s{2,}|\|/)) {
      const p = parseCharacteristic(seg);
      if (p) out.push(p);
    }
  }
  return out;
}
