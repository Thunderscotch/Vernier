"use client";

import { useEffect, useRef } from "react";
import { useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";

// Exact port of the source design's hero rig: a flat orthographic drawing
// morphs into an isometric wireframe, then a shaded solid, as the user
// scrolls through a pinned 320vh act. Geometry/timing/colors match the
// original DCLogic engine (buildHeroStage / updateHero) 1:1.

const INK = "#10161B";
const CORNERS = ["tl", "tr", "bl", "br"] as const;
const T = -55; // top-plane y offset
const BH = 66; // boss height (px)
const BOSS = { x: 0, y: 137.5 + T };

const TOP_FACE = `M0 ${T} L238 ${138 + T} L0 ${275 + T} L-238 ${138 + T} Z`;
const RIGHT_FACE = `M238 ${138 + T} L0 ${275 + T} L0 275 L238 138 Z`;
const LEFT_FACE = `M-238 ${138 + T} L0 ${275 + T} L0 275 L-238 138 Z`;

const HOLES = ([[3, 3], [22, 3], [22, 22], [3, 22]] as const).map(([a, b]) => ({
  cx: +((a - b) * 9.526).toFixed(1),
  cy: +((a + b) * 5.5 + T).toFixed(1),
}));

const BOSS_SIDE = `M-80.8 ${BOSS.y - BH} V${BOSS.y} A80.8 46.7 0 0 0 80.8 ${BOSS.y} V${BOSS.y - BH}`;

const BALLOONS = [
  { n: 1, x: -238, y: 138 + T, lx: -320, ly: 20 },
  { n: 2, x: 80.8, y: BOSS.y - BH - 20, lx: 190, ly: -160 },
  { n: 3, x: 0, y: BOSS.y - BH - 23.3, lx: -150, ly: -210 },
  { n: 4, x: HOLES[1].cx, y: HOLES[1].cy, lx: 300, ly: -40 },
  { n: 5, x: 238, y: 138, lx: 315, ly: 190 },
  { n: 6, x: HOLES[3].cx, y: HOLES[3].cy, lx: -300, ly: 210 },
];

function seg(p: number, a: number, b: number) {
  return Math.min(1, Math.max(0, (p - a) / (b - a)));
}

function backOut(t: number) {
  if (t <= 0) return 0.001;
  if (t >= 1) return 1;
  return 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
}

export default function Hero() {
  const reduce = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const flatRef = useRef<SVGGElement>(null);
  const wireRef = useRef<SVGGElement>(null);
  const solidRef = useRef<SVGGElement>(null);
  const rigRef = useRef<SVGGElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);
  const balloonRefs = useRef<(SVGGElement | null)[]>([]);

  const { scrollYProgress } = useScroll({ target: hostRef, offset: ["start start", "end end"] });

  const apply = (p: number) => {
    const draw = seg(p, 0.1, 0.42);
    const fade = seg(p, 0.38, 0.6);

    if (flatRef.current) flatRef.current.style.opacity = String(1 - seg(p, 0.14, 0.38));

    if (wireRef.current) {
      wireRef.current.style.opacity = String(Math.min(seg(p, 0.1, 0.2), 1) * (1 - seg(p, 0.55, 0.72)));
      wireRef.current.querySelectorAll("path,ellipse").forEach((el) => {
        (el as SVGPathElement).style.strokeDashoffset = String(1 - draw);
      });
    }

    if (solidRef.current) solidRef.current.style.opacity = String(fade);

    if (rigRef.current) {
      const s = 0.94 + 0.1 * seg(p, 0.1, 0.7);
      const ty = 20 * (1 - seg(p, 0.1, 0.7));
      rigRef.current.setAttribute("transform", `scale(${s.toFixed(3)}) translate(0 ${ty.toFixed(1)})`);
    }

    balloonRefs.current.forEach((b, i) => {
      if (!b) return;
      const t = seg(p, 0.62 + i * 0.05, 0.66 + i * 0.05);
      const k = backOut(t);
      b.style.opacity = t > 0 ? "1" : "0";
      b.setAttribute("transform", `scale(${Math.max(0.001, k).toFixed(3)})`);
    });

    if (ctaRef.current && p > 0.12) {
      ctaRef.current.style.opacity = "1";
      ctaRef.current.style.transform = "translateY(0)";
    }
  };

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (!reduce) apply(v);
  });

  useEffect(() => {
    if (reduce) {
      // Settled end-state: flat drawing gone, solid part + balloons shown,
      // copy visible — matches the source's applyStatic() fallback.
      if (flatRef.current) flatRef.current.style.opacity = "0";
      if (solidRef.current) solidRef.current.style.opacity = "1";
      balloonRefs.current.forEach((b) => {
        if (!b) return;
        b.style.opacity = "1";
        b.setAttribute("transform", "scale(1)");
      });
      if (ctaRef.current) {
        ctaRef.current.style.opacity = "1";
        ctaRef.current.style.transform = "none";
      }
    } else {
      apply(scrollYProgress.get());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  return (
    <div ref={hostRef} className="lp-pin-host" style={{ height: reduce ? "auto" : "320vh" }}>
      <div className="lp-hero-stage">
        <div className="lp-hero-frame" aria-hidden="true" />
        {CORNERS.map((c) => (
          <svg key={c} className={`lp-hero-regmark lp-hero-regmark-${c}`} width="17" height="17" viewBox="0 0 17 17" aria-hidden="true">
            <path d="M8.5,0V17M0,8.5H17" stroke="currentColor" strokeWidth={1} opacity={0.4} />
          </svg>
        ))}
        <div className="lp-hero-scrollhint" aria-hidden="true">SCROLL &middot; SHEET 1 OF 6</div>
        <div className="lp-wrap lp-hero-grid">
          <div>
            <div className="lp-eyebrow">OCR &amp; Ballooning for QC</div>
            <h1 className="lp-h1">
              <span>From a vendor drawing to a verified inspection sheet</span>{" "}
              <span className="lp-h1-dim">&mdash; in under 10 minutes.</span>
            </h1>
            <p className="lp-sub">
              Vernier reads the dimensions off an engineering drawing, balloons them automatically,
              and lets your QC engineer verify the whole sheet keyboard-only. Then it exports the
              report your RFQ needs.
            </p>
            <div
              ref={ctaRef}
              className="lp-heroactions"
              style={reduce ? undefined : { opacity: 0, transform: "translateY(16px)", transition: "opacity 0.6s, transform 0.6s" }}
            >
              <a className="lp-cta" href="/app">
                Balloon your first drawing &rarr;
              </a>
              <a className="lp-cta-ghost" href="/app">
                See the workspace
              </a>
            </div>
            <div className="lp-microcopy">
              DIGITAL CAD PDFS EXTRACT WITH EXACT VALUES &middot; SCANS RUN THE OCR PIPELINE
            </div>
          </div>

          <div className="lp-hero-rig-wrap">
            <svg viewBox="-360 -320 720 640" style={{ width: "100%", height: "100%", overflow: "visible" }} aria-hidden="true">
              <g ref={rigRef}>
                {/* flat orthographic drawing */}
                <g ref={flatRef} style={{ opacity: reduce ? 0 : 1 }}>
                  <rect x={-165} y={-165} width={330} height={330} rx={8} fill="none" stroke={INK} strokeWidth={1.4} />
                  <circle cx={0} cy={0} r={79} fill="none" stroke={INK} strokeWidth={1.4} />
                  <circle cx={0} cy={0} r={40} fill="none" stroke={INK} strokeWidth={1.4} />
                  {[[-125, -125], [125, -125], [125, 125], [-125, 125]].map((pt, i) => (
                    <circle key={i} cx={pt[0]} cy={pt[1]} r={17} fill="none" stroke={INK} strokeWidth={1.4} />
                  ))}
                  <path d="M-185 0H185 M0 -185V185" stroke="#2456A6" strokeWidth={0.8} strokeDasharray="14 5 3 5" opacity={0.7} />
                  <g fontFamily="'IBM Plex Mono',monospace" fontSize={12} fill={INK}>
                    <path d="M-165 195V215 M165 195V215 M-165 208H165" stroke={INK} strokeWidth={0.8} fill="none" />
                    <path d="M-165 208l10 -3.5v7z M165 208l-10 -3.5v7z" fill={INK} />
                    <text x={0} y={228} textAnchor="middle">25.0 &plusmn;0.5</text>
                    <path d="M175 -125H205 M175 125H205 M198 -125V125" stroke={INK} strokeWidth={0.8} fill="none" />
                    <path d="M198 -125l-3.5 10h7z M198 125l-3.5 -10h7z" fill={INK} />
                    <text x={212} y={4} textAnchor="start">17.7 &plusmn;0.5</text>
                  </g>
                </g>

                {/* isometric wireframe (draws in via stroke-dashoffset) */}
                <g ref={wireRef} fill="none" stroke="#2456A6" strokeWidth={1.2} style={{ opacity: reduce ? 0 : 0 }}>
                  <path d={TOP_FACE} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  <path d={RIGHT_FACE} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  <path d={LEFT_FACE} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  <ellipse cx={BOSS.x} cy={BOSS.y - BH} rx={80.8} ry={46.7} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  <path d={BOSS_SIDE} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  <ellipse cx={BOSS.x} cy={BOSS.y - BH} rx={40.4} ry={23.3} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  {HOLES.map((h, i) => (
                    <ellipse key={i} cx={h.cx} cy={h.cy} rx={17.5} ry={10.1} pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
                  ))}
                </g>

                {/* shaded solid */}
                <g ref={solidRef} stroke="rgba(16,22,27,0.5)" strokeWidth={1} style={{ opacity: reduce ? 1 : 0 }}>
                  <path d={TOP_FACE} fill="#D7DEE4" />
                  <path d={RIGHT_FACE} fill="#AEB9C2" />
                  <path d={LEFT_FACE} fill="#C6CFD6" />
                  {HOLES.map((h, i) => (
                    <ellipse key={i} cx={h.cx} cy={h.cy} rx={17.5} ry={10.1} fill="#5A6672" />
                  ))}
                  <path d={`${BOSS_SIDE} Z`} fill="#B4BFC8" />
                  <ellipse cx={BOSS.x} cy={BOSS.y - BH} rx={80.8} ry={46.7} fill="#DCE3E8" />
                  <ellipse cx={BOSS.x} cy={BOSS.y - BH} rx={40.4} ry={23.3} fill="#3E4954" />
                  <ellipse cx={BOSS.x} cy={BOSS.y - BH + 5} rx={33} ry={18} fill="#29323B" />
                </g>

                {/* balloons, stamped on with a back-out spring per scroll threshold */}
                <g>
                  {BALLOONS.map((b, i) => (
                    <g
                      key={b.n}
                      ref={(el) => {
                        balloonRefs.current[i] = el;
                      }}
                      style={{ opacity: reduce ? 1 : 0, transformBox: "fill-box", transformOrigin: "center" }}
                    >
                      <path d={`M${b.x} ${b.y}L${b.lx} ${b.ly}`} stroke="#F25C05" strokeWidth={1} />
                      <circle cx={b.lx} cy={b.ly} r={15} fill="#F4F6F8" stroke="#F25C05" strokeWidth={1.6} />
                      <text
                        x={b.lx}
                        y={b.ly + 4.5}
                        textAnchor="middle"
                        fontFamily="'IBM Plex Mono',monospace"
                        fontSize={13}
                        fill="#F25C05"
                      >
                        {b.n}
                      </text>
                    </g>
                  ))}
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
