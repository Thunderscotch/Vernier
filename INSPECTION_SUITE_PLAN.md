# Inspection Suite — Full Spec Roadmap

Source specs: [inspection_report.md](inspection_report.md), [dimentions_info.md](dimentions_info.md)
(both are aspirational AI-prompt-style specs, not code — this doc translates them into a
phased, buildable plan against the real codebase). Triggered by: weld symbol + hole-note
ballooning request (see attached A-A section detail, `p1110`/`p388`/`m411`/`p79` leader
tags, weld leader "6 / 3 SIDES / TYP", "2-22 Ø HOLES" note), scoped up to the full spec per
user decision (2026-07-27).

Decisions locked in for this plan (see chat, 2026-07-27):
1. **Part-mark tags** (`p1110`, `m411`, `p79`, `p388`) do **not** become an auto-detected
   ballooned inspection category. They become a manual **Marker/Pin tool** — user places
   and labels their own location markers on the drawing. Different feature track from
   auto-ballooning; see Phase 3.
2. **Weld symbols**: both the text note (size, sides, TYP — OCR/regex, tractable) AND an
   attempt at graphic/shape classification (fillet vs groove, arrow/other side — vector
   shape detection, unproven here). Both in scope; graphic detection ships with an honest
   confidence/fallback story, not a silent guess.
3. Full spec in scope — this doc phases the ENTIRE `inspection_report.md` +
   `dimentions_info.md` surface, not just the weld/hole slice.

## What already exists (reuse, don't rebuild)

Checked against real code, not assumed:

| Spec item | Status | Where |
|---|---|---|
| Dimension grammar (linear, dia, radius, angle, thread, chamfer, cbore, csk, depth, surface finish Ra) | **Done** | `src/lib/ocr/parse.ts` |
| Hole count+diameter note (`N-D Ø HOLES`) | **Done** | `parse.ts:121` (`HOL` type) — the "2-22 Ø HOLES" in the attached image already balloons correctly today |
| GD&T presence detection | **Partial** — flags a Feature Control Frame exists (`GDT` type), does not decompose it | `parse.ts:26` |
| View classification (FRONT/SECTION/DETAIL/etc, incl. "A-A" from the attached image) | **Done**, 3-tier cascade (label/cluster/whitespace) | `src/lib/ocr/views.ts` |
| Title block core fields (drawing #, title, vendor, revision, reviewer) | **Partial** | `Document` model, `regions.ts findTitleRegion` (region bbox only, no field-by-field extraction beyond what's already on `Document`) |
| BOM table detection | **Partial** — caption-anchored, captures raw `headers[]`/`rows[][]`, no structured item#/material/weight columns | `regions.ts findTableRegions`, `DrawingTable` model |
| Title/table/border-zone exclusion (so table/title text never becomes a false balloon) | **Done** | `regions.ts excludeRegions`/`inAnyRegion` |
| Numbering (sheet → view → reading order) | **Done** | `src/lib/numbering.ts` |
| Excel / FAI Form 3 export | **Done, and type-agnostic already** — iterates every `Characteristic` regardless of `type`, so a new `WELD` type appears in the export with **zero export-code changes** once it's ballooned | `src/lib/export/xlsx.ts` |
| Confidence score per characteristic | **Done** | `Characteristic.conf` |
| Part-mark/leader-tag recognition | **Deliberately excluded today** (`parse.ts:115` comment) — becomes Phase 3's Marker tool, not an auto-ballooned type | — |
| Weld symbols | **Not implemented** — zero matches anywhere in `src/lib/ocr/` | — |

This matters for sequencing: the ballooning pipeline, numbering, region-exclusion, and
Excel/FAI export are all **type-agnostic already**. Every phase below that adds a new
`Characteristic.type` value rides on that existing machinery for free. The expensive net-new
work is (a) recognizing the new symbol types in the first place, and (b) the new UI for
categorization/selection.

---

## Phase 1 — Weld recognition (text + graphic)

**1a. Weld text/note parsing (tractable — same shape as `HOL`)**

Real-world weld leader notes on structural/fab drawings are plain text near a weld symbol:
leg size (`6`), side count (`3 SIDES` / `ALL AROUND`), `TYP`. Add a `WELD` type to
`parse.ts`'s grammar:

```
WELD note grammar (new):
  <n>            → leg size (mm), only fires when near a weld-context keyword/symbol
  <n> SIDES      → side count
  ALL AROUND     → weld-all-around
  TYP            → typical/repeated flag (already informally present in drawings, no
                   current parse — reuse for HOL/other types too where it appears)
  FIELD WELD     → field vs shop weld
```

New `Characteristic.type = "WELD"` row. Zero schema migration (reuses the existing `type`
string column, `sym`/`suf` fields for the qualifiers — same pattern `HOL` already uses).

**1b. Weld graphic/shape detection (R&D — flag honestly)**

The triangle/reference-line glyph itself is a vector shape, not OCR text. Two possible
signal sources, both already partially built for the (currently-struggling) view-detection
geometry tier:
- `vectorPathSegments` (digital-CAD PDF — exact path data, best case)
- `rasterEdgeSegments` (scanned/rendered PNG via OpenCV Canny+Hough — **already measured
  to under-perform on this project's real uploads**, see `PLAN.md` 2026-07-27 entry: ~0-1
  usable segments found per real sheet)

Plan: build weld-graphic classification behind the SAME line-segment pipeline, but treat
it as **assistive, not authoritative** — if a candidate triangle-shaped path cluster is
found near a weld text note, tag `symbolDetected: true` with a confidence score; if not,
the WELD balloon still exists (from 1a) with `symbolDetected: false` and a "verify symbol
manually" flag, exactly the spec's own "flag uncertain recognitions for manual
verification" instruction. **Do not block 1a on 1b** — ship text-note welds first, graphic
detection is a separate, higher-risk follow-up milestone that may need real sample
drawings with known-good weld symbols to validate against (none confirmed in the current
8-document corpus yet).

**Effort:** 1a = S (few days). 1b = L, uncertain (needs its own investigation + real
weld-drawing samples before committing to a design).

---

## Phase 2 — Categorization + multi-select filter UI

This is the concrete "categorize them, let the user select multiple, even all three, and
proceed forward" ask.

- **Category taxonomy** (client-side grouping over the existing `Characteristic.type`
  column, zero migration): `DIMENSION` (DIA/RAD/ANG/THD/CHM/CBORE/CSK/DEP/LIN/SRF),
  `HOLE` (HOL), `WELD` (WELD, new), `GDT` (GDT). Extensible for later phases (e.g. a
  `GRID`/`SECTION` category once Phase 7 lands).
- **UI**: a new checkbox-chip group in `Workspace.tsx`, same visual language as the
  existing `regionScope` segmented control and the `MATCHES ONLY` checkbox
  (`Workspace.tsx:121`, `239`) — but **multi-select** (checkboxes, not exclusive buttons),
  since the ask is explicitly "select multiple, even all three."
- **Filter semantics**: selecting categories filters both the canvas balloon overlay
  (`buildOverlay()` in `Vernier.tsx`) and the side panel's characteristic list to only
  the selected categories — same filter-both-canvas-and-panel pattern `searchFilterOn()`
  already establishes for search.
- **"Proceed forward"**: once categories are selected, a confirm action carries the
  filtered set into whatever's next in the flow — needs one clarifying decision before
  build: does "proceed forward" mean *export just this filtered set*, *bulk-verify/accept
  this filtered set*, or *jump into the review loop scoped to this set*? Flag as a
  Phase 2 kickoff question, not guessed here.

**Effort:** S-M. No schema changes; new UI state + filter predicate, reusing existing
render/filter plumbing.

---

## Phase 3 — Marker/Pin tool (part-mark tags repurposed)

Per decision 1: `p1110`/`m411`/`p79`/`p388`-style tags are NOT auto-ballooned. Instead,
build a lightweight **user-placed marker** tool:
- New canvas tool (sibling to the existing `select`/`lasso`/`measure`/`add` tools already
  in `Vernier.tsx`'s tool rail) — click to drop a labeled pin anywhere on the drawing.
- New lightweight model (or a `manual: true` row reusing `Characteristic`'s existing
  shape with a new `type: "MARK"` — cheaper, reuses persistence/export/canvas-render
  machinery for free, same "ride the existing type-agnostic pipeline" principle as
  Phase 1). Recommend reusing `Characteristic` unless a concrete need for a separate model
  surfaces (DRY — avoid a parallel model until proven necessary).
- Freeform label + optional link to a BOM row/part number (nice-to-have, Phase 5+
  dependency once BOM structured extraction exists).
- **Not** auto-detected from OCR — the user places these deliberately, so no parser
  changes needed here at all.

**Effort:** S-M.

---

## Phase 4 — Full GD&T Feature Control Frame decomposition

Today: `parse.ts:26` detects *that* a GD&T symbol exists via a crude character-class
regex, tags it `GDT`/`fcf`, and stores the raw display string. The spec wants it fully
decomposed: control type (straightness/flatness/circularity/.../total runout), tolerance
value, modifiers (Ⓜ MMC, Ⓛ LMC, Ⓢ RFS), datum references (A/B/C, order-sensitive),
projected tolerance zone.

- Requires a real symbol-glyph → control-type lookup table (the GD&T symbol set is a
  small, fixed, standardized vocabulary — tractable, unlike weld graphics).
- Feature Control Frame is a boxed graphic (compartments), not a plain text line — the
  raw OCR line as currently captured is unlikely to preserve compartment boundaries
  reliably; likely needs the box structure detected geometrically (similar shape-detection
  class as Phase 1b) rather than pure regex on OCR text alone. Needs its own investigation
  against real GD&T-bearing sample drawings (none confirmed in the current 8-doc corpus).

**Effort:** L, needs real sample validation before committing to a design — sequence
after Phase 1b's shape-detection groundwork exists, don't duplicate the R&D.

---

## Phase 5 — BOM structured field extraction

Today `DrawingTable` stores raw `headers[]`/`rows[][]` — generically correct but not
queryable by field. Add structured parsing on top (not a schema replacement — additive):
item #, part #, qty, profile/material grade, weight, length/width/thickness, per the
spec's BOM field list. Map detected header text (e.g. "QTY", "MATL", "WT") to canonical
fields via a small alias table, same "known vocabulary, disclosed gap on a miss" philosophy
`regions.ts` already uses for title/table caption keywords.

**Effort:** M.

---

## Phase 6 — Inspection method, priority, and stage metadata

- **Inspection method recommendation** (calipers/CMM/plug gauge/weld gauge/profilometer/
  thread gauge/etc): tractable as a **lookup table keyed by `Characteristic.type` +
  tolerance band**, e.g. tight-tolerance `DIA` → CMM, loose → calipers; `WELD` → weld
  gauge; `SRF` → profilometer. Deterministic, no hallucination risk. New derived field,
  computed at render/export time (no need to persist unless export needs it stable —
  lean toward computing on read, add a column only if that proves insufficient).
- **Inspection priority** (Critical/Major/Minor/Functional/Safety/Regulatory/Cosmetic/
  Reference) and **inspection stage** (FAI/Receiving/In-Process/Final/Periodic): the spec
  itself says "do not hallucinate values not explicitly present... flag uncertain for
  manual verification." True criticality is a business/domain judgment an OCR pipeline
  cannot honestly infer from drawing geometry alone. Plan: **new manual-assignable field**
  on `Characteristic` (dropdown in the panel, defaults to unset/blank, never auto-guessed) —
  matches the spec's own "(blank)" convention for Operator Name/Inspection Date/etc.

**Effort:** S (method lookup) + S (manual fields + UI), both low-risk.

---

## Phase 7 — Larger/uncertain lifts (sequence last, flag honestly)

These four spec items are genuinely large, open-ended computer-vision problems with no
existing scaffolding in this codebase, and no validated approach yet:

- **Line-type classification** (visible/hidden/center/phantom/section/construction/break)
  — needs reliable vector or raster line geometry, which Phase 1b's own investigation may
  determine is not currently reliable enough on real scans (`raster-edges.ts`'s ~0-1
  segments/sheet finding). Do not commit to a design until that's resolved.
- **Physical feature recognition** (beam/column/pipe/bracket/gusset/stiffener as shapes,
  not just annotated text) — effectively an object-detection/CV-model problem, well beyond
  regex-on-OCR-text; likely needs a trained model or a much larger geometric-heuristics
  investment than anything else in this plan. Flag as out of reach without a dedicated
  spike, not a "few days" item.
- **Relationship graph** (dimension→feature→part→BOM, weld→members, hole→plate,
  GD&T→feature) — buildable incrementally as a byproduct of Phases 1/4/5 (each phase's
  new structured fields are graph edges once they exist), not a standalone build. Track as
  a data-modeling task once those phases land, not before.
- **Grid/elevation info** (structural grid refs like `3-4/B-C`, `EL 7900`) — tractable
  regex addition (similar shape to the hole-note grammar), low risk, just not yet built.
  Small enough to fold into whichever phase touches `parse.ts` next.

**Effort:** Line-type + feature recognition = XL/unproven, needs a dedicated spike before
estimating further. Relationship graph = incremental. Grid info = S.

---

## Phase 8 — Structured JSON export + full inspection report

Once Phases 1-6 exist, the spec's full JSON schema (Unique ID, Category, Subcategory,
BoundingBox, Polygon, Rotation, Confidence, OCR text, Sheet, View, Feature/Inspection
Relationship, Balloon Number, Inspection Status) is mostly a **serialization** of fields
that already exist on `Characteristic` (+ the new ones from Phases 1/6) plus the new
Marker/BOM-link data from Phases 3/5. New public API route (sibling to the existing
`/api/v1/external/*` partner API — reuse its auth/rate-limit machinery, don't build a
second auth layer) returning this JSON contract; CSV/Excel already covered by the
existing type-agnostic `xlsx.ts` once new types/fields exist — extend its column list,
don't rebuild it.

**Effort:** M, mostly glue work once the fields it serializes actually exist.

---

## Suggested build order

1. Phase 1a (weld text) + Phase 2 (categorize/select UI) together — this is the concrete
   ask from the attached image, ships fastest, and Phase 2's UI needs *something* new to
   filter by to be worth building.
2. Phase 3 (marker tool) — independent, no dependency on anything above.
3. Phase 6 (inspection method/priority/stage metadata) — independent, low risk, high
   value for the "important parameters... export to Excel" ask.
4. Phase 5 (BOM structured fields), Phase 7's grid-info slice — independent, low risk.
5. Phase 1b (weld graphic) — needs its own spike/investigation first.
6. Phase 4 (GD&T decomposition) — sequence after Phase 1b's shape-detection groundwork.
7. Phase 7's line-type + feature-recognition — needs a dedicated spike before any
   estimate is trustworthy; do not schedule against a deadline until that spike happens.
8. Phase 8 (structured export) — after enough of the above exists to be worth serializing.

Each phase above is independently shippable and reversible (additive `type` values +
additive UI, no breaking schema changes) — matches this project's existing "disclosed
gap, not silent wrong answer" philosophy throughout `regions.ts`/`views.ts`. Nothing here
is committed to code yet; this is the plan for review before Phase 1 starts.
