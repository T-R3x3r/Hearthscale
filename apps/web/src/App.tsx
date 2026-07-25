/**
 * Hearthscale landing page. A streamlined, on-brand marketing page (navy +
 * Molten Gold, per docs/BRAND.md). This is the "basic static site to get going";
 * the full marketing site is follow-up work. It renders with no backend — the
 * footer just reflects live API health when the server is present.
 */
import { useEffect, useState } from 'react';
import { getHealth, type HealthStatus } from './api.ts';

function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={(size * 36) / 46}
      viewBox="9 14 46 36"
      fill="none"
      aria-label="Hearthscale"
    >
      <g stroke="url(#hsg)" strokeWidth="6" strokeLinecap="round">
        <path d="M14 46V31" />
        <path d="M23 46V24" />
        <path d="M32 46V19" />
        <path d="M41 46V24" />
        <path d="M50 46V31" />
      </g>
      <defs>
        <linearGradient id="hsg" x1="32" y1="19" x2="32" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffd074" />
          <stop offset="1" stopColor="#ff9d2e" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  useEffect(() => {
    void getHealth().then(setHealth);
  }, []);

  return (
    <div className="page">
      <header className="hdr">
        <a className="brand" href="/">
          <Mark size={30} />
          <span className="wm">Hearthscale</span>
        </a>
        <nav className="nav">
          <a href="#how">How it works</a>
          <a href="#download" className="cta">
            Download
          </a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="kick">◢ YOUR AI · YOUR HARDWARE · ANYWHERE</div>
          <h1>
            Bring your local AI <span className="u">online.</span>
          </h1>
          <p className="lede">
            One click installs an AI model matched to your machine — then put it to work from your
            phone, your laptop, anywhere. Private, on your own hardware, zero setup knowledge
            required.
          </p>
          <div className="actions">
            <a className="btn gold" href="#download">
              Download for macOS
            </a>
            <span className="meta">macOS today · Windows &amp; Linux soon</span>
          </div>
        </section>

        <section id="how" className="how">
          <div className="cell">
            <div className="n">01</div>
            <h3>A model that fits your machine</h3>
            <p>
              Hearth reads your hardware — chip, memory, GPU — and installs a model that runs well
              on it. No research, no settings, no terminal.
            </p>
          </div>
          <div className="cell">
            <div className="n">02</div>
            <h3>One encrypted line out</h3>
            <p>
              A single outbound connection to the nearest edge. No inbound ports, no static IP, no
              firewall or router changes.
            </p>
          </div>
          <div className="cell">
            <div className="n">03</div>
            <h3>Your AI gets to work</h3>
            <p>
              Ask questions, hand off tasks, let agents run on your machines — from wherever you
              are, phone included.
            </p>
          </div>
        </section>

        <section id="download" className="cta-band">
          <div className="kick">READY IN MINUTES · ZERO KNOWLEDGE REQUIRED</div>
          <h2>Bring your local AI online.</h2>
          <a className="btn gold" href="#">
            Download for macOS
          </a>
        </section>
      </main>

      <footer className="ftr">
        <div className="fbrand">
          <Mark size={22} />
          <span className="wm">Hearthscale</span>
        </div>
        <div className="fstatus mono">
          {health ? `api ${health.ok ? 'up' : 'down'} · db ${health.db}` : 'static'}
        </div>
      </footer>
    </div>
  );
}
