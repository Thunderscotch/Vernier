# Vernier — Change Log

Running log of what changed and why, one entry per unit of work. Not a duplicate of `git
log` — each entry explains the reasoning/tradeoff behind a change, which a commit subject
line doesn't always carry. See [IMPLEMENTATION.md](IMPLEMENTATION.md) for the resulting
architecture, [TODOS.md](TODOS.md) for what's deliberately left undone.

Newest first.

## 2026-07-21 — IMPLEMENTATION.md + PLAN.md established

- Added `IMPLEMENTATION.md` (architecture reference) and this file, and required a
  `PLAN.md` entry per prompt going forward (see AGENTS.md). Expanded
  `IMPLEMENTATION.md` with an end-to-end "recognition flow" walkthrough + Mermaid
  diagram (upload → LOCATE/READ → region detection → PARSE → BALLOON → review loop)
  and a full feature inventory (every screen, export format, admin capability) so it
  reads as a complete reference, not just pipeline internals. Commits: `98de8c3`, `2c36134`.

## 2026-07-21 — Diagram-view reorder + per-screen routing

- Added detection of multiple diagram views on one sheet (SECTION A-A, DETAIL B, etc. —
  distinct from multi-sheet), a **Reorder** button (not a persistent tab — user explicitly
  wanted this as a mode, not a scope option) that shows detected views as selectable
  canvas containers, and per-view balloon renumbering. Unified three previously-divergent
  "renumber in reading order" implementations into one shared `lib/numbering.ts`.
- Migrated every screen from one in-memory `screen` state field to real URLs
  (`/app`, `/app/documents`, ..., `/app/doc/[id]`) — closes the long-tracked "doc-centric
  workspace routing" gap. `Vernier.tsx` stays one class component; a thin bridge
  (`VernierBridge.tsx`, mounted once in `app/layout.tsx`) feeds the URL in as props so
  navigation never remounts (and loses) workspace state.
- Commits: `d6edc18`, `c958bef`.

## 2026-07-20 — Adversarial bug recheck

- Re-audited the region-split/search/upload changes with three parallel review agents
  (server/API, client, pure-logic). Found and fixed a real ReDoS in the search wildcard
  matcher (chained `*` defeats simple metacharacter-escaping — capped wildcard count
  instead), a cross-document OCR-state race, an untracked `goToPart` retry interval, a
  table-detection floor that silently excluded real 2-column tables, and a cluster of
  stuck-`queue`/`fail`-document issues (added a real cancel/delete endpoint + retry-on-fail).
  Commit: `4432049`.

## 2026-07-16 — Title/table region split, BOM extraction, vector-extraction grammar

- Split a sheet into title/table/ballooning regions (caption-anchored, not fixed zones —
  three real bugs found only by testing against actual extracted OCR, not hand-built
  fixtures) so BOM rows and title fields stop becoming spurious dimension balloons, and
  captured detected tables as real structured data instead of discarding them.
- Native digital-CAD-PDF text extraction (`unpdf`), replacing OCR-only reading, plus an
  upload-time "how should Vernier read this?" choice.
- ctrl+scroll canvas zoom (needed a native non-passive wheel listener — React's synthetic
  `onWheel` can't `preventDefault()`).
- Extended the parse grammar: counterbore/countersink/depth callouts.
- Search: find-and-balloon callouts by query, with a safe (escaped, wildcard-capped) regex
  compiler — no raw user regex ever accepted.
- Commits: `8d72149`, `ea9262a`, `1f9fb0e`, `a48b67d`, `614181e`.

## 2026-07-14 — UI fix trio

- Workspace opens only via a document, never a bare rail item (a deliberate scope
  decision, not an oversight — still true today).
- Stopped mixing CSS border shorthand/longhand across hover states (a React "removing a
  style property" warning class).
- Export a ballooned drawing PDF with or without the balloon layer.
- Commits: `f698722`, `2e65edf`, `4321fc0`.

---

**Going forward**: every prompt that changes the app gets an entry here — what changed and
why, not a restatement of the diff. Keep entries short; link to the commit(s). If a change
is purely mechanical (typo, formatting) it doesn't need an entry.
