/* eslint-disable @typescript-eslint/no-explicit-any */
// Canonical characteristic display helpers, shared by API routes + exporters.

// Extraction category, one level up from the raw grammar `type` (DIA/RAD/LIN/
// etc — see parse.ts) — what the "choose what to extract" selector filters
// by. Every `type` the grammar can currently produce maps to exactly one
// category; a type with no entry here falls back to DIMENSION (the common
// case) rather than silently disappearing from every category's view.
export const CATEGORIES = ["DIMENSION", "HOLE", "GDT", "TAG", "SEC", "TEXT"] as const;
export type ExtractCategory = (typeof CATEGORIES)[number];
const TYPE_CATEGORY: Record<string, ExtractCategory> = {
  DIA: "DIMENSION",
  RAD: "DIMENSION",
  ANG: "DIMENSION",
  THD: "DIMENSION",
  CHM: "DIMENSION",
  CBORE: "DIMENSION",
  CSK: "DIMENSION",
  DEP: "DIMENSION",
  LIN: "DIMENSION",
  SRF: "DIMENSION",
  HOL: "HOLE",
  GDT: "GDT",
  TAG: "TAG",
  // Structural section designation (ISMB300, ISMC75 — see parse.ts). Own
  // category, not folded into TAG: a QC engineer may want member tags
  // ("B281") ballooned without also ballooning every section spec, or
  // vice versa — they're two different things to verify, not one.
  SEC: "SEC",
  // Plate thickness spec ("PLT6 THK.", see parse.ts) — a measured mm value,
  // same bucket as DEP/other DIMENSION types, not its own filter row.
  THK: "DIMENSION",
  // Plain non-grammar text (search.ts's textChar() — a matched line the
  // dimension grammar rejects, wrapped so it can still be ballooned). Own
  // category added 2026-08-15: was previously unmapped, so it silently rode
  // the DIMENSION fallback with no way to show/hide it independently.
  TXT: "TEXT",
};
export function categoryOf(type: string): ExtractCategory {
  return TYPE_CATEGORY[type] || "DIMENSION";
}

// Shared by the client's live canvas filter (categoryVisible() in
// Vernier.tsx) and the export route (exports/route.ts) — one implementation,
// not two copies that can drift. `cats` undefined/empty means "no filter"
// (every category), matching the client's own `extractCats: []` semantics.
export function filterByCategories<T extends { type: string }>(chars: T[], cats: readonly string[] | undefined): T[] {
  if (!cats || !cats.length) return chars;
  return chars.filter((c) => cats.includes(categoryOf(c.type)));
}

export function disp(c: any): string {
  if (c.disp != null) return c.disp;
  let s = (c.pre || "") + (c.nom ?? "");
  if (c.sym === "±") s += " ±" + c.tp;
  else if (c.sym === "+/-") s += " +" + c.tp + "/-" + (c.tm || "0");
  return s + (c.suf || "");
}

// Nominal + prefix/suffix, without the tolerance (tol lives in its own columns).
export function nominal(c: any): string {
  if (c.disp != null) return c.disp;
  return (c.pre || "") + (c.nom ?? "") + (c.suf || "");
}
