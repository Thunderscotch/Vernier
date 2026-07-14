"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";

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

export default function Problem() {
  const reduce = useReducedMotion();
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

  if (reduce) {
    return (
      <section className="lp-section" style={{ background: "#0B1D2E", color: "#F4F6F8", borderTop: "none" }}>
        <div className="lp-wrap">
          <div className="lp-eyebrow" style={{ color: "#F25C05" }}>
            THE STATUS QUO
          </div>
          <h2 className="lp-h2">Ballooning drawings by hand doesn&apos;t scale.</h2>
        </div>
        <div className="lp-track-wrap lp-wrap" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16 }}>
          {cards}
        </div>
      </section>
    );
  }

  return (
    <section ref={hostRef} className="lp-pin-host" style={{ height: "300vh" }}>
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
        <div className="lp-track-wrap">
          <motion.div ref={trackRef} className="lp-track" style={{ x: trackX }}>
            {cards}
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}
