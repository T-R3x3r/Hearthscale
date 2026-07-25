/**
 * Hearthscale landing page — a 1:1 implementation of the "Hearthscale Landing"
 * Claude Design composition (paper/industrial direction, docs/DESIGN.md).
 *
 * The page is authored on a 1200px canvas and every shape in the hero sits at
 * its exact pixel offset inside it. `useSheetScale` scales that canvas
 * uniformly to the viewport width, so the page is full-bleed and the
 * composition holds its authored proportions exactly.
 *
 * Presentation only — no data, no backend calls. The fail-soft API client in
 * `api.ts` stays available for the dashboard.
 */
import { useEffect } from 'react';

/** Design canvas width (docs/DESIGN.md §3). */
const CANVAS_W = 1200;
const REFLOW_W = 900;

/**
 * Scales the 1200px design canvas uniformly to the viewport width, so the page
 * is full-bleed and every shape keeps its authored size, position and spacing.
 *
 * The scale is uniform on purpose: making the fold fit the viewport height as
 * well would require widening the canvas, which pulls the ring pill and the
 * gold disc apart and stretches the hero's middle. Instead the nav + hero fill
 * roughly one screen at any normal window aspect and the three steps sit just
 * below. Below REFLOW_W the sheet stops scaling and the grids reflow.
 */
function useSheetScale() {
  useEffect(() => {
    const root = document.documentElement;
    const fit = () => {
      const vw = root.clientWidth;
      root.style.setProperty('--sheet-zoom', String(vw < REFLOW_W ? 1 : vw / CANVAS_W));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
    };
  }, []);
}

interface MarkProps {
  width: number;
  height: number;
  /** Molten Gold gradient (nav) vs. flat ink monochrome (footer). BRAND.md §2. */
  gradient?: boolean;
}

/** The grate mark, tight crop. See docs/BRAND.md §1. */
function Mark({ width, height, gradient = true }: MarkProps) {
  return (
    <svg width={width} height={height} viewBox="9 14 46 36" fill="none" aria-hidden="true">
      <g stroke={gradient ? 'url(#hs-mark-gold)' : '#0c162b'} strokeWidth="6" strokeLinecap="round">
        <path d="M14 46V31" />
        <path d="M23 46V24" />
        <path d="M32 46V19" />
        <path d="M41 46V24" />
        <path d="M50 46V31" />
      </g>
      {gradient && (
        <defs>
          <linearGradient
            id="hs-mark-gold"
            x1="32"
            y1="19"
            x2="32"
            y2="46"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#ffd074" />
            <stop offset="1" stopColor="#ff9d2e" />
          </linearGradient>
        </defs>
      )}
    </svg>
  );
}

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
    copy: 'A 14 MB tray app. It ships the engine and picks a model that fits your machine — nothing to install after it.',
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
  useSheetScale();

  return (
    <div className="sheet">
      <header className="nav">
        <a className="lockup" href="/">
          <Mark width={38} height={30} />
          <span className="wm">Hearthscale</span>
        </a>
        <nav className="nav-right">
          <a className="nav-link" href="#how">
            HOW IT WORKS
          </a>
          <a className="nav-link" href="#pricing">
            PRICING
          </a>
          <a className="btn btn-nav-ghost" href="#download">
            LOG IN
          </a>
          <a className="btn btn-nav-primary" href="#download">
            DOWNLOAD
          </a>
        </nav>
      </header>

      <main>
        {/* Hero. DOM order carries the stacking: disc (z2) → circle → triangle
            → rings → rails (z4) → numeral (z3) → copy → actions. */}
        <section className="hero">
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
          <div className="rail rail-l" aria-hidden="true">
            <span>{RAIL_L}</span>
          </div>
          <div className="rail rail-r" aria-hidden="true">
            <span>{RAIL_R}</span>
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
            <div className="caps-cell">
              <div className="caps-tag">
                <span className="dot" />
                <span className="label">MULTI-DEVICE</span>
              </div>
              <h3>Every machine you own, one account</h3>
              <p className="copy">
                Pair the desktop upstairs and the laptop in your bag. Pick which one answers, per
                conversation.
              </p>
            </div>
            <div className="caps-cell">
              <div className="caps-tag">
                <span className="dot" />
                <span className="label">YOUR MODELS</span>
              </div>
              <h3>Swap models without swapping tools</h3>
              <p className="copy">
                Bundled defaults to start, any GGUF you like after. The endpoint stays the same when
                the model changes.
              </p>
            </div>
            <div className="caps-cell">
              <div className="caps-tag">
                <span className="dot" />
                <span className="label">ROADMAP · API</span>
              </div>
              <h3>OpenAI-compatible, when you need code</h3>
              <p className="copy">
                Point an existing client at your own key and keep the SDK you already wrote.
              </p>
              <div className="endpoint">api.hearthscale.com/v1</div>
            </div>
            <div className="caps-cell">
              <div className="caps-tag">
                <span className="dot" />
                <span className="label">HEADROOM</span>
              </div>
              <h3>Built for agents, not just chat</h3>
              <p className="copy">
                Chat is the first surface. The same relay is what long-running, tool-using work will
                ride on.
              </p>
            </div>
          </div>
        </section>

        <section className="privacy">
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
            <a className="btn btn-on-ember-ghost" href="#download">
              LOG IN
            </a>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-lockup">
          <Mark width={26} height={21} gradient={false} />
          <span className="wm">Hearthscale</span>
        </div>
        <nav className="footer-links">
          <a href="#how">HOW IT WORKS</a>
          <a href="#pricing">PRICING</a>
          <a href="#download">DOCS</a>
          <a href="#download">PRIVACY</a>
          <a href="#download">LOG IN</a>
        </nav>
      </footer>
    </div>
  );
}
