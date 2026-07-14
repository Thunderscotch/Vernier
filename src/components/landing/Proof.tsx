"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

const STATS = [
  { target: 97.4, decimals: 1, suffix: "%", label: "EXTRACTION RECALL" },
  { target: 10, decimals: 0, prefix: "<", suffix: " min", label: "TO VERIFY A SHEET" },
  { target: 3.1, decimals: 1, suffix: "%", label: "CORRECTION RATE" },
];

const LOGOS = Array.from({ length: 6 }, () => "CLIENT LOGO");

function Counter({ stat, run }: { stat: (typeof STATS)[number]; run: boolean }) {
  const [value, setValue] = useState(run ? stat.target : 0);

  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const start = performance.now();
    const dur = 1300;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      setValue(stat.target * eased);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, stat.target]);

  return (
    <div className="lp-stat">
      <b>
        {stat.prefix ?? ""}
        {value.toFixed(stat.decimals)}
        {stat.suffix ?? ""}
      </b>
      <span>{stat.label}</span>
    </div>
  );
}

export default function Proof() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const run = Boolean(reduce) || inView;

  return (
    <section className="lp-section" id="proof">
      <div className="lp-wrap">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 0.6 }}
        >
          <div className="lp-eyebrow">PROOF</div>
          <h2 className="lp-h2" style={{ marginBottom: 24 }}>
            The numbers that matter.
          </h2>
        </motion.div>
        <div ref={ref} className="lp-statband">
          {STATS.map((s) => (
            <Counter key={s.label} stat={s} run={run} />
          ))}
        </div>
        <p className="lp-lead" style={{ marginTop: 20 }}>
          Then export: a ballooned PDF, an Excel characteristics table, or an AS9102-style FAI Form
          3.
        </p>

        <div className="lp-logos" aria-label="Used by QC teams at">
          {LOGOS.map((label, i) => (
            <div key={i} className="lp-logo-cell">
              {label}
            </div>
          ))}
        </div>

        <figure className="lp-quote">
          <div className="lp-quote-mark" aria-hidden="true">
            &rdquo;
          </div>
          <div className="lp-quote-body">
            <blockquote>
              <p>
                We used to burn an afternoon ballooning one vendor drawing. With Vernier a QC
                engineer verifies the whole sheet in under ten minutes &mdash; and every
                characteristic keeps its audit trail.
              </p>
            </blockquote>
            <figcaption className="lp-quote-attr">
              NAME &middot; QC MANAGER, COMPANY &middot; CITY
            </figcaption>
          </div>
        </figure>
      </div>
    </section>
  );
}
