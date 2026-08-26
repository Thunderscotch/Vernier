"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

const PAINS = [
  {
    h: "40 dimensions, by hand",
    p: "A single vendor drawing carries dozens of dimensions, tolerances, threads and GD&T frames. Ballooning them by hand is an afternoon — per sheet.",
  },
  {
    h: "Transcription errors",
    p: "Retyping Ø45.0 H7 into a spreadsheet is where mistakes enter. One wrong tolerance ships a bad part.",
  },
  {
    h: "No paper trail",
    p: "Who verified what, against which revision? Hand processes lose the audit trail QC needs.",
  },
];

// Floating background decoration — low-opacity fragments of the same chaos
// the section's headlines describe (stale revisions, unanswered questions,
// conflicting copies, unverified sign-offs), not literal UI.
// Positioned in the empty margins above the intro copy and below the card
// track — not the vertical band those occupy, so the decoration never sits
// on top of readable text.
const FLOATERS = [
  { t: "Rev C.pdf — 3 versions in the chat thread", r: -5, top: "6%", left: "6%" },
  { t: "“is this the latest tolerance?” — unanswered", r: 3, bottom: "5%", left: "2%" },
  { t: "Ø45.0 H7 vs Ø45.0 H8 — two copies, one drawing", r: 4, top: "4%", right: "4%" },
  { t: "sign-off pending since Tuesday", r: -3, bottom: "8%", right: "7%" },
];

export default function Problem() {
  const hostRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [dist, setDist] = useState(0);

  useEffect(() => {
    const measure = () => {
      if (!trackRef.current) return;
      setDist(Math.max(0, trackRef.current.scrollWidth - window.innerWidth + 96));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const { scrollYProgress } = useScroll({
    target: hostRef,
    offset: ["start start", "end end"],
  });
  const trackX = useTransform(scrollYProgress, [0.1, 0.9], [0, -dist]);
  const bg = useTransform(scrollYProgress, [0, 0.22], ["#F7F9FA", "#0B1D2E"]);
  const fg = useTransform(scrollYProgress, [0, 0.22], ["#10161B", "#F4F6F8"]);
  const fogOpacity = useTransform(scrollYProgress, [0, 0.5], [0, 1]);

  const cards = (
    <>
      {PAINS.map((c) => (
        <div key={c.h} className="lp-pain-card">
          <div className="lp-pain-tag">{"//"} PAIN</div>
          <h3>{c.h}</h3>
          <p>{c.p}</p>
        </div>
      ))}
    </>
  );

  return (
    <section ref={hostRef} className="lp-pin-host lp-problem-host" style={{ height: "300vh" }}>
      <motion.div className="lp-pin-stage" style={{ backgroundColor: bg, color: fg }}>
        <div className="lp-wrap">
          <div className="lp-eyebrow" style={{ color: "#F25C05" }}>
            THE STATUS QUO
          </div>
          <h2 className="lp-h2">Ballooning drawings by hand doesn&apos;t scale.</h2>
          <p className="lp-lead" style={{ color: "rgba(244,246,248,0.72)" }}>
            QC teams re-key dozens of dimensions from vendor drawings, sheet after sheet. It&apos;s slow,
            error-prone, and leaves no trail.
          </p>
        </div>
        <motion.div className="lp-problem-fog" style={{ opacity: fogOpacity }} aria-hidden="true" />
        <div className="lp-problem-floaters" aria-hidden="true">
          {FLOATERS.map((f) => (
            <div
              key={f.t}
              className="lp-float-card"
              style={{ top: f.top, bottom: f.bottom, left: f.left, right: f.right, transform: `rotate(${f.r}deg)` }}
            >
              {f.t}
            </div>
          ))}
        </div>
        <div className="lp-track-wrap">
          <motion.div ref={trackRef} className="lp-track" style={{ x: trackX }}>
            {cards}
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}
