import type { ReactNode } from 'react';
import {
  Button,
  CheckGlyph,
  DownloadGlyph,
  GraphicsGlyph,
  LockClosedGlyph,
  Lockup,
  MarketGlyph,
  MonoLabel,
} from '@hearthscale/ui';

/** The visitor's platform, for the primary download button's label. */
function visitorOs(): 'macOS' | 'Windows' | 'Linux' {
  const ua = navigator.userAgent;
  if (/Mac/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Windows';
}

const OTHER: Record<ReturnType<typeof visitorOs>, string> = {
  macOS: 'Windows',
  Windows: 'macOS',
  Linux: 'macOS',
};

function Shot({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="site-shot">
      <img src={src} alt={alt} />
    </div>
  );
}

function Nav() {
  return (
    <header className="site-nav">
      <div className="site-wrap">
        <div className="site-nav-bar site-glass">
          <a href="/" aria-label="Hearthscale" style={{ color: 'inherit', textDecoration: 'none' }}>
            <Lockup />
          </a>
          <nav className="site-nav-links" aria-label="Site">
            <a href="#features">Features</a>
            <a href="#apps">Apps</a>
            <a href="#server">Server</a>
            <a href="/docs/">Docs</a>
          </nav>
          <div className="site-nav-actions">
            <a href="/login">Log in</a>
            <Button size="sm">Download</Button>
          </div>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const os = visitorOs();
  return (
    <section className="site-wrap site-hero">
      <div className="site-hero-copy">
        <MonoLabel size={11} tracking={0.2}>
          Local AI for everyone
        </MonoLabel>
        <h1 className="site-h1">Your AI. Your machine.</h1>
        <p className="site-lead">
          A model on your computer, an app that stays out of the way. Nothing leaves unless you send
          it.
        </p>
        <div className="site-cta">
          <Button variant="gold" size="lg" icon={<DownloadGlyph size={16} />}>
            Download for {os}
          </Button>
          <Button size="lg">{OTHER[os]}</Button>
        </div>
        <MonoLabel size={10.5} tracking={0.16}>
          macOS · Windows · Linux
        </MonoLabel>
      </div>
      <div className="site-hero-art" aria-hidden="true">
        <div className="site-hero-glow" />
        <Shot src="/shots/chat.png" alt="" />
      </div>
    </section>
  );
}

function Card({ mark, title, children }: { mark: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="site-card site-glass">
      <div className="site-card-mark">{mark}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

function Trio() {
  return (
    <section id="features" className="site-wrap site-section">
      <div className="site-trio">
        <Card mark={<LockClosedGlyph size={18} />} title="Private by default">
          Your chats, your files and your models stay on this computer. Nothing is sent anywhere
          unless you send it.
        </Card>
        <Card mark={<GraphicsGlyph size={18} />} title="Runs on your hardware">
          Hearthscale picks the right engine for your graphics card and runs open models at full
          speed, offline.
        </Card>
        <Card mark={<MarketGlyph size={18} />} title="Apps, not a chat box">
          Install apps from the Marketplace. Each one brings its own tools, and asks before it acts
          on your behalf.
        </Card>
      </div>
    </section>
  );
}

function Row({
  id,
  flip = false,
  eyebrow,
  title,
  body,
  points,
  shot,
}: {
  id?: string;
  flip?: boolean;
  eyebrow: string;
  title: string;
  body: string;
  points: { lead: string; text: string }[];
  shot: { src: string; alt: string };
}) {
  return (
    <section id={id} className="site-wrap site-row" data-flip={flip}>
      <div className="site-row-copy">
        <span className="site-eyebrow">
          <MonoLabel size={11} tracking={0.2}>
            {eyebrow}
          </MonoLabel>
        </span>
        <h2 className="site-h2">{title}</h2>
        <p className="site-body">{body}</p>
        <ul className="site-list">
          {points.map((point) => (
            <li key={point.lead}>
              <span className="site-list-mark">
                <CheckGlyph size={14} />
              </span>
              <span>
                <strong>{point.lead}</strong> {point.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <Shot src={shot.src} alt={shot.alt} />
    </section>
  );
}

function Close() {
  const os = visitorOs();
  return (
    <section className="site-wrap site-section">
      <div className="site-close site-glass">
        <h2 className="site-h2">Bring your AI home.</h2>
        <p className="site-body">One download. Your models, your apps, your computer.</p>
        <div className="site-cta">
          <Button variant="gold" size="lg" icon={<DownloadGlyph size={16} />}>
            Download for {os}
          </Button>
          <Button size="lg">Read the docs</Button>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-wrap">
        <div className="site-footer-grid">
          <div className="site-footer-col">
            <div className="site-footer-brand">
              <Lockup />
            </div>
          </div>
          <div className="site-footer-col">
            <MonoLabel>Product</MonoLabel>
            <a href="#">Download</a>
            <a href="#features">Features</a>
            <a href="#apps">Apps</a>
            <a href="#">Pricing</a>
          </div>
          <div className="site-footer-col">
            <MonoLabel>Developers</MonoLabel>
            <a href="/docs/">Docs</a>
            <a href="#">Build an app</a>
            <a href="#">Publish</a>
            <a href="#">GitHub</a>
          </div>
          <div className="site-footer-col">
            <MonoLabel>Company</MonoLabel>
            <a href="#">About</a>
            <a href="#">Enterprise</a>
            <a href="#">Contact</a>
          </div>
          <div className="site-footer-col">
            <MonoLabel>Legal</MonoLabel>
            <a href="#">Privacy</a>
            <a href="#">Terms</a>
          </div>
        </div>
        <div className="site-footer-note">
          <MonoLabel>© 2026 Hearthscale</MonoLabel>
        </div>
      </div>
    </footer>
  );
}

export function App() {
  return (
    <>
      <div className="site-field" aria-hidden="true">
        <div className="site-tint" />
        <div className="site-gloss" />
      </div>
      <div className="site-grain" aria-hidden="true" />
      <Nav />
      <main>
        <Hero />
        <Trio />
        <Row
          id="apps"
          eyebrow="Apps"
          title="One window. Every app."
          body="Apps run inside Hearthscale and share your models, your connectors and your permissions. Ash is the assistant; the Marketplace holds the rest."
          points={[
            { lead: 'Marketplace.', text: 'Install an app in one click, remove it in one.' },
            { lead: 'Plugins.', text: 'Tools and abilities any app can use.' },
            {
              lead: 'Connectors.',
              text: 'Your files, your browser and MCP servers, granted per app.',
            },
          ]}
          shot={{ src: '/shots/marketplace.png', alt: 'The Marketplace inside Hearthscale' }}
        />
        <Row
          flip
          eyebrow="Permissions"
          title="It asks before it acts."
          body="Every app runs in a sandbox and works at the level you set. Supervised asks for each change; Auto reviews its own commands; Full access is yours to give."
          points={[
            { lead: 'Three levels.', text: 'Supervised, Auto and Full access, per app.' },
            {
              lead: 'A sandbox on every platform.',
              text: 'Reads are silent; writes are consented.',
            },
            { lead: 'One log.', text: 'Every action an app took, in order, on your disk.' },
          ]}
          shot={{ src: '/shots/permissions.png', alt: 'The Permissions page inside Hearthscale' }}
        />
        <Row
          id="server"
          eyebrow="Models"
          title="The model in the next room."
          body="Run a model on this computer, or put Hearthscale Server on the machine with the graphics card and use it from any computer you own. The link is encrypted end to end."
          points={[
            { lead: 'Pair once.', text: 'Your computers find each other, at home or away.' },
            { lead: 'Any engine.', text: 'llama.cpp, MLX and more, picked for the hardware.' },
            {
              lead: 'Cloud when you want it.',
              text: 'Add a provider key beside your local models.',
            },
          ]}
          shot={{ src: '/shots/providers.png', alt: 'The Providers page inside Hearthscale' }}
        />
        <Row
          flip
          eyebrow="Appearance"
          title="Make it yours."
          body="Glass over colour, in light or dark. Choose a colourway, wear a theme, set the type the way you read."
          points={[
            { lead: 'Colourways.', text: 'One accent, two schemes, every surface follows.' },
            { lead: 'Themes.', text: 'A folder of CSS restyles the whole frame.' },
            { lead: 'Your type.', text: 'Size and line height, kept across every app.' },
          ]}
          shot={{ src: '/shots/appearance.png', alt: 'The Appearance page inside Hearthscale' }}
        />
        <Close />
      </main>
      <Footer />
    </>
  );
}
