import type { Metadata } from "next";
import LandingNav from "@/components/landing/LandingNav";
import Footer from "@/components/landing/Footer";

export const metadata: Metadata = {
  title: "Terms of Service — Vernier",
  description: "The terms that govern use of Vernier, the OCR-to-inspection-report ballooning platform.",
};

const EFFECTIVE_DATE = "August 13, 2026";

// Original draft, written for Vernier's actual product surface (accounts,
// orgs/API keys, credit-based billing via Stripe, uploaded drawings,
// probabilistic OCR/vector extraction output). Not copied from any other
// site — see PLAN.md for the /terms entry. Bracketed fields are entity
// specifics only counsel/the business owner can fill in; see the notice
// below.
export default function TermsPage() {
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
              TERMS OF SERVICE
            </h1>
            <div className="lp-legal-updated">Effective {EFFECTIVE_DATE} &middot; Rev A</div>

            <div className="lp-titleblock" style={{ marginTop: 24 }}>
              <div>
                <div className="lp-titleblock-k">DOCUMENT</div>
                <div className="lp-titleblock-v">TERMS OF SERVICE</div>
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
                <a className="lp-navlink" href="mailto:legal@[your-domain]" style={{ fontFamily: "'IBM Plex Mono',monospace" }}>
                  legal@[your-domain]
                </a>
              </div>
            </div>

            <div className="lp-legal-note">
              <span aria-hidden="true">&#9888;</span>
              <p>
                Drafting notice — this is a professionally structured starting point, not a filed legal
                document. It has <strong>not</strong> been reviewed by an attorney. Before publishing:
                fill in the bracketed fields (operating entity name, registered address, governing-law
                jurisdiction, contact email), confirm the billing/refund language matches your actual
                Stripe configuration, and have counsel review it against the laws that apply to where
                your customers are. Replace this notice once that review is done.
              </p>
            </div>

            <h2>
              <span>1</span>Acceptance of Terms
            </h2>
            <p>
              These Terms of Service (&ldquo;Terms&rdquo;) govern access to and use of Vernier, a web
              application and API that reads dimensional characteristics off engineering drawings,
              places them as numbered balloons, and exports inspection reports (together, the
              &ldquo;Service&rdquo;), operated by <strong>[Company Legal Name]</strong> (&ldquo;Vernier,&rdquo;
              &ldquo;we,&rdquo; &ldquo;us&rdquo;). By creating an account, signing in, or using the
              Service through the API, you agree to these Terms on behalf of yourself and, if
              applicable, the organization you represent (&ldquo;you,&rdquo; &ldquo;your&rdquo;). If you
              do not agree, do not use the Service.
            </p>

            <h2>
              <span>2</span>Definitions
            </h2>
            <ul>
              <li>
                <strong>Account</strong> — a credentialed identity (email/password or an issued API key)
                used to authenticate to the Service.
              </li>
              <li>
                <strong>Organization</strong> — a billing and access-control unit that owns credits,
                documents, and members; every Account belongs to exactly one Organization.
              </li>
              <li>
                <strong>Content</strong> — any drawing, document, image, or file you or your Organization
                upload to the Service.
              </li>
              <li>
                <strong>Output</strong> — the characteristics, balloons, numbering, and exported files
                (PDF, Excel, FAI) the Service generates from Content.
              </li>
              <li>
                <strong>Credits</strong> — the prepaid unit that meters extraction, export, and API usage,
                purchased as Credit Packs.
              </li>
            </ul>

            <h2>
              <span>3</span>Accounts, Organizations &amp; Roles
            </h2>
            <p>
              You are responsible for the accuracy of your account information and for safeguarding your
              credentials and any API keys issued to your Organization. Roles (including administrator
              and reviewer roles) determine what a given Account can see and change within an
              Organization; you are responsible for assigning roles appropriately and for all activity
              that occurs under your Organization&rsquo;s Accounts and API keys, whether or not you
              authorized it, except to the extent caused by our failure to safeguard the Service.
              Notify us promptly at the contact below if you suspect unauthorized access.
            </p>

            <h2>
              <span>4</span>Your Content
            </h2>
            <p>
              You retain all ownership rights in your Content and in the Output generated from it. You
              grant Vernier a limited, non-exclusive license to host, process, and display your Content
              and Output solely to provide, maintain, and support the Service to you — including running
              the extraction pipeline, storing exports, and, if you contact us for support, letting our
              personnel view what you&rsquo;ve flagged. We do not use your Content or Output to train
              extraction models for other customers, and we do not sell it. You are responsible for
              having the rights necessary to upload each drawing and for complying with any
              confidentiality or export-control obligations attached to it (e.g. ITAR/EAR-restricted
              drawings) — the Service is a processing tool, not a substitute for your own handling
              controls.
            </p>

            <h2>
              <span>5</span>Extraction Output Is Not a Substitute for Engineering Judgment
            </h2>
            <p>
              Vernier&rsquo;s extraction pipeline reads dimensions either exactly (native text from a
              digital CAD PDF) or probabilistically (OCR on a scanned drawing, reported with a confidence
              score). OCR-derived characteristics, low-confidence reads, and any auto-detected regions or
              views <strong>may be incomplete or incorrect</strong>. The Service is a productivity and
              review aid, not a certified measurement or inspection system. You are solely responsible
              for reviewing, verifying, and approving every characteristic before relying on it for
              manufacturing, inspection, procurement, or any safety-, quality-, or compliance-related
              decision. We disclaim liability for decisions made from unreviewed or incorrectly reviewed
              Output.
            </p>

            <h2>
              <span>6</span>Acceptable Use
            </h2>
            <p>You agree not to:</p>
            <ul>
              <li>Upload Content you do not have the right to upload, or that infringes a third party&rsquo;s intellectual property;</li>
              <li>Use the Service to violate any applicable law, export-control regulation, or third-party agreement;</li>
              <li>Attempt to bypass Credit metering, rate limits, or Organization/role access controls;</li>
              <li>Probe, scan, or attack the Service&rsquo;s infrastructure, or reverse-engineer the extraction pipeline beyond what applicable law permits;</li>
              <li>Resell or provide the Service to third parties outside your Organization without our written consent.</li>
            </ul>

            <h2>
              <span>7</span>Credits, Billing &amp; Payment
            </h2>
            <p>
              Extraction, export, and API usage are metered in Credits, purchased in advance as Credit
              Packs and processed by Stripe, our payment processor. You authorize us (via Stripe) to
              charge your payment method for the Credit Packs you purchase. Prices exclude applicable
              taxes unless stated otherwise. <strong>Credits are non-refundable and do not expire</strong>{" "}
              except as required by applicable law or as separately agreed in writing; we may adjust
              Credit Pack pricing prospectively, which does not affect Credits already purchased. If a
              payment fails, we may suspend paid functionality for the affected Organization until
              payment is resolved.
            </p>

            <h2>
              <span>8</span>Intellectual Property
            </h2>
            <p>
              Vernier owns all right, title, and interest in the Service itself — the software,
              extraction pipeline, models, UI, and documentation — excluding your Content and Output.
              Nothing in these Terms transfers any of that to you beyond the limited right to use the
              Service as intended. Feedback you give us about the Service may be used without
              restriction or obligation to you.
            </p>

            <h2>
              <span>9</span>Third-Party Services
            </h2>
            <p>
              The Service relies on subprocessors to operate, including Stripe (payments), a database
              and auth provider, and, where configured, a GPU-hosted extraction model. Your use of the
              Service is also subject to those providers&rsquo; applicable terms where you interact with
              them directly (for example, entering payment details into Stripe&rsquo;s checkout). We
              remain responsible for the Service as a whole.
            </p>

            <h2>
              <span>10</span>Data Retention, Export &amp; Deletion
            </h2>
            <p>
              We retain your Content, Output, and exports for as long as your Organization&rsquo;s
              account is active, or as needed to provide the Service, unless a shorter period is
              requested and technically feasible. You may export your Output (ballooned PDF, Excel, FAI)
              at any time from within the Service. On request, we will delete an Organization&rsquo;s
              Content and Output within a commercially reasonable time, subject to what we must retain
              for legal, security, or billing records.
            </p>

            <h2>
              <span>11</span>Suspension &amp; Termination
            </h2>
            <p>
              You may stop using the Service and close your Organization&rsquo;s account at any time. We
              may suspend or terminate access if you materially breach these Terms (including Section 6),
              if required by law, or if your account is delinquent on payment after notice. On
              termination, your right to use the Service ends; sections that by their nature should
              survive (including Sections 4&ndash;5, 8, and 12&ndash;15) continue to apply.
            </p>

            <h2>
              <span>12</span>Disclaimer of Warranties
            </h2>
            <p>
              THE SERVICE AND ALL OUTPUT ARE PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE,&rdquo;
              WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, OR STATUTORY, INCLUDING IMPLIED
              WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, NON-INFRINGEMENT, AND
              ACCURACY OF EXTRACTED DATA. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED,
              ERROR-FREE, OR THAT ALL CHARACTERISTICS WILL BE DETECTED OR CORRECTLY READ.
            </p>

            <h2>
              <span>13</span>Limitation of Liability
            </h2>
            <p>
              TO THE MAXIMUM EXTENT PERMITTED BY LAW, VERNIER WILL NOT BE LIABLE FOR ANY INDIRECT,
              INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR FOR LOST PROFITS, LOST DATA, OR
              BUSINESS INTERRUPTION, ARISING FROM YOUR USE OF THE SERVICE OR RELIANCE ON ITS OUTPUT, EVEN
              IF ADVISED OF THE POSSIBILITY. VERNIER&rsquo;S TOTAL LIABILITY FOR ANY CLAIM ARISING FROM
              THESE TERMS OR THE SERVICE WILL NOT EXCEED THE AMOUNT YOUR ORGANIZATION PAID FOR CREDITS IN
              THE THREE (3) MONTHS PRECEDING THE CLAIM.
            </p>

            <h2>
              <span>14</span>Indemnification
            </h2>
            <p>
              You will indemnify and hold Vernier harmless from third-party claims arising from your
              Content, your breach of these Terms, or your violation of applicable law, including
              reasonable legal fees, except to the extent caused by our own breach of these Terms.
            </p>

            <h2>
              <span>15</span>Governing Law &amp; Dispute Resolution
            </h2>
            <p>
              These Terms are governed by the laws of <strong>[Governing Law Jurisdiction]</strong>,
              without regard to conflict-of-law principles. Any dispute arising from these Terms or the
              Service will be brought exclusively in the courts located in{" "}
              <strong>[Venue]</strong>, and you consent to their jurisdiction.
            </p>

            <h2>
              <span>16</span>Changes to These Terms
            </h2>
            <p>
              We may update these Terms from time to time. If a change is material, we will provide
              reasonable notice (for example, an in-app notice or an email to your Organization&rsquo;s
              administrators) before it takes effect. Continued use of the Service after a change takes
              effect constitutes acceptance of the updated Terms.
            </p>

            <h2>
              <span>17</span>Miscellaneous
            </h2>
            <p>
              If any provision of these Terms is held unenforceable, the remaining provisions stay in
              effect. Our failure to enforce a provision is not a waiver of it. You may not assign these
              Terms without our consent; we may assign them in connection with a merger, acquisition, or
              sale of assets. These Terms are the entire agreement between you and Vernier regarding the
              Service, superseding any prior agreement on the same subject.
            </p>

            <h2>
              <span>18</span>Contact
            </h2>
            <p>
              Questions about these Terms: <a href="mailto:legal@[your-domain]">legal@[your-domain]</a>.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
