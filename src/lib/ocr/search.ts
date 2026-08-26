import type { OcrLine } from "./ocr";
import { parseDrawingCallout, type ParsedChar } from "./parse";

// Pattern search over OCR'd drawing text, used to balloon only what the user
// asks for. Pure functions — no IO — so they are unit tested (search.test.ts).
//
// Glyphs are written as \u escapes on purpose: this pipeline has a live
// encoding gremlin (parse.ts carries a mojibake branch for a diameter sign read
// as Latin-1), and escapes keep this table readable and diff-safe regardless of
// what any editor does to the bytes.
//
// Two rules govern this file:
//
// 1. Fold for COMPARISON ONLY. The original OcrLine.text is what reaches
//    raw/disp. Correction rows pair original OCR against the human fix and are
//    the training-data asset; folded text must never be persisted into them.
//
// 2. Latin letters fold ONLY next to digits. Folding a bare "O" to a diameter
//    sign would make the most common query in the product match TOP VIEW, HOLE
//    and SECTION. parse.ts already excludes bare O from its symbol class for
//    exactly this reason; the same trap applies here.

export type SearchScope = "dims" | "all";
export type MatchPair = { l: OcrLine; p: ParsedChar };

const DIA = "Ø"; // Ø
const DEG = "°"; // °
const TIMES = "×"; // ×
const PM = "±"; // ±

const TXT_MAX = 48; // caps a TXT disp so it cannot smear across the PDF's columns

/** Canonical form for comparison. Never persist the result. */
export function fold(input: string): string {
  let s = String(input);

  // These two MUST run before NFKC, because NFKC destroys their inputs:
  // it rewrites the mojibake sequence, and it maps the masculine ordinal (º)
  // to a plain "o" — which would turn "45º" into "45O", not a degree sign.
  //
  // Mojibake: the diameter sign's UTF-8 bytes read as Latin-1. Stays this
  // specific — folding a bare Ã would corrupt real Latin text.
  s = s.split("Ã˜").join(DIA);
  // Degree variants.
  s = s.replace(/[º˚∘]/gu, DEG);

  s = s.normalize("NFKC").toUpperCase();

  // Diameter glyphs that are not Latin letters — always safe to fold.
  s = s.replace(/[Ø⌀∅ΦϕФ]/gu, DIA);
  // OCR commonly reads the diameter sign as a capital O. Fold only when a digit
  // follows, so TOP VIEW / HOLE / SECTION are untouched but O20 matches Ø20.
  s = s.replace(/O(?=\d)/g, DIA);

  // Multiplication sign, between digits only: 5x20 -> 5×20, but BOX stays BOX.
  s = s.replace(/(?<=\d)\s*[X*×]\s*(?=\d)/g, TIMES);

  // Tolerance forms.
  s = s.replace(/\+\s*\/\s*-/g, PM).replace(/\+-/g, PM);

  return s.replace(/\s+/g, " ").trim();
}

// Each `*` compiles to an independent `[\s\S]*`. That alone is not the danger —
// a single `.*` is linear — but CHAINING several of them ("A*A*A*...ZZZ" against
// a haystack full of A's) is the textbook multi-wildcard ReDoS shape and blows up
// exponentially with no group or backreference involved. So escaping metachars
// is not sufficient by itself; the wildcard *count* has to be bounded too.
const MAX_WILDCARDS = 3;

/**
 * Compile a user query to a safe RegExp.
 *
 * Every metacharacter is escaped, then only `*` and `?` are translated back into
 * wildcards, and the query is rejected outright if it asks for more than
 * MAX_WILDCARDS of them (see comment above). That is why raw regex input is
 * deliberately not offered: a spinning regex is synchronous and would wedge this
 * single-threaded server for every user, and no timeout can preempt it.
 */
export function toSafeRegExp(query: string): RegExp | null {
  const q = fold(query);
  if (!q) return null;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wildcardCount = (escaped.match(/\\\*/g) || []).length;
  if (wildcardCount > MAX_WILDCARDS) return null;
  const pattern = escaped.replace(/\\\*/g, "[\\s\\S]*").replace(/\\\?/g, "[\\s\\S]");
  try {
    return new RegExp(pattern);
  } catch {
    return null;
  }
}

/** A characteristic for a matched line the grammar does not recognize. */
export function textChar(l: OcrLine): ParsedChar {
  const t = l.text.replace(/\s+/g, " ").trim().slice(0, TXT_MAX);
  // Capped deliberately, and NOT taken from the line. Vector lines carry
  // conf 1.0 (the text is exact), but "the characters are exact" is not
  // "this is a real characteristic" — the grammar just rejected it. Passing
  // 1.0 through would put junk below the needs-review threshold (conf < 0.95)
  // and hide it from the queue that exists to catch it.
  return { type: "TXT", sym: "none", unit: "", disp: t, raw: t, conf: Math.min(0.5, l.conf || 0.5) };
}

/** Does this line match the query? Comparison-only folding, both sides. */
export function lineMatches(l: OcrLine, re: RegExp): boolean {
  return re.test(fold(l.text));
}

/**
 * Lines matching `query`, paired with the characteristic to balloon.
 *
 * scope "dims" (default): only lines the grammar recognizes as dimensional.
 * This keeps parseDrawingCallout's null return working as the pipeline's noise
 * filter — the 90°-rotated OCR pass reads horizontal text sideways into garbage
 * that the 18px text dedup does not catch.
 *
 * scope "all": every matching line; unrecognized ones become TXT characteristics.
 */
export function matchLines(lines: OcrLine[], query: string, scope: SearchScope = "dims"): MatchPair[] {
  const re = toSafeRegExp(query);
  if (!re) return [];
  const out: MatchPair[] = [];
  for (const l of lines) {
    if (!lineMatches(l, re)) continue;
    const p = parseDrawingCallout(l.text);
    if (p) out.push({ l, p });
    else if (scope === "all") out.push({ l, p: textChar(l) });
  }
  return out;
}

/**
 * Every OCR line the grammar doesn't recognize, wrapped as a TXT candidate —
 * no query involved, unlike matchLines. Used by "missed" mode's lasso
 * "Research & Balloon" action (recheck/route.ts) when the TEXT category is
 * selected in the EXTRACT filter: the user has already scoped the search by
 * drawing a rectangle, so there's no separate query to match against — every
 * leftover non-grammar line inside it is a candidate. The caller is
 * responsible for the bbox filter itself (same `inBbox` pattern already used
 * for grammar pairs in recheck/route.ts) so bbox logic stays in one place.
 */
export function allTextLines(lines: OcrLine[]): MatchPair[] {
  const out: MatchPair[] = [];
  for (const l of lines) {
    if (parseDrawingCallout(l.text)) continue;
    out.push({ l, p: textChar(l) });
  }
  return out;
}
