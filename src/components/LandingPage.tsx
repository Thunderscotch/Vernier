"use client";

import Hero from "@/components/landing/Hero";
import Problem from "@/components/landing/Problem";
import Stations from "@/components/landing/Stations";
import Proof from "@/components/landing/Proof";
import Cta from "@/components/landing/Cta";
import { VernierMark } from "@/components/Logo";

function Footer() {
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
          <span>DO NOT SCALE DRAWING</span>
        </div>
      </footer>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="lp">
      <a href="#main" className="lp-skip">
        Skip to content
      </a>

      <nav className="lp-nav" aria-label="Primary">
        <div className="lp-logo">
          <VernierMark size={26} />VERNIER
        </div>
        <div style={{ display: "flex", gap: 20, marginLeft: 22 }}>
          <a className="lp-navlink" href="#how">
            How it works
          </a>
          <a className="lp-navlink" href="#proof">
            Proof
          </a>
        </div>
        <a className="lp-cta-ghost" href="/app" style={{ marginLeft: "auto" }}>
          Open the app &rarr;
        </a>
      </nav>

      <main id="main">
        <Hero />
        <div id="how">
          <Problem />
          <Stations />
        </div>
        <Proof />
        <Cta />
      </main>

      <Footer />
    </div>
  );
}
