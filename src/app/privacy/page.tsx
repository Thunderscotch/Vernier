import type { Metadata } from "next";
import LandingNav from "@/components/landing/LandingNav";
import Footer from "@/components/landing/Footer";

export const metadata: Metadata = {
  title: "Privacy Policy — Vernier",
  description: "What Vernier collects, why, who it's shared with, and the cookies the site actually sets.",
};

const EFFECTIVE_DATE = "August 13, 2026";

// Original draft, written from what Vernier actually collects/stores/sends,
// not copied from any other site — see PLAN.md for the /privacy entry. The
// Cookies section reflects a real audit of this codebase's cookies (see
// CookieConsent.tsx's comment): only the sign-in session cookie, the
// remember-me cookie, and Supabase's own auth cookie — all essential, none
// set until you sign in — plus one localStorage preference (theme) that
// never leaves the browser. Bracketed fields are entity specifics only
// counsel/the business owner can fill in; see the drafting notice below.
export default function PrivacyPage() {
  return (
    <div className="lp">
      <a href="#main" className="lp-skip">
        Skip to content
      </a>
      <LandingNav />
      <main id="main">
        <div className="lp-wrap">
          <div className="lp-legal">
            <div className="lp-eyebrow">LEGAL</div>
            <h1 className="lp-h1" style={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
              PRIVACY POLICY
            </h1>
            <div className="lp-legal-updated">Effective {EFFECTIVE_DATE} &middot; Rev A</div>

            <div className="lp-titleblock" style={{ marginTop: 24 }}>
              <div>
                <div className="lp-titleblock-k">DOCUMENT</div>
                <div className="lp-titleblock-v">PRIVACY POLICY</div>
              </div>
              <div>
                <div className="lp-titleblock-k">APPLIES TO</div>
                <div className="lp-titleblock-v">VERNIER (WEB + API)</div>
              </div>
              <div>
                <div className="lp-titleblock-k">EFFECTIVE</div>
                <div className="lp-titleblock-v">{EFFECTIVE_DATE}</div>
              </div>
              <div>
                <div className="lp-titleblock-k">REV</div>
                <div className="lp-titleblock-v">A</div>
              </div>
              <div>
                <div className="lp-titleblock-k">CONTACT</div>
                <a
                  className="lp-navlink"
                  href="mailto:privacy@[your-domain]"
                  style={{ fontFamily: "'IBM Plex Mono',monospace" }}
                >
                  privacy@[your-domain]
                </a>
              </div>
            </div>

            <div className="lp-legal-note">
              <span aria-hidden="true">&#9888;</span>
              <p>
                Drafting notice — same status as the <a href="/terms">Terms of Service</a>: a structured
                starting point, not attorney-reviewed. Fill in the bracketed fields (operating entity
                name, DPO/privacy contact, jurisdiction, data-hosting region) and confirm this matches
                where your Supabase project and customers actually are (GDPR/UK GDPR/CCPA obligations
                differ by region) before publishing. One thing that <strong>is</strong> already accurate:
                the Cookies section below reflects a real audit of this codebase&rsquo;s cookies, not a
                template guess.
              </p>
            </div>

            <h2>
              <span>1</span>Overview &amp; Scope
            </h2>
            <p>
              This Privacy Policy explains what <strong>[Company Legal Name]</strong> (&ldquo;Vernier,&rdquo;
              &ldquo;we,&rdquo; &ldquo;us&rdquo;) collects when you use Vernier&rsquo;s web app or API (the
              &ldquo;Service&rdquo;), why, who it&rsquo;s shared with, and the choices you have. It covers the
              public marketing site, the authenticated app, and API access issued to an Organization. It
              does not cover third-party sites we link to (including Stripe&rsquo;s own checkout pages).
            </p>

            <h2>
              <span>2</span>Data We Collect
            </h2>
            <ul>
              <li>
                <strong>Account data</strong> — email address, password (stored as a salted hash, never in
                plain text), display name/initials, and role.
              </li>
              <li>
                <strong>Organization data</strong> — organization name, member roles, Credit balance, issued
                API keys, and billing identifiers (Stripe customer/subscription IDs — we do not receive or
                store your card number; Stripe handles that directly).
              </li>
              <li>
                <strong>Content</strong> — the drawings you upload (PDF/image), the characteristics and
                balloons the Service extracts from them, and the reports you export.
              </li>
              <li>
                <strong>Product-analytics events</strong> — in-app usage events (e.g. which screens/actions
                you use), tied to your account, used only to improve the product. This is first-party and
                authenticated only — it does not run on the public marketing pages, and nothing is sold or
                shared with ad networks.
              </li>
              <li>
                <strong>Technical data</strong> — standard request metadata (IP address, user agent,
                timestamps) generated by using the Service, and the cookies described in Section 4.
              </li>
            </ul>

            <h2>
              <span>3</span>How We Use Your Data
            </h2>
            <p>We use the data above to:</p>
            <ul>
              <li>Operate the Service — authenticate you, run the extraction pipeline on your Content, and generate your exports;</li>
              <li>Meter and bill Credit usage through Stripe;</li>
              <li>Maintain security — detect abuse, enforce Organization/role access controls, and keep an admin audit trail of privileged actions;</li>
              <li>Understand product usage through the in-app analytics events described above, so we know what to improve;</li>
              <li>Communicate with you about your account, billing, or material changes to these policies.</li>
            </ul>
            <p>
              We do not use your Content or Output to train extraction models for other customers, and we
              do not sell your personal data.
            </p>

            <h2 id="cookies-similar-technologies">
              <span>4</span>Cookies &amp; Similar Technologies
            </h2>
            <p>
              Vernier sets two cookies, both strictly necessary and both created only once you sign in —
              never on an anonymous visit to the marketing site:
            </p>
            <ul>
              <li>
                <code>vernier_session</code> — an HTTP-only, signed session token that keeps you logged in.
              </li>
              <li>
                <code>vernier_remember</code> — records whether you asked to stay signed in across browser
                restarts.
              </li>
            </ul>
            <p>
              If you use self-serve sign-in, Supabase (our auth provider) sets its own equivalent session
              cookie for the same essential purpose. Separately, the marketing site remembers your
              light/dark theme choice in <code>localStorage</code> — that is browser-local storage, not a
              cookie, and its value is never sent to our servers.
            </p>
            <p>
              <strong>We do not set analytics, advertising, or third-party tracking cookies today.</strong> Because
              every cookie above is strictly necessary for the Service to function, we show a cookie
              notice (not an accept/reject prompt) on the landing page rather than a consent gate — there
              is nothing optional to opt out of yet. If that changes — e.g. we add marketing or
              third-party analytics cookies — this section and the landing-page notice will be updated to
              a real consent choice before those cookies are set.
            </p>

            <h2>
              <span>5</span>How We Share Data
            </h2>
            <p>We share data only with the service providers (subprocessors) needed to run the Service:</p>
            <ul>
              <li><strong>Stripe</strong> — payment processing for Credit Pack purchases.</li>
              <li><strong>Supabase</strong> — our database and, for self-serve accounts, authentication provider.</li>
              <li>
                <strong>[Extraction model host]</strong> — where the extraction pipeline runs on hosted GPU
                infrastructure rather than in-process, a drawing may be sent there solely to produce its
                Output.
              </li>
            </ul>
            <p>
              We do not sell personal data, and we do not share your Content with other customers or with
              advertisers. We may disclose data if required by law or to protect the security of the
              Service.
            </p>

            <h2>
              <span>6</span>Data Retention
            </h2>
            <p>
              We retain your account data, Content, and Output for as long as your Organization&rsquo;s
              account is active, or as needed to provide the Service, unless you request earlier deletion
              (Section 8) and we&rsquo;re not required to keep it longer for legal, security, or billing
              records. Admin audit-log entries are retained separately for security accountability.
            </p>

            <h2>
              <span>7</span>Data Security
            </h2>
            <p>
              Passwords are stored as salted hashes, not plain text. Session cookies are HTTP-only and
              signed. Access to Organization data is role-gated, and privileged operator actions are
              recorded in an audit trail. No method of storage or transmission is 100% secure, and we
              can&rsquo;t guarantee absolute security — but we treat your Content, which is often
              commercially sensitive engineering data, accordingly.
            </p>

            <h2>
              <span>8</span>Your Rights &amp; Choices
            </h2>
            <p>
              You can access and export your Content and Output at any time from within the Service. You
              may request a copy of, correction to, or deletion of your personal data by contacting us at
              the address below; we&rsquo;ll act on deletion requests within a commercially reasonable
              time, subject to what we must retain for legal, security, or billing purposes (see Section
              6). If you&rsquo;re in a jurisdiction with statutory rights beyond these (for example
              GDPR&rsquo;s right to portability/restriction, or CCPA&rsquo;s right to opt out of
              &ldquo;sale&rdquo; — which does not apply here since we don&rsquo;t sell data),{" "}
              <strong>[jurisdiction-specific rights language to be added by counsel]</strong>.
            </p>

            <h2>
              <span>9</span>International Data Transfers
            </h2>
            <p>
              Your data may be processed in <strong>[data hosting region(s)]</strong>, which may be outside
              your own country. Where required, we rely on appropriate safeguards (such as standard
              contractual clauses) for any such transfer.
            </p>

            <h2>
              <span>10</span>Children&rsquo;s Privacy
            </h2>
            <p>
              The Service is intended for business use and is not directed to children. We do not
              knowingly collect personal data from children under 16.
            </p>

            <h2>
              <span>11</span>Changes to This Policy
            </h2>
            <p>
              We may update this Policy from time to time. If a change is material, we will provide
              reasonable notice (for example, an in-app notice or an email to your Organization&rsquo;s
              administrators) before it takes effect.
            </p>

            <h2>
              <span>12</span>Contact
            </h2>
            <p>
              Questions or requests about this Policy: <a href="mailto:privacy@[your-domain]">privacy@[your-domain]</a>.
              See also our <a href="/terms">Terms of Service</a>.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
