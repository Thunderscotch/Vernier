"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { sx } from "@/lib/ui";
import { HiddenDefs } from "./parts/HiddenDefs";
import { renderRail } from "./parts/Rail";
import { renderWorkspace } from "./parts/Workspace";
import {
  renderDashboard,
  renderDocuments,
  renderReview,
  renderExports,
  renderProjects,
  renderSettings,
} from "./parts/Screens";
import { renderModals } from "./parts/Modals";
import { fold, toSafeRegExp } from "@/lib/ocr/search";
import { parseDrawingCallout } from "@/lib/ocr/parse";
import { detectRegions, inAnyRegion, inBbox } from "@/lib/ocr/regions";
import { parseTitleFields, type TitleFields } from "@/lib/ocr/titleblock";
import { detectViews, assignViewId } from "@/lib/ocr/views";
import { CATEGORIES, categoryOf } from "@/lib/characteristic";
import { computeNumbering } from "@/lib/numbering";
import { resolveCanvasAction } from "@/lib/canvasDispatch";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export type Char = {
  id: string;
  n: number;
  sheet: number;
  type: string;
  pre?: string;
  nom?: string;
  sym: string;
  tp?: string;
  tm?: string;
  suf?: string;
  unit: string;
  conf: number;
  st: string;
  box: number[];
  bal: number[];
  zone: string;
  raw?: string;
  disp?: string;
  manual?: boolean;
  viewId?: string | null;
  viewLocalN?: number | null;
};

type Rgx = {
  id: string;
  doc: string;
  zone: string;
  type: string;
  val: string;
  conf: number;
  st: string;
};

type Drag = { x1: number; y1: number; x2: number; y2: number } | null;

type S = {
  railMin: boolean;
  chars: Char[];
  rgx: Rgx[];
  selId: string | null;
  hovId: string | null;
  multi: string[];
  editId: string | null;
  eNom: string;
  eTp: string;
  eTm: string;
  filter: string;
  sortConf: boolean;
  compact: boolean | null;
  view: string;
  sheet: number;
  tool: string;
  zoom: number | null;
  saved: string;
  toast: string | null;
  palOpen: boolean;
  pq: string;
  pIdx: number;
  upOpen: boolean;
  upFiles: { name: string; path: string }[];
  upStage: number;
  // The upload modal is a small state machine now: analyzing the PDF and
  // waiting for a method choice are not pipeline stages, so upStage (which
  // encodes LOCATE/READ/PARSE/BALLOON) cannot express them.
  upPhase: "empty" | "analyzing" | "review" | "running" | "done" | "failed" | "paywall";
  upAnalysis: any | null;
  upMethod: "vector" | "ocr";
  upErr: string | null;
  paywallMsg: string | null;
  confirmOcr: boolean;
  confirmOpen: boolean;
  howReadInfoOpen: boolean;
  docQuery: string;
  docFStatus: string;
  docFVendor: string;
  docFReviewer: string;
  // Documents list row's ⋯ popover — only one open at a time, so this lives
  // at the top level rather than per-row. `docMenuAt` anchors it to the
  // clicked button's own bounding rect (getBoundingClientRect), not raw
  // click coordinates, so it lands consistently regardless of where within
  // the button the click landed.
  docMenuOpenId: string | null;
  docMenuAt: { x: number; y: number } | null;
  // Delete confirm dialog — real extracted documents are irreversibly
  // deletable now (widened 2026-08-26, see PLAN.md), so every removal from
  // the documents list confirms first, not just the destructive ones.
  docDeleteId: string | null;
  docDeleteLabel: string;
  // Keyboard cursor over the Review Queue's document list (J/K/Enter) — the
  // queue is a document picker now, not an inline per-balloon editor (that
  // happens inside the workspace once a document is opened).
  reviewSel: number;
  cleared: number;
  measure: Drag;
  lasso: Drag;
  // Set once a lasso drag ends (instead of committing a selection
  // immediately) — the popup this drives lets the user choose "Select" (the
  // existing chars found inside the box) vs. "Research & Balloon" (recheck
  // this box's OCR text for anything new). `lasso` itself stays frozen at
  // its final rect while this is set, so the box keeps rendering.
  lassoChoice: { ids: string[]; clientX: number; clientY: number } | null;
  addBox: Drag;
  tpl: string;
  expBalloons: boolean;
  hist: any[];
  jobs: { doc: string; vendor: string; stage: number; pct: number }[];
  numScheme: string;
  shapeOv: string | null;
  balSize: string;
  themeOv: string | null;
  winW: number;
  panelOpen: boolean;
  panelTab: "chars" | "materials";
  // Persistent inline state for a part-mark search miss (MATERIALS tab) —
  // was a 3.4s auto-dismiss toast, easy to miss if the user looked away.
  partNotFound: string | null;
  // What the canvas + panel show: the normal balloon set, the detected
  // table region(s), or the detected title-block region. Per-drawing, not
  // session — reset alongside searchScope on document switch.
  regionScope: "balloon" | "table" | "title";
  // "Choose what to extract" — which characteristic categories (see
  // lib/characteristic.ts's CATEGORIES/categoryOf) show on the canvas and in
  // the panel. Multi-select, unlike regionScope's exclusive tabs — the user
  // can pick DIMENSION+HOLE, or all four, and proceed. Empty array = every
  // category visible (the default; an explicit "hide everything" isn't a
  // real use case, so empty means "no filter" rather than "show nothing").
  extractCats: string[];
  tables: { title: string; headers: string[]; rows: string[][]; bbox: { x0: number; y0: number; x1: number; y1: number } }[];
  // Diagram views detected on the sheet (FRONT VIEW / SECTION A-A, etc — see
  // lib/ocr/views.ts's label/cluster/whitespace cascade), each ordered for
  // per-view balloon numbering. Entering reorderMode shows them as clickable
  // canvas containers; viewSel is the user's click order (view ids),
  // separate from `multi` (balloon selection).
  views: { id: string; sheet: number; label: string | null; order: number; bbox: { x0: number; y0: number; x1: number; y1: number }; anchorX: number; anchorY: number; detectionMethod: string; confidence: number }[];
  reorderMode: boolean;
  viewSel: string[];
  viewHov: string | null;
  // The sub-tool active while in reorder mode (Draw/Resize/Split/Delete),
  // independent of the main canvas `tool` — see onSvgDown/resolveCanvasAction.
  reorderTool: "draw" | "resize" | "split" | "delete" | null;
  // The main tool snapshotted on entering reorder mode, restored on exit —
  // so the tool rail never lies about what a drag will do once reorder ends.
  preReorderTool: string | null;
  // In-progress Draw/Resize/Split drag, drawn as a live preview on the canvas.
  reorderDrag: Drag;
  // Which existing view a Resize/Split drag targets (null while Drawing a new one).
  reorderDragViewId: string | null;
  rechecking: boolean;
  searchOpen: boolean;
  searchQ: string;
  searchScope: "dims" | "all";
  searchOnly: boolean;
  ocrLines: { text: string; cx: number; cy: number; w: number; h: number; conf: number }[] | null;
  ocrWarming: boolean;
  // The canvas image url that has actually finished loading (or errored) in
  // the browser — compared against the CURRENT canvasImageUrl (recomputed
  // every render from activeDoc/sheet) rather than a plain boolean, so a doc
  // or sheet switch is automatically "loading" again with no separate reset
  // needed, and returning to an already-loaded url (cached) is not.
  imgLoadedUrl: string | null;
  docsData: any[] | null;
  teamData: any[] | null;
  sessionUser: { name: string; role: string; initials: string } | null;
  isAccount: boolean; // self-serve customer, not staff — see AUTH_SUPABASE_PLAN.md
  onboarded: boolean;
  hasUploads: boolean;
  activeDoc: {
    id: string;
    drgNo: string;
    title: string;
    revision?: string;
    sheets: number;
    isSample: boolean;
    hasImage: boolean;
    imageW: number;
    imageH: number;
    // Real per-sheet dims for a multi-sheet upload — sheet 1 falls back to
    // imageW/imageH above when empty (pre-multi-sheet doc, or the bundled
    // sample, which renders via baked-in SVG defs and is never in this list).
    pages: { page: number; imageW: number; imageH: number; widthPt: number | null }[];
  } | null;
  // True only while a docId route param is being hydrated into activeDoc —
  // distinct from activeDoc being null, so Workspace can tell "still loading"
  // from "genuinely no document open" and show a loader instead of the
  // empty state during that fetch.
  docLoading: boolean;
};

const ROLE_LABEL: Record<string, string> = { "QC ENGINEER": "QC Engineer", REVIEWER: "Reviewer", ADMIN: "Admin" };

const FALLBACK_TEAM = [
  { initials: "AI", name: "Ananya Iyer", role: "QC ENGINEER", color: "#2456A6" },
  { initials: "MK", name: "Mihir Kulkarni", role: "REVIEWER", color: "#5A6672" },
  { initials: "RS", name: "Rohan Sharma", role: "ADMIN", color: "#10161B" },
];

const HALOS = true;

// Screen name -> real URL. The single source of truth for both the nav
// rail's links and the command palette's "Go to X" targets. Workspace is
// deliberately absent — it has a real URL (/app/doc/[id]) but is reachable
// only by opening a document, never a plain nav target (see goScreen/openDocument).
export const SCREEN_PATHS: Record<string, string> = {
  dashboard: "/app",
  documents: "/app/documents",
  review: "/app/review",
  exports: "/app/exports",
  projects: "/app/projects",
  settings: "/app/settings",
};

export type VernierProps = {
  screen: string;
  docId?: string;
  navigate: (href: string) => void;
};

export default class Vernier extends React.Component<VernierProps, S> {
  wrapRef = React.createRef<HTMLDivElement>();
  listRef = React.createRef<HTMLDivElement>();
  svgRef = React.createRef<SVGSVGElement>();
  eRef = React.createRef<HTMLInputElement>();
  palRef = React.createRef<HTMLInputElement>();
  fileRef = React.createRef<HTMLInputElement>();
  undoStack: string[] = [];
  charSeq = 17;
  keyH?: (e: KeyboardEvent) => void;
  toastT?: ReturnType<typeof setTimeout>;
  upT?: ReturnType<typeof setInterval>;
  measT?: ReturnType<typeof setTimeout>;

  state: S = {
    railMin: false,
    chars: [
      { id: "c1", n: 1, sheet: 1, type: "DIA", pre: "Ø", nom: "120.0", sym: "±", tp: "0.5", tm: "0.5", unit: "mm", conf: 0.99, st: "verified", box: [244, 283, 116, 24], bal: [222, 258], zone: "B2" },
      { id: "c2", n: 2, sheet: 1, type: "DIA", pre: "Ø", nom: "95.0", sym: "±", tp: "0.2", tm: "0.2", suf: " B.C.", unit: "mm", conf: 0.98, st: "verified", box: [492, 296, 142, 24], bal: [658, 302], zone: "B3" },
      { id: "c3", n: 3, sheet: 1, type: "DIA", pre: "6× Ø", nom: "9.0", sym: "+/-", tp: "0.2", tm: "0", unit: "mm", conf: 0.97, st: "verified", box: [540, 508, 132, 24], bal: [694, 514], zone: "C3" },
      { id: "c4", n: 4, sheet: 1, type: "DIA", pre: "Ø", nom: "45.0", sym: "lim", tp: "0.025", tm: "0", suf: " H7", unit: "mm", conf: 0.86, st: "auto", box: [218, 537, 96, 24], bal: [198, 515], zone: "C1" },
      { id: "c5", n: 5, sheet: 1, type: "ANG", nom: "60.0", sym: "±", tp: "0.5", tm: "0.5", suf: "°", unit: "deg", conf: 0.91, st: "auto", box: [420, 559, 110, 24], bal: [550, 586], zone: "C2" },
      { id: "c6", n: 6, sheet: 1, type: "LIN", nom: "18.0", sym: "±", tp: "0.1", tm: "0.1", unit: "mm", conf: 0.99, st: "verified", box: [960, 267, 88, 24], bal: [1072, 258], zone: "B5" },
      { id: "c7", n: 7, sheet: 1, type: "LIN", nom: "32.0", sym: "±", tp: "0.3", tm: "0.3", unit: "mm", conf: 0.96, st: "edited", box: [988, 591, 90, 24], bal: [1100, 582], zone: "C5" },
      { id: "c8", n: 8, sheet: 1, type: "DIA", pre: "Ø", nom: "70.0", sym: "±", tp: "0.2", tm: "0.2", unit: "mm", conf: 0.98, st: "auto", box: [1052, 330, 106, 24], bal: [1182, 340], zone: "B5" },
      { id: "c9", n: 9, sheet: 1, type: "CHM", nom: "1.0", sym: "none", suf: " × 45°", unit: "mm", conf: 0.83, st: "auto", box: [1052, 408, 88, 24], bal: [1164, 418], zone: "B5" },
      { id: "c10", n: 10, sheet: 1, type: "RAD", pre: "R", nom: "5.0", sym: "none", unit: "mm", conf: 0.97, st: "auto", box: [1006, 526, 58, 24], bal: [1086, 534], zone: "C5" },
      { id: "c11", n: 11, sheet: 1, type: "SRF", pre: "Ra ", nom: "1.6", sym: "none", raw: "Ra 16", unit: "", conf: 0.74, st: "auto", box: [920, 372, 54, 26], bal: [898, 352], zone: "B5" },
      { id: "c12", n: 12, sheet: 1, type: "THD", pre: "2× M", nom: "8", sym: "none", suf: "×1.25 - 6H", unit: "mm", conf: 0.93, st: "auto", box: [556, 382, 156, 24], bal: [734, 390], zone: "B3" },
      { id: "c13", n: 13, sheet: 1, type: "GDT", disp: "⌖ Ø0.2 Ⓜ A B", raw: "⌖ Ø0.2 A B", sym: "fcf", unit: "", conf: 0.72, st: "auto", box: [540, 536, 152, 26], bal: [716, 568], zone: "C3" },
      { id: "c14", n: 14, sheet: 2, type: "LIN", nom: "2.5", sym: "+/-", tp: "0.1", tm: "0", unit: "mm", conf: 0.96, st: "auto", box: [650, 349, 100, 22], bal: [630, 326], zone: "B3" },
      { id: "c15", n: 15, sheet: 2, type: "LIN", nom: "1.15", sym: "±", tp: "0.05", tm: "0.05", unit: "mm", conf: 0.82, st: "auto", box: [820, 388, 100, 22], bal: [942, 396], zone: "B4" },
      { id: "c16", n: 16, sheet: 2, type: "RAD", pre: "R", nom: "0.3", sym: "none", suf: " MAX", unit: "mm", conf: 0.95, st: "auto", box: [556, 439, 86, 22], bal: [536, 418], zone: "C3" },
    ],
    rgx: [],
    selId: null,
    hovId: null,
    multi: [],
    editId: null,
    eNom: "",
    eTp: "",
    eTm: "",
    filter: "all",
    sortConf: false,
    compact: null,
    view: "balloons",
    sheet: 1,
    tool: "select",
    zoom: null,
    saved: "14:31:07",
    toast: null,
    palOpen: false,
    pq: "",
    pIdx: 0,
    upOpen: false,
    upFiles: [],
    upStage: -1,
    upPhase: "empty",
    upAnalysis: null,
    upMethod: "vector",
    upErr: null,
    paywallMsg: null,
    confirmOcr: false,
    confirmOpen: false,
    howReadInfoOpen: false,
    docQuery: "",
    docFStatus: "",
    docFVendor: "",
    docFReviewer: "",
    docMenuOpenId: null,
    docMenuAt: null,
    docDeleteId: null,
    docDeleteLabel: "",
    reviewSel: 0,
    cleared: 0,
    measure: null,
    lasso: null,
    lassoChoice: null,
    addBox: null,
    tpl: "pdf",
    expBalloons: true,
    hist: [],
    jobs: [],
    numScheme: "raster",
    shapeOv: null,
    balSize: "M",
    themeOv: null,
    winW: 1440,
    panelOpen: false,
    panelTab: "chars",
    partNotFound: null,
    regionScope: "balloon",
    extractCats: [],
    tables: [],
    views: [],
    reorderMode: false,
    viewSel: [],
    viewHov: null,
    reorderTool: null,
    preReorderTool: null,
    reorderDrag: null,
    reorderDragViewId: null,
    rechecking: false,
    searchOpen: false,
    searchQ: "",
    searchScope: "dims",
    searchOnly: false,
    ocrLines: null,
    ocrWarming: false,
    imgLoadedUrl: null,
    docsData: null,
    teamData: null,
    sessionUser: null,
    isAccount: false,
    onboarded: true,
    hasUploads: false,
    activeDoc: null,
    docLoading: false,
  };

  // Real per-CURRENT-SHEET dims — different sheets of the same document can
  // be different physical page sizes. Falls back to the document-level
  // mirror (sheet 1 / a legacy or sample doc with no per-page rows).
  docW() {
    const ad = this.state.activeDoc;
    return ad?.pages.find((p) => p.page === this.state.sheet)?.imageW || ad?.imageW || 1400;
  }
  docH() {
    const ad = this.state.activeDoc;
    return ad?.pages.find((p) => p.page === this.state.sheet)?.imageH || ad?.imageH || 950;
  }
  // Real per-page mm-per-pixel, when known — derived from the PDF's own
  // physical page width in points (a real, deterministic calibration, not a
  // guess) for the CURRENT sheet. `null` for a raster/scanned upload with no
  // known real-world page size — the measure tool then shows raw px instead
  // of a fabricated mm value (this replaced a hardcoded 0.5/0.1 ternary keyed
  // off sheet number that was never a real calibration for any document).
  mmPerPx(): number | null {
    const page = this.state.activeDoc?.pages.find((p) => p.page === this.state.sheet);
    if (!page?.widthPt) return null;
    return (page.widthPt * 0.352778) / this.docW();
  }
  // Opening a document is just a navigation — the URL change is what drives
  // hydrateDoc (via componentDidMount/componentDidUpdate watching props.docId).
  openDocument(id: string) {
    this.props.navigate("/app/doc/" + id);
  }
  // The actual "open a document" work, run from the docId route param rather
  // than a click handler — so a refresh, a deep link, and browser back/forward
  // all hydrate the workspace exactly like an in-app click does.
  hydrateDoc(id: string) {
    // Returning to the document that's ALREADY open (e.g. Back to Documents,
    // then Forward to the same doc) must not refetch or reset zoom/selection/
    // mid-edit state — only a genuine document SWITCH does that. Checked
    // before the interval-clear below too, so a same-doc return doesn't kill
    // an in-flight poll that belongs to the very document still open.
    if (this.state.activeDoc?.id === id) return;
    // A cold OCR job or a goToPart retry can still be in flight for whatever
    // document was open before. Without clearing them here, the poll's
    // completion callback later writes ITS document's ocrLines into the
    // state of whatever document the user has since switched to.
    clearInterval(this.ocrT);
    clearInterval(this.goToPartT);
    // Fetching is async — activeDoc stays whatever it was (null on a fresh
    // mount/deep-link) until this resolves. Without this flag, Workspace's
    // hasDoc check reads false for the whole fetch and flashes the "No
    // drawing open" empty state before the real drawing appears.
    this.setState({ docLoading: true });
    this.apiGet(`/api/documents/${id}`)
      .then((d) => {
        if (!d || !d.id) {
          this.setState({ docLoading: false });
          this.toast("COULD NOT OPEN DOCUMENT");
          this.props.navigate("/app/documents");
          return;
        }
        this.liveDocId = d.id;
        this.setState(
          {
            docLoading: false,
            activeDoc: { id: d.id, drgNo: d.drgNo, title: d.title, revision: d.revision, sheets: d.sheets, isSample: !!d.isSample, hasImage: !!d.hasImage, imageW: d.imageW || 1400, imageH: d.imageH || 950, pages: Array.isArray(d.pages) ? d.pages : [] },
            chars: d.chars || [],
            tables: d.tables || [],
            views: d.views || [],
            reorderMode: false,
            viewSel: [],
            viewHov: null,
            reorderTool: null,
            preReorderTool: null,
            reorderDrag: null,
            reorderDragViewId: null,
            panelTab: "chars",
            partNotFound: null,
            regionScope: "balloon",
            sheet: 1,
            selId: null,
            multi: [],
            editId: null,
            zoom: null,
            panelOpen: false,
            expBalloons: true,
            // Search state belongs to the drawing, not the session.
            searchOpen: false,
            searchQ: "",
            searchScope: "dims",
            searchOnly: false,
            ocrLines: null,
            ocrWarming: false,
          },
          () => {
            setTimeout(() => this.zoomFit(), 60);
            // Warm the OCR cache now, while the drawing is loading and the user
            // already expects to wait — so the first search is instant instead
            // of stalling on a cold read.
            if (d.hasImage) this.loadOcrLines();
          },
        );
        this.track("open", d.drgNo);
      })
      .catch(() => {
        this.setState({ docLoading: false });
        this.toast("COULD NOT OPEN DOCUMENT");
        this.props.navigate("/app/documents");
      });
  }
  // The single seam every plain screen-change goes through (rail clicks, the
  // command palette, ⌘E, etc). Workspace is excluded on purpose — it always
  // navigates via openDocument(id), never a bare screen name.
  goScreen(screen: string) {
    const path = SCREEN_PATHS[screen];
    if (path) this.props.navigate(path);
  }

  ocrT?: any;
  goToPartT?: any;
  resizeH?: () => void;
  upJob?: string;
  upDoc?: string;
  liveDocId?: string;

  // ---- data layer (real DB via /api) ----------------------------------
  async loadData() {
    try {
      const d = await this.apiGet("/api/bootstrap");
      const st: Partial<S> = {};
      // Assign arrays unconditionally (even when empty) so a hidden demo's data never
      // lingers — e.g. an upload that is still processing returns chars:[] and must
      // clear the demo's 16 chars, not keep them.
      if (Array.isArray(d.chars)) st.chars = d.chars;
      if (Array.isArray(d.rgx)) st.rgx = d.rgx;
      if (Array.isArray(d.jobs)) st.jobs = d.jobs;
      if (Array.isArray(d.hist)) st.hist = d.hist;
      if (Array.isArray(d.docs)) st.docsData = d.docs;
      if (typeof d.hasUploads === "boolean") st.hasUploads = d.hasUploads;
      // Primary doc = newest upload if any, else the demo. Drives pre-open actions
      // (verify-all / add-char / export) that fall back to liveDocId.
      this.liveDocId = d.primaryDocId ?? undefined;
      if (Array.isArray(d.team)) st.teamData = d.team;
      if (typeof d.isAccount === "boolean") st.isAccount = d.isAccount;
      const s = d.settings || {};
      if (s.numberingScheme) st.numScheme = s.numberingScheme;
      if (s.balloonShape) st.shapeOv = s.balloonShape;
      if (s.balloonSize) st.balSize = s.balloonSize;
      if (s.theme) st.themeOv = s.theme;
      if (st.chars) this.charSeq = Math.max(17, ...(st.chars as Char[]).map((c) => Number(String(c.id).replace(/\D/g, "")) || 0)) + 1;
      this.setState(st as S);
    } catch {
      /* offline: keep seeded state */
    }
  }
  apiSend(path: string, method: string, body: any) {
    fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  }
  // Companion GET: resolves parsed JSON, throws on non-OK so callers catch uniformly.
  async apiGet(path: string): Promise<any> {
    const r = await fetch(path);
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  componentDidMount() {
    this.keyH = (e) => this.onKey(e);
    window.addEventListener("keydown", this.keyH);
    this.resizeH = () => this.setState({ winW: window.innerWidth });
    window.addEventListener("resize", this.resizeH);
    this.setState({ winW: window.innerWidth });
    this.loadData();
    // Deep link / refresh straight onto /app/doc/[id]: hydrate from the URL,
    // the same path a Back/Forward navigation uses via componentDidUpdate.
    if (this.props.docId) this.hydrateDoc(this.props.docId);
    this.apiGet("/api/auth/me")
      .then((u) => {
        if (u && u.name) this.setState({ sessionUser: u });
      })
      .catch(() => {});
    this.track("app_open");
    try {
      if (!localStorage.getItem("vernier_onboarded")) this.setState({ onboarded: false });
    } catch {
      /* storage unavailable */
    }
    this.syncTheme();
    this.syncWheelListener();
    setTimeout(() => {
      if (this.state.zoom == null) this.zoomFit();
    }, 80);
    // In-progress jobs come straight from bootstrap (real running jobs); the dashboard
    // shows that snapshot. No client-side fake progress animation.
  }

  componentDidUpdate(prevProps: VernierProps) {
    this.syncTheme();
    this.syncWheelListener();
    // In-app navigation to a different doc AND browser back/forward both land
    // here (the URL, hence props.docId, is the only thing that changed).
    if (this.props.docId && this.props.docId !== prevProps.docId) this.hydrateDoc(this.props.docId);
  }
  // React's synthetic onWheel is attached passively at the document root
  // (since React 17), so e.preventDefault() inside a JSX onWheel handler is
  // silently ignored — ctrl+scroll would zoom the whole browser page
  // alongside the canvas instead of only the canvas. A native, non-passive
  // listener is the only way to actually suppress that. The canvas wrap div
  // only exists once a document is open, so re-check on every update rather
  // than once in componentDidMount (which runs before any drawing is open).
  wheelEl: HTMLDivElement | null = null;
  wheelHandler = (e: WheelEvent) => this.onCanvasWheel(e as unknown as React.WheelEvent);
  syncWheelListener() {
    const el = this.wrapRef.current;
    if (el === this.wheelEl) return;
    if (this.wheelEl) this.wheelEl.removeEventListener("wheel", this.wheelHandler);
    this.wheelEl = el;
    if (el) el.addEventListener("wheel", this.wheelHandler, { passive: false });
  }

  syncTheme() {
    try {
      document.documentElement.setAttribute("data-theme", this.themeV());
    } catch {
      /* noop */
    }
  }

  componentWillUnmount() {
    if (this.keyH) window.removeEventListener("keydown", this.keyH);
    if (this.resizeH) window.removeEventListener("resize", this.resizeH);
    if (this.wheelEl) this.wheelEl.removeEventListener("wheel", this.wheelHandler);
    clearTimeout(this.toastT);
    clearInterval(this.upT);
    clearInterval(this.ocrT);
    clearInterval(this.goToPartT);
  }

  // ---- helpers ---------------------------------------------------------
  nowStamp() {
    return new Date().toTimeString().slice(0, 8);
  }
  disp(c: Char) {
    if (c.disp != null) return c.disp;
    let s = (c.pre || "") + c.nom;
    if (c.sym === "±") s += " ±" + c.tp;
    else if (c.sym === "+/-") s += " +" + c.tp + "/-" + (c.tm || "0");
    return s + (c.suf || "");
  }
  confCol(c: Char) {
    if (c.st === "edited") return "#2456A6";
    if (c.st === "verified") return "#1E8A5A";
    return c.conf >= 0.95 ? "#1E8A5A" : c.conf >= 0.8 ? "#B8860B" : "#C43C2E";
  }
  needs(c: Char) {
    return c.st === "auto" && c.conf < 0.95;
  }
  toast(msg: string) {
    clearTimeout(this.toastT);
    this.setState({ toast: msg });
    this.toastT = setTimeout(() => this.setState({ toast: null }), 3400);
  }
  pushUndo() {
    const s = this.state;
    // Snapshots client state only — a Draw/Resize/Split/Delete's server-side
    // POST/PATCH/DELETE to /api/views does NOT get undone by this, same
    // pre-existing gap as chars never round-tripping an undo to the server,
    // now covering `views` too (disclosed in TODOS.md).
    this.undoStack.push(JSON.stringify({ chars: s.chars, rgx: s.rgx, cleared: s.cleared, views: s.views }));
    if (this.undoStack.length > 60) this.undoStack.shift();
  }
  doUndo() {
    const j = this.undoStack.pop();
    if (!j) {
      this.toast("NOTHING TO UNDO");
      return;
    }
    const o = JSON.parse(j);
    const prevChars = this.state.chars;
    const prevViews = this.state.views;
    const restoredChars: Char[] = o.chars;
    const restoredViews: S["views"] = o.views ?? this.state.views;
    this.setState({ chars: restoredChars, rgx: o.rgx, cleared: o.cleared, views: restoredViews, saved: this.nowStamp() });
    this.toast("UNDONE");
    this.reconcileUndo(prevChars, restoredChars, prevViews, restoredViews);
  }
  // Round-trips the ADD/DELETE diff between what the canvas just repainted
  // and what the server still has — this is the actual fix for TODOS.md's
  // "undo does not round-trip": doUndo() used to only setState locally, so
  // undoing a delete repainted the balloon on screen with no server call,
  // and a reload showed it gone again (the toast/SAVED stamp lied). Diffs
  // by id against the PREVIOUS (pre-undo) state, so this correctly handles
  // every direction: a char present after undo but missing before it was
  // deleted since the snapshot -> recreate; present before but missing
  // after was added since the snapshot -> delete; present in both with
  // different edit fields -> best-effort restore via the existing edit
  // action. Fire-and-forget like every other apiSend call in this file —
  // undo's local repaint is already optimistic, this just brings the
  // server in line with it.
  reconcileUndo(prevChars: Char[], restoredChars: Char[], prevViews: S["views"], restoredViews: S["views"]) {
    const prevCharIds = new Set(prevChars.map((c) => c.id));
    const restoredCharIds = new Set(restoredChars.map((c) => c.id));
    const prevCharById = new Map(prevChars.map((c) => [c.id, c]));
    for (const c of restoredChars) {
      if (!prevCharIds.has(c.id)) {
        this.apiSend("/api/characteristics", "POST", { ...c, documentId: this.liveDocId });
      } else {
        const before = prevCharById.get(c.id)!;
        if (before.nom !== c.nom || before.tp !== c.tp || before.tm !== c.tm || before.disp !== c.disp) {
          this.apiSend(`/api/characteristics/${c.id}`, "PATCH", { action: "edit", nom: c.nom, tp: c.tp, tm: c.tm, disp: c.disp });
        }
      }
    }
    for (const c of prevChars) {
      if (!restoredCharIds.has(c.id)) this.apiSend(`/api/characteristics/${c.id}`, "DELETE", {});
    }

    const prevViewIds = new Set(prevViews.map((v) => v.id));
    const restoredViewIds = new Set(restoredViews.map((v) => v.id));
    for (const v of restoredViews) {
      if (!prevViewIds.has(v.id)) this.apiSend("/api/views", "POST", { documentId: this.liveDocId, sheet: v.sheet, id: v.id, bbox: v.bbox, order: v.order });
    }
    for (const v of prevViews) {
      if (!restoredViewIds.has(v.id)) this.apiSend(`/api/views/${v.id}`, "DELETE", {});
    }
  }
  mut(fn: (chars: Char[]) => void, extra?: Partial<S>) {
    this.pushUndo();
    const chars = this.state.chars.map((c) => ({ ...c }));
    fn(chars);
    this.setState(Object.assign({ chars, saved: this.nowStamp() }, extra || {}) as S);
  }
  // Does a ballooned characteristic match the current query? Same folding as
  // the OCR-line search, so "show me only the M8s" agrees with what the search
  // found.
  charMatches(c: Char): boolean {
    const re = toSafeRegExp(this.state.searchQ);
    if (!re) return true;
    return re.test(fold([c.raw, c.disp, this.disp(c)].filter(Boolean).join(" ")));
  }
  // "MATCHES ONLY" is a view filter, never a delete: iterating queries must not
  // destroy the balloons an earlier query produced.
  searchFilterOn(): boolean {
    return this.state.searchOpen && this.state.searchOnly && !!this.state.searchQ.trim();
  }
  // Empty extractCats = no filter (every category shows) — see the state
  // field's own comment for why "nothing selected" isn't a real filter state.
  categoryVisible(c: Char): boolean {
    const cats = this.state.extractCats;
    return !cats.length || cats.includes(categoryOf(c.type));
  }
  toggleExtractCat(cat: string) {
    this.setState((prev) => {
      // Empty means "no filter, everything visible" (see the state field's
      // comment) — expand to the explicit full list before toggling, or
      // unchecking one category from an empty [] would incorrectly ADD it
      // as the only entry (an allow-list-of-one), hiding everything else
      // instead of hiding just the one the user unchecked.
      const current = prev.extractCats.length ? prev.extractCats : [...CATEGORIES];
      const next = current.includes(cat) ? current.filter((x) => x !== cat) : [...current, cat];
      // Collapse back to [] once every category is checked again, so the
      // "no filter" state is a single canonical value, not one of many
      // full-list representations.
      return { extractCats: next.length === CATEGORIES.length ? [] : next };
    });
  }
  visible() {
    const s = this.state;
    const list = s.chars
      .filter((c) => c.sheet === s.sheet)
      .filter((c) => this.categoryVisible(c))
      .filter((c) =>
        s.filter === "all"
          ? true
          : s.filter === "needs"
            ? this.needs(c)
            : s.filter === "edited"
              ? c.st === "edited"
              : c.st === "verified",
      );
    const scoped = this.searchFilterOn() ? list.filter((c) => this.charMatches(c)) : list;
    return [...scoped].sort(s.sortConf ? (a, b) => a.conf - b.conf : (a, b) => a.n - b.n);
  }
  compactV() {
    const s = this.state;
    return s.compact != null ? s.compact : false;
  }
  rowH() {
    return this.compactV() ? 30 : 38;
  }
  zoomV() {
    return this.state.zoom == null ? 0.62 : this.state.zoom;
  }
  shapeV() {
    return this.state.shapeOv || "circle";
  }
  themeV() {
    return this.state.themeOv || "light";
  }
  uiCol(c: Char) {
    const m: Record<string, string> = {
      "#2456A6": "var(--blue)",
      "#1E8A5A": "var(--pass)",
      "#B8860B": "var(--warn)",
      "#C43C2E": "var(--fail)",
    };
    return m[this.confCol(c)] || "var(--ink)";
  }
  balR() {
    return this.state.balSize === "S" ? 13 : this.state.balSize === "L" ? 19 : 16;
  }
  zoomFit() {
    const el = this.wrapRef.current;
    if (!el) return;
    const z = Math.max(0.05, Math.min(2, (el.clientWidth - 80) / this.docW()));
    this.setState({ zoom: Math.round(z * 100) / 100 });
  }
  // Ctrl+scroll zoom on the canvas, anchored to the cursor. Continuous rather
  // than the toolbar +/- buttons' fixed step table: a trackpad fires many
  // small wheel deltas per gesture, and snapping each one to a step feels
  // jumpy. deltaY sign/magnitude both come through Math.exp so it scales
  // smoothly whether the input is trackpad pixels or mouse-wheel notches.
  onCanvasWheel(e: React.WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const el = this.wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const z0 = this.zoomV();
    // The content-space point under the cursor, so it stays under the cursor
    // after the zoom changes instead of the view re-centering on top-left.
    const cx = (el.scrollLeft + px) / z0;
    const cy = (el.scrollTop + py) / z0;
    const z1 = Math.round(Math.max(0.05, Math.min(2, z0 * Math.exp(-e.deltaY * 0.0018))) * 100) / 100;
    if (z1 === z0) return;
    this.setState({ zoom: z1 }, () => {
      const el2 = this.wrapRef.current;
      if (!el2) return;
      el2.scrollLeft = cx * z1 - px;
      el2.scrollTop = cy * z1 - py;
    });
  }
  zoomStep(d: number) {
    const steps = [0.4, 0.5, 0.62, 0.75, 0.9, 1, 1.15, 1.35, 1.6, 2];
    const z = this.zoomV();
    let i = 0;
    for (let k = 0; k < steps.length; k++) {
      if (Math.abs(steps[k] - z) < Math.abs(steps[i] - z)) i = k;
    }
    this.setState({ zoom: steps[Math.max(0, Math.min(steps.length - 1, i + d))] });
  }

  selectChar(id: string) {
    const c = this.state.chars.find((x) => x.id === id);
    if (!c) return;
    this.setState({ selId: id, multi: [], sheet: c.sheet }, () => {
      this.scrollCanvasTo(c);
      this.scrollTableTo(id);
    });
  }
  scrollCanvasTo(c: Char) {
    this.scrollCanvasToPoint(c.box[0] + c.box[2] / 2, c.box[1] + c.box[3] / 2);
  }
  // The raw-point primitive: used by scrollCanvasTo (a persisted
  // Characteristic) and by part-mark search (a raw OcrLine hit that has no
  // Characteristic behind it yet — browsing to a part must not require
  // committing a balloon just to look).
  scrollCanvasToPoint(docX: number, docY: number) {
    const el = this.wrapRef.current;
    if (!el) return;
    const z = this.zoomV();
    const cx = docX * z + 40,
      cy = docY * z + 40;
    el.scrollTo({ left: Math.max(0, cx - el.clientWidth / 2), top: Math.max(0, cy - el.clientHeight / 2), behavior: "smooth" });
  }
  scrollTableTo(id: string) {
    const el = this.listRef.current;
    if (!el) return;
    const list = this.visible();
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return;
    const rh = this.rowH() + 1;
    const y = i * rh;
    if (y < el.scrollTop || y + rh > el.scrollTop + el.clientHeight)
      el.scrollTo({ top: Math.max(0, y - el.clientHeight / 2), behavior: "smooth" });
  }

  startEdit(id: string) {
    const c = this.state.chars.find((x) => x.id === id);
    if (!c) return;
    this.setState(
      { editId: id, selId: id, eNom: c.disp != null ? c.disp : c.nom || "", eTp: c.tp || "", eTm: c.tm || "" },
      () => {
        const el = this.eRef.current;
        if (el) {
          el.focus();
          el.select();
        }
      },
    );
  }
  commitEdit() {
    const s = this.state;
    if (!s.editId) return;
    const id = s.editId;
    const cur = s.chars.find((x) => x.id === id);
    this.mut(
      (chars) => {
        const c = chars.find((x) => x.id === s.editId);
        if (!c) return;
        if (c.disp != null) {
          c.disp = s.eNom || c.disp;
        } else {
          c.nom = s.eNom || c.nom;
          c.tp = s.eTp;
          c.tm = s.eTm;
        }
        c.st = "edited";
      },
      { editId: null },
    );
    if (cur) {
      const body = cur.disp != null ? { action: "edit", disp: s.eNom || cur.disp } : { action: "edit", nom: s.eNom || cur.nom, tp: s.eTp, tm: s.eTm };
      this.apiSend(`/api/characteristics/${id}`, "PATCH", body);
    }
  }
  verify(id: string) {
    this.mut((chars) => {
      const c = chars.find((x) => x.id === id);
      if (c) c.st = c.st === "verified" ? "auto" : "verified";
    });
    this.apiSend(`/api/characteristics/${id}`, "PATCH", { action: "verify" });
    this.track("verify");
  }
  verifyMany(ids: string[]) {
    this.mut(
      (chars) => {
        chars.forEach((c) => {
          if (ids.indexOf(c.id) >= 0) c.st = "verified";
        });
      },
      { multi: [] },
    );
    this.toast(ids.length + " VERIFIED");
  }
  persistVerifyAll() {
    if (this.liveDocId) this.apiSend(`/api/documents/${this.liveDocId}/verify-all`, "POST", {});
  }
  verifyAll() {
    const n = this.state.chars.filter((c) => this.needs(c)).length;
    if (n > 0) {
      this.setState({ confirmOpen: true });
      return;
    }
    this.mut((chars) => chars.forEach((c) => (c.st = "verified")));
    this.persistVerifyAll();
    this.toast("ALL 16 CHARACTERISTICS VERIFIED");
  }
  overrideVerify() {
    this.mut((chars) => chars.forEach((c) => (c.st = "verified")), { confirmOpen: false });
    this.persistVerifyAll();
    this.toast("VERIFIED WITH OVERRIDE — LOGGED");
  }
  renumber() {
    const viewOrders = this.state.views.map((v) => ({ id: v.id, order: v.order }));
    const items = computeNumbering(this.state.chars.map((c) => ({ id: c.id, sheet: c.sheet, x: c.box[0], y: c.box[1], viewId: c.viewId })), viewOrders);
    const numOf = new Map(items.map((it) => [it.id, it]));
    this.mut((chars) => {
      chars.forEach((c) => {
        const it = numOf.get(c.id);
        if (it) {
          c.n = it.n;
          c.viewLocalN = it.viewLocalN;
        }
      });
    });
    this.apiSend("/api/characteristics", "PATCH", { items: items.map((it) => ({ id: it.id, n: it.n, viewLocalN: it.viewLocalN })) });
    this.toast("RENUMBERED IN READING ORDER");
  }
  addChar(box: number[], bal: number[]) {
    this.pushUndo();
    const id = "c" + this.charSeq++ + "-" + Date.now().toString(36);
    const chars = this.state.chars.map((c) => ({ ...c }));
    const ns = chars.map((c) => c.n);
    const n = (ns.length ? Math.max.apply(null, ns) : 0) + 1;
    const nc: Char = {
      id,
      n,
      sheet: this.state.sheet,
      type: "LIN",
      disp: "—",
      sym: "fcf",
      unit: "mm",
      conf: 1,
      st: "edited",
      box,
      bal,
      zone: "—",
      manual: true,
    };
    chars.push(nc);
    this.setState({ chars, tool: "select", saved: this.nowStamp() }, () => this.startEdit(id));
    this.apiSend("/api/characteristics", "POST", { ...nc, documentId: this.liveDocId });
    this.toast("BALLOON " + n + " ADDED — TYPE ITS VALUE");
  }
  addAt(x: number, y: number) {
    // A plain click drops a default-sized box just right of the point.
    this.addChar([Math.round(x) + 26, Math.round(y) - 13, 110, 26], [Math.round(x), Math.round(y)]);
  }
  addRegion(a: { x1: number; y1: number; x2: number; y2: number }) {
    // A click-drag selects the callout region; the box is the drawn rect and
    // the balloon sits just left of it.
    const x = Math.round(Math.min(a.x1, a.x2)),
      y = Math.round(Math.min(a.y1, a.y2)),
      w = Math.round(Math.max(24, Math.abs(a.x2 - a.x1))),
      h = Math.round(Math.max(18, Math.abs(a.y2 - a.y1)));
    this.addChar([x, y, w, h], [Math.max(6, x - 24), Math.max(14, Math.round(y + h / 2))]);
  }
  removeChar(id: string) {
    const target = this.state.chars.find((c) => c.id === id);
    if (!target) return;
    this.pushUndo();
    // Keep numbers contiguous: renumber the survivors in reading order.
    const remaining = this.state.chars.filter((c) => c.id !== id).map((c) => ({ ...c }));
    const viewOrders = this.state.views.map((v) => ({ id: v.id, order: v.order }));
    const items = computeNumbering(remaining.map((c) => ({ id: c.id, sheet: c.sheet, x: c.box[0], y: c.box[1], viewId: c.viewId })), viewOrders);
    const numOf = new Map(items.map((it) => [it.id, it]));
    remaining.forEach((c) => {
      const it = numOf.get(c.id);
      if (it) {
        c.n = it.n;
        c.viewLocalN = it.viewLocalN;
      }
    });
    this.setState((prev) => ({
      chars: remaining,
      selId: prev.selId === id ? null : prev.selId,
      editId: prev.editId === id ? null : prev.editId,
      multi: prev.multi.filter((m) => m !== id),
      saved: this.nowStamp(),
    }));
    this.apiSend(`/api/characteristics/${id}`, "DELETE", {});
    if (items.length) this.apiSend("/api/characteristics", "PATCH", { items: items.map((it) => ({ id: it.id, n: it.n, viewLocalN: it.viewLocalN })) });
    this.toast("BALLOON " + target.n + " REMOVED");
  }
  // `bbox` (mode "missed" only) is the lasso "Research & Balloon" action —
  // scopes recognition to a user-drawn rectangle instead of the whole sheet.
  // Same fetch/toast/error path as a whole-sheet recheck, just with a bbox in
  // the body and area-scoped wording — kept as one method rather than a
  // second near-duplicate fetch method.
  recheck(mode: "missed" | "full", bbox?: { x0: number; y0: number; x1: number; y1: number }, scope?: "dims" | "all") {
    if (this.state.rechecking) return;
    const id = this.state.activeDoc?.id || this.liveDocId;
    if (!id) {
      this.toast("RECHECK RUNS ON UPLOADED DRAWINGS");
      return;
    }
    this.setState({ rechecking: true });
    this.toast(mode === "full" ? "RE-RECOGNIZING THE SHEET…" : bbox ? "RESEARCHING THIS AREA…" : "RE-CHECKING FOR MISSED CALLOUTS…");
    fetch(`/api/documents/${id}/recheck`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, sheet: this.state.sheet, ...(bbox ? { bbox } : {}), ...(scope ? { scope } : {}) }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((data) => {
        this.pushUndo();
        const chars = Array.isArray(data.chars) ? data.chars : this.state.chars;
        this.setState({ chars, rechecking: false, saved: this.nowStamp() });
        const added = data.added || 0;
        this.toast(
          mode === "full"
            ? "RE-RECOGNIZED — " + chars.length + " CALLOUT" + (chars.length === 1 ? "" : "S")
            : added
              ? added + (bbox ? " BALLOON" : " MISSED CALLOUT") + (added === 1 ? "" : "S") + " ADDED"
              : bbox
                ? "NOTHING NEW FOUND IN THAT AREA"
                : "NO NEW CALLOUTS FOUND",
        );
      })
      .catch(() => {
        this.setState({ rechecking: false });
        this.toast("RECHECK FAILED — TRY AGAIN");
      });
  }
  // The 3 lasso-choice outcomes — see lassoChoice's comment on the state type.
  commitLassoSelect() {
    const c = this.state.lassoChoice;
    if (!c) return;
    this.setState({ lasso: null, lassoChoice: null, multi: c.ids, selId: c.ids[0] || null, tool: "select" });
    if (c.ids.length) this.toast(c.ids.length + " SELECTED — V VERIFIES ALL");
  }
  // TEXT selected in the EXTRACT filter (or nothing filtered at all, same
  // "show everything" semantics categoryVisible() uses) -> every recheck
  // trigger (Recheck/missed, Re-recognize/full, lasso Research & Balloon)
  // also picks up plain non-grammar text, not just grammar-matched
  // dimensions. See recheck/route.ts's scope comment for the server side —
  // was lasso-only until 2026-08-20 (real user report: the plain toolbar
  // buttons still weren't finding TEXT-selected content either).
  wantTextScope(): "all" | "dims" {
    return !this.state.extractCats.length || this.state.extractCats.includes("TEXT") ? "all" : "dims";
  }
  commitLassoResearch() {
    const rect = this.state.lasso;
    if (!rect) return;
    this.setState({ lasso: null, lassoChoice: null });
    this.recheck("missed", { x0: rect.x1, y0: rect.y1, x1: rect.x2, y1: rect.y2 }, this.wantTextScope());
  }
  dismissLassoChoice() {
    this.setState({ lasso: null, lassoChoice: null });
  }
  // The "title" scope needs the drawing's OCR lines to find the title-block
  // region client-side (regions.ts is deliberately IO-free and runs the
  // exact same detection as the server). Trigger a load the first time the
  // user asks for it, same as search does.
  setRegionScope(scope: "balloon" | "table" | "title") {
    this.setState({ regionScope: scope, panelTab: scope === "table" ? "materials" : "chars" });
    if (scope === "title" && !this.state.ocrLines && !this.state.ocrWarming) this.loadOcrLines();
  }
  // bbox + the OCR lines inside it (+ label:value fields parsed from those
  // same lines, via titleblock.ts — kept out of this line-by-line detector,
  // see that file's header comment), or null/[]/{} before OCR has loaded /
  // if no confident title cluster exists on this sheet.
  titleRegionInfo(): { bbox: { x0: number; y0: number; x1: number; y1: number } | null; lines: string[]; fields: TitleFields } {
    const s = this.state;
    if (!s.ocrLines) return { bbox: null, lines: [], fields: {} };
    const bbox = detectRegions(s.ocrLines, this.docW(), this.docH()).title;
    if (!bbox) return { bbox: null, lines: [], fields: {} };
    const lines = s.ocrLines.filter((l) => inBbox(l.cx, l.cy, bbox)).map((l) => l.text);
    return { bbox, lines, fields: parseTitleFields(lines) };
  }
  // Write parsed title-block fields onto the Document record — an explicit,
  // user-triggered action (never automatic): the filename-derived title/drgNo
  // set at upload may already be intentional, and silently overwriting them
  // on every OCR pass would be destructive. Same "manual always wins" posture
  // recheck()'s own survivor-dedup already has.
  applyTitleFields(fields: TitleFields) {
    const id = this.state.activeDoc?.id || this.liveDocId;
    if (!id) return;
    const body: { drgNo?: string; title?: string; revision?: string } = {};
    if (fields.drawingNo) body.drgNo = fields.drawingNo;
    if (fields.title) body.title = fields.title;
    if (fields.rev) body.revision = fields.rev;
    if (!Object.keys(body).length) return;
    // Optimistic — apiSend is fire-and-forget everywhere in this file (it
    // swallows its own errors), so the local update happens immediately
    // rather than waiting on a response that was never going to be checked.
    this.setState((prev) => ({ activeDoc: prev.activeDoc ? { ...prev.activeDoc, ...body } : prev.activeDoc }));
    this.apiSend(`/api/documents/${id}`, "PATCH", body);
    this.toast("APPLIED TO DOCUMENT");
  }
  // The effective view list for the reorder UI, scoped to the CURRENT SHEET
  // only — server-persisted views if any exist for this sheet, else views
  // computed live from cached OCR lines (a document whose extraction
  // predates this feature has none persisted yet — this lets the reorder UI
  // still work off already-loaded OCR, same as titleRegionInfo). `s.ocrLines`
  // is itself always just the current sheet's lines (reloaded on sheet
  // switch — see setSheet), so the live-detected fallback never needs its
  // own sheet filter.
  liveViews(): S["views"] {
    const s = this.state;
    const thisSheet = s.views.filter((v) => v.sheet === s.sheet);
    if (thisSheet.length) return thisSheet;
    if (!s.ocrLines) return [];
    return detectViews(s.ocrLines, this.docW(), this.docH()).map((v, i) => ({ ...v, sheet: s.sheet, order: i }));
  }
  // Reorder mode owns the canvas exclusively while active (see
  // resolveCanvasAction/onSvgDown) — snapshot the main tool on entry and
  // restore it on exit, so the tool rail never lies about what a drag will
  // do once reorder ends. Defaults to Draw so a first-time user can start
  // drawing containers immediately.
  toggleReorderMode() {
    const entering = !this.state.reorderMode;
    if (entering) {
      this.setState({ reorderMode: true, viewSel: [], viewHov: null, preReorderTool: this.state.tool, reorderTool: "draw", reorderDrag: null, reorderDragViewId: null });
      if (!this.state.ocrLines && !this.state.ocrWarming) this.loadOcrLines();
    } else {
      this.setState({ reorderMode: false, viewSel: [], viewHov: null, tool: (this.state.preReorderTool as any) || "select", preReorderTool: null, reorderTool: null, reorderDrag: null, reorderDragViewId: null });
    }
  }
  setReorderTool(t: "draw" | "resize" | "split" | "delete") {
    this.setState({ reorderTool: t, reorderDrag: null, reorderDragViewId: null });
  }
  toggleViewSelect(id: string) {
    this.setState((prev) => ({ viewSel: prev.viewSel.includes(id) ? prev.viewSel.filter((v) => v !== id) : [...prev.viewSel, id] }));
  }
  // Persist the user's click order (selected views first, in click order;
  // any left unselected keep their existing/default order after), re-derive
  // every char's viewId from the freshly-persisted views (real ids, since a
  // legacy doc may be getting its views created here for the first time),
  // then renumber grouped by that order — same shared computeNumbering as
  // renumber()/removeChar().
  applyViewOrder() {
    const s = this.state;
    const id = s.activeDoc?.id || this.liveDocId;
    const all = this.liveViews(); // already scoped to the current sheet
    if (!id || all.length < 2) return;
    const rest = all.filter((v) => !s.viewSel.includes(v.id)).sort((a, b) => a.order - b.order);
    const ordered = [...s.viewSel.map((vid) => all.find((v) => v.id === vid)!), ...rest];
    const items = ordered.map((v, i) => ({ label: v.label, detectionMethod: v.detectionMethod, bbox: v.bbox, anchorX: v.anchorX, anchorY: v.anchorY, order: i }));
    const sheet = s.sheet;
    fetch("/api/views", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documentId: id, sheet, items }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((res) => {
        const persistedThisSheet: S["views"] = (res.views || []).map((v: any) => ({ ...v, sheet }));
        // Only THIS SHEET's chars get their viewId recomputed — a different
        // sheet's view membership must never change just because this
        // sheet's views were reordered (box coordinates are page-local
        // pixels: a char from another sheet matching one of these bboxes by
        // coincidence would be a cross-sheet mismatch, not a real one).
        const withView = this.state.chars.map((c) =>
          c.sheet === sheet ? { ...c, viewId: assignViewId(c.box[0] + c.box[2] / 2, c.box[1] + c.box[3] / 2, persistedThisSheet, this.docW(), this.docH()) } : c,
        );
        const nextViews = [...s.views.filter((v) => v.sheet !== sheet), ...persistedThisSheet];
        const viewOrders = nextViews.map((v) => ({ id: v.id, order: v.order }));
        // Numbering is still computed over the WHOLE document (every sheet) —
        // computeNumbering's own sort groups by `sheet` first, so reordering
        // this sheet's views only ever permutes numbers WITHIN this sheet's
        // own block, never another sheet's.
        const numbering = computeNumbering(withView.map((c) => ({ id: c.id, sheet: c.sheet, x: c.box[0], y: c.box[1], viewId: c.viewId })), viewOrders);
        const numOf = new Map(numbering.map((it) => [it.id, it]));
        const nextChars = withView.map((c) => {
          const it = numOf.get(c.id);
          return it ? { ...c, n: it.n, viewLocalN: it.viewLocalN } : c;
        });
        this.setState({ chars: nextChars, views: nextViews, reorderMode: false, viewSel: [], tool: (this.state.preReorderTool as any) || "select", preReorderTool: null, reorderTool: null });
        this.apiSend("/api/characteristics", "PATCH", { items: nextChars.map((c) => ({ id: c.id, n: c.n, viewId: c.viewId, viewLocalN: c.viewLocalN })) });
        this.toast("RENUMBERED BY VIEW");
      })
      .catch(() => this.toast("COULD NOT SAVE VIEW ORDER"));
  }
  // Pull the drawing's OCR lines so search can match locally: the count and the
  // canvas highlight update as you type, with no request per keystroke. On a
  // cache miss the server hands back a job instead of blocking, and we poll it
  // with the same progress machinery the upload flow uses.
  // Switching sheets is switching what `ocrLines` even means (a different
  // page's text) — clear it and reset the ephemeral per-sheet UI state
  // (search/reorder/scope) so nothing from the sheet just left over lingers
  // on the one just opened. `chars`/`views`/`tables` stay as-is (already
  // loaded for the whole document; sheet-filtering happens at render time in
  // visible()/buildOverlay()/liveViews()).
  setSheet(sheet: number) {
    if (sheet === this.state.sheet || sheet < 1) return;
    clearInterval(this.ocrT);
    clearInterval(this.goToPartT);
    this.setState({
      sheet,
      ocrLines: null,
      ocrWarming: false,
      selId: null,
      multi: [],
      editId: null,
      reorderMode: false,
      viewSel: [],
      viewHov: null,
      reorderTool: null,
      preReorderTool: null,
      reorderDrag: null,
      reorderDragViewId: null,
      partNotFound: null,
      regionScope: "balloon",
      searchOpen: false,
      searchQ: "",
      searchOnly: false,
    });
  }
  loadOcrLines() {
    const id = this.state.activeDoc?.id || this.liveDocId;
    const sheet = this.state.sheet;
    if (!id || this.state.ocrLines || this.state.ocrWarming) return;
    this.setState({ ocrWarming: true });
    fetch(`/api/documents/${id}/ocr?page=${sheet}`)
      .then((r) => (r.ok || r.status === 202 ? r.json() : Promise.reject(r)))
      .then((d) => {
        // The user may have switched documents OR sheets while this request
        // was in flight — clearing the poll interval on openDocument/setSheet
        // doesn't stop a fetch already dispatched. Without this check, a
        // stale response writes the WRONG document/sheet's OCR lines in.
        if ((this.state.activeDoc?.id || this.liveDocId) !== id || this.state.sheet !== sheet) return;
        if (d.ready && Array.isArray(d.lines)) {
          this.setState({ ocrLines: d.lines, ocrWarming: false });
        } else if (d.jobId) {
          this.pollOcrJob(d.jobId, id, sheet);
        } else {
          this.setState({ ocrWarming: false });
        }
      })
      .catch(() => {
        if ((this.state.activeDoc?.id || this.liveDocId) !== id || this.state.sheet !== sheet) return;
        this.setState({ ocrWarming: false });
        this.toast("COULD NOT READ THE SHEET");
      });
  }
  pollOcrJob(jobId: string, docId: string, sheet: number) {
    clearInterval(this.ocrT);
    const stale = () => (this.state.activeDoc?.id || this.liveDocId) !== docId || this.state.sheet !== sheet;
    this.ocrT = setInterval(() => {
      if (stale()) {
        clearInterval(this.ocrT);
        return;
      }
      fetch(`/api/jobs/${jobId}`)
        .then((r) => r.json())
        .then((j) => {
          if (stale()) return;
          if (j.status === "done") {
            clearInterval(this.ocrT);
            fetch(`/api/documents/${docId}/ocr?page=${sheet}`)
              .then((r) => r.json())
              .then((d) => {
                if (stale()) return;
                this.setState({ ocrLines: Array.isArray(d.lines) ? d.lines : [], ocrWarming: false });
              });
          } else if (j.status === "failed") {
            clearInterval(this.ocrT);
            this.setState({ ocrWarming: false });
            this.toast("COULD NOT READ THE SHEET");
          }
        })
        .catch(() => {
          if (stale()) return;
          clearInterval(this.ocrT);
          this.setState({ ocrWarming: false });
        });
    }, 700);
  }
  // Matches for the current query, computed client-side from the cached lines.
  searchHits(): { text: string; cx: number; cy: number; w: number; h: number; conf: number }[] {
    const s = this.state;
    if (!s.ocrLines || !s.searchQ.trim()) return [];
    const re = toSafeRegExp(s.searchQ);
    if (!re) return [];
    return s.ocrLines.filter((l) => {
      if (!re.test(fold(l.text))) return false;
      return s.searchScope === "all" || !!parseDrawingCallout(l.text);
    });
  }
  // Click a BOM Part Mark cell (MATERIALS tab) → find that part's callout in
  // the drawing body and centre the canvas on it. Deliberately does NOT
  // balloon anything: browsing to a part is not a side-effecting action —
  // that's what the Balloon button is for. Forces scope:"all" because part
  // marks are alphanumeric ("p373"), which the default "dims" scope rejects
  // on both client and server.
  goToPart(mark: string) {
    const s = this.state;
    const docId = s.activeDoc?.id || this.liveDocId;
    // A new attempt supersedes any stale "not found" banner from a previous click.
    this.setState({ partNotFound: null });
    // Tracked on `this`, not a bare local — a bare setInterval can neither be
    // cleared on unmount/document-switch nor deduped, so clicking a second
    // part while the first is still waiting would stack a second poller
    // forever, and a poller left running after switching documents would
    // eventually fire goToPart() against a document that's no longer open.
    clearInterval(this.goToPartT);
    if (!s.ocrLines) {
      this.setState({ searchOpen: true, searchQ: mark, searchScope: "all" });
      this.loadOcrLines();
      this.goToPartT = setInterval(() => {
        if ((this.state.activeDoc?.id || this.liveDocId) !== docId) {
          clearInterval(this.goToPartT);
          return;
        }
        if (!this.state.ocrLines) return;
        clearInterval(this.goToPartT);
        this.goToPart(mark);
      }, 300);
      return;
    }
    this.setState({ searchOpen: true, searchQ: mark, searchScope: "all" });
    const re = toSafeRegExp(mark);
    if (!re) return;
    // Same regions the server excludes from ballooning: a part mark's own
    // BOM cell must never be the thing we jump to — only its callout in the
    // drawing body counts as "found."
    const ad = s.activeDoc;
    const regions = detectRegions(s.ocrLines, (ad?.imageW || 1400), (ad?.imageH || 950));
    const hit = s.ocrLines.find((l) => re.test(fold(l.text)) && !inAnyRegion(l, regions));
    if (!hit) {
      this.setState({ partNotFound: mark });
      return;
    }
    this.scrollCanvasToPoint(hit.cx, hit.cy);
  }
  runSearch() {
    if (this.state.rechecking) return;
    const id = this.state.activeDoc?.id || this.liveDocId;
    const query = this.state.searchQ.trim();
    if (!id || !query) return;
    this.setState({ rechecking: true });
    this.toast("BALLOONING MATCHES…");
    fetch(`/api/documents/${id}/recheck`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "search", query, scope: this.state.searchScope, sheet: this.state.sheet }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((data) => {
        this.pushUndo();
        const chars = Array.isArray(data.chars) ? data.chars : this.state.chars;
        this.setState({ chars, rechecking: false, saved: this.nowStamp() });
        const { matched = 0, added = 0, skipped = 0 } = data;
        // "nothing matched" and "everything matched was already ballooned" are
        // different answers and must not collapse into one message.
        this.toast(
          !matched
            ? "NO MATCHES FOR " + query.toUpperCase()
            : added
              ? added + " BALLOON" + (added === 1 ? "" : "S") + " ADDED"
              : skipped + " MATCH" + (skipped === 1 ? "" : "ES") + " — ALREADY BALLOONED",
        );
        this.track("search_balloon", query);
      })
      .catch(() => {
        this.setState({ rechecking: false });
        this.toast("SEARCH FAILED — TRY AGAIN");
      });
  }
  nextNeeds() {
    const list = this.visible();
    const s = this.state;
    const start = list.findIndex((x) => x.id === s.selId);
    for (let k = 1; k <= list.length; k++) {
      const c = list[(start + k + list.length) % list.length];
      if (this.needs(c)) {
        this.selectChar(c.id);
        return;
      }
    }
    this.toast("NOTHING NEEDS REVIEW");
  }
  moveSel(d: number) {
    const list = this.visible();
    if (!list.length) return;
    const i = list.findIndex((x) => x.id === this.state.selId);
    const j = i < 0 ? (d > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, i + d));
    this.selectChar(list[j].id);
  }

  onKey(e: KeyboardEvent) {
    const s = this.state;
    const meta = e.metaKey || e.ctrlKey;
    const k = e.key;
    if (meta && k.toLowerCase() === "k") {
      e.preventDefault();
      this.setState({ palOpen: !s.palOpen, pq: "", pIdx: 0 }, () => {
        const el = this.palRef.current;
        if (el) el.focus();
      });
      return;
    }
    if (s.palOpen) {
      if (k === "Escape") this.setState({ palOpen: false });
      else if (k === "ArrowDown") {
        e.preventDefault();
        this.setState({ pIdx: Math.min(this.palItems().length - 1, s.pIdx + 1) });
      } else if (k === "ArrowUp") {
        e.preventDefault();
        this.setState({ pIdx: Math.max(0, s.pIdx - 1) });
      } else if (k === "Enter") {
        const it = this.palItems()[s.pIdx];
        if (it) {
          this.setState({ palOpen: false, pq: "" });
          it.run();
        }
      }
      return;
    }
    const tag = e.target ? (e.target as HTMLElement).tagName : "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (meta && k.toLowerCase() === "z") {
      e.preventDefault();
      this.doUndo();
      return;
    }
    if (meta && k.toLowerCase() === "e") {
      e.preventDefault();
      this.goScreen("exports");
      return;
    }
    if (s.confirmOpen) {
      if (k === "Escape") this.setState({ confirmOpen: false });
      return;
    }
    if (s.docDeleteId) {
      if (k === "Escape") this.closeDeleteDocument();
      return;
    }
    if (s.upOpen) {
      if (k === "Escape") this.cancelUpload();
      return;
    }
    if (this.props.screen === "workspace") {
      if (k === "f" || k === "F") {
        e.preventDefault();
        if (this.state.activeDoc?.hasImage) {
          this.setState({ searchOpen: true });
          this.loadOcrLines();
        }
      } else if (k === "j" || k === "J") this.moveSel(1);
      else if (k === "k" || k === "K") this.moveSel(-1);
      else if (k === "n" || k === "N") this.nextNeeds();
      else if (k === "v" || k === "V") {
        if (s.multi.length) this.verifyMany(s.multi);
        else if (s.selId) this.verify(s.selId);
      } else if (k === "Enter") {
        if (s.selId) {
          e.preventDefault();
          this.startEdit(s.selId);
        }
      } else if (k === "b" || k === "B") {
        this.setState({ tool: "add" });
        this.toast("DRAG A BOX OVER A DIMENSION — OR CLICK TO DROP A BALLOON");
      } else if (k === "r" || k === "R") this.renumber();
      else if ((k === "Delete" || k === "Backspace") && s.selId) {
        e.preventDefault();
        this.removeChar(s.selId);
      } else if (k === "Escape") this.setState({ selId: null, multi: [], tool: "select", editId: null, measure: null, lasso: null, lassoChoice: null });
    } else if (this.props.screen === "review") {
      // The queue is a document picker — J/K move the cursor over documents
      // that still need review, Enter opens the selected one in the workspace.
      const docs = this.reviewDocsList();
      if (k === "j" || k === "J") this.setState({ reviewSel: Math.min(docs.length - 1, s.reviewSel + 1) });
      else if (k === "k" || k === "K") this.setState({ reviewSel: Math.max(0, s.reviewSel - 1) });
      else if (k === "Enter") {
        const d = docs[s.reviewSel];
        if (d) {
          e.preventDefault();
          this.openDocument(d.id);
        }
      }
    }
  }

  svgPt(e: React.MouseEvent | MouseEvent) {
    const el = this.svgRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * this.docW(), y: ((e.clientY - r.top) / r.height) * this.docH() };
  }
  // Ctrl+drag pans from ANY tool — the natural counterpart to ctrl+scroll =
  // zoom (onCanvasWheel above). Same 1:1 scroll-delta math the dedicated Pan
  // tool itself uses (onSvgDown's "pan" branch below) — factored out so both
  // paths share one implementation instead of duplicating the drag math.
  panFrom(e: { clientX: number; clientY: number }) {
    const el = this.wrapRef.current;
    if (!el) return;
    const sx0 = e.clientX,
      sy0 = e.clientY,
      l = el.scrollLeft,
      t = el.scrollTop;
    const mv = (ev: MouseEvent) => {
      el.scrollLeft = l - (ev.clientX - sx0);
      el.scrollTop = t - (ev.clientY - sy0);
    };
    const up = () => {
      window.removeEventListener("mousemove", mv);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
  }
  // Shared drag lifecycle for every OTHER canvas mouse-drag interaction —
  // add/lasso/measure/balloon-move/reorder-draw/reorder-resize/reorder-split
  // all repeated this exact add-listener-pair/remove-listener-pair shape
  // (panFrom above is its own separate thing — screen-space scroll delta,
  // not doc-space drag state, so it doesn't share this shape). Mechanical
  // extraction only: each call site still owns its own start point, live
  // state updates, and finalize logic via the two callbacks.
  beginDrag(onMove: (ev: MouseEvent) => void, onEnd: (ev: MouseEvent) => void) {
    const mv = (ev: MouseEvent) => onMove(ev);
    const up = (ev: MouseEvent) => {
      window.removeEventListener("mousemove", mv);
      window.removeEventListener("mouseup", up);
      onEnd(ev);
    };
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
  }
  onSvgDown(e: React.MouseEvent) {
    // Checked before any tool branch (including reorder mode) so ctrl+drag
    // always pans, matching ctrl+scroll's own tool-independence. A ctrl+drag
    // that starts ON a balloon reaches here too — see balDown's matching
    // early-return, which lets it bubble up instead of moving the balloon.
    if (e.ctrlKey) {
      this.panFrom(e);
      return;
    }
    const s = this.state;
    if (resolveCanvasAction(s.reorderMode, s.tool) === "reorder") {
      this.onReorderSvgDown(e);
      return;
    }
    if (s.tool === "add") {
      // Keep start/end in closures — never read this.state.addBox mid-drag
      // (setState is async; the start point may not be committed yet → NaN).
      const p = this.svgPt(e);
      let ex = p.x,
        ey = p.y;
      this.setState({ addBox: { x1: p.x, y1: p.y, x2: p.x, y2: p.y } });
      this.beginDrag(
        (ev) => {
          const q = this.svgPt(ev);
          ex = q.x;
          ey = q.y;
          this.setState({ addBox: { x1: p.x, y1: p.y, x2: q.x, y2: q.y } });
        },
        () => {
          this.setState({ addBox: null });
          const A = { x1: p.x, y1: p.y, x2: ex, y2: ey };
          // Tiny drag == a click: fall back to a default-placed balloon.
          if (Math.abs(A.x2 - A.x1) < 8 && Math.abs(A.y2 - A.y1) < 8) this.addAt(A.x1, A.y1);
          else this.addRegion(A);
        },
      );
      return;
    }
    if (s.tool === "measure" || s.tool === "lasso") {
      const p = this.svgPt(e);
      const key = s.tool;
      // Keep the live end point in a closure — never read this.state mid-drag
      // (setState is async; on a fast release the last mousemove may not have
      // committed yet, which left the lasso rect stale → nothing selected).
      let ex = p.x,
        ey = p.y;
      const st = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      if (key === "measure") this.setState({ measure: st });
      else this.setState({ lasso: st });
      this.beginDrag(
        (ev) => {
          const q = this.svgPt(ev);
          ex = q.x;
          ey = q.y;
          const cur = { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
          if (key === "measure") this.setState({ measure: cur });
          else this.setState({ lasso: cur });
        },
        (ev) => {
          if (key === "lasso") {
            const x1 = Math.min(p.x, ex),
              x2 = Math.max(p.x, ex),
              y1 = Math.min(p.y, ey),
              y2 = Math.max(p.y, ey);
            // A tiny drag is a click, not a real lasso — same drag/click
            // threshold the "add" tool branch above already uses. Just
            // deselect, no popup.
            if (x2 - x1 < 8 && y2 - y1 < 8) {
              this.setState({ lasso: null, selId: null, multi: [] });
              return;
            }
            const ids = this.state.chars
              .filter((c) => c.sheet === this.state.sheet && c.box[0] < x2 && c.box[0] + c.box[2] > x1 && c.box[1] < y2 && c.box[1] + c.box[3] > y1)
              .map((c) => c.id);
            // Freeze `lasso` at its final rect instead of nulling it —
            // buildOverlay renders it as the dashed box, kept visible while
            // the user picks Select vs. Research & Balloon (see lassoChoice).
            this.setState({ lasso: { x1, y1, x2, y2 }, lassoChoice: { ids, clientX: ev.clientX, clientY: ev.clientY } });
          } else {
            clearTimeout(this.measT);
            this.measT = setTimeout(() => this.setState({ measure: null }), 2600);
          }
        },
      );
      return;
    }
    if (s.tool === "pan") {
      this.panFrom(e);
      return;
    }
    this.setState({ selId: null, multi: [] });
  }
  // Reorder mode's own canvas dispatch — only ever reached via the
  // resolveCanvasAction gate above, never falls through to add/lasso/pan.
  // Only the "draw" tool acts on empty canvas (create a new container);
  // resize/split/delete act on an EXISTING container, started from that
  // container's own mousedown (onViewContainerDown), not here.
  onReorderSvgDown(e: React.MouseEvent) {
    const s = this.state;
    if (s.reorderTool !== "draw") return;
    const p = this.svgPt(e);
    let ex = p.x,
      ey = p.y;
    this.setState({ reorderDrag: { x1: p.x, y1: p.y, x2: p.x, y2: p.y }, reorderDragViewId: null });
    this.beginDrag(
      (ev) => {
        const q = this.svgPt(ev);
        ex = q.x;
        ey = q.y;
        this.setState({ reorderDrag: { x1: p.x, y1: p.y, x2: q.x, y2: q.y } });
      },
      () => {
        this.setState({ reorderDrag: null });
        if (Math.abs(ex - p.x) < 8 || Math.abs(ey - p.y) < 8) return; // tiny drag, ignore
        this.drawView({ x1: p.x, y1: p.y, x2: ex, y2: ey });
      },
    );
  }
  // A container's own mousedown while in reorder mode — routes to whichever
  // sub-tool is active. "draw" (the default) falls through to the original
  // click-to-order-selection behavior: clicking an EXISTING container while
  // Draw is active still selects it for Apply Order, it just doesn't start a
  // nested draw (that only happens from empty canvas, see onReorderSvgDown).
  onViewContainerDown(v: S["views"][number], e: React.MouseEvent) {
    e.stopPropagation();
    const s = this.state;
    if (s.reorderTool === "delete") this.deleteView(v.id);
    else if (s.reorderTool === "resize") this.startResizeView(v, e);
    else if (s.reorderTool === "split") this.startSplitView(v, e);
    else this.toggleViewSelect(v.id);
  }
  // Overlap ratio relative to the SMALLER of the two boxes — a small manual
  // correction fully inside a large auto-detected box should still count as
  // "replacing" it, not be judged against the big box's own area.
  private bboxOverlapFraction(a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): number {
    const ix0 = Math.max(a.x0, b.x0),
      iy0 = Math.max(a.y0, b.y0),
      ix1 = Math.min(a.x1, b.x1),
      iy1 = Math.min(a.y1, b.y1);
    const iw = Math.max(0, ix1 - ix0),
      ih = Math.max(0, iy1 - iy0);
    const inter = iw * ih;
    const aArea = Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));
    const bArea = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
    return inter / Math.min(aArea, bArea);
  }
  // Manual edits are destructive: a Draw/Resize/Split that substantially
  // overlaps an existing (different) view replaces it rather than coexisting
  // ambiguously — a container can't have two conflicting identities for the
  // same drawn area.
  // Bbox coordinates are page-local pixels — an overlap check across
  // different sheets is meaningless, so this only ever compares views on the
  // SAME sheet as the one being drawn/resized.
  replaceOverlappingViews(bbox: { x0: number; y0: number; x1: number; y1: number }, excludeId: string, sheet: number) {
    const toRemove = this.state.views.filter((v) => v.id !== excludeId && v.sheet === sheet && this.bboxOverlapFraction(bbox, v.bbox) > 0.3);
    if (!toRemove.length) return;
    this.setState((prev) => ({ views: prev.views.filter((v) => !toRemove.some((r) => r.id === v.id)) }));
    toRemove.forEach((v) => fetch(`/api/views/${v.id}`, { method: "DELETE" }).catch(() => {}));
  }
  drawView(a: { x1: number; y1: number; x2: number; y2: number }) {
    const docId = this.state.activeDoc?.id || this.liveDocId;
    if (!docId) return;
    const sheet = this.state.sheet;
    const bbox = { x0: Math.min(a.x1, a.x2), y0: Math.min(a.y1, a.y2), x1: Math.max(a.x1, a.x2), y1: Math.max(a.y1, a.y2) };
    const id = "view" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const order = this.state.views.filter((v) => v.sheet === sheet).length;
    const optimistic: S["views"][number] = { id, sheet, label: null, order, bbox, anchorX: (bbox.x0 + bbox.x1) / 2, anchorY: (bbox.y0 + bbox.y1) / 2, detectionMethod: "manual", confidence: 1 };
    this.setState((prev) => ({ views: [...prev.views, optimistic] }));
    this.replaceOverlappingViews(bbox, id, sheet);
    fetch("/api/views", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documentId: docId, sheet, id, bbox, order }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .catch(() => {
        this.setState((prev) => ({ views: prev.views.filter((v) => v.id !== id) }));
        this.toast("COULD NOT CREATE VIEW");
      });
  }
  deleteView(id: string) {
    this.setState((prev) => ({ views: prev.views.filter((v) => v.id !== id), viewSel: prev.viewSel.filter((x) => x !== id) }));
    fetch(`/api/views/${id}`, { method: "DELETE" }).catch(() => {});
  }
  resizeView(id: string, bbox: { x0: number; y0: number; x1: number; y1: number }) {
    const sheet = this.state.views.find((v) => v.id === id)?.sheet ?? this.state.sheet;
    this.setState((prev) => ({
      views: prev.views.map((v) => (v.id === id ? { ...v, bbox, anchorX: (bbox.x0 + bbox.x1) / 2, anchorY: (bbox.y0 + bbox.y1) / 2, detectionMethod: "manual", confidence: 1 } : v)),
    }));
    this.replaceOverlappingViews(bbox, id, sheet);
    fetch(`/api/views/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resize", bbox }) }).catch(() => this.toast("COULD NOT SAVE RESIZE"));
  }
  startResizeView(v: S["views"][number], e: React.MouseEvent) {
    const p = this.svgPt(e);
    let ex = p.x,
      ey = p.y;
    this.setState({ reorderDrag: { x1: p.x, y1: p.y, x2: p.x, y2: p.y }, reorderDragViewId: v.id });
    this.beginDrag(
      (ev) => {
        const q = this.svgPt(ev);
        ex = q.x;
        ey = q.y;
        this.setState({ reorderDrag: { x1: p.x, y1: p.y, x2: q.x, y2: q.y } });
      },
      () => {
        this.setState({ reorderDrag: null, reorderDragViewId: null });
        const bbox = { x0: Math.min(p.x, ex), y0: Math.min(p.y, ey), x1: Math.max(p.x, ex), y1: Math.max(p.y, ey) };
        if (bbox.x1 - bbox.x0 < 8 || bbox.y1 - bbox.y0 < 8) return;
        this.resizeView(v.id, bbox);
      },
    );
  }
  // Corner/edge grab handles for the Resize tool — nudge ONE side of a
  // container while the opposite side stays anchored, instead of
  // startResizeView's "click anywhere, redraw the whole box" behavior above
  // (still the right tool when auto-detection is way off; handles are for
  // the common case where it's close and just needs a corner nudged). Reuses
  // the same reorderDrag/resizeView plumbing as startResizeView — a handle
  // drag is just a resize drag whose anchor point is the box's OPPOSITE
  // corner/edge instead of wherever the mouse happened to click.
  // n/s handles only move y (x pinned to the box's existing x0/x1); e/w only
  // move x (y pinned). Encoded as two diagonal points so the existing
  // reorderDrag preview rendering (buildOverlay, "live preview of an
  // in-progress drag") needs no changes to support handles.
  startResizeHandle(v: S["views"][number], handle: "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w", e: React.MouseEvent) {
    e.stopPropagation();
    const b = v.bbox;
    const pinX = handle === "n" || handle === "s"; // x never changes for a pure north/south edge drag
    const pinY = handle === "e" || handle === "w"; // y never changes for a pure east/west edge drag
    // Anchor point: the corner/edge that must stay put while this handle moves.
    const anchors: Record<typeof handle, { x1: number; y1: number }> = {
      nw: { x1: b.x1, y1: b.y1 },
      ne: { x1: b.x0, y1: b.y1 },
      sw: { x1: b.x1, y1: b.y0 },
      se: { x1: b.x0, y1: b.y0 },
      n: { x1: b.x0, y1: b.y1 },
      s: { x1: b.x0, y1: b.y0 },
      w: { x1: b.x1, y1: b.y0 },
      e: { x1: b.x0, y1: b.y0 },
    };
    const { x1, y1 } = anchors[handle];
    let x2 = x1,
      y2 = y1;
    this.setState({ reorderDrag: { x1, y1, x2, y2 }, reorderDragViewId: v.id });
    this.beginDrag(
      (ev) => {
        const q = this.svgPt(ev);
        x2 = pinX ? b.x1 : q.x;
        y2 = pinY ? b.y1 : q.y;
        this.setState({ reorderDrag: { x1, y1, x2, y2 } });
      },
      () => {
        this.setState({ reorderDrag: null, reorderDragViewId: null });
        const bbox = { x0: Math.min(x1, x2), y0: Math.min(y1, y2), x1: Math.max(x1, x2), y1: Math.max(y1, y2) };
        if (bbox.x1 - bbox.x0 < 8 || bbox.y1 - bbox.y0 < 8) return;
        this.resizeView(v.id, bbox);
      },
    );
  }
  // Bisects a view along whichever axis the drag is closer to (a mostly-
  // vertical drag draws a horizontal cut, and vice versa) — deletes the
  // original and creates two new manual views via the same drawView path,
  // so a split is just "delete + two draws," not a fourth code path.
  splitView(v: S["views"][number], drag: { x1: number; y1: number; x2: number; y2: number }) {
    const b = v.bbox;
    const dx = Math.abs(drag.x2 - drag.x1),
      dy = Math.abs(drag.y2 - drag.y1);
    let boxA: { x0: number; y0: number; x1: number; y1: number }, boxB: { x0: number; y0: number; x1: number; y1: number };
    if (dy >= dx) {
      const cutY = (drag.y1 + drag.y2) / 2;
      if (cutY <= b.y0 + 8 || cutY >= b.y1 - 8) return; // cut outside the box: not a real split
      boxA = { x0: b.x0, y0: b.y0, x1: b.x1, y1: cutY };
      boxB = { x0: b.x0, y0: cutY, x1: b.x1, y1: b.y1 };
    } else {
      const cutX = (drag.x1 + drag.x2) / 2;
      if (cutX <= b.x0 + 8 || cutX >= b.x1 - 8) return;
      boxA = { x0: b.x0, y0: b.y0, x1: cutX, y1: b.y1 };
      boxB = { x0: cutX, y0: b.y0, x1: b.x1, y1: b.y1 };
    }
    this.deleteView(v.id);
    this.drawView({ x1: boxA.x0, y1: boxA.y0, x2: boxA.x1, y2: boxA.y1 });
    this.drawView({ x1: boxB.x0, y1: boxB.y0, x2: boxB.x1, y2: boxB.y1 });
  }
  startSplitView(v: S["views"][number], e: React.MouseEvent) {
    const p = this.svgPt(e);
    let ex = p.x,
      ey = p.y;
    this.setState({ reorderDrag: { x1: p.x, y1: p.y, x2: p.x, y2: p.y }, reorderDragViewId: v.id });
    this.beginDrag(
      (ev) => {
        const q = this.svgPt(ev);
        ex = q.x;
        ey = q.y;
        this.setState({ reorderDrag: { x1: p.x, y1: p.y, x2: q.x, y2: q.y } });
      },
      () => {
        this.setState({ reorderDrag: null, reorderDragViewId: null });
        this.splitView(v, { x1: p.x, y1: p.y, x2: ex, y2: ey });
      },
    );
  }
  balDown(c: Char, e: React.MouseEvent) {
    // Per-balloon drag/select is select-tool behavior only (and only when NOT
    // ctrl-held — ctrl+drag always pans, even one that starts on a balloon).
    // Every other tool (lasso, measure, add, pan) needs its own canvas-level
    // drag to start from this same point — including when the drag begins on
    // top of a balloon, which is the natural way to start a lasso around a
    // cluster. Without this gate, stopPropagation() below silently swallowed
    // the mousedown before it ever reached the <svg>'s onSvgDown, so lasso
    // (and pan/measure/add/ctrl-pan) did nothing whenever the drag started on
    // a balloon.
    if (e.ctrlKey || this.state.tool !== "select") return;
    e.stopPropagation();
    e.preventDefault();
    const start = this.svgPt(e);
    const orig = [c.bal[0], c.bal[1]];
    let moved = false;
    this.beginDrag(
      (ev) => {
        const p = this.svgPt(ev);
        const dx = p.x - start.x,
          dy = p.y - start.y;
        if (!moved && Math.hypot(dx, dy) > 4) {
          moved = true;
          this.pushUndo();
        }
        if (moved) {
          const chars = this.state.chars.map((x) => (x.id === c.id ? Object.assign({}, x, { bal: [Math.round(orig[0] + dx), Math.round(orig[1] + dy)] }) : x));
          this.setState({ chars });
        }
      },
      () => {
        if (!moved) this.selectChar(c.id);
        else {
          this.setState({ saved: this.nowStamp() });
          const cur = this.state.chars.find((x) => x.id === c.id);
          if (cur) this.apiSend(`/api/characteristics/${c.id}`, "PATCH", { action: "move", balX: cur.bal[0], balY: cur.bal[1] });
        }
      },
    );
  }

  hexPts(cx: number, cy: number, r: number) {
    const p = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      p.push((cx + r * Math.cos(a)).toFixed(1) + "," + (cy + r * Math.sin(a)).toFixed(1));
    }
    return p.join(" ");
  }
  buildOverlay(opts: { static?: boolean; sheet?: number; r?: number }) {
    const E = React.createElement;
    const s = this.state;
    const els: any[] = [];
    const view = opts.static ? "balloons" : s.view;
    const halos = HALOS;
    const shape = this.shapeV();
    const R = opts.r || this.balR();
    let list = s.chars.filter((c) => c.sheet === (opts.sheet || s.sheet));
    // The MATCHES ONLY view filter applies to the canvas too, so the drawing and
    // the panel agree. Exports pass static:true and are never filtered by it — a
    // transient search query must not silently change the delivered artifact.
    if (!opts.static && this.searchFilterOn()) list = list.filter((c) => this.charMatches(c));
    // The EXTRACT category filter is different from search: it's a deliberate
    // curation of which characteristic types matter, not a transient "what am
    // I looking at" state — so unlike search, it DOES apply in static mode too
    // (2026-08-15, on explicit user request), keeping this export-preview
    // overlay honest about what the server will actually deliver (the API
    // route applies the identical categoryOf() filter — see exports/route.ts).
    list = list.filter((c) => this.categoryVisible(c));
    // The scope selector is exclusive, like the BALLOONS/BOXES/RAW OCR view
    // toggle: picking "table" or "title" shows THAT region only, not balloons
    // dimmed underneath it. reorderMode is the same idea — while arranging
    // view containers, balloons are hidden so a container click never fights
    // balloon hit-testing (balDown).
    if (!opts.static && (s.regionScope !== "balloon" || s.reorderMode)) list = [];
    list.forEach((c) => {
      const b = c.box;
      const sel = !opts.static && (c.id === s.selId || s.multi.indexOf(c.id) >= 0);
      const hov = !opts.static && c.id === s.hovId;
      const col = this.confCol(c);
      const nd = this.needs(c);
      if (!opts.static && view !== "balloons") {
        els.push(E("rect", { key: c.id + "bx", x: b[0] - 3, y: b[1] - 3, width: b[2] + 6, height: b[3] + 6, rx: 3, fill: col, fillOpacity: 0.06, stroke: col, strokeWidth: 1.3, strokeOpacity: 0.85 }));
        if (view === "raw") els.push(E("text", { key: c.id + "rw", x: b[0] - 2, y: b[1] - 9, fill: "#2456A6", style: { font: "500 12px 'IBM Plex Mono',monospace" } }, (c.raw || this.disp(c)) + " · " + c.conf.toFixed(2)));
      }
      if (!opts.static && view === "balloons" && nd && halos && !sel) {
        els.push(E("rect", { key: c.id + "hl", x: b[0] - 5, y: b[1] - 5, width: b[2] + 10, height: b[3] + 10, rx: 4, fill: col, fillOpacity: 0.07, stroke: col, strokeWidth: 1.6, strokeOpacity: 0.55, style: { animation: "haloIn 1.1s ease 1" } }));
      }
      if (sel) els.push(E("rect", { key: c.id + "sl", x: b[0] - 6, y: b[1] - 6, width: b[2] + 12, height: b[3] + 12, rx: 4, fill: "none", stroke: "#2456A6", strokeWidth: 2 }));
      else if (hov) els.push(E("rect", { key: c.id + "hv", x: b[0] - 5, y: b[1] - 5, width: b[2] + 10, height: b[3] + 10, rx: 4, fill: "#2456A6", fillOpacity: 0.05, stroke: "#2456A6", strokeWidth: 1.2, strokeOpacity: 0.55 }));
      if (view === "balloons") {
        const bx = c.bal[0],
          by = c.bal[1];
        const tx = Math.max(b[0], Math.min(bx, b[0] + b[2])),
          ty = Math.max(b[1], Math.min(by, b[1] + b[3]));
        const dx = tx - bx,
          dy = ty - by,
          L = Math.hypot(dx, dy) || 1;
        if (L > R + 2) els.push(E("line", { key: c.id + "ld", x1: bx + (dx / L) * R, y1: by + (dy / L) * R, x2: tx, y2: ty, stroke: "#F25C05", strokeWidth: 1.3 }));
        const balProps: any = { key: c.id + "bl", style: { cursor: opts.static ? "default" : "pointer" } };
        if (!opts.static) {
          balProps.onMouseDown = (e: React.MouseEvent) => this.balDown(c, e);
          balProps.onDoubleClick = () => this.startEdit(c.id);
          balProps.onMouseEnter = () => this.setState({ hovId: c.id });
          balProps.onMouseLeave = () => this.setState({ hovId: null });
        }
        const kids: any[] = [];
        if (shape === "hexagon") kids.push(E("polygon", { key: "s", points: this.hexPts(bx, by, sel ? R + 2 : R), fill: sel ? "#F25C05" : "#FFFFFF", stroke: "#F25C05", strokeWidth: hov && !sel ? 2.6 : 2 }));
        else kids.push(E("circle", { key: "s", cx: bx, cy: by, r: sel ? R + 2 : R, fill: sel ? "#F25C05" : "#FFFFFF", stroke: "#F25C05", strokeWidth: hov && !sel ? 2.6 : 2 }));
        kids.push(E("text", { key: "t", x: bx, y: by + (R >= 16 ? 5 : 4.5), textAnchor: "middle", fill: sel ? "#FFFFFF" : "#10161B", style: { font: "600 " + (R >= 16 ? 14 : 12) + "px 'IBM Plex Mono',monospace", userSelect: "none" } }, String(c.n)));
        els.push(E("g", balProps, kids));
      }
    });
    if (!opts.static && s.measure) {
      const m = s.measure;
      const px = Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
      const scale = this.mmPerPx();
      const label = scale != null ? (px * scale).toFixed(1) + " mm" : Math.round(px) + " px";
      els.push(E("line", { key: "me", x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, stroke: "#2456A6", strokeWidth: 1.6, strokeDasharray: "7 4" }));
      els.push(E("circle", { key: "me1", cx: m.x1, cy: m.y1, r: 3.5, fill: "#2456A6" }));
      els.push(E("circle", { key: "me2", cx: m.x2, cy: m.y2, r: 3.5, fill: "#2456A6" }));
      els.push(E("g", { key: "mel" }, [E("rect", { key: "r", x: (m.x1 + m.x2) / 2 - 38, y: (m.y1 + m.y2) / 2 - 30, width: 76, height: 22, rx: 4, fill: "#10161B" }), E("text", { key: "t", x: (m.x1 + m.x2) / 2, y: (m.y1 + m.y2) / 2 - 15, textAnchor: "middle", fill: "#FFFFFF", style: { font: "500 12px 'IBM Plex Mono',monospace" } }, label)]));
    }
    // Live search preview: show WHERE the matches are before anything is
    // written. Dashed blue, deliberately unlike a committed orange balloon.
    if (!opts.static && s.searchOpen && s.searchQ.trim()) {
      this.searchHits().forEach((l, i) => {
        const w = Math.max(44, Math.round(l.w)) + 10;
        const h = Math.max(20, Math.round(l.h)) + 10;
        els.push(
          E("rect", {
            key: "sh" + i,
            x: Math.round(l.cx - w / 2),
            y: Math.round(l.cy - h / 2),
            width: w,
            height: h,
            rx: 4,
            fill: "#2456A6",
            fillOpacity: 0.08,
            stroke: "#2456A6",
            strokeWidth: 1.6,
            strokeDasharray: "5 3",
          }),
        );
      });
    }
    if (!opts.static && s.lasso) {
      const L = s.lasso;
      els.push(E("rect", { key: "ls", x: Math.min(L.x1, L.x2), y: Math.min(L.y1, L.y2), width: Math.abs(L.x2 - L.x1), height: Math.abs(L.y2 - L.y1), fill: "#2456A6", fillOpacity: 0.06, stroke: "#2456A6", strokeWidth: 1.2, strokeDasharray: "6 4" }));
    }
    if (!opts.static && s.addBox) {
      const A = s.addBox;
      els.push(E("rect", { key: "adb", x: Math.min(A.x1, A.x2), y: Math.min(A.y1, A.y2), width: Math.abs(A.x2 - A.x1), height: Math.abs(A.y2 - A.y1), rx: 2, fill: "#F25C05", fillOpacity: 0.09, stroke: "#F25C05", strokeWidth: 1.4, strokeDasharray: "6 4" }));
    }
    const regionBox = (key: string, b: { x0: number; y0: number; x1: number; y1: number }) =>
      E("rect", { key, x: b.x0 - 6, y: b.y0 - 6, width: b.x1 - b.x0 + 12, height: b.y1 - b.y0 + 12, rx: 4, fill: "#2456A6", fillOpacity: 0.06, stroke: "#2456A6", strokeWidth: 1.6, strokeDasharray: "5 3" });
    if (!opts.static && s.regionScope === "table" && !s.reorderMode) {
      (s.tables || []).forEach((t, i) => t.bbox && els.push(regionBox("tblr" + i, t.bbox)));
    }
    if (!opts.static && s.regionScope === "title" && !s.reorderMode) {
      const bbox = this.titleRegionInfo().bbox;
      if (bbox) els.push(regionBox("ttlr", bbox));
    }
    // Reorder mode: every detected view as a persistent, clickable container
    // (unlike the transient lasso rect) — click order becomes numbering
    // order. Selected containers get a numbered badge showing that order.
    // Border style + color encode BOTH confidence tier and identity, on two
    // independent visual axes so they never fight the canvas's existing
    // color vocabulary: label=solid neutral (blue is already the balloon
    // selection-ring color — a solid blue view box would read as "this
    // balloon is selected"), cluster=dashed blue (reuses the established
    // "detected/transient region" grammar from search/table/title), whitespace
    // =dotted blue (same family, lowest confidence), manual=solid orange
    // (matches balloon/primary-action orange — "user-authored, trust this").
    if (!opts.static && s.reorderMode) {
      const tierStyle = (method: string): { stroke: string; dash?: string } => {
        if (method === "manual") return { stroke: "#F25C05" };
        if (method === "cluster") return { stroke: "#2456A6", dash: "5 3" };
        if (method === "whitespace") return { stroke: "#2456A6", dash: "1.5 3" };
        return { stroke: "var(--ink2)" }; // label — solid, neutral
      };
      this.liveViews().forEach((v, vi) => {
        const b = v.bbox;
        const selIdx = s.viewSel.indexOf(v.id);
        const sel = selIdx >= 0;
        const hov = v.id === s.viewHov;
        const { stroke, dash } = tierStyle(v.detectionMethod);
        const kids: any[] = [
          E("rect", {
            key: "r",
            x: b.x0 - 6,
            y: b.y0 - 6,
            width: b.x1 - b.x0 + 12,
            height: b.y1 - b.y0 + 12,
            rx: 4,
            fill: stroke,
            fillOpacity: sel ? 0.14 : hov ? 0.09 : 0.06,
            stroke,
            strokeWidth: sel ? 2.4 : 1.4,
            strokeOpacity: sel ? 1 : hov ? 0.85 : 0.7,
            strokeDasharray: dash,
          }),
          // Cluster/whitespace/manual views have no caption — a raw `null`
          // rendered into an SVG <text> node is a real bug, not just an
          // empty label; synthesize a stable "VIEW N" instead.
          E("text", { key: "lbl", x: b.x0 - 4, y: b.y0 - 12, fill: v.label ? "#5A6672" : "var(--ink3)", style: { font: "600 10px 'IBM Plex Mono',monospace" } }, v.label || `VIEW ${vi + 1}`),
        ];
        if (sel) {
          kids.push(E("circle", { key: "bc", cx: b.x0 - 6, cy: b.y0 - 6, r: 11, fill: stroke }));
          kids.push(E("text", { key: "bt", x: b.x0 - 6, y: b.y0 - 2, textAnchor: "middle", fill: "#FFFFFF", style: { font: "600 12px 'IBM Plex Mono',monospace" } }, String(selIdx + 1)));
        }
        els.push(
          E(
            "g",
            {
              key: "vw" + v.id,
              style: { cursor: s.reorderTool === "delete" ? "not-allowed" : "pointer" },
              onMouseDown: (e: React.MouseEvent) => this.onViewContainerDown(v, e),
              onMouseEnter: () => this.setState({ viewHov: v.id }),
              onMouseLeave: () => this.setState({ viewHov: null }),
            },
            kids,
          ),
        );
        // Resize tool: corner + edge grab handles for nudging one side of
        // an approximately-right box (see startResizeHandle) — additive to
        // the existing "click the container body, redraw the whole box"
        // behavior above (still onViewContainerDown -> startResizeView, the
        // right move when the box is way off, not just slightly off).
        if (s.reorderTool === "resize") {
          const HS = 5; // handle half-size, px
          const handles: { key: "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w"; x: number; y: number; cursor: string }[] = [
            { key: "nw", x: b.x0, y: b.y0, cursor: "nwse-resize" },
            { key: "ne", x: b.x1, y: b.y0, cursor: "nesw-resize" },
            { key: "sw", x: b.x0, y: b.y1, cursor: "nesw-resize" },
            { key: "se", x: b.x1, y: b.y1, cursor: "nwse-resize" },
            { key: "n", x: (b.x0 + b.x1) / 2, y: b.y0, cursor: "ns-resize" },
            { key: "s", x: (b.x0 + b.x1) / 2, y: b.y1, cursor: "ns-resize" },
            { key: "w", x: b.x0, y: (b.y0 + b.y1) / 2, cursor: "ew-resize" },
            { key: "e", x: b.x1, y: (b.y0 + b.y1) / 2, cursor: "ew-resize" },
          ];
          handles.forEach((h) =>
            els.push(
              E("rect", {
                key: "h" + v.id + h.key,
                x: h.x - HS,
                y: h.y - HS,
                width: HS * 2,
                height: HS * 2,
                rx: 1.5,
                fill: "#FFFFFF",
                stroke,
                strokeWidth: 1.6,
                style: { cursor: h.cursor },
                onMouseDown: (e: React.MouseEvent) => this.startResizeHandle(v, h.key, e),
              }),
            ),
          );
        }
      });
      // Live preview of an in-progress Draw/Resize/Split drag.
      if (s.reorderDrag) {
        const D = s.reorderDrag;
        const previewColor = s.reorderDragViewId ? "#2456A6" : "#F25C05";
        els.push(
          E("rect", {
            key: "rdrag",
            x: Math.min(D.x1, D.x2),
            y: Math.min(D.y1, D.y2),
            width: Math.abs(D.x2 - D.x1),
            height: Math.abs(D.y2 - D.y1),
            rx: 2,
            fill: previewColor,
            fillOpacity: 0.08,
            stroke: previewColor,
            strokeWidth: 1.4,
            strokeDasharray: "6 4",
          }),
        );
      }
    }
    return E("g", { key: "ov" }, els);
  }

  // Review Queue = documents with unresolved low-confidence reads, not a
  // flattened cross-document list of individual balloons — clicking a
  // document opens the real workspace, where it's actually reviewed/resolved
  // (the panel there already has its own per-characteristic verify/edit UI).
  // `needsReview` comes from the server (bootstrap.ts groups Characteristic
  // by documentId with the same st:"auto"+conf<0.95 predicate as needs(c)),
  // so this reflects EVERY document, not just whichever one is loaded.
  reviewDocsList() {
    return (this.state.docsData || [])
      .filter((d: any) => (d.needsReview || 0) > 0)
      .sort((a: any, b: any) => (b.needsReview || 0) - (a.needsReview || 0));
  }

  palItems() {
    const go = (sc: string) => () => this.goScreen(sc);
    // Workspace is opened only via a document; its palette commands are shown
    // only when a drawing is open, so they never strand the user on the empty state.
    const hasDoc = !!this.state.activeDoc;
    // Every one of these is gated on hasDoc, meaning activeDoc is already
    // hydrated — the navigate() call just re-focuses the workspace URL if the
    // user had wandered off; the side effect runs on already-loaded state, so
    // there's no fetch to race (contrast with hydrateDoc's fresh-doc path,
    // where zoomFit/loadOcrLines correctly wait for the docId prop to arrive).
    const toDoc = () => this.openDocument(this.state.activeDoc!.id);
    const all = [
      { t: "Go to Dashboard", k: "", run: go("dashboard") },
      { t: "Go to Documents", k: "", run: go("documents") },
      ...(hasDoc ? [{ t: "Resume current drawing", k: "", run: toDoc }] : []),
      { t: "Go to Review Queue", k: "", run: go("review") },
      { t: "Go to Exports", k: "⌘E", run: go("exports") },
      { t: "Upload drawings", k: "", run: () => this.openUpload() },
      ...(hasDoc && this.state.activeDoc?.hasImage
        ? [{ t: "Find callouts and balloon them", k: "F", run: () => { toDoc(); this.setState({ searchOpen: true }); this.loadOcrLines(); } }]
        : []),
      ...(hasDoc
        ? [
            { t: "Verify all characteristics", k: "", run: () => { toDoc(); this.verifyAll(); } },
            { t: "Add balloon at cursor", k: "B", run: () => { toDoc(); this.setState({ tool: "add" }); } },
            { t: "Renumber balloons — reading order", k: "R", run: () => this.renumber() },
            { t: "Next needs-review item", k: "N", run: () => { toDoc(); this.nextNeeds(); } },
          ]
        : []),
      { t: "Toggle compact rows", k: "", run: () => this.setState({ compact: !this.compactV() }) },
      { t: "Cycle canvas view mode", k: "", run: () => { const o = ["balloons", "boxes", "raw"]; this.setState({ view: o[(o.indexOf(this.state.view) + 1) % 3] }); } },
      { t: "Toggle dark / light mode", k: "", run: () => this.setState({ themeOv: this.themeV() === "dark" ? "light" : "dark" }) },
      { t: "Sign out", k: "", run: () => this.signOut() },
    ];
    const q = this.state.pq.trim().toLowerCase();
    return q ? all.filter((a) => a.t.toLowerCase().indexOf(q) >= 0) : all;
  }

  openUpload() {
    clearInterval(this.upT);
    this.setState({ upOpen: true, upFiles: [], upStage: -1, upPhase: "empty", upAnalysis: null, upMethod: "vector", upErr: null, paywallMsg: null });
  }
  closeUpload() {
    clearInterval(this.upT);
    this.setState({ upOpen: false });
  }
  // The ✕ and Cancel buttons used to call closeUpload() alone, which is
  // purely client-side — the queued (or failed) document row this dialog's
  // own analyze step created stayed on the server forever, listed but with
  // no way back in. The server-side DELETE only actually removes a "queue"
  // or "fail" row, so calling it here for any other phase (running/done) is
  // a harmless no-op, not a risk of deleting real extracted data.
  cancelUpload() {
    const id = this.upDoc;
    this.closeUpload();
    if (id) fetch(`/api/documents/${id}`, { method: "DELETE" }).catch(() => {});
  }
  // Documents list's ⋯ → Remove opens the confirm dialog first — deleting a
  // real extracted document is irreversible (widened 2026-08-26, see
  // PLAN.md), so it's never a single click. `no` (drgNo) is just for the
  // dialog's own copy ("Delete SC4-...?"), not sent to the server.
  confirmDeleteDocument(id: string, no: string) {
    this.setState({ docMenuOpenId: null, docDeleteId: id, docDeleteLabel: no });
  }
  closeDeleteDocument() {
    this.setState({ docDeleteId: null, docDeleteLabel: "" });
  }
  // The actual delete, only ever reached via the confirm dialog's own
  // button. `force=1` is what lets this remove any status, not just
  // queue/fail — see the route's own comment for why that flag exists
  // (cancelUpload()'s unconfirmed fire-and-forget must stay narrow).
  removeDocument(id: string) {
    this.setState({ docDeleteId: null, docDeleteLabel: "" });
    fetch(`/api/documents/${id}?force=1`, { method: "DELETE" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then(() => {
        this.toast("DOCUMENT DELETED");
        this.loadData();
      })
      .catch(() => this.toast("COULD NOT DELETE — TRY AGAIN"));
  }
  // A "fail" row's only path forward used to be re-uploading from scratch.
  // The original analyze pass (pages/thumbs) isn't persisted — only
  // srcPath/fileMime survive on the Document row — so retry can't re-derive
  // the user's original method choice; "vector" is the same reasonable
  // default openUpload() itself starts with. Reuses the upload dialog's own
  // tested extract/poll flow (startExtract) rather than a second copy of it.
  retryExtract(docId: string) {
    clearInterval(this.upT);
    this.upDoc = docId;
    this.setState({ upOpen: true, upFiles: [], upAnalysis: null, upMethod: "vector", upErr: null, confirmOcr: false });
    this.startExtract();
  }
  setUpFiles(names: string[]) {
    // No path guess here any more: the filename told us nothing true. The
    // analyze step counts the PDF's actual text and reports the real verdict.
    this.setState({ upFiles: names.map((n) => ({ name: n, path: "" })), upStage: 0 });
  }
  // Real files go straight from the browser into object storage (POST
  // /api/uploads/sign says where), then only the storage key is handed to
  // /api/uploads — the drawing itself never passes through a Vercel Function
  // body, whose 4.5 MB request limit rejected most real PDFs. Vercel Blob
  // first; if that upload fails (quota, outage), once more via Supabase.
  // Only the first file is ingested (the dialog shows "one drawing at a time").
  uploadFiles(files: File[]) {
    const file = files[0];
    if (!file) return;
    this.track("upload_started");
    this.setUpFiles(files.map((f) => f.name));
    this.setState({ upPhase: "analyzing", upErr: null });
    // Some browsers leave File.type empty (notably for TIFF); Blob's token
    // only accepts the drawing types, so derive it from the extension.
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const contentType = file.type || ({ pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", tif: "image/tiff", tiff: "image/tiff" } as Record<string, string>)[ext] || "";
    const sign = async (avoidBlob: boolean) => {
      const r = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.size, avoidBlob }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || "could not start the upload");
      return d;
    };
    const toSupabase = async (s: any) => {
      const { error } = await createSupabaseBrowserClient()
        .storage.from(s.bucket)
        .uploadToSignedUrl(s.path, s.token, file, { contentType: contentType || undefined });
      if (error) throw new Error("upload failed: " + error.message);
    };
    (async () => {
      let s = await sign(false);
      if (s.backend === "blob") {
        try {
          const { upload } = await import("@vercel/blob/client");
          await upload(s.pathname, file, { access: "private", handleUploadUrl: "/api/uploads/blob", contentType, multipart: file.size > 20 * 1024 * 1024 });
        } catch (e) {
          console.warn("blob upload failed, retrying via supabase", e);
          s = await sign(true);
          await toSupabase(s);
        }
      } else {
        await toSupabase(s);
      }
      this.postUpload({ storageKey: s.key, name: file.name, type: file.type, extraFiles: files.length - 1 }, true);
    })().catch((e) => {
      this.setState({ upPhase: "failed", upErr: String(e.message || e).slice(0, 160) });
    });
  }
  postUpload(body: any, alreadyTracked = false) {
    if (!alreadyTracked) this.track("upload_started");
    this.setState({ upPhase: body.sample ? "running" : "analyzing", upErr: null });
    fetch("/api/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d?.error || "upload failed");
        // The sample path has no file to analyze — it starts immediately.
        if (d.jobId) {
          this.upJob = d.jobId;
          this.upDoc = d.documentId;
          this.setState({ upPhase: "running" });
          this.pollJob();
          return;
        }
        if (!d.documentId) throw new Error("no document");
        this.upDoc = d.documentId;
        // Analyzed: show what we found and let the user confirm the method.
        this.setState({ upPhase: "review", upAnalysis: d, upMethod: d.recommended === "ocr" ? "ocr" : "vector" });
      })
      .catch((e) => {
        this.setState({ upPhase: "failed", upErr: String(e.message || e).slice(0, 160) });
      });
  }
  // Phase 2: the user picked how to read the drawing.
  startExtract() {
    const id = this.upDoc;
    if (!id) return;
    const method = this.state.upMethod;
    this.setState({ upPhase: "running", upStage: 0, confirmOcr: false });
    fetch(`/api/documents/${id}/extract`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // scope: the same TEXT opt-in every recheck trigger already sends —
      // without it the FIRST extraction had no text path at all and TXT only
      // ever appeared after a recheck (see recheck/route.ts's scope comment).
      body: JSON.stringify({ method, scope: this.wantTextScope() }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((d) => {
        if (!d.jobId) throw new Error("no job");
        this.upJob = d.jobId;
        this.pollJob();
        this.track("extract_started", method);
      })
      .catch(async (r) => {
        if (r instanceof Response && r.status === 402) {
          const body = await r.json().catch(() => ({}));
          this.setState({ upPhase: "paywall", paywallMsg: body.error || "Your free documents are used up — subscribe to keep extracting." });
          return;
        }
        this.setState({ upPhase: "failed", upErr: "Could not start extraction." });
      });
  }
  // Redirects to a real Stripe Checkout session for the (currently single)
  // active subscription plan. See src/app/api/subscribe/checkout/route.ts.
  startCheckout() {
    this.apiGet("/api/subscribe/plans")
      .then((plans) => {
        const plan = Array.isArray(plans) ? plans[0] : null;
        if (!plan) throw new Error("no plan");
        return fetch("/api/subscribe/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId: plan.id }) });
      })
      .then((r) => r.json())
      .then((d) => {
        if (d.url) window.location.href = d.url;
      })
      .catch(() => {});
  }
  // Self-service cancel/payment-method management for an already-subscribed
  // self-serve customer — the one cancellation path this feature promises.
  manageBilling() {
    fetch("/api/subscribe/portal", { method: "POST" })
      .then((r) => r.json())
      .then((d) => {
        if (d.url) window.location.href = d.url;
      })
      .catch(() => {});
  }
  pollJob() {
    clearInterval(this.upT);
    this.upT = setInterval(async () => {
      const jid = this.upJob;
      if (!jid) return;
      try {
        const j = await (await fetch(`/api/jobs/${jid}`)).json();
        if (j.status === "failed") {
          clearInterval(this.upT);
          // This used to set upStage:3, painting a dead job as 87% and still
          // working, forever. Failure is now its own state.
          this.setState({ upPhase: "failed", upErr: j.error ? String(j.error).slice(0, 160) : "Extraction failed — no callouts read." });
          return;
        }
        const done = j.status === "done";
        this.setState({ upStage: done ? 4 : j.stage, upPhase: done ? "done" : "running" });
        if (done) clearInterval(this.upT);
      } catch {
        /* transient — keep polling */
      }
    }, 600);
  }
  signOut() {
    fetch("/api/auth/logout", { method: "POST" }).finally(() => {
      window.location.href = "/login";
    });
  }
  track(type: string, meta?: string) {
    this.apiSend("/api/events", "POST", meta ? { type, meta } : { type });
  }
  fromUpload() {
    const docId = this.upDoc;
    this.closeUpload();
    this.track("extraction_complete");
    if (docId) {
      this.openDocument(docId);
    } else {
      this.loadData();
      this.goScreen("documents");
    }
  }

  exportNow() {
    const tpl = this.state.tpl;
    const documentId = this.state.activeDoc?.id || this.liveDocId;
    // Effective balloon flag: the WITH/WITHOUT choice only applies to an
    // image-backed drawing PDF. Otherwise force true so a stale WITHOUT
    // selection can't ride along and mislabel a non-image export.
    const applicable = tpl === "pdf" && !!this.state.activeDoc?.hasImage;
    const balloons = applicable ? this.state.expBalloons : true;
    // The EXTRACT category filter (DIMENSION/HOLE/GDT/TAG/SEC) now travels
    // with the export request, same wiring as `balloons` above — 2026-08-15,
    // reversing the earlier "a view preference must never silently change
    // the delivered artifact" rule (see buildOverlay's own comment) on
    // explicit user instruction: the whole point of curating what's selected
    // is to control what ships in the file. Empty array = no filter (every
    // category), matching categoryVisible()'s own semantics server-side.
    const extractCats = this.state.extractCats;
    this.toast("GENERATING EXPORT…");
    fetch("/api/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tpl, documentId, balloons, extractCats }) })
      .then((r) => r.json())
      .then((rec) => {
        if (!rec || !rec.file) throw new Error("no export");
        this.setState({ hist: [rec].concat(this.state.hist) });
        if (rec.url) {
          try {
            window.open(rec.url, "_blank");
          } catch {
            /* popup blocked — still in history */
          }
        }
        this.track("export", rec.tpl);
        this.toast("EXPORT READY · " + rec.file);
      })
      .catch(() => this.toast("EXPORT FAILED"));
  }

  todayLabel() {
    const d = new Date();
    const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const mons = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    return days[d.getDay()] + " · " + String(d.getDate()).padStart(2, "0") + " " + mons[d.getMonth()] + " " + d.getFullYear();
  }

  docsList() {
    const q = this.state.docQuery.trim().toLowerCase();
    const pill: Record<string, string[]> = {
      review: ["var(--warn-wash)", "var(--warn-text)"],
      proc: ["var(--blue-wash)", "var(--blue)"],
      ok: ["var(--pass-wash)", "var(--pass)"],
      fail: ["var(--fail-wash)", "var(--fail)"],
      queue: ["var(--wash)", "var(--ink2)"],
    };
    // Offline fallback (before bootstrap resolves) — genuinely empty, not the
    // seeded sample document standing in for real content while loading. Once
    // bootstrap returns, docsData drives the list (only the user's own uploads).
    const base: any[] = this.state.docsData ?? [];
    const { docFStatus, docFVendor, docFReviewer } = this.state;
    const searched = base.filter((d: any) => !q || d.no.toLowerCase().indexOf(q) >= 0 || d.t.toLowerCase().indexOf(q) >= 0 || d.v.toLowerCase().indexOf(q) >= 0);
    // Options reflect the search text (faceted-browse convention) but not the
    // OTHER active facet filters — picking STATUS must not make VENDOR's own
    // list shrink to only what's left after that pick.
    const options = {
      status: [...new Set(searched.map((d: any) => d.st))].sort(),
      vendor: [...new Set(searched.map((d: any) => d.v).filter(Boolean))].sort(),
      reviewer: [...new Set(searched.map((d: any) => d.rev).filter(Boolean))].sort(),
    };
    const rows = searched
      .filter((d: any) => !docFStatus || d.st === docFStatus)
      .filter((d: any) => !docFVendor || d.v === docFVendor)
      .filter((d: any) => !docFReviewer || d.rev === docFReviewer);
    const mapped = rows.map((d: any) =>
      Object.assign({}, d, {
        // Unguarded, an unknown status crashes the whole documents list.
        pillBg: (pill[d.st] || pill.queue)[0],
        pillC: (pill[d.st] || pill.queue)[1],
        // Every real document (including already-extracted ones, widened
        // 2026-08-26) is removable from this menu now — the destructive
        // confirm dialog (docDeleteId) is the real safety gate, not hiding
        // the button. Only the offline/demo fallback row (no `id`) has
        // nothing to delete.
        canRemove: !!d.id,
        menuOpenHere: this.state.docMenuOpenId === d.id,
        menuOpen: (e: any) => {
          e.stopPropagation(); // sits inside the row's own onClick=open
          const r = e.currentTarget.getBoundingClientRect();
          if (this.state.docMenuOpenId === d.id) {
            this.setState({ docMenuOpenId: null });
          } else {
            this.setState({ docMenuOpenId: d.id, docMenuAt: { x: r.right, y: r.bottom + 4 } });
          }
        },
        remove: (e: any) => {
          e.stopPropagation();
          if (d.id) this.confirmDeleteDocument(d.id, d.no);
        },
        open: () => {
          if (!d.id) {
            // The offline/demo fallback row above carries no real id — fall
            // back to whatever document is actually loaded, if any, rather
            // than routing to an id-less workspace URL.
            const fallbackId = this.state.activeDoc?.id ?? this.liveDocId;
            if (fallbackId) this.openDocument(fallbackId);
            else this.toast("NO DOCUMENT TO OPEN");
            return;
          }
          // A "queue"/"fail" row has no image and no characteristics — opening
          // it used to land on a silently blank workspace with zero way back.
          if (d.st === "queue") {
            this.toast("FINISH CHOOSING A METHOD FOR THIS UPLOAD, OR REMOVE IT FROM THE UPLOAD DIALOG");
            return;
          }
          if (d.st === "fail") {
            this.toast("EXTRACTION FAILED FOR THIS DRAWING — USE RETRY, OR RE-UPLOAD");
            return;
          }
          this.openDocument(d.id);
        },
        retry: (e: any) => {
          e.stopPropagation(); // sits inside the row's own onClick=open
          if (d.id) this.retryExtract(d.id);
        },
      }),
    );
    return { rows: mapped, options };
  }

  // Upload-dialog bindings. Split out of renderVals to keep that method readable.
  uploadVals(): any {
    const s = this.state;
    const a = s.upAnalysis;
    const pages: any[] = a?.pages || [];
    const rec = a?.recommended || "vector";
    const vector = a?.isPdf && pages[0]?.kind === "vector";
    const items = pages[0]?.textItems ?? 0;
    // Say what it means, not what the parser saw. The dropzone already ships
    // this app's plain word for a vector PDF: "DIGITAL CAD PDF".
    const evidence = !a?.isPdf
      ? "AN IMAGE, NOT A PDF · READ BY IMAGE RECOGNITION · ~5s PER SHEET"
      : a?.unsure
        ? `ONLY ${items} TEXT ITEMS — THIS MAY BE A SCAN WITH A TYPED TITLE BLOCK · PICK ONE`
        : vector
          ? `DIGITAL CAD PDF · ${items} TEXT ITEMS COME OUT EXACT · INSTANT`
          : "NO TEXT IN THIS PDF — IT'S A PICTURE OF A DRAWING · ~5s PER SHEET";
    return {
      upPhase: s.upPhase,
      upErr: s.upErr,
      upIsReview: s.upPhase === "review",
      upIsAnalyzing: s.upPhase === "analyzing",
      upIsFailed: s.upPhase === "failed",
      upIsPaywalled: s.upPhase === "paywall",
      paywallMsg: s.paywallMsg,
      startCheckout: this.startCheckout.bind(this),
      upIsRunning: s.upPhase === "running",
      upPages: pages,
      upPageCount: a?.pageCount || 0,
      upMultiPage: (a?.pageCount || 0) > 1,
      upHiddenPages: Math.max(0, (a?.pageCount || 0) - (a?.thumbCap || 12)),
      upExtraFiles: a?.extraFiles || 0,
      upEvidence: evidence,
      upUnsure: !!a?.unsure,
      upRecommended: rec,
      upMethod: s.upMethod,
      upMethodBg: {
        vector: s.upMethod === "vector" ? "var(--ink)" : "var(--panel)",
        ocr: s.upMethod === "ocr" ? "var(--ink)" : "var(--panel)",
      },
      upMethodC: {
        vector: s.upMethod === "vector" ? "var(--panel)" : "var(--ink2)",
        ocr: s.upMethod === "ocr" ? "var(--panel)" : "var(--ink2)",
      },
      // Only PDFs with real text can be read exactly; don't offer it otherwise.
      upCanVector: !!vector,
      setUpMethod: {
        vector: () => this.setState({ upMethod: "vector" }),
        ocr: () => this.setState({ upMethod: "ocr" }),
      },
      upConfirmLabel: (a?.pageCount || 0) > 1 ? `Extract sheet 1 of ${a.pageCount} →` : "Extract →",
      // Choosing image recognition on a digital PDF is a real downgrade, not a
      // preference: it costs ~5s a sheet and hands back fuzzier values that
      // land in the review queue. Name the consequence before doing it.
      runExtract: () => {
        if (this.state.upMethod === "ocr" && vector) this.setState({ confirmOcr: true });
        else this.startExtract();
      },
      confirmOcrOpen: s.confirmOcr,
      confirmOcrItems: String(items),
      closeConfirmOcr: () => this.setState({ confirmOcr: false }),
      howReadInfoOpen: s.howReadInfoOpen,
      openHowReadInfo: () => this.setState({ howReadInfoOpen: true }),
      closeHowReadInfo: () => this.setState({ howReadInfoOpen: false }),
      overrideOcr: () => this.startExtract(),
      // A queued shell exists on the server the moment we analyze, and a real
      // extraction job is running once the method is confirmed — an
      // accidental backdrop click must not silently abandon either.
      upLocked: s.upPhase === "review" || s.upPhase === "analyzing" || s.upPhase === "running",
    };
  }
  // MATERIALS tab bindings (detected tables). Split out of renderVals.
  materialsVals(): any {
    const s = this.state;
    return {
      panelTab: s.panelTab,
      partNotFound: s.partNotFound,
      dismissPartNotFound: () => this.setState({ partNotFound: null }),
      // Keep the CHARACTERISTICS/MATERIALS tabs and the BALLOON/TABLE/TITLE
      // scope selector in sync either way this is clicked — otherwise the
      // canvas can end up highlighting a region the visible tab disagrees with.
      setPanelTab: {
        chars: () => {
          if (s.reorderMode) this.toggleReorderMode();
          this.setRegionScope(s.regionScope === "title" ? "title" : "balloon");
        },
        materials: () => {
          if (s.reorderMode) this.toggleReorderMode();
          this.setRegionScope("table");
        },
      },
      tableCount: s.tables.length,
      tables: s.tables.map((t) => {
        const isBom = /BILL|MATERIAL/i.test(t.title);
        return {
          title: t.title,
          headers: t.headers,
          rows: t.rows.map((row) =>
            row.map((cell, ci) => ({
              text: cell,
              // Only a BOM-style table's first column is a part mark; a
              // generic summary table's first column is just a row number.
              clickable: isBom && ci === 0 && !!cell.trim(),
              go: () => {
                // Real column output is coarse ("1 m314") — pull the
                // alphanumeric mark out rather than searching the whole cell.
                const m = cell.match(/[A-Za-z]+\d+/);
                this.goToPart(m ? m[0] : cell.trim());
              },
            })),
          ),
        };
      }),
    };
  }
  // Find-bar bindings. Split out of renderVals to keep that method readable.
  searchVals(): any {
    const s = this.state;
    const q = s.searchQ.trim();
    const hits = s.searchOpen && q ? this.searchHits() : [];
    const already = hits.filter((l) => {
      const cx = l.cx,
        cy = l.cy;
      return s.chars.some((c) => Math.hypot(c.box[0] + c.box[2] / 2 - cx, c.box[1] + c.box[3] / 2 - cy) < 34);
    }).length;
    const dims = hits.filter((l) => !!parseDrawingCallout(l.text)).length;
    return {
      searchOpen: s.searchOpen,
      searchQ: s.searchQ,
      searchScope: s.searchScope,
      searchOnly: s.searchOnly,
      searchWarming: s.ocrWarming,
      searchReady: !!s.ocrLines,
      searchHitCount: hits.length,
      searchNewCount: hits.length - already,
      // Broken out so "12 matches" can't hide "9 dimensions + 3 text".
      searchDimCount: dims,
      searchTxtCount: hits.length - dims,
      searchHasQuery: !!q,
      openSearch: () => {
        this.setState({ searchOpen: true });
        this.loadOcrLines();
      },
      closeSearch: () => this.setState({ searchOpen: false, searchQ: "", searchOnly: false }),
      onSearchQ: (e: any) => this.setState({ searchQ: e.target.value }),
      setSearchScope: {
        dims: () => this.setState({ searchScope: "dims" }),
        all: () => this.setState({ searchScope: "all" }),
      },
      toggleSearchOnly: () => this.setState({ searchOnly: !s.searchOnly }),
      runSearch: () => this.runSearch(),
      searchKey: (e: any) => {
        if (e.key === "Enter") this.runSearch();
        if (e.key === "Escape") this.setState({ searchOpen: false, searchQ: "", searchOnly: false });
      },
    };
  }
  renderVals(): any {
    const s = this.state;
    const z = this.zoomV();
    const active = this.props.screen;
    const winW = s.winW;
    const isNarrow = winW < 1024;
    const isMobile = winW < 680;
    const effMin = s.railMin || isNarrow;
    const ad = s.activeDoc;
    const docW = this.docW(); // per-CURRENT-SHEET dims — see the method's own comment
    const docH = this.docH();
    const isSampleDoc = !ad || ad.isSample;
    const A = "var(--blue-wash)";
    const railBg: any = {};
    const nav: any = {};
    ["dashboard", "documents", "review", "exports", "projects", "settings"].forEach((k) => {
      railBg[k] = active === k ? A : "transparent";
      nav[k] = () => this.goScreen(k);
    });
    // Workspace is no longer a rail destination (opened only via a document);
    // it's a Documents detail surface, so light Documents while it's active.
    if (active === "workspace") railBg.documents = A;
    const vDone = s.chars.filter((c) => c.st === "verified").length;
    const needsN = s.chars.filter((c) => this.needs(c)).length;
    const editedN = s.chars.filter((c) => c.st === "edited").length;
    // Sheet-scoped counterparts for the panel's filter chips — those chips
    // filter `rows` (already sheet-scoped, see visible()), so their own
    // counts must match what's actually shown, not the whole document's.
    const sheetChars = s.chars.filter((c) => c.sheet === s.sheet);
    const sheetCharCount = sheetChars.length;
    const sheetNeedsN = sheetChars.filter((c) => this.needs(c)).length;
    const sheetEditedN = sheetChars.filter((c) => c.st === "edited").length;
    const sheetVerifiedN = sheetChars.filter((c) => c.st === "verified").length;
    const avgConf = s.chars.length ? Math.round((s.chars.reduce((a, c) => a + c.conf, 0) / s.chars.length) * 1000) / 10 : 0;
    const primaryNo = ad?.drgNo || (s.docsData || []).find((d: any) => d.id === this.liveDocId)?.no || "";
    const stMap: Record<string, string[]> = { verified: ["✓", "var(--pass)", "verified"], edited: ["✎", "var(--blue)", "edited"], auto: ["●", "var(--ink4)", "auto"] };
    const visible = this.visible();
    const rows = visible.map((c) => {
      const st = stMap[c.st];
      const col = this.uiCol(c);
      const sel = c.id === s.selId || s.multi.indexOf(c.id) >= 0;
      return {
        id: c.id,
        h: this.rowH(),
        nn: (c.n < 10 ? "0" : "") + c.n,
        type: c.type,
        val: c.raw && c.st === "auto" && c.conf < 0.8 ? c.raw + " ?" : this.disp(c),
        valColor: c.raw && c.st === "auto" && c.conf < 0.8 ? "var(--fail)" : "var(--ink)",
        unit: c.unit === "mm" ? "mm" : "",
        s2: c.sheet === 2,
        conf: c.conf.toFixed(2),
        confColor: col,
        confW: Math.round(c.conf * 100),
        border: col,
        bg: sel ? "var(--blue-wash)" : c.id === s.hovId ? "var(--wash)" : "var(--panel)",
        stG: st[0],
        stC: st[1],
        stT: st[2],
        isEdit: c.id === s.editId,
        select: () => this.selectChar(c.id),
        edit: () => this.startEdit(c.id),
        verify: (e: React.MouseEvent) => {
          e.stopPropagation();
          this.verify(c.id);
        },
        over: () => this.setState({ hovId: c.id }),
        out: () => this.setState({ hovId: null }),
        remove: (e: React.MouseEvent) => {
          e.stopPropagation();
          this.removeChar(c.id);
        },
      };
    });
    const editC = s.chars.find((c) => c.id === s.editId);
    const chipOn = (f: string) => s.filter === f;
    const chipBg: any = {},
      chipC: any = {};
    ["all", "needs", "edited", "verified"].forEach((f) => {
      chipBg[f] = chipOn(f) ? "var(--ink)" : "var(--wash)";
      chipC[f] = chipOn(f) ? "var(--panel)" : "var(--ink2)";
    });
    const regionScopeBg: any = {},
      regionScopeC: any = {};
    (["balloon", "table", "title"] as const).forEach((sc) => {
      const on = s.regionScope === sc;
      regionScopeBg[sc] = on ? "var(--ink)" : "var(--panel)";
      regionScopeC[sc] = on ? "var(--panel)" : "var(--ink2)";
    });
    // "Choose what to extract" — multi-select, unlike regionScope's exclusive
    // tabs above, so build a per-category checked flag instead of one active key.
    const extractCatOn: any = {};
    CATEGORIES.forEach((cat) => {
      extractCatOn[cat] = !s.extractCats.length || s.extractCats.includes(cat);
    });
    const titleInfo = s.regionScope === "title" ? this.titleRegionInfo() : { bbox: null, lines: [], fields: {} as TitleFields };
    const viewsLive = this.liveViews();
    const toolBg: any = {},
      toolC: any = {};
    ["select", "pan", "add", "lasso", "renum", "measure"].forEach((t) => {
      const on = s.tool === t;
      toolBg[t] = on ? "rgba(242,92,5,0.12)" : "transparent";
      toolC[t] = on ? "#F25C05" : "var(--ink2)";
    });
    const tools: any = {
      select: () => this.setState({ tool: "select" }),
      pan: () => this.setState({ tool: "pan" }),
      add: () => this.setState({ tool: "add" }),
      lasso: () => this.setState({ tool: "lasso" }),
      renum: () => this.renumber(),
      measure: () => {
        this.setState({ tool: "measure" });
        this.toast("DRAG ACROSS THE DRAWING TO MEASURE");
      },
    };
    const viewBg: any = {},
      viewC: any = {};
    ["balloons", "boxes", "raw"].forEach((vv) => {
      const on = s.view === vv;
      viewBg[vv] = on ? "var(--ink)" : "var(--panel)";
      viewC[vv] = on ? "var(--panel)" : "var(--ink2)";
    });
    const setView: any = {
      balloons: () => this.setState({ view: "balloons" }),
      boxes: () => this.setState({ view: "boxes" }),
      raw: () => this.setState({ view: "raw" }),
    };
    const reviewDocs = this.reviewDocsList();
    const reviewTotal = reviewDocs.reduce((n: number, d: any) => n + (d.needsReview || 0), 0);
    const qRows = reviewDocs.map((d: any, i: number) => ({
      key: d.id,
      no: d.no,
      t: d.t,
      v: d.v,
      sh: d.sh,
      needsReview: d.needsReview,
      thumbHref: d.hasImage ? `/api/documents/${d.id}/image?page=1` : null,
      sel: i === s.reviewSel,
      bg: i === s.reviewSel ? "var(--blue-wash)" : "var(--panel)",
      ring: i === s.reviewSel ? "0 0 0 2px var(--blue)" : "0 0 0 1px var(--alloy)",
      open: () => this.openDocument(d.id),
    }));
    const pItems = this.palItems().map((p, i) => ({
      t: p.t,
      k: p.k,
      bg: i === s.pIdx ? "var(--blue-wash)" : "transparent",
      run: () => {
        this.setState({ palOpen: false, pq: "" });
        p.run();
      },
      over: () => this.setState({ pIdx: i }),
    }));
    const jobs = s.jobs.map((j) => {
      const segs = ["LOCATE", "READ", "PARSE", "BALLOON"];
      const o: any = { doc: j.doc, vendor: j.vendor, cur: segs[j.stage] + " " + j.pct + "%" };
      ["s1", "s2", "s3", "s4"].forEach((k, i) => {
        o[k] = i < j.stage ? "var(--ink)" : i === j.stage ? "var(--blue)" : "var(--track)";
      });
      return o;
    });
    const tplBg: any = {},
      tplBd: any = {};
    ["pdf", "xls", "fai", "custom"].forEach((t) => {
      const on = s.tpl === t;
      tplBg[t] = on ? "var(--blue-wash)" : "var(--panel)";
      tplBd[t] = on ? "2px solid var(--blue)" : "1px solid var(--alloy)";
    });
    const setTpl: any = {
      pdf: () => this.setState({ tpl: "pdf" }),
      xls: () => this.setState({ tpl: "xls" }),
      fai: () => this.setState({ tpl: "fai" }),
      custom: () => this.setState({ tpl: "custom" }),
    };
    // WITH BALLOONS / WITHOUT export choice — only meaningful for an
    // image-backed drawing PDF (sample/demo docs export a characteristic
    // table where balloons don't apply). effBalloons keeps a stale WITHOUT
    // selection from leaking onto a doc where the toggle isn't shown.
    const expHasImage = !!(ad && ad.hasImage);
    const expToggleOn = s.tpl === "pdf" && expHasImage;
    const effBalloons = expToggleOn ? s.expBalloons : true;
    const balBg: any = { with: s.expBalloons ? "var(--ink)" : "var(--panel)", without: !s.expBalloons ? "var(--ink)" : "var(--panel)" };
    const balC: any = { with: s.expBalloons ? "var(--panel)" : "var(--ink2)", without: !s.expBalloons ? "var(--panel)" : "var(--ink2)" };
    const setBalloons = {
      on: () => this.setState({ expBalloons: true }),
      off: () => this.setState({ expBalloons: false }),
    };
    const numBg: any = {},
      numDot: any = {};
    ["raster", "view", "manual"].forEach((n) => {
      const on = s.numScheme === n;
      numBg[n] = on ? "var(--blue-wash)" : "var(--panel)";
      numDot[n] = on ? "var(--blue)" : "var(--panel)";
    });
    const setNum: any = {
      raster: () => { this.setState({ numScheme: "raster" }); this.apiSend("/api/settings", "PATCH", { numberingScheme: "raster" }); },
      view: () => { this.setState({ numScheme: "view" }); this.apiSend("/api/settings", "PATCH", { numberingScheme: "view" }); },
      manual: () => { this.setState({ numScheme: "manual" }); this.apiSend("/api/settings", "PATCH", { numberingScheme: "manual" }); },
    };
    const shape = this.shapeV();
    const shapeBg: any = {},
      shapeC: any = {};
    [["circle"], ["hex"]].forEach(([k]) => {
      const on = (k === "hex" ? "hexagon" : "circle") === shape;
      shapeBg[k] = on ? "var(--ink)" : "var(--panel)";
      shapeC[k] = on ? "var(--panel)" : "var(--ink2)";
    });
    const setShape: any = {
      circle: () => { this.setState({ shapeOv: "circle" }); this.apiSend("/api/settings", "PATCH", { balloonShape: "circle" }); },
      hex: () => { this.setState({ shapeOv: "hexagon" }); this.apiSend("/api/settings", "PATCH", { balloonShape: "hexagon" }); },
    };
    const sizeBg: any = {},
      sizeC: any = {};
    ["S", "M", "L"].forEach((k) => {
      const on = s.balSize === k;
      sizeBg[k] = on ? "var(--ink)" : "var(--panel)";
      sizeC[k] = on ? "var(--panel)" : "var(--ink2)";
    });
    const setSize: any = {
      S: () => { this.setState({ balSize: "S" }); this.apiSend("/api/settings", "PATCH", { balloonSize: "S" }); },
      M: () => { this.setState({ balSize: "M" }); this.apiSend("/api/settings", "PATCH", { balloonSize: "M" }); },
      L: () => { this.setState({ balSize: "L" }); this.apiSend("/api/settings", "PATCH", { balloonSize: "L" }); },
    };
    const E = React.createElement;
    const sampleBalloon = E("svg", { width: 64, height: 64, viewBox: "0 0 64 64" }, [
      shape === "hexagon"
        ? E("polygon", { key: "p", points: this.hexPts(32, 32, this.balR() + 3), fill: "#FFFFFF", stroke: "#F25C05", strokeWidth: 2 })
        : E("circle", { key: "c", cx: 32, cy: 32, r: this.balR() + 3, fill: "#FFFFFF", stroke: "#F25C05", strokeWidth: 2 }),
      E("text", { key: "t", x: 32, y: 37, textAnchor: "middle", fill: "#10161B", style: { font: "600 15px 'IBM Plex Mono',monospace" } }, "12"),
    ]);
    const st = s.upStage;
    const stC = (i: number) => (st > i ? "var(--ink)" : st === i ? "#F25C05" : "var(--ink4)");
    const docList = this.docsList();
    return {
      railW: effMin ? 54 : 200,
      railLabelDisp: effMin ? "none" : "block",
      collapseGlyph: effMin ? "»" : "«",
      collapseRail: () => this.setState({ railMin: !s.railMin }),
      winW,
      isNarrow,
      isMobile,
      dashCols: isNarrow ? "1fr" : "1fr 1.35fr",
      expCols: isNarrow ? "1fr" : "300px 1fr",
      projCols: isMobile ? "1fr" : "1fr 1fr",
      panelOpen: s.panelOpen,
      togglePanel: () => this.setState({ panelOpen: !s.panelOpen }),
      closePanel: () => this.setState({ panelOpen: false }),
      nav,
      railBg,
      queueBadge: String(reviewTotal),
      openPalette: () => this.setState({ palOpen: true, pq: "", pIdx: 0 }, () => { const el = this.palRef.current; if (el) el.focus(); }),
      isWorkspace: active === "workspace",
      isDashboard: active === "dashboard",
      isDocuments: active === "documents",
      isReview: active === "review",
      isExports: active === "exports",
      isProjects: active === "projects",
      isSettings: active === "settings",
      saved: s.saved,
      vDone,
      vTotal: s.chars.length,
      tools,
      toolBg,
      toolC,
      doUndo: () => this.doUndo(),
      wrapRef: this.wrapRef,
      svgRef: this.svgRef,
      listRef: this.listRef,
      eRef: this.eRef,
      palRef: this.palRef,
      fileRef: this.fileRef,
      cw: Math.round(docW * z) + 80 + "px",
      ch: Math.round(docH * z) + 80 + "px",
      zoomT: "scale(" + z + ")",
      canvasCursor: s.tool === "pan" ? "grab" : s.tool === "select" ? "default" : "crosshair",
      onSvgDown: (e: React.MouseEvent) => this.onSvgDown(e),
      // Lasso "Select" vs. "Research & Balloon" popup — see lassoChoice's
      // comment on the state type + commitLassoSelect/commitLassoResearch/
      // dismissLassoChoice above.
      lassoChoice: s.lassoChoice,
      commitLassoSelect: () => this.commitLassoSelect(),
      commitLassoResearch: () => this.commitLassoResearch(),
      dismissLassoChoice: () => this.dismissLassoChoice(),
      docW,
      docH,
      isSampleDoc,
      hasDoc: !!ad,
      docLoading: s.docLoading,
      canvasImageUrl: ad?.hasImage ? `/api/documents/${ad.id}/image?page=${s.sheet}` : null,
      // Loading whenever there's an image to show that hasn't finished (or
      // errored) yet — comparing against imgLoadedUrl means a doc/sheet
      // switch is automatically "loading" again with no separate reset, and
      // a cached/already-loaded url doesn't spuriously show the loader.
      imgLoading: !!ad?.hasImage && s.imgLoadedUrl !== `/api/documents/${ad?.id}/image?page=${s.sheet}`,
      onImageLoad: () => this.setState({ imgLoadedUrl: `/api/documents/${ad?.id}/image?page=${s.sheet}` }),
      // A missing/broken image should stop the spinner too, not spin forever.
      onImageError: () => this.setState({ imgLoadedUrl: `/api/documents/${ad?.id}/image?page=${s.sheet}` }),
      canRecheck: !!(ad && ad.hasImage),
      rechecking: s.rechecking,
      recheckMissed: () => this.recheck("missed", undefined, this.wantTextScope()),
      recheckFull: () => this.recheck("full", undefined, this.wantTextScope()),
      ...this.searchVals(),
      ...this.materialsVals(),
      workDrg: ad?.drgNo || "SPW-2214-A",
      // State-preserving return to the open drawing (rail no longer has Workspace).
      // Explicit binding — gating on workDrg would show a bogus back button (it
      // falls back to the demo drg when no doc is open).
      backToDoc: ad ? { drgNo: ad.drgNo, run: () => this.openDocument(ad.id) } : null,
      workTitle: ad?.title || "Bearing Housing Flange",
      workRev: ad?.revision || "REV C",
      workSheets: ad?.sheets || (isSampleDoc ? 2 : 1),
      sheet1Show: isSampleDoc && s.sheet === 1,
      sheet2Show: isSampleDoc && s.sheet === 2,
      overlay: this.buildOverlay({}),
      rows,
      // Chip counts describe THIS SHEET's rows (they filter `rows` below) —
      // deliberately separate from needsN/editedN/vDone, which stay
      // whole-document (the toolbar's overall verify progress and "Verify
      // all" action operate across every sheet, not just the one showing).
      cAll: String(sheetCharCount),
      cNeeds: String(sheetNeedsN),
      cEdited: String(sheetEditedN),
      cVerified: String(sheetVerifiedN),
      setFilter: {
        all: () => this.setState({ filter: "all" }),
        needs: () => this.setState({ filter: "needs" }),
        edited: () => this.setState({ filter: "edited" }),
        verified: () => this.setState({ filter: "verified" }),
      },
      chipBg,
      chipC,
      regionScope: s.regionScope,
      setRegionScope: {
        balloon: () => this.setRegionScope("balloon"),
        table: () => this.setRegionScope("table"),
        title: () => this.setRegionScope("title"),
      },
      regionScopeBg,
      regionScopeC,
      extractCategories: CATEGORIES,
      extractCatOn,
      toggleExtractCat: (cat: string) => this.toggleExtractCat(cat),
      titleWarming: s.regionScope === "title" && s.ocrWarming,
      titleLines: titleInfo.lines,
      titleFields: titleInfo.fields,
      titleFieldEntries: Object.entries(titleInfo.fields).filter(([, v]) => !!v) as [string, string][],
      applyTitleFields: () => this.applyTitleFields(titleInfo.fields),
      reorderMode: s.reorderMode,
      toggleReorderMode: () => this.toggleReorderMode(),
      reorderWarming: s.reorderMode && s.ocrWarming,
      reorderViews: viewsLive.map((v, i) => ({ id: v.id, label: v.label || `VIEW ${i + 1}`, order: s.viewSel.indexOf(v.id) })),
      toggleViewSelect: (id: string) => this.toggleViewSelect(id),
      clearViewSel: () => this.setState({ viewSel: [] }),
      canApplyOrder: s.viewSel.length >= 2,
      applyViewOrder: () => this.applyViewOrder(),
      reorderTool: s.reorderTool,
      setReorderTool: {
        draw: () => this.setReorderTool("draw"),
        resize: () => this.setReorderTool("resize"),
        split: () => this.setReorderTool("split"),
        delete: () => this.setReorderTool("delete"),
      },
      // Ambient "VIEWS <N>" status — eager (liveViews works off already-
      // loading OCR, not gated behind opening Reorder first) so the count is
      // discoverable on a sheet the user hasn't guessed to click Reorder on.
      viewCount: viewsLive.length,
      viewTooltip:
        viewsLive.length > 1
          ? `${viewsLive.length} views detected — ${viewsLive
              .slice(0, 3)
              .map((v, i) => v.label || `VIEW ${i + 1}`)
              .join(", ")}${viewsLive.length > 3 ? `, +${viewsLive.length - 3} more` : ""} · click Reorder to arrange`
          : "",
      // Callouts not confidently assigned to any current view — only a
      // meaningful concept once ≥2 views actually exist.
      orphanCount: viewsLive.length > 1 ? s.chars.filter((c) => !viewsLive.some((v) => v.id === c.viewId)).length : 0,
      // Surfaced on the export screen too, not just the editor — a
      // below-full-confidence auto-grouping shouldn't be invisible once it
      // leaves the canvas.
      lowConfViewCount: viewsLive.filter((v) => v.confidence < 1).length,
      hasLowConfViews: viewsLive.some((v) => v.confidence < 1),
      sortBg: s.sortConf ? "var(--ink)" : "var(--panel)",
      sortC: s.sortConf ? "var(--panel)" : "var(--ink2)",
      toggleSort: () => this.setState({ sortConf: !s.sortConf }),
      compactBg: this.compactV() ? "var(--ink)" : "var(--panel)",
      compactC: this.compactV() ? "var(--panel)" : "var(--ink2)",
      toggleCompact: () => this.setState({ compact: !this.compactV() }),
      eNom: s.eNom,
      eTp: s.eTp,
      eTm: s.eTm,
      onENom: (e: any) => this.setState({ eNom: e.target.value }),
      onETp: (e: any) => this.setState({ eTp: e.target.value }),
      onETm: (e: any) => this.setState({ eTm: e.target.value }),
      onEditKey: (e: any) => {
        if (e.key === "Enter") this.commitEdit();
        else if (e.key === "Escape") this.setState({ editId: null });
      },
      commitEdit: () => this.commitEdit(),
      cancelEdit: () => this.setState({ editId: null }),
      editShowTols: !!(editC && editC.disp == null),
      needsLabel: needsN > 0 ? needsN + " NEED REVIEW" : "NOTHING NEEDS REVIEW",
      needsLabelC: needsN > 0 ? "var(--warn-text)" : "var(--pass)",
      vPct: Math.round((vDone / s.chars.length) * 100),
      notAllDone: vDone < s.chars.length,
      allDone: vDone >= s.chars.length,
      verifyAll: () => this.verifyAll(),
      verifyLabel: needsN > 0 ? "Verify all — " + needsN + " need review" : "Verify all ⏎",
      vaBg: needsN > 0 ? "var(--panel)" : "#F25C05",
      vaC: needsN > 0 ? "var(--warn-text)" : "#FFFFFF",
      vaBorder: needsN > 0 ? "1.5px solid var(--warn)" : "none",
      prevSheet: () => this.setSheet(Math.max(1, s.sheet - 1)),
      nextSheet: () => this.setSheet(Math.min(ad?.sheets || 1, s.sheet + 1)),
      sheetLabel: "SHEET " + s.sheet + "/" + (ad?.sheets || 1),
      setView,
      viewBg,
      viewC,
      zoomOut: () => this.zoomStep(-1),
      zoomIn: () => this.zoomStep(1),
      zoomFitBtn: () => this.zoomFit(),
      zoomPct: Math.round(z * 100) + "%",
      palOpen: s.palOpen,
      closePalette: () => this.setState({ palOpen: false }),
      stopClick: (e: React.MouseEvent) => e.stopPropagation(),
      pq: s.pq,
      onPq: (e: any) => this.setState({ pq: e.target.value, pIdx: 0 }),
      pItems,
      upOpen: s.upOpen,
      closeUpload: () => this.closeUpload(),
      cancelUpload: () => this.cancelUpload(),
      openUpload: () => this.openUpload(),
      upEmpty: s.upPhase === "empty",
      // The staged progress bar belongs to the pipeline only. Analyzing,
      // choosing a method, and failing are their own states.
      upHasFiles: s.upPhase === "running" || s.upPhase === "done",
      upFiles: s.upFiles,
      onDrop: (e: any) => {
        e.preventDefault();
        const files: File[] = [...(e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files : [])];
        if (!files.length) {
          this.setUpFiles(["SPW-2214-A.pdf"]);
          this.postUpload({ sample: true });
          return;
        }
        this.uploadFiles(files);
      },
      onDragOver: (e: any) => e.preventDefault(),
      pickFiles: () => {
        const el = this.fileRef.current;
        if (el) el.click();
      },
      onFilePick: (e: any) => {
        const files: File[] = [...(e.target.files || [])];
        if (!files.length) return;
        this.uploadFiles(files);
      },
      useSample: () => {
        this.setUpFiles(["SPW-2214-A.pdf"]);
        this.postUpload({ sample: true });
      },
      upProj: "—",
      upSheets: s.upAnalysis?.pageCount ? String(s.upAnalysis.pageCount) : st >= 2 ? "1" : "—",
      upSt: { a: stC(0), b: stC(1), c: stC(2), d: stC(3) },
      upBarW: Math.min(100, Math.round(((st + 1) / 4.6) * 100)),
      upStatus: st >= 4 ? "DONE — EXTRACTION COMPLETE" : st >= 0 ? "PROCESSING — " + ["LOCATE", "READ", "PARSE", "BALLOON"][Math.min(st, 3)] + "…" : "",
      upDone: st >= 4,
      fromUpload: () => this.fromUpload(),
      ...this.uploadVals(),
      confirmOpen: s.confirmOpen,
      confirmNeeds: String(needsN),
      closeConfirm: () => this.setState({ confirmOpen: false }),
      overrideVerify: () => this.overrideVerify(),
      docDeleteOpen: !!s.docDeleteId,
      docDeleteLabel: s.docDeleteLabel,
      closeDeleteDocument: () => this.closeDeleteDocument(),
      confirmDeleteDocumentGo: () => {
        if (s.docDeleteId) this.removeDocument(s.docDeleteId);
      },
      toastShow: !!s.toast,
      toastMsg: s.toast || "",
      jobs,
      today: this.todayLabel(),
      hasUploads: s.hasUploads,
      queueCount: String(reviewTotal),
      queueMeta: reviewDocs.length ? reviewDocs.length + (reviewDocs.length === 1 ? " DOC" : " DOCS") : "ALL CLEAR",
      accuracy: { docNo: primaryNo, total: s.chars.length, verified: vDone, edited: editedN, avgConf, hasData: s.chars.length > 0 },
      recents: (s.docsData || [])
        .filter((d: any) => d.st === "ok")
        .slice(0, 4)
        .map((d: any) => ({ doc: d.no, meta: d.ch + " CHARS · " + d.sh + (Number(d.sh) === 1 ? " SHEET" : " SHEETS"), by: (d.rev || "—") + " · " + (d.up || "") })),
      docQuery: s.docQuery,
      onDocQuery: (e: any) => this.setState({ docQuery: e.target.value }),
      docs: docList.rows,
      docCount: String(docList.rows.length),
      docMenuAt: s.docMenuAt,
      closeDocMenu: () => this.setState({ docMenuOpenId: null }),
      docFStatus: s.docFStatus,
      docFVendor: s.docFVendor,
      docFReviewer: s.docFReviewer,
      docFilterOptions: docList.options,
      onDocFStatus: (e: any) => this.setState({ docFStatus: e.target.value }),
      onDocFVendor: (e: any) => this.setState({ docFVendor: e.target.value }),
      onDocFReviewer: (e: any) => this.setState({ docFReviewer: e.target.value }),
      clearDocFilters: () => this.setState({ docFStatus: "", docFVendor: "", docFReviewer: "" }),
      qRows,
      qTotal: String(reviewTotal),
      qDocCount: reviewDocs.length,
      qCleared: String(s.cleared),
      qEmpty: reviewDocs.length === 0,
      qNotEmpty: reviewDocs.length > 0,
      tplBg,
      tplBd,
      setTpl,
      exportNow: () => this.exportNow(),
      prevPdf: s.tpl === "pdf",
      prevXls: s.tpl === "xls",
      prevFai: s.tpl === "fai",
      prevCustom: s.tpl === "custom",
      exportOverlay: effBalloons ? this.buildOverlay({ static: true, sheet: 1, r: 12 }) : null,
      // Surfaced on the Exports screen so the EXTRACT filter (set back in the
      // workspace, not visible from here) isn't silently applied — the user
      // asked to "make sure" it's exported, which means confirmable, not just
      // functionally wired. Empty string when unfiltered — nothing to show.
      expCatFilter: s.extractCats.length ? s.extractCats.join(", ") : "",
      expShowBalloonToggle: expToggleOn,
      expBalloonsOn: s.expBalloons,
      balBg,
      balC,
      setBalloons,
      hist: s.hist,
      exportStamp: "VERIFIED BY " + (s.sessionUser?.name || "A. Iyer").toUpperCase() + " · " + vDone + "/" + s.chars.length + " · " + (ad?.drgNo || primaryNo || "—") + (ad?.revision ? " " + ad.revision : ""),
      numBg,
      numDot,
      setNum,
      shapeBg,
      shapeC,
      setShape,
      sizeBg,
      sizeC,
      setSize,
      sampleBalloon,
      openRfq: () => this.toast("OPENS IN VERNIER RFQ MODULE ↗"),
      team: this.state.teamData || FALLBACK_TEAM,
      isAccount: this.state.isAccount,
      manageBilling: this.manageBilling.bind(this),
      onboarded: this.state.onboarded,
      dismissOnboard: () => {
        try {
          localStorage.setItem("vernier_onboarded", "1");
        } catch {
          /* ignore */
        }
        this.setState({ onboarded: true });
      },
      userName: this.state.sessionUser?.name || "Ananya Iyer",
      userInitials: this.state.sessionUser?.initials || "AI",
      userRole: this.state.sessionUser ? ROLE_LABEL[this.state.sessionUser.role] || this.state.sessionUser.role : "QC Engineer",
      signOut: () => this.signOut(),
      theme: this.themeV(),
      themeGlyph: this.themeV() === "dark" ? "☀" : "☾",
      toggleTheme: () => { const t = this.themeV() === "dark" ? "light" : "dark"; this.setState({ themeOv: t }); this.apiSend("/api/settings", "PATCH", { theme: t }); },
      themeBg: { light: this.themeV() === "light" ? "var(--ink)" : "var(--panel)", dark: this.themeV() === "dark" ? "var(--ink)" : "var(--panel)" },
      themeC: { light: this.themeV() === "light" ? "var(--panel)" : "var(--ink2)", dark: this.themeV() === "dark" ? "var(--panel)" : "var(--ink2)" },
      setTheme: {
        light: () => { this.setState({ themeOv: "light" }); this.apiSend("/api/settings", "PATCH", { theme: "light" }); },
        dark: () => { this.setState({ themeOv: "dark" }); this.apiSend("/api/settings", "PATCH", { theme: "dark" }); },
      },
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div data-theme={v.theme} style={sx("display:flex;height:100vh;width:100vw;overflow:hidden;background:var(--surface)")}>
        <HiddenDefs />
        {renderRail(v)}
        {v.isWorkspace && renderWorkspace(v)}
        {v.isDashboard && renderDashboard(v)}
        {v.isDocuments && renderDocuments(v)}
        {v.isReview && renderReview(v)}
        {v.isExports && renderExports(v)}
        {v.isProjects && renderProjects(v)}
        {v.isSettings && renderSettings(v)}
        {renderModals(v)}
      </div>
    );
  }
}
