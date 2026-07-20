// Ballooning-engine grammar: turn a raw callout string into a typed
// characteristic (type, nominal, tolerances, unit). Best-effort, regex-driven.
// This is the PARSE stage of the extraction pipeline.

export type ParsedChar = {
  type: string; // DIA | RAD | ANG | THD | SRF | GDT | CHM | LIN | HOL | CBORE | CSK | DEP | TXT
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
// handles hole patterns ("5 - 22 Ø HOLES") and plain drawing dimensions,
// while rejecting profiles (ISMB400), part marks (p377), and BOM text.
export function parseDrawingCallout(raw: string): ParsedChar | null {
  const s = raw.replace(/[|]/g, " ").replace(/\s+/g, " ").trim();
  if (!s || !/\d/.test(s)) return null;

  // Hole pattern: N - D (Ø) HOLES  (OCR often drops the Ø glyph)
  const hole = s.match(new RegExp(`(\\d+)\\s*[-x×]\\s*(${NUM})\\s*(?:Ø|O|φ|Ã˜)?\\s*(?:DIA\\.?|HOLES?|HOLE)`, "i"));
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
