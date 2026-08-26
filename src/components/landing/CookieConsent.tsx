"use client";

import { useEffect, useState } from "react";

const ACK_KEY = "vernier_cookie_ack";

// Landing-only cookie notice. Deliberately a *notice*, not a consent-gate
// with an accept/reject fork — Vernier sets no non-essential cookies today
// (see the two rows below): the session/remember-me cookies only get set
// once you sign in, and the landing theme toggle is localStorage, not a
// cookie. Nothing here needs prior consent under a strictly-necessary
// reading of GDPR/ePrivacy; this exists so that's stated rather than
// silent. Revisit if analytics/marketing cookies are ever added — see
// PLAN.md and the /privacy drafting notice.
export default function CookieConsent() {
  const [phase, setPhase] = useState<"pending" | "visible" | "dismissed">("pending");
  const [expanded, setExpanded] = useState(false);

  // Same reasoning as LandingNav's theme read: localStorage is unavailable
  // during SSR, so this has to be an effect, not a lazy useState initializer,
  // to avoid a server/client render mismatch.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    let ack = false;
    try {
      ack = localStorage.getItem(ACK_KEY) === "1";
    } catch {
      /* storage unavailable — treat as unacknowledged */
    }
    setPhase(ack ? "dismissed" : "visible");
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const dismiss = () => {
    setPhase("dismissed");
    try {
      localStorage.setItem(ACK_KEY, "1");
    } catch {
      /* noop */
    }
  };

  if (phase !== "visible") return null;

  return (
    <div className="lp-cookie-bar" role="dialog" aria-label="Cookie notice">
      <div className="lp-cookie-inner">
        <p className="lp-cookie-text">
          Vernier uses only the cookies needed to keep you signed in (set once you sign in) plus a
          local, non-cookie preference for light/dark theme. No analytics or advertising cookies.{" "}
          <a href="/privacy#cookies-similar-technologies">Cookie &amp; privacy details &rarr;</a>
        </p>
        <div className="lp-cookie-actions">
          <button type="button" className="lp-cookie-btn-ghost" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Hide details" : "Details"}
          </button>
          <button type="button" className="lp-cookie-btn" onClick={dismiss}>
            Got it
          </button>
        </div>
      </div>
      {expanded && (
        <div className="lp-cookie-inner lp-cookie-detail">
          <div className="lp-cookie-row">
            <span>
              <strong>Essential</strong> &middot; <code>vernier_session</code>, <code>vernier_remember</code> — sign-in
              only, set on login
            </span>
            <span>Always on</span>
          </div>
          <div className="lp-cookie-row">
            <span>
              <strong>Preference</strong> &middot; <code>vernier_lp_theme</code> — light/dark choice, browser-local,
              never sent to us
            </span>
            <span>Always on</span>
          </div>
        </div>
      )}
    </div>
  );
}
