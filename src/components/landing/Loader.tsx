"use client";

import { useEffect, useId, useState } from "react";

const SEEN_KEY = "vernier_lp_loader_seen";

// Reuses the same 4 titleblock fields as the page footer (Footer() in
// LandingPage.tsx) — minus CONTACT, since a non-interactive loading moment
// shouldn't contain a dead-looking link.
const ROWS = [
  { k: "PROJECT", v: "VERNIER" },
  { k: "SCOPE", v: "OCR + BALLOONING" },
  { k: "PIPELINE", v: "CAD + SCAN" },
  { k: "REV", v: "A" },
];

export default function Loader({ show = true }: { show?: boolean }) {
  const id = useId();

  // Whether this pageview plays the loader depends on client-only state
  // (prefers-reduced-motion, sessionStorage) the server can't see. The old
  // approach rendered nothing until a useEffect resolved that state — but
  // useEffect runs after hydration AND after the browser's first paint, so
  // there was a guaranteed frame (often several) where the raw landing page
  // painted unmasked before the loader slammed on top of it. That gap was
  // the reported delay.
  //
  // Fix: the inline <script> below runs synchronously while the browser is
  // still parsing the HTML — before React ever loads, let alone hydrates —
  // and stamps its decision onto the loader node itself (data-play, plus
  // hiding it outright when it shouldn't play). SSR always renders the
  // loader visible by default since the server can't decide otherwise; the
  // script corrects that before first paint for the visitors who shouldn't
  // see it, so nothing ever flashes for them either. The lazy initializer
  // here just reads that already-applied decision back off the DOM instead
  // of recomputing it — recomputing independently would race the script's
  // own sessionStorage write and see "seen" even on the pageview that's
  // supposed to play. See node_modules/next/dist/docs/01-app/02-guides/
  // preventing-flash-before-hydration.md ("Why not useEffect?").
  const [phase, setPhase] = useState<"showing" | "leaving" | "gone">(() => {
    if (typeof document === "undefined") return "showing";
    return document.getElementById(id)?.dataset.play === "0" ? "gone" : "showing";
  });

  useEffect(() => {
    if (phase !== "showing") return;
    const leaveTimer = setTimeout(() => setPhase("leaving"), 1450);
    const goneTimer = setTimeout(() => setPhase("gone"), 1450 + 800);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(goneTimer);
    };
  }, [phase]);

  if (!show || phase === "gone") return null;

  return (
    <>
      <div
        id={id}
        className={`lp-loader${phase === "leaving" ? " lp-loader-leaving" : ""}`}
        aria-hidden="true"
        suppressHydrationWarning
      >
        <div className="lp-loader-titleblock">
          {ROWS.map((row, i) => (
            <div key={row.k} className="lp-loader-row" style={{ animationDelay: `${250 + i * 280}ms` }}>
              <span className="lp-loader-k">{row.k}</span>
              <span className="lp-loader-v">
                {row.v}
                {i === ROWS.length - 1 && <span className="lp-loader-cursor" />}
              </span>
            </div>
          ))}
        </div>
      </div>
      {/* text/plain on the client: this must run exactly once, during the
          server HTML's initial parse. It's never meant to re-run on a
          client-side re-render (React ignores non-"text/javascript" script
          types), which is correct here — a soft navigation back to "/"
          re-mounts this component with a fresh id and no server-rendered
          script to match, so the lazy initializer's SSR branch ("showing")
          applies and the loader plays normally through client-side state
          alone, same as any other client-rendered mount. */}
      <script
        type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `(function(){var n=document.getElementById(${JSON.stringify(id)});if(!n)return;var reduced=false;try{reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){}var seen=false;try{seen=sessionStorage.getItem(${JSON.stringify(SEEN_KEY)})==="1"}catch(e){}if(reduced||seen){n.dataset.play="0";n.style.display="none"}else{n.dataset.play="1";try{sessionStorage.setItem(${JSON.stringify(SEEN_KEY)},"1")}catch(e){}}})()`,
        }}
      />
    </>
  );
}
