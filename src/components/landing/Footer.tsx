import type { CSSProperties } from "react";

// Shared marketing-site footer — the engineering-drawing "titleblock" motif.
// Used by the landing page and by standalone legal pages (/terms, /privacy)
// so the chrome around any of them stays identical. No hooks, so it renders
// fine from either a client or a server component.
const legalLinkStyle: CSSProperties = {
  font: "500 10.5px 'IBM Plex Mono', monospace",
  letterSpacing: "1px",
  color: "var(--ink3)",
  textDecoration: "none",
};

export default function Footer() {
  return (
    <div className="lp-wrap">
      <footer>
        <div className="lp-titleblock">
          <div>
            <div className="lp-titleblock-k">PROJECT</div>
            <div
              className="lp-titleblock-v"
              style={{ fontFamily: "'Archivo',sans-serif", fontStretch: "125%", fontWeight: 800, fontSize: 15 }}
            >
              VERNIER
            </div>
          </div>
          <div>
            <div className="lp-titleblock-k">SCOPE</div>
            <div className="lp-titleblock-v">OCR + BALLOONING</div>
          </div>
          <div>
            <div className="lp-titleblock-k">PIPELINE</div>
            <div className="lp-titleblock-v">CAD + SCAN</div>
          </div>
          <div>
            <div className="lp-titleblock-k">REV</div>
            <div className="lp-titleblock-v">A</div>
          </div>
          <div>
            <div className="lp-titleblock-k">CONTACT</div>
            <a className="lp-navlink" href="/app" style={{ fontFamily: "'IBM Plex Mono',monospace" }}>
              OPEN APP &#8599;
            </a>
          </div>
        </div>
        <div className="lp-foot-bottom">
          <span>VERNIER &middot; OCR &amp; BALLOONING</span>
          <span style={{ display: "flex", gap: 18 }}>
            <a href="/terms" style={legalLinkStyle}>
              TERMS OF SERVICE
            </a>
            <a href="/privacy" style={legalLinkStyle}>
              PRIVACY POLICY
            </a>
            <span>DO NOT SCALE DRAWING</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
