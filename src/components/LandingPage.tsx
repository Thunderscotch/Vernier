"use client";

import Hero from "@/components/landing/Hero";
import Problem from "@/components/landing/Problem";
import Stations from "@/components/landing/Stations";
import Proof from "@/components/landing/Proof";
import Cta from "@/components/landing/Cta";
import Loader from "@/components/landing/Loader";
import LandingNav from "@/components/landing/LandingNav";
import Footer from "@/components/landing/Footer";
import CookieConsent from "@/components/landing/CookieConsent";

export default function LandingPage() {
  return (
    <div className="lp">
      <Loader />
      <a href="#main" className="lp-skip">
        Skip to content
      </a>

      <LandingNav />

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
      <CookieConsent />
    </div>
  );
}
