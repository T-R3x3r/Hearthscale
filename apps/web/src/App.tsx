/**
 * Hearthscale marketing page — the paper/industrial composition with the
 * canonical navy + Molten Gold palette and an ease-first product story.
 *
 * The hero is authored on a 1200px canvas. Its decorative shapes scale with
 * the available fold (`useHeroFit`) while all copy stays at its authored size
 * and continues to respond normally to browser zoom.
 */
import { SiteFooter } from './components/SiteFooter.tsx';
import { SiteHeader } from './components/SiteHeader.tsx';
import { appHomeHref } from './surface.ts';
import { useHeroFit } from './useHeroFit.ts';

/** 23 concentric hairline rounded rects filling the hero's pill. */
function Rings() {
  return (
    <svg width="820" height="470" viewBox="0 0 820 470" aria-hidden="true">
      {Array.from({ length: 23 }, (_, i) => (
        <rect
          key={i}
          x={6 + 10 * i}
          y={6 + 10 * i}
          width={808 - 20 * i}
          height={458 - 20 * i}
          rx={229 - 10 * i}
          fill="none"
          stroke="rgba(255,157,46,.38)"
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}

const RAIL_L =
  'NO TERMINAL · NO DOCKER · NO PORT FORWARDING · NO TERMINAL · NO DOCKER · NO PORT FORWARDING';
const RAIL_R =
  'ENCRYPTED TRAFFIC · LOCAL INFERENCE · ANY BROWSER · ENCRYPTED TRAFFIC · LOCAL INFERENCE · ANY BROWSER';

const STRIP = [
  [
    '№ 01',
    'Guided setup',
    'Hearth handles the inference engine, model setup, and secure connection.',
  ],
  [
    '№ 02',
    'Encrypted traffic',
    'TLS protects traffic between your browser, the relay, and the Hearthscale client.',
  ],
  [
    '№ 03',
    'Open it anywhere',
    'Phone, tablet, or laptop — sign in and open your AI directly from the browser.',
  ],
] as const;

const STEPS = [
  {
    n: '01',
    label: 'ACCOUNT',
    title: 'Log in to Hearthscale',
    copy: 'Use your Google account. This is the same account you will use to set up Hearth and open your AI elsewhere.',
  },
  {
    n: '02',
    label: 'INSTALL',
    title: 'Install the Hearthscale client',
    copy: 'Hearth sets up the inference engine and chooses a model for you. No terminal, Docker, or config files.',
  },
  {
    n: '03',
    label: 'USE IT',
    title: 'Use your AI from any device',
    copy: 'Open app.hearthscale.com in a browser. Your request travels over encrypted connections to Hearth for local inference.',
  },
] as const;

const CAPABILITIES = [
  {
    label: 'NO TERMINAL',
    title: 'A guided path from zero to local AI',
    copy: 'You do not need to know which runtime to install, which flags to set, or which commands to run.',
  },
  {
    label: 'MODEL MATCHING',
    title: 'A sensible model, chosen for you',
    copy: 'Hearth handles model selection so you can start with a sensible default instead of comparing formats and sizes.',
  },
  {
    label: 'NO NETWORKING',
    title: 'Nothing to change on your router',
    copy: 'The client makes an outbound connection. There are no ports to open and no static IP to configure.',
  },
  {
    label: 'ONE ACCOUNT',
    title: 'Your AI, available in your browser',
    copy: 'Sign in from another computer, your tablet, or your phone and use your AI directly from the browser.',
  },
] as const;

const CONNECTION_SPEC = [
  ['INFERENCE', 'RUNS LOCALLY'],
  ['WEB TRAFFIC', 'ENCRYPTED IN TRANSIT'],
  ['CONNECTION', 'OUTBOUND FROM THE CLIENT'],
  ['ROUTER CHANGES', 'NONE'],
] as const;

const PLANS = [
  {
    index: '01',
    name: 'Personal',
    availability: 'Free',
    available: true,
    features: ['1 account', 'Up to 3 devices', 'Web chat in any browser'],
  },
  {
    index: '02',
    name: 'Pro',
    availability: 'Coming soon',
    available: false,
    features: [
      '1 account',
      'Unlimited devices',
      'Web chat',
      'OpenAI-compatible endpoint for agentic models',
    ],
  },
  {
    index: '03',
    name: 'Enterprise',
    availability: 'Coming soon',
    available: false,
    features: [
      'Everything in Pro',
      'Pricing per seat',
      'Roles and access control',
      'Shared billing',
    ],
  },
] as const;

const FAQ = [
  [
    'Do I need local AI already installed?',
    'No. Hearth includes and manages its own inference engine, so you do not need to set up runtimes, model formats, Docker, or terminal commands first.',
  ],
  ['Which platforms are supported?', 'macOS and Windows, with Linux coming soon.'],
  [
    'Do I need to be technical?',
    'No. If you can install an app and sign in, you can use Hearth. It handles model setup and the connection for you.',
  ],
  ['How much does Hearth cost?', 'Personal use is free. Pro and Enterprise are coming soon.'],
] as const;

export function App() {
  useHeroFit();
  const appHref = appHomeHref();

  return (
    <div className="sheet" data-theme="dark">
      <SiteHeader />

      <main>
        <section className="hero">
          <div className="rail rail-l" aria-hidden="true">
            <span>{RAIL_L}</span>
          </div>
          <div className="rail rail-r" aria-hidden="true">
            <span>{RAIL_R}</span>
          </div>
          <div className="hero-canvas">
            <a className="hero-disc" href={appHref}>
              <span className="hero-disc-kick">START HERE · NO TERMINAL</span>
              <span className="hero-disc-title">
                Online in
                <br />
                minutes.
              </span>
              <span className="hero-disc-btn">GET STARTED</span>
              <span className="hero-disc-note">GOOGLE SIGN-IN · MACOS + WINDOWS</span>
            </a>
            <div className="hero-circle" aria-hidden="true" />
            <div className="hero-tri" aria-hidden="true" />
            <div className="hero-rings" aria-hidden="true">
              <Rings />
            </div>
            <div className="hero-num" aria-hidden="true">
              01
            </div>
            <div className="hero-copy">
              <div className="hero-kick">ONE CLICK TO BRING YOUR LOCAL AI ONLINE</div>
              <h1>
                Local AI.
                <br />
                Without the
                <br />
                setup.
              </h1>
              <div className="hero-free">PERSONAL USE IS FREE.</div>
              <p className="hero-lede">
                Sign in, install Hearth, and use your own AI from any browser.
              </p>
            </div>
            <div className="hero-actions">
              <a className="btn btn-secondary" href="#how">
                SEE THE 3 STEPS ↓
              </a>
            </div>
          </div>
        </section>

        <section className="strip" aria-label="Hearthscale benefits">
          {STRIP.map(([n, title, copy]) => (
            <div className="strip-cell" key={n}>
              <div className="label">{n}</div>
              <div className="strip-title">{title}</div>
              <div className="strip-copy">{copy}</div>
            </div>
          ))}
        </section>

        <section id="how" className="how">
          <div className="how-head">
            <div className="how-head-l">
              <div className="sec-index">§ 01 — HOW IT WORKS</div>
              <h2>
                Three simple steps.
                <br />
                Hearth handles the hard parts.
              </h2>
            </div>
            <p className="copy how-head-r">
              No terminal. No Docker. No model hunting. No port forwarding. If you can install an
              app, you can run local AI.
            </p>
          </div>

          <div className="grid-boxed how-grid">
            {STEPS.map((step) => (
              <div className="how-cell" key={step.n}>
                <div className="how-num">{step.n}</div>
                <span className="label">{step.label}</span>
                <h3>{step.title}</h3>
                <p className="copy">{step.copy}</p>
              </div>
            ))}
          </div>

          <figure className="figure product-figure">
            <div className="figure-mat">
              <div className="app-preview">
                <div className="preview-bar">
                  <span className="preview-url">app.hearthscale.com/chat</span>
                  <span className="preview-status">
                    <i aria-hidden="true" /> YOUR AI READY
                  </span>
                </div>
                <div className="preview-body">
                  <aside className="preview-sidebar">
                    <span className="preview-label">HEARTH</span>
                    <strong>Your AI</strong>
                    <span className="preview-detail">LOCAL · CONNECTED</span>
                    <span className="preview-label preview-model-label">MODEL</span>
                    <strong>Local default</strong>
                  </aside>
                  <div className="preview-chat">
                    <span className="preview-label">CONNECTED · YOUR AI</span>
                    <h3>Your AI is ready.</h3>
                    <div className="preview-message">Help me plan dinner from what I have.</div>
                    <div className="preview-response">
                      <span className="preview-mark" aria-hidden="true">
                        H
                      </span>
                      <p>Your request is running locally.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <figcaption className="figure-cap">
              <span>FIG. 1 — YOUR AI, AVAILABLE AT APP.HEARTHSCALE.COM</span>
              <span>ENCRYPTED CONNECTION · LOCAL INFERENCE</span>
            </figcaption>
          </figure>
        </section>

        <section id="why" className="caps">
          <div className="caps-head">
            <div className="sec-index">§ 02 — WHAT HEARTH HANDLES</div>
            <h2 className="h-section">Local AI without becoming your own IT department.</h2>
          </div>
          <div className="grid-bleed caps-grid">
            {CAPABILITIES.map((capability) => (
              <div className="caps-cell" key={capability.label}>
                <div className="caps-tag">
                  <span className="dot" />
                  <span className="label">{capability.label}</span>
                </div>
                <h3>{capability.title}</h3>
                <p className="copy">{capability.copy}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="security" className="privacy on-ink">
          <div className="privacy-hatch" aria-hidden="true" />
          <div className="privacy-inner">
            <div className="privacy-l">
              <div className="sec-index">§ 03 — THE CONNECTION</div>
              <h2>Your AI runs locally.</h2>
              <p className="privacy-copy">
                Your browser and Hearthscale client connect using encrypted transport. Requests pass
                through the Hearthscale relay to Hearth, where the model actually runs. No router
                changes or inbound ports are required.
              </p>
            </div>
            <dl className="spec-list">
              {CONNECTION_SPEC.map(([term, value]) => (
                <div className="spec-row" key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="pricing" className="pricing">
          <div className="pricing-head">
            <div>
              <div className="sec-index">§ 04 — PLANS</div>
              <h2 className="h-section">Plans and pricing.</h2>
            </div>
            <p className="copy">Personal is free. Pro and Enterprise are coming soon.</p>
          </div>

          <div className="grid-boxed pricing-grid">
            {PLANS.map((plan) => (
              <article
                className={`plan-card${plan.available ? ' plan-card-current' : ''}`}
                key={plan.name}
              >
                <div className="plan-head">
                  <span className="plan-availability">{plan.availability}</span>
                  <span className="plan-index">PLAN {plan.index}</span>
                </div>
                <h3 className="plan-name">{plan.name}</h3>
                <ul className="plan-features">
                  {plan.features.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <div className="plan-action">
                  {plan.available ? (
                    <a className="btn btn-primary" href={appHref}>
                      GET STARTED
                    </a>
                  ) : (
                    <span className="btn btn-secondary" aria-disabled="true">
                      COMING SOON
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="questions" className="faq">
          <div className="sec-index">§ 05 — STRAIGHT ANSWERS</div>
          <div className="faq-grid">
            {FAQ.map(([question, answer]) => (
              <div className="faq-item" key={question}>
                <h3>{question}</h3>
                <p className="copy">{answer}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="cta">
          <div>
            <div className="cta-kick">NO TERMINAL · NO PORT FORWARDING</div>
            <h2>Local AI should be this easy.</h2>
          </div>
          <div className="cta-actions">
            <a className="btn btn-on-gold-solid" href={appHref}>
              GET STARTED
            </a>
            <a className="btn btn-on-gold-ghost" href="#how">
              SEE HOW IT WORKS
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
