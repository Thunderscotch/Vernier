// Turn a title-block region's raw OCR lines (regions.ts's findTitleRegion
// only ever returns the bbox + those raw lines, no structure) into real
// label -> value fields. Kept separate from regions.ts on purpose: that file
// owns region DETECTION (finding where the title block sits), this one owns
// field PARSING (reading what's inside it) — one concern per file, same
// split the codebase already uses for detection (regions.ts) vs. matching
// (search.ts) vs. grammar (parse.ts).

export type TitleFields = {
  client?: string;
  licensor?: string;
  project?: string;
  title?: string;
  projectNo?: string;
  drawingNo?: string;
  scale?: string;
  sheet?: string;
  rev?: string;
};

type FieldKey = keyof TitleFields;

// Order matters: a more specific label ("PROJECT NO.") must be tried before
// a shorter one that would also match its prefix ("PROJECT") — same
// shadowing risk regions.ts's own TITLE_KEYWORDS list doesn't have to worry
// about (that one only checks presence, never extracts a remainder).
const FIELD_PATTERNS: { key: FieldKey; re: RegExp }[] = [
  { key: "projectNo", re: /^PROJECT\s*NO\.?\s*:?\s*/i },
  { key: "drawingNo", re: /^(DRAWING|DRG|DWG)\s*NO\.?\s*:?\s*/i },
  { key: "project", re: /^PROJECT\s*:?\s*/i },
  { key: "client", re: /^CLIENT\s*:?\s*/i },
  { key: "licensor", re: /^LICEN[SC]OR\s*:?\s*/i },
  { key: "title", re: /^TITLE\s*:?\s*/i },
  { key: "scale", re: /^SCALE\s*:?\s*/i },
  { key: "sheet", re: /^SHEET\s*(NO\.?)?\s*:?\s*/i },
  { key: "rev", re: /^REV(ISION)?\.?\s*:?\s*/i },
];

/**
 * Parse label:value pairs out of a title region's raw OCR lines. A value is
 * either the remainder of the SAME line after the label (the common case:
 * "CLIENT: MSUFINI, TANZANIA LIMITED" as one OCR line), or — when a line is
 * the label alone — the following line's full text. That second case is the
 * same failure mode findTableRegions' header-continuation logic already
 * accounts for: OCR splitting one printed field (label above, value in a
 * fill-in box below/right of it) into two separate lines. Not consumed if
 * that next line is itself a recognized label (an empty field, not a
 * two-line value).
 */
export function parseTitleFields(lines: string[]): TitleFields {
  const fields: TitleFields = {};
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].trim();
    if (!text) continue;
    for (const { key, re } of FIELD_PATTERNS) {
      if (fields[key]) continue; // first match wins — a titleblock only lists each field once
      const m = re.exec(text);
      if (!m) continue;
      const rest = text.slice(m[0].length).trim();
      if (rest) {
        fields[key] = rest;
      } else {
        const next = (lines[i + 1] || "").trim();
        if (next && !FIELD_PATTERNS.some((f) => f.re.test(next))) fields[key] = next;
      }
      break;
    }
  }
  return fields;
}
