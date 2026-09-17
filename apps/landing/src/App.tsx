import { useEffect, useState, type ReactNode } from 'react';
import { BrandMark, Button, Lockup, Mark, type Brand } from '@hearthscale/ui';

type Os = 'macOS' | 'Windows' | 'Linux';

/** The visitor's platform: the one download the page offers. */
function visitorOs(): Os {
  const ua = navigator.userAgent;
  if (/Mac/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Windows';
}

const OS_MARK: Record<Os, Brand> = { macOS: 'apple', Windows: 'microsoft', Linux: 'linux' };

function GetButton() {
  const os = visitorOs();
  return (
    <div className="site-get">
      <Button
        variant="gold"
        size="lg"
        icon={
          <span className="site-os-tile">
            <BrandMark brand={OS_MARK[os]} size={12} />
          </span>
        }
      >
        Get Hearthscale for {os}
      </Button>
      <a href="#" className="site-more">
        More platforms
      </a>
    </div>
  );
}

/**
 * Reveals every `site-reveal` element the first time it scrolls into view:
 * the stylesheet lifts its items in from below, each on its own delay. What
 * is already on screen at load reveals on the first frame.
 */
function useReveal() {
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.revealed = 'true';
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.2 },
    );
    const frame = requestAnimationFrame(() => {
      for (const el of document.querySelectorAll('.site-reveal')) observer.observe(el);
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
}

/** The id of the section under the middle of the window, if it is one of `ids`. */
function useCurrentSection(ids: string[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(entry.target.id);
          else setCurrent((was) => (was === entry.target.id ? null : was));
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [ids]);
  return current;
}

const SECTIONS = ['apps', 'models'];

function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const current = useCurrentSection(SECTIONS);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 40);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, []);
  return (
    <header className="site-nav" data-scrolled={scrolled}>
      <div className="site-nav-bar">
        <a href="/" className="site-nav-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
        <nav className="site-nav-links" aria-label="Site">
          <a href="#apps" data-current={current === 'apps'}>
            Apps
          </a>
          <a href="#models" data-current={current === 'models'}>
            Models
          </a>
          <a href="/docs/">Docs</a>
          <a href="#">Pricing</a>
        </nav>
        <div className="site-nav-actions">
          <a href="/login">Log in</a>
          <Button size="sm">Download</Button>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="site-hero site-reveal">
      <div className="site-wrap site-hero-copy">
        <h1 className="site-h1 site-reveal-item">Own your intelligence.</h1>
        <p
          className="site-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          A model on your computer, an app that stays out of the way.
          <br />
          Nothing leaves unless you send it.
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.2s' } as React.CSSProperties}>
          <GetButton />
        </div>
      </div>
      <div
        className="site-wrap site-hero-shot site-reveal-item site-reveal-far"
        style={{ '--delay': '0.35s' } as React.CSSProperties}
      >
        <div className="site-shot">
          <img src="/shots/chat.png" alt="Hearthscale with Ash answering a question" />
        </div>
      </div>
    </section>
  );
}

function Statement() {
  return (
    <section className="site-wrap site-statement site-reveal">
      <h2 className="site-big site-reveal-item site-reveal-text">
        Runs here.
        <br />
        Stays here.
      </h2>
    </section>
  );
}

function Row({
  id,
  flip = false,
  title,
  children,
}: {
  id?: string;
  flip?: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <article id={id} className="site-row site-reveal" data-flip={flip}>
      <div className="site-row-copy">
        <h3 className="site-h3 site-reveal-item">{title}</h3>
        <p
          className="site-body site-reveal-item"
          style={{ '--delay': '0.12s' } as React.CSSProperties}
        >
          {children}
        </p>
      </div>
      <div
        className="site-placeholder site-glass site-reveal-item site-reveal-far"
        style={{ '--delay': '0.2s' } as React.CSSProperties}
        aria-hidden="true"
      />
    </article>
  );
}

function Rows() {
  return (
    <section className="site-wrap site-rows">
      <Row id="apps" title="Apps, not a chat box.">
        Install apps from the Marketplace. Each one brings its own tools, and asks before it acts.
      </Row>
      <Row id="models" flip title="The model in the next room.">
        Put Hearthscale Server on the machine with the graphics card. Use it from every computer you
        own.
      </Row>
      <Row title="It asks first.">
        Every app runs in a sandbox, at the level you set. Reads are silent. Writes are consented.
      </Row>
      <Row flip title="Make it yours.">
        Glass over colour, light or dark. Colourways, themes, and type set the way you read.
      </Row>
    </section>
  );
}

function Close() {
  return (
    <section className="site-wrap site-close site-reveal">
      <div className="site-reveal-item">
        <Mark width={54} height={42} />
      </div>
      <h2 className="site-h2 site-reveal-item" style={{ '--delay': '0.1s' } as React.CSSProperties}>
        Bring your AI home.
      </h2>
      <div className="site-reveal-item" style={{ '--delay': '0.2s' } as React.CSSProperties}>
        <GetButton />
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-grid">
        <div className="site-footer-brand">
          <Lockup />
        </div>
        <div className="site-footer-col">
          <strong>Product</strong>
          <a href="#">Download</a>
          <a href="#apps">Apps</a>
          <a href="#models">Models</a>
          <a href="#">Pricing</a>
        </div>
        <div className="site-footer-col">
          <strong>Developers</strong>
          <a href="/docs/">Docs</a>
          <a href="#">Build an app</a>
          <a href="#">Publish</a>
          <a href="#">GitHub</a>
        </div>
        <div className="site-footer-col">
          <strong>Company</strong>
          <a href="#">About</a>
          <a href="#">Enterprise</a>
          <a href="#">Contact</a>
        </div>
        <div className="site-footer-col">
          <strong>Legal</strong>
          <a href="#">Privacy</a>
          <a href="#">Terms</a>
        </div>
      </div>
      <div className="site-wrap site-footer-note">© 2026 Hearthscale</div>
    </footer>
  );
}

export function App() {
  useReveal();
  return (
    <>
      <div className="site-field" aria-hidden="true">
        <div className="site-tint" />
      </div>
      <div className="site-grain" aria-hidden="true" />
      <Nav />
      <main>
        <Hero />
        <Statement />
        <Rows />
        <Close />
      </main>
      <Footer />
    </>
  );
}
