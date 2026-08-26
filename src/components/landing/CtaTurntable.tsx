"use client";

import { useEffect, useRef } from "react";
import { useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";

// Exact port of the source design's CTA turntable: a 25x25 plate rotates
// in place (real per-face 3D projection + lighting, not a CSS transform
// trick), settles into view, then stamps "VERIFIED · READY TO EXPORT".
// Geometry/timing match the original DCLogic engine (buildCtaStage /
// updateCta) 1:1.

// Boss base must sit at the plate's TOP-face center. That center is the
// rotation-invariant point (12.5,12.5) projected at z=5 (top face):
//   prj => y = (12.5+12.5)*5.5 - 5*11 - 55 = 27.5
// (82.5 is prj at z=0 — the *bottom*-face center; anchoring the boss there
// dropped it 55px below the plate.)
const BOSS_Y = 27.5;
const BH = 66;
const BOSS_SIDE = `M-80.8 ${BOSS_Y - BH} V${BOSS_Y} A80.8 46.7 0 0 0 80.8 ${BOSS_Y} V${BOSS_Y - BH} Z`;
const HOLE_CORNERS: readonly [number, number][] = [[3, 3], [22, 3], [22, 22], [3, 22]];

function seg(p: number, a: number, b: number) {
  return Math.min(1, Math.max(0, (p - a) / (b - a)));
}

function mix(a: [number, number, number], b: [number, number, number], t: number) {
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}

export default function CtaTurntable() {
  const reduce = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const pgRef = useRef<SVGGElement>(null);
  const topRef = useRef<SVGPathElement>(null);
  const shadowRef = useRef<SVGEllipseElement>(null);
  const stampRef = useRef<SVGGElement>(null);
  const leadRef = useRef<SVGLineElement>(null);
  const faceRefs = useRef<(SVGPathElement | null)[]>([]);
  const holeRefs = useRef<(SVGEllipseElement | null)[]>([]);
  const stampOn = useRef(false);

  const { scrollYProgress } = useScroll({ target: hostRef, offset: ["start start", "end end"] });

  const apply = (p: number) => {
    const th = ((10 + 85 * p) * Math.PI) / 180;
    const settle = seg(p, 0.02, 0.5);
    const c = 12.5;
    const cos = Math.cos(th);
    const sin = Math.sin(th);
    const rot = (x: number, y: number): [number, number] => [
      c + (x - c) * cos - (y - c) * sin,
      c + (x - c) * sin + (y - c) * cos,
    ];
    const prj = (q: [number, number], z: number): [number, number] => [
      (q[0] - q[1]) * 9.526,
      (q[0] + q[1]) * 5.5 - z * 11 - 55,
    ];

    const corners: [number, number][] = [[0, 0], [25, 0], [25, 25], [0, 25]];
    const R = corners.map(([x, y]) => rot(x, y));
    const Tp = R.map((q) => prj(q, 5));
    const Bp = R.map((q) => prj(q, 0));

    const faces = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ex = R[j][0] - R[i][0];
      const ey = R[j][1] - R[i][1];
      const len = Math.hypot(ex, ey);
      const nx = ey / len;
      const ny = -ex / len;
      const b = Math.min(1, Math.max(0, (nx * 0.35 + ny * 0.94 + 1) / 2));
      faces.push({
        y: (Tp[i][1] + Tp[j][1]) / 2,
        b,
        d: `M${Tp[i][0].toFixed(1)} ${Tp[i][1].toFixed(1)} L${Tp[j][0].toFixed(1)} ${Tp[j][1].toFixed(1)} L${Bp[j][0].toFixed(1)} ${Bp[j][1].toFixed(1)} L${Bp[i][0].toFixed(1)} ${Bp[i][1].toFixed(1)} Z`,
      });
    }
    faces.sort((u, v) => u.y - v.y);
    faces.forEach((f, i) => {
      const el = faceRefs.current[i];
      if (!el) return;
      el.setAttribute("d", f.d);
      el.setAttribute("fill", mix([126, 139, 150], [210, 218, 225], f.b));
    });

    if (topRef.current) {
      topRef.current.setAttribute("d", `M${Tp.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" L")} Z`);
    }

    HOLE_CORNERS.forEach(([hx, hy], i) => {
      const q = prj(rot(hx, hy), 5);
      const el = holeRefs.current[i];
      if (!el) return;
      el.setAttribute("cx", q[0].toFixed(1));
      el.setAttribute("cy", q[1].toFixed(1));
    });

    if (pgRef.current) pgRef.current.setAttribute("transform", `translate(0 ${(-64 * (1 - settle)).toFixed(1)})`);

    if (shadowRef.current) {
      shadowRef.current.setAttribute("rx", (180 + 45 * settle).toFixed(1));
      shadowRef.current.style.opacity = String(0.45 + 0.55 * settle);
    }

    if (stampRef.current && p > 0.58 && !stampOn.current) {
      stampOn.current = true;
      const st = stampRef.current;
      st.style.transition = "transform 0.45s cubic-bezier(0.34,1.56,0.64,1), opacity 0.25s";
      st.style.opacity = "1";
      st.style.transform = "scale(1)";
    }

    if (leadRef.current) leadRef.current.style.strokeDashoffset = String(1 - seg(p, 0.6, 0.78));
  };

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (!reduce) apply(v);
  });

  useEffect(() => {
    apply(reduce ? 0.85 : scrollYProgress.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  return (
    <div ref={hostRef} className="lp-pin-host" style={{ height: reduce ? "auto" : "240vh" }}>
      <div className="lp-cta-stage">
        <div style={{ width: 430, maxWidth: "80vw", margin: "0 auto 4px" }}>
          <svg viewBox="-330 -170 660 520" style={{ width: "100%", overflow: "visible" }} aria-hidden="true">
            <ellipse ref={shadowRef} cx={0} cy={308} rx={180} ry={22} fill="rgba(16,22,27,0.12)" opacity={0.5} />
            <g ref={pgRef} stroke="rgba(16,22,27,0.5)" strokeWidth={1}>
              {[0, 1, 2, 3].map((i) => (
                <path
                  key={`s${i}`}
                  ref={(el) => {
                    faceRefs.current[i] = el;
                  }}
                  d=""
                  fill="#AEB9C2"
                />
              ))}
              <path ref={topRef} d="" fill="#D7DEE4" />
              {[0, 1, 2, 3].map((i) => (
                <ellipse
                  key={`h${i}`}
                  ref={(el) => {
                    holeRefs.current[i] = el;
                  }}
                  cx={0}
                  cy={0}
                  rx={17.5}
                  ry={10.1}
                  fill="#5A6672"
                />
              ))}
              <path d={BOSS_SIDE} fill="#B4BFC8" />
              <ellipse cx={0} cy={BOSS_Y - BH} rx={80.8} ry={46.7} fill="#DCE3E8" />
              <ellipse cx={0} cy={BOSS_Y - BH} rx={40.4} ry={23.3} fill="#3E4954" />
              <ellipse cx={0} cy={BOSS_Y - BH + 5} rx={33} ry={18} fill="#29323B" />
            </g>
            <g transform="translate(158 -108) rotate(-10)">
              <g
                ref={stampRef}
                style={{
                  opacity: reduce ? 1 : 0,
                  transform: reduce ? "scale(1)" : "scale(2.2)",
                  transformBox: "fill-box",
                  transformOrigin: "center",
                }}
              >
                <rect x={-108} y={-21} width={216} height={42} rx={4} fill="rgba(244,246,248,0.92)" stroke="#F25C05" strokeWidth={2} />
                <text x={0} y={5} textAnchor="middle" fontFamily="'IBM Plex Mono',monospace" fontSize={14} letterSpacing={2} fill="#F25C05">
                  VERIFIED &middot; PASSED
                </text>
              </g>
            </g>
          </svg>
        </div>

        <svg width={2} height={56} aria-hidden="true" style={{ display: "block", margin: "0 auto" }}>
          <line
            ref={leadRef}
            x1={1}
            y1={0}
            x2={1}
            y2={56}
            stroke="#F25C05"
            strokeWidth={1.6}
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={reduce ? 0 : 1}
          />
        </svg>

        <div className="lp-wrap" style={{ textAlign: "center" }}>
          <h2 className="lp-cta-h2">Balloon your first drawing.</h2>
          <p className="lp-lead" style={{ margin: "12px auto 24px" }}>
            Open the workspace and run the bundled sample — or drop in one of your own.
          </p>
          <a className="lp-cta lp-cta-stamped" href="/app">
            Open the app &rarr;
          </a>
        </div>
      </div>
    </div>
  );
}
