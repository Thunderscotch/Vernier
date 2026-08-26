"use client";

import { useLayoutEffect, useState } from "react";
import { VernierMark } from "@/components/Logo";

const THEME_KEY = "vernier_lp_theme";

// Landing-only theme toggle. Deliberately separate from the authenticated
// /app tree's server-persisted theme (Vernier.tsx's themeV()/syncTheme()) —
// this is a local, anonymous-visitor preference, not an account setting.
// Reuses the same data-theme attribute/values convention so all the shared
// design tokens in globals.css apply identically either side of login.
export default function LandingNav() {
  const [theme, setThemeState] = useState<"light" | "dark">("light");

  // useLayoutEffect (not useEffect) so the toggle glyph and data-theme are
  // correct before first paint — avoids a one-frame flash of the wrong icon.
  // Deliberately deferred to an effect rather than a lazy useState initializer:
  // localStorage is unavailable during SSR, so reading it at render time would
  // make the client's first render disagree with the server-rendered "light"
  // HTML and trigger a hydration mismatch. This one extra post-hydration
  // setState is the standard, correct trade-off for that constraint.
  useLayoutEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      /* storage unavailable */
    }
    const t = saved === "dark" ? "dark" : "light";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThemeState(t);
    document.documentElement.setAttribute("data-theme", t);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setThemeState(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage unavailable */
    }
  };

  return (
    <nav className="lp-nav" aria-label="Primary">
      <div className="lp-logo">
        <VernierMark size={26} />
        <span>
          VERNIER
          <span className="lp-tagline">OCR &amp; BALLOONING</span>
        </span>
      </div>
      <div style={{ display: "flex", gap: 20, marginLeft: 22 }}>
        <a className="lp-navlink" href="#how">
          How it works
        </a>
        <a className="lp-navlink" href="#proof">
          Proof
        </a>
      </div>
      <button
        type="button"
        className="lp-theme-toggle"
        onClick={toggleTheme}
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        style={{ marginLeft: "auto" }}
      >
        {theme === "dark" ? "☀" : "☾"}
      </button>
      <a className="lp-cta-ghost" href="/app">
        Open the app &rarr;
      </a>
    </nav>
  );
}
