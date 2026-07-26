/**
 * Hearthscale landing page — a 1:1 implementation of the "Hearthscale Landing"
 * Claude Design composition (paper/industrial direction, docs/DESIGN.md).
 *
 * The hero is authored on a 1200px canvas. The band is full-bleed and its
 * height is whatever the first screen has left after the nav and the three-box
 * strip, so those boxes always close the fold. The decorative shapes anchor to
 * the band's edges and scale with that height (`useHeroFit`); the headline and
 * copy stay at authored size so browser zoom still works. Below 1200px the
 * decorative layer drops and the grids reflow.
 *
 * Chrome (header, drawer, footer) and every reusable class come from the shared
 * design system — see `components/` and `styles/design-system.css`.
 *
 * Presentation only — no data, no backend calls. The fail-soft API client in
 * `api.ts` stays available for the dashboard.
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
          stroke="rgba(226,85,30,.35)"
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}

const RAIL_L =
  'LOCAL MODEL · SECURE TUNNEL · NO PORT FORWARDING · LOCAL MODEL · SECURE TUNNEL · NO PORT FORWARDING';
const RAIL_R =
  'RUNS ON YOUR HARDWARE · NOTHING LOGGED · NO CLOUD · RUNS ON YOUR HARDWARE · NOTHING LOGGED · NO CLOUD';

const STRIP = [
  [
    '№ 01',
    'Online in one click',
    'Hearthscale detects the model you already run and gives it a secure URL.',
  ],
  [
    '№ 02',
    'Private by default',
    'Prompts stay on your machine. Nothing is logged, nothing leaves.',
  ],
  ['№ 03', 'Reachable anywhere', 'Phone, laptop, apps, teammates — all on one endpoint.'],
] as const;

const STEPS = [
  {
    n: '01',
    label: 'INSTALL',
    title: 'Drag Hearth to Applications',
    copy: 'A 14 MB tray app. It ships the engine and picks a model that fits your machine — nothing to install after it.',
  },
  {
    n: '02',
    label: 'SIGN IN',
    title: 'One click, one account',
    copy: 'Signing in pairs this machine to your account and opens an outbound tunnel. Your router never learns about it.',
  },
  {
    n: '03',
    label: 'USE IT',
    title: 'Open the chat from anywhere',
    copy: 'Any browser, any device, signed in as you. The prompt travels to your hardware and the answer comes back.',
  },
] as const;

const CAPS = [
  {
    label: 'MULTI-DEVICE',
    title: 'Every machine you own, one account',
    copy: 'Pair the desktop upstairs and the laptop in your bag. Pick which one answers, per conversation.',
  },
  {
    label: 'YOUR MODELS',
    title: 'Swap models without swapping tools',
    copy: 'Bundled defaults to start, any GGUF you like after. The endpoint stays the same when the model changes.',
  },
  {
    label: 'ROADMAP · API',
    title: 'OpenAI-compatible, when you need code',
    copy: 'Point an existing client at your own key and keep the SDK you already wrote.',
    endpoint: 'api.hearthscale.com/v1',
  },
  {
    label: 'HEADROOM',
    title: 'Built for agents, not just chat',
    copy: 'Chat is the first surface. The same relay is what long-running, tool-using work will ride on.',
  },
] as const;

const PRIVACY_SPEC = [
  ['PROMPTS', 'NEVER LEAVE YOUR MACHINE'],
  ['RELAY', 'PASS-THROUGH ONLY'],
  ['TUNNEL', 'OUTBOUND, NO OPEN PORTS'],
  ['SYNC', 'END-TO-END ENCRYPTED'],
  ['TELEMETRY', 'OFF BY DEFAULT'],
] as const;

const FAQ = [
  [
    'Do I need a GPU?',
    'No. Any Apple Silicon Mac runs a useful model; the client picks one sized to your memory and tells you what to expect.',
  ],
  [
    'What happens when my machine is asleep?',
    'The chat tells you the device is offline and offers to wake it or switch to another paired machine.',
  ],
  [
    'Is this a wrapper around a hosted API?',
    'No. There is no third-party model behind it. If your machine is off, nothing answers.',
  ],
  [
    'Windows and Linux?',
    'macOS ships first. Windows is next, then Linux and a headless build for servers.',
  ],
] as const;

export function App() {
  useHeroFit();
  const loginHref = appHomeHref();

  return (
    <div className="sheet">
      <SiteHeader />

      <main>
        {/* Hero. The band is full-bleed and carries the rails at its edges.
            DOM order carries the stacking: rails (z4) → disc (z2) → circle →
            triangle → rings → numeral (z3) → copy → actions. */}
        <section className="hero">
          <div className="rail rail-l" aria-hidden="true">
            <span>{RAIL_L}</span>
          </div>
          <div className="rail rail-r" aria-hidden="true">
            <span>{RAIL_R}</span>
          </div>
          <div className="hero-canvas">
            <a className="hero-disc" href="#download">
              <span className="hero-disc-kick">ONE STEP · NO SETUP</span>
              <span className="hero-disc-title">
                Online in
                <br />
                90 seconds
              </span>
              <span className="hero-disc-btn">DOWNLOAD FOR MACOS</span>
              <span className="hero-disc-note">FREE · APPLE SILICON · 14 MB</span>
            </a>
            <div className="hero-circle" aria-hidden="true" />
            <div className="hero-tri" aria-hidden="true" />
            <div className="hero-rings" aria-hidden="true">
              <Rings />
            </div>
            <div className="hero-num" aria-hidden="true">
              90
            </div>
            <div className="hero-copy">
              <div className="hero-kick">YOUR MODEL · YOUR HARDWARE</div>
              <h1>
                Your AI.
                <br />
                Your machine.
                <br />
                Anywhere.
              </h1>
            </div>
            <div className="hero-actions">
              <a className="btn btn-secondary" href="#how">
                HOW IT WORKS ↓
              </a>
            </div>
          </div>
        </section>

        <section className="strip">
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
                Install once.
                <br />
                Everything else is already done.
              </h2>
            </div>
            <p className="copy how-head-r">
              No terminal, no Docker, no port forwarding, no config file. The client brings its own
              inference engine and its own tunnel.
            </p>
          </div>

          <div className="grid-boxed how-grid">
            {STEPS.map((s) => (
              <div className="how-cell" key={s.n}>
                <div className="how-num">{s.n}</div>
                <span className="label">{s.label}</span>
                <h3>{s.title}</h3>
                <p className="copy">{s.copy}</p>
              </div>
            ))}
          </div>

          <figure className="figure">
            <div className="figure-mat">
              <div className="figure-tag">IMAGE — app.hearthscale.com chat window</div>
              <div className="figure-spec">1072 × 420 · SHOW DEVICE PICKER + STREAMING REPLY</div>
            </div>
            <figcaption className="figure-cap">
              <span>FIG. 1 — THE WEB CHAT, RUNNING ON A MACHINE AT HOME</span>
              <span>NOTHING STORED · NOTHING LOGGED</span>
            </figcaption>
          </figure>
        </section>

        <section className="caps">
          <div className="caps-head">
            <div className="sec-index">§ 02 — WHAT YOU GET</div>
            <h2 className="h-section">A private endpoint that behaves like a hosted one.</h2>
          </div>
          <div className="grid-bleed caps-grid">
            {CAPS.map((c) => (
              <div className="caps-cell" key={c.label}>
                <div className="caps-tag">
                  <span className="dot" />
                  <span className="label">{c.label}</span>
                </div>
                <h3>{c.title}</h3>
                <p className="copy">{c.copy}</p>
                {'endpoint' in c && <div className="endpoint">{c.endpoint}</div>}
              </div>
            ))}
          </div>
        </section>

        <section id="privacy" className="privacy on-ink">
          <div className="privacy-hatch" aria-hidden="true" />
          <div className="privacy-inner">
            <div className="privacy-l">
              <div className="sec-index">§ 03 — PRIVACY</div>
              <h2>Nothing is stored. That is the whole design, not a setting.</h2>
              <p className="privacy-copy">
                Inference happens on your hardware. The relay passes bytes through and keeps none of
                them. Anything that syncs between your devices is encrypted before it leaves.
              </p>
            </div>
            <dl className="spec-list">
              {PRIVACY_SPEC.map(([term, value]) => (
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
              <div className="sec-index">§ 04 — PRICING</div>
              <h2 className="h-section">
                The compute is yours.
                <br />
                You pay for the plumbing.
              </h2>
            </div>
            <div className="pricing-note">
              NUMBERS ARE
              <br />
              PLACEHOLDERS
            </div>
          </div>
          <div className="grid-bleed tiers">
            <div className="tier">
              <div className="label">SOLO</div>
              <div className="tier-price">
                <b>Free</b>
              </div>
              <p className="tier-desc">One machine, one account, the full chat app.</p>
              <ul className="tier-feats">
                <li>1 paired device</li>
                <li>Bundled models</li>
                <li>Web chat, any browser</li>
              </ul>
              <div className="tier-cta">
                <a className="btn btn-secondary" href="#download">
                  DOWNLOAD
                </a>
              </div>
            </div>

            <div className="tier tier-pro">
              <div className="tier-head">
                <span className="label">PRO</span>
                <span className="tier-badge">MOST PEOPLE</span>
              </div>
              <div className="tier-price">
                <b>$8</b>
                <span className="tier-per">/ MONTH</span>
              </div>
              <p className="tier-desc">Everything you own, reachable from everywhere.</p>
              <ul className="tier-feats">
                <li>Unlimited devices</li>
                <li>Encrypted history sync</li>
                <li>API keys (at launch)</li>
                <li>Priority relay</li>
              </ul>
              <div className="tier-cta">
                <a className="btn btn-primary" href="#download">
                  START FREE TRIAL
                </a>
              </div>
            </div>

            <div className="tier">
              <div className="label">TEAM</div>
              <div className="tier-price">
                <b>$14</b>
                <span className="tier-per">/ SEAT</span>
              </div>
              <p className="tier-desc">Shared hardware for a small company, on your terms.</p>
              <ul className="tier-feats">
                <li>Shared machines</li>
                <li>Roles &amp; access control</li>
                <li>On-prem relay option</li>
                <li>Invoice billing</li>
              </ul>
              <div className="tier-cta">
                <a className="btn btn-secondary" href="#download">
                  TALK TO US
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="faq">
          <div className="sec-index">§ 05 — QUESTIONS</div>
          <div className="faq-grid">
            {FAQ.map(([q, a]) => (
              <div className="faq-item" key={q}>
                <h3>{q}</h3>
                <p className="copy">{a}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="download" className="cta">
          <div>
            <div className="cta-kick">FREE · APPLE SILICON · 14 MB</div>
            <h2>Bring your own AI online.</h2>
          </div>
          <div className="cta-actions">
            <a className="btn btn-on-ember-solid" href="#download">
              DOWNLOAD FOR MACOS
            </a>
            <a className="btn btn-on-ember-ghost" href={loginHref}>
              LOG IN
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
