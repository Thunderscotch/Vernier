"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  motion,
  MotionValue,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";

const ROWS = [
  { n: 1, v: "25.0 ±0.5", src: "CMM" },
  { n: 2, v: "Ø12.0 H7", src: "PLUG GA" },
  { n: 3, v: "5.0 ±0.1", src: "CALIPER" },
  { n: 4, v: "R8 MAX", src: "VISUAL" },
  { n: 5, v: "Ra 1.6", src: "SURF GA" },
];

const TYPES = ["DIA", "THD", "GD&T", "LIN", "SRF"];

const GATES = [
  { label: "LOCATED", sub: "sheet 1 of 2 read" },
  { label: "OCR / READ", sub: "14 callouts extracted" },
  { label: "PARSED", sub: "typed + confidence scored" },
  { label: "BALLOONED", sub: "numbered in reading order" },
  { label: "VERIFIED", sub: "queued for QC review" },
];

// Station 01 scanning panel — balloon callouts (verbatim from the source design).
const BALLOONS = [
  { n: 1, cx: 52, cy: 88, leader: "M63 92L70 96" },
  { n: 2, cx: 216, cy: 120, leader: "M205 124L182 133" },
  { n: 3, cx: 52, cy: 300, leader: "M63 302L70 300" },
];

function seg(p: number, a: number, b: number) {
  return Math.min(1, Math.max(0, (p - a) / (b - a)));
}

function backOut(t: number) {
  if (t <= 0) return 0.001;
  if (t >= 1) return 1;
  return 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
}

function Kicker({ n, label }: { n: number; label: string }) {
  return (
    <div className="lp-station-kicker">
      <span className="lp-station-num">{n}</span>
      <span>
        STATION {String(n).padStart(2, "0")} &middot; {label}
      </span>
    </div>
  );
}

function CharRow({ row, p, index }: { row: (typeof ROWS)[number]; p: MotionValue<number>; index: number }) {
  const start = 0.18 + index * 0.08;
  const opacity = useTransform(p, [start, start + 0.08], [0, 1]);
  const y = useTransform(p, [start, start + 0.08], [8, 0]);
  return (
    <motion.div className="lp-char-row" style={{ opacity, y }}>
      <b>{row.n}</b>
      <span>{row.v}</span>
      <span>{row.src}</span>
    </motion.div>
  );
}

function Station1({ progress }: { progress: MotionValue<number> }) {
  const svgRef = useRef<SVGSVGElement>(null);

  // Scroll-driven scan: a beam band + leading line sweeps down the sheet, then
  // the three balloons stamp on. Ports the source design's updateS1(p) 1:1.
  const apply = (p: number) => {
    const svg = svgRef.current;
    if (!svg) return;

    const sweep = seg(p, 0.06, 0.5);
    const y = -40 + sweep * 470;
    const visible = sweep > 0 && sweep < 1 ? "1" : "0";

    const beam = svg.querySelector('[data-s1="beam"]');
    if (beam) {
      beam.setAttribute("y", y.toFixed(1));
      beam.setAttribute("opacity", visible);
    }
    const line = svg.querySelector('[data-s1="beamline"]');
    if (line) {
      const ly = (y + 34).toFixed(1);
      line.setAttribute("y1", ly);
      line.setAttribute("y2", ly);
      line.setAttribute("opacity", visible);
    }

    BALLOONS.forEach((b, i) => {
      const el = svg.querySelector(`[data-s1="mb${b.n}"]`);
      if (!el) return;
      const t = seg(p, 0.26 + i * 0.11, 0.32 + i * 0.11);
      const s = Math.max(0.001, backOut(t)).toFixed(3);
      el.setAttribute("opacity", t > 0 ? "1" : "0");
      // Scale about the balloon's circle centre (robust across transform-box).
      el.setAttribute("transform", `translate(${b.cx} ${b.cy}) scale(${s}) translate(${-b.cx} ${-b.cy})`);
    });
  };

  useMotionValueEvent(progress, "change", (v) => apply(v));
  useEffect(() => {
    apply(progress.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="lp-station-stage">
      <div className="lp-wrap lp-station-grid">
        <div>
          <Kicker n={1} label="LOCATE &amp; READ" />
          <h2>Every dimension, found and read.</h2>
          <p>
            Digital CAD PDFs extract exact vector values. Scans run the full OCR pipeline. Either
            way, nothing on the sheet gets skipped.
          </p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, alignItems: "center" }}>
          <div className="lp-sheet-mini">
            <svg ref={svgRef} viewBox="0 0 300 400" role="img" aria-label="Engineering drawing being scanned and ballooned">
              {/* sheet frame */}
              <rect x={14} y={14} width={272} height={372} fill="none" stroke="rgba(16,22,27,.4)" strokeWidth={1} />
              {/* part + boss + bore */}
              <rect x={70} y={80} width={160} height={110} fill="none" stroke="#10161B" strokeWidth={1.3} />
              <circle cx={150} cy={135} r={30} fill="none" stroke="#10161B" strokeWidth={1.3} />
              <circle cx={150} cy={135} r={14} fill="none" stroke="#10161B" strokeWidth={1.3} />
              {/* centrelines */}
              <path d="M150 60V210 M60 135H240" stroke="#2456A6" strokeWidth={0.7} strokeDasharray="10 4 2 4" />
              {/* dimension 25.0 +/-0.5 */}
              <path d="M70 205v14 M230 205v14 M70 214h160" stroke="#10161B" strokeWidth={0.8} fill="none" />
              <text x={150} y={232} textAnchor="middle" fontFamily="'IBM Plex Mono',monospace" fontSize={11} fill="#10161B">
                25.0 &plusmn;0.5
              </text>
              {/* second feature + dimension 5.0 */}
              <rect x={70} y={270} width={160} height={46} fill="none" stroke="#10161B" strokeWidth={1.3} />
              <path d="M240 270h16 M240 316h16 M252 270v46" stroke="#10161B" strokeWidth={0.8} fill="none" />
              <text x={262} y={297} fontFamily="'IBM Plex Mono',monospace" fontSize={11} fill="#10161B">
                5.0
              </text>
              {/* balloons — stamped on by scroll */}
              {BALLOONS.map((b) => (
                <g key={b.n} data-s1={`mb${b.n}`} opacity={0}>
                  <circle cx={b.cx} cy={b.cy} r={11} fill="#F4F6F8" stroke="#F25C05" strokeWidth={1.4} />
                  <text
                    x={b.cx}
                    y={b.cy + 4}
                    textAnchor="middle"
                    fontFamily="'IBM Plex Mono',monospace"
                    fontSize={10}
                    fill="#F25C05"
                  >
                    {b.n}
                  </text>
                  <path d={b.leader} stroke="#F25C05" strokeWidth={1} />
                </g>
              ))}
              {/* scan beam — drawn last, over the sheet + balloons */}
              <rect data-s1="beam" x={0} y={-40} width={300} height={34} fill="rgba(36,86,166,0.22)" opacity={0} />
              <line data-s1="beamline" x1={0} y1={-6} x2={300} y2={-6} stroke="#2456A6" strokeWidth={1.5} opacity={0} />
            </svg>
          </div>
          <div className="lp-panel">
            <div className="lp-panel-head">CHARACTERISTICS &middot; AUTO-EXTRACTED</div>
            {ROWS.map((row, i) => (
              <CharRow key={row.n} row={row} p={progress} index={i} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Station2({ progress }: { progress: MotionValue<number> }) {
  const barW1 = useTransform(progress, [0.2, 0.5], ["0%", "96%"]);
  const barW2 = useTransform(progress, [0.25, 0.55], ["0%", "91%"]);
  const cardOpacity = useTransform(progress, [0.1, 0.3], [0, 1]);
  const cardY = useTransform(progress, [0.1, 0.3], [24, 0]);
  const activeIndex = useTransform(progress, (v) =>
    Math.min(TYPES.length - 1, Math.floor(v * TYPES.length * 1.2)),
  );

  return (
    <div className="lp-station-stage">
      <div className="lp-wrap lp-station-grid">
        <div>
          <Kicker n={2} label="PARSE &amp; CLASSIFY" />
          <h2>Every read becomes a typed characteristic.</h2>
          <p>
            Diameters, threads, GD&amp;T frames, surface finishes — each callout is parsed into a
            structured, typed characteristic with a confidence score, not a loose string.
          </p>
        </div>
        <motion.div className="lp-panel lp-classify-card" style={{ opacity: cardOpacity, y: cardY }}>
          <div className="lp-classify-target">&Oslash;45.0 H7 &rarr; DIAMETER</div>
          <div className="lp-bar-label">
            <span>EXTRACTION CONFIDENCE</span>
            <span>96%</span>
          </div>
          <div className="lp-bar-track">
            <motion.div className="lp-bar-fill" style={{ width: barW1 }} />
          </div>
          <div className="lp-bar-label">
            <span>BALLOON PLACEMENT</span>
            <span>91%</span>
          </div>
          <div className="lp-bar-track">
            <motion.div className="lp-bar-fill" style={{ width: barW2 }} />
          </div>
          <div className="lp-badge-row">
            {TYPES.map((t, i) => (
              <TypeBadge key={t} label={t} index={i} active={activeIndex} />
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function TypeBadge({ label, index, active }: { label: string; index: number; active: MotionValue<number> }) {
  const isActive = useTransform(active, (v) => v === index);
  return (
    <motion.span
      className="lp-type-badge"
      style={{
        borderColor: useTransform(isActive, (v) => (v ? "#F25C05" : "rgba(244,246,248,0.3)")),
        color: useTransform(isActive, (v) => (v ? "#F25C05" : "rgba(244,246,248,0.55)")),
      }}
    >
      {label}
    </motion.span>
  );
}

function Gate({ g, p, index }: { g: (typeof GATES)[number]; p: MotionValue<number>; index: number }) {
  const threshold = (index + 0.5) / GATES.length;
  const on = useTransform(p, [threshold - 0.02, threshold], [0, 1]);
  return (
    <motion.div
      className="lp-gate"
      style={{
        borderTopColor: useTransform(on, [0, 1], ["rgba(244,246,248,0.22)", "#F25C05"]),
        opacity: useTransform(on, [0, 1], [0.55, 1]),
      }}
    >
      <div className="lp-gate-label">{g.label}</div>
      <div className="lp-gate-sub">{g.sub}</div>
    </motion.div>
  );
}

function Station3({ progress }: { progress: MotionValue<number> }) {
  const partX = useTransform(progress, [0.1, 0.85], ["0%", "100%"]);

  return (
    <div className="lp-station-stage">
      <div className="lp-wrap">
        <div style={{ maxWidth: 640, marginBottom: 56 }}>
          <Kicker n={3} label="BALLOON &amp; VERIFY" />
          <h2>Numbered, reviewed, exported.</h2>
          <p style={{ maxWidth: "46ch" }}>
            Every characteristic is numbered in reading order and placed on the drawing, then
            queued for review — low-confidence reads surface first, keyboard-only.
          </p>
        </div>
        <div className="lp-gates">
          <div className="lp-gates-line" />
          <motion.div
            style={{
              position: "absolute",
              top: -1,
              left: partX,
              width: 22,
              height: 22,
              borderRadius: 4,
              background: "#F4F6F8",
              border: "1.5px solid #F25C05",
            }}
          />
          <div className="lp-gate-row">
            {GATES.map((g, i) => (
              <Gate key={g.label} g={g} p={progress} index={i} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function StationHost({
  children,
  h = "280vh",
}: {
  children: (p: MotionValue<number>) => ReactNode;
  h?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  return (
    <div ref={ref} className="lp-station" style={{ height: h }}>
      {children(scrollYProgress)}
    </div>
  );
}

function StaticStations() {
  const settled = useMotionValue(1);
  return (
    <div className="lp-station" style={{ padding: "80px 0" }}>
      <div style={{ padding: "40px 0" }}>
        <Station1 progress={settled} />
      </div>
      <div style={{ padding: "40px 0" }}>
        <Station2 progress={settled} />
      </div>
      <div style={{ padding: "40px 0" }}>
        <Station3 progress={settled} />
      </div>
    </div>
  );
}

export default function Stations() {
  const reduce = useReducedMotion();
  if (reduce) return <StaticStations />;
  return (
    <>
      <StationHost>{(p) => <Station1 progress={p} />}</StationHost>
      <StationHost>{(p) => <Station2 progress={p} />}</StationHost>
      <StationHost h="240vh">{(p) => <Station3 progress={p} />}</StationHost>
    </>
  );
}
