import { useEffect, useState, type ReactNode } from 'react';
import {
  BrandMark,
  Button,
  CheckGlyph,
  ChevronDownGlyph,
  CopyGlyph,
  IconButton,
  Lockup,
  Mark,
  MarketGlyph,
  ModeChip,
  MoonGlyph,
  PersonGlyph,
  SunGlyph,
  TerminalGlyph,
  ThemeRoot,
  type Brand,
} from '@hearthscale/ui';

/**
 * The page renders twice: once at build time to HTML, so a fetch without
 * JavaScript reads the whole page, and once in the browser, hydrating that
 * HTML. The build has no window, so everything the visitor decides, the
 * colour scheme and the platform, starts as the build's default here and is
 * set on the DOM by the inline script in `index.html` before hydration, from
 * the same rules these hooks use. The two therefore agree, and React finds
 * the HTML it expects.
 */
const inBrowser = typeof window !== 'undefined';

type Scheme = 'light' | 'dark';

function systemScheme(): Scheme {
  if (!inBrowser) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** The colour scheme: the visitor's own choice once they have made one,
 *  the system's until then. */
function useScheme(): [Scheme, (scheme: Scheme) => void] {
  const [choice, setChoice] = useState<Scheme | null>(() => {
    if (!inBrowser) return null;
    const stored = localStorage.getItem('scheme');
    return stored === 'light' || stored === 'dark' ? stored : null;
  });
  const [system, setSystem] = useState<Scheme>(systemScheme);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystem(query.matches ? 'dark' : 'light');
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  const choose = (scheme: Scheme) => {
    setChoice(scheme);
    localStorage.setItem('scheme', scheme);
  };
  return [choice ?? system, choose];
}

type Os = 'macOS' | 'Windows' | 'Linux';

/** The visitor's platform: the one download the page offers. Unknown at
 *  build time, when the button names no platform. */
function visitorOs(): Os | null {
  if (!inBrowser) return null;
  const ua = navigator.userAgent;
  if (/Mac/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Windows';
}

const OS_MARK: Record<Os, Brand> = { macOS: 'apple', Windows: 'microsoft', Linux: 'linux' };

const FEED = 'https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download';

/** Each platform's download, under the name the release feed keeps for the
 *  life of the product. A platform not here has no build on the feed. */
export const DOWNLOAD: Partial<Record<Os, string>> = {
  Windows: `${FEED}/Hearthscale-Setup-x64.exe`,
  Linux: `${FEED}/Hearthscale-x86_64.AppImage`,
};

const SERVER_DOWNLOAD: Partial<Record<Os, string>> = {
  Windows: `${FEED}/Hearthscale-Server-Setup-x64.exe`,
  Linux: `${FEED}/Hearthscale-Server-x86_64.AppImage`,
};

/** One platform's mark. The Microsoft squares are coloured, so they stand on
 *  a white tile; the Apple and Linux marks are drawn in the surrounding ink. */
function PlatformMark({ os }: { os: Os }) {
  return os === 'Windows' ? (
    <span className="site-os-tile">
      <BrandMark brand="microsoft" size={24} />
    </span>
  ) : (
    <BrandMark brand={OS_MARK[os]} size={18} />
  );
}

/** A platform's mark inside the download button, shown only when the button
 *  names that platform. */
function OsMark({ os }: { os: Os }) {
  return (
    <span className="site-os-mark" data-os={os}>
      <PlatformMark os={os} />
    </span>
  );
}

/**
 * The download for the visitor's platform, with what the page puts beneath
 * it. A platform with no build, and the build itself, where no platform is
 * known, lead to the download page; the inline script in `index.html` sets
 * the platform's own address before hydration, from the addresses carried
 * here.
 */
function GetButton({ os, children }: { os: Os | null; children: ReactNode }) {
  return (
    <div
      className="site-get"
      data-os={os ?? undefined}
      data-href-windows={DOWNLOAD.Windows}
      data-href-linux={DOWNLOAD.Linux}
    >
      <Button
        variant="gold"
        size="lg"
        href={(os && DOWNLOAD[os]) ?? '/download'}
        icon={
          <>
            <OsMark os="Windows" />
            <OsMark os="macOS" />
            <OsMark os="Linux" />
          </>
        }
      >
        <span>
          Get Hearthscale
          <span className="site-os-name">{os ? ` for ${os}` : ''}</span>
        </span>
      </Button>
      {children}
    </div>
  );
}

/** The small link beneath the front page's download button. */
function MorePlatforms() {
  return (
    <a href="/download" className="site-more">
      More platforms
    </a>
  );
}

/**
 * Reveals every `site-reveal` element the first time it scrolls into view:
 * the stylesheet lifts its items in from below, each on its own delay. What
 * is already on screen at load reveals on the first frame, except a
 * `site-reveal-late` element, which then waits a beat so what came before
 * it lands first.
 */
function useReveal() {
  useEffect(() => {
    const opened = performance.now();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          if (el.classList.contains('site-reveal-late') && performance.now() - opened < 500) {
            el.style.setProperty('--wait', '2.5s');
          }
          el.dataset.revealed = 'true';
          observer.unobserve(el);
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

function Nav({ page }: { page: Page }) {
  const [scrolled, setScrolled] = useState(false);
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
          <a href="/download" data-current={page === 'download'}>
            Download
          </a>
          <a href="/pricing" data-current={page === 'pricing'}>
            Pricing
          </a>
          <a href="#">Marketplace</a>
          <a href="#">Resources</a>
          <a href="#">Enterprise</a>
        </nav>
        <div className="site-nav-actions">
          <a href="#">
            <PersonGlyph size={15} />
            Account
          </a>
        </div>
      </div>
    </header>
  );
}

function Hero({ scheme, os }: { scheme: Scheme; os: Os | null }) {
  return (
    <section className="site-hero site-reveal">
      <div className="site-wrap site-hero-copy">
        <h1 className="site-h1 site-reveal-item">Own your intelligence.</h1>
        <p
          className="site-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          The local AI platform, built for everyone, not just developers.
          <br />
          Free, private, secure, with no setup needed.
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.2s' } as React.CSSProperties}>
          <GetButton os={os}>
            <MorePlatforms />
          </GetButton>
        </div>
      </div>
      <div
        className="site-wrap site-hero-shot site-reveal-item site-reveal-far"
        style={{ '--delay': '0.35s' } as React.CSSProperties}
      >
        <div className="site-shot">
          <img
            src={scheme === 'light' ? '/shots/chat-light.png' : '/shots/chat.png'}
            data-src-light="/shots/chat-light.png"
            data-src-dark="/shots/chat.png"
            width={2040}
            height={1292}
            alt="The Hearthscale desktop app: a sidebar of chats on the left, and Ash answering a question about dinner from what is in the fridge"
          />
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

function Close({ os }: { os: Os | null }) {
  return (
    <section className="site-wrap site-close site-reveal">
      <div className="site-reveal-item">
        <Mark width={54} height={42} />
      </div>
      <h2 className="site-h2 site-reveal-item" style={{ '--delay': '0.1s' } as React.CSSProperties}>
        Bring your AI home.
      </h2>
      <div className="site-reveal-item" style={{ '--delay': '0.2s' } as React.CSSProperties}>
        <GetButton os={os}>
          <MorePlatforms />
        </GetButton>
      </div>
    </section>
  );
}

function Footer({ scheme, onScheme }: { scheme: Scheme; onScheme: (scheme: Scheme) => void }) {
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-grid">
        <div className="site-footer-brand">
          <Lockup />
        </div>
        <div className="site-footer-col">
          <strong>Product</strong>
          <a href="/download">Download</a>
          <a href="/#apps">Apps</a>
          <a href="/#models">Models</a>
          <a href="/pricing">Pricing</a>
        </div>
        <div className="site-footer-col">
          <strong>Developers</strong>
          <a href="/docs/">Docs</a>
          <a href="#">Build an app</a>
          <a href="#">Publish</a>
          <a href="#">GitHub</a>
          <a href="/llms.txt">llms.txt</a>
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
      <div className="site-wrap site-footer-note">
        <span>© 2026 Hearthscale</span>
        <IconButton
          size="sm"
          aria-label="Switch between light and dark"
          onClick={() => onScheme(scheme === 'dark' ? 'light' : 'dark')}
        >
          <span className="site-when-dark">
            <SunGlyph size={14} />
          </span>
          <span className="site-when-light">
            <MoonGlyph size={14} />
          </span>
        </IconButton>
      </div>
    </footer>
  );
}

function Plan({
  name,
  price,
  unit,
  action,
  points,
  delay,
  control,
}: {
  name: string;
  price: string;
  unit: string;
  action: string;
  points: string[];
  delay: string;
  control?: ReactNode;
}) {
  return (
    <div
      className="site-plan site-glass site-reveal-item"
      style={{ '--delay': delay } as React.CSSProperties}
    >
      <div className="site-plan-head">
        <h3 className="site-plan-name">{name}</h3>
        {control}
      </div>
      <p className="site-plan-price">
        <span className="site-plan-amount">${price}</span>{' '}
        <span className="site-plan-currency">USD</span>
      </p>
      <p className="site-plan-unit">{unit}</p>
      <Button size="md" fullWidth>
        {action}
      </Button>
      <ul className="site-list">
        {points.map((point) => (
          <li key={point}>
            <span className="site-list-mark">
              <CheckGlyph size={14} />
            </span>
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The pricing questions and their answers, rendered on the page and
 *  written into its structured data by the build. */
export const FAQ: { question: string; answer: string }[] = [
  {
    question: 'Do I have to pay for commercial use?',
    answer:
      'Personal use is free, and so is trying Hearthscale out at work. Using it at work for the long term needs an Enterprise licence: 20 USD per user a month, or 200 USD per user a year.',
  },
  {
    question: 'What does the Supporter plan get me?',
    answer:
      'It keeps Hearthscale independent. Supporters get early access to new releases. The plan is optional, and you can cancel any time.',
  },
  {
    question: 'Are the apps in the Marketplace free?',
    answer:
      'Some are, and Ash always is. Each developer sets the price of their own app, and a purchase pays that developer.',
  },
  {
    question: 'Do you store, access or process my data?',
    answer:
      'No. Hearthscale runs on your computer and your data stays there: no account, no telemetry, and nothing leaves unless you send it. Supporting Hearthscale or buying a licence does need an account, and we keep no more about you than our payment processor and the law require. That changes nothing about where models run or what we can see. Your sessions stay private.',
  },
];

function Faq() {
  return (
    <section className="site-wrap site-faq site-reveal">
      <h2 className="site-section-title site-reveal-item">FAQ</h2>
      <p
        className="site-note site-reveal-item"
        style={{ '--delay': '0.1s' } as React.CSSProperties}
      >
        Frequently asked questions about pricing.
      </p>
      <div
        className="site-faq-list site-reveal-item"
        style={{ '--delay': '0.2s' } as React.CSSProperties}
      >
        {FAQ.map(({ question, answer }) => (
          <details key={question} className="site-faq-item">
            <summary>
              <span>{question}</span>
              <ChevronDownGlyph size={16} />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Pricing() {
  const [billing, setBilling] = useState<'yearly' | 'monthly'>('yearly');
  return (
    <>
      <section className="site-wrap site-page-hero site-reveal">
        <h1 className="site-h1 site-reveal-item">Free.</h1>
        <p
          className="site-page-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          No strings attached.
          <br />
          No account needed.
        </p>
      </section>
      <section className="site-wrap site-market site-reveal site-reveal-late">
        <h2 className="site-section-title site-reveal-item">App Marketplace</h2>
        <p
          className="site-note site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          Hearthscale ships with Ash, a free and powerful general-purpose agent, built for
          Hearthscale and local models. Other apps can be downloaded or purchased from the App
          Marketplace. Pricing is up to the developer, and purchases support third-party developers.
        </p>
        <a
          href="#"
          className="site-glass-link site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          <MarketGlyph size={15} />
          Browse the Marketplace
        </a>
      </section>
      <section className="site-wrap site-plans site-reveal site-reveal-late">
        <h2 className="site-section-title site-reveal-item">100% user-supported.</h2>
        <p
          className="site-note site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          Optional plans and licences fund the independent development of Hearthscale.
        </p>
        <div className="site-plan-grid">
          <Plan
            name="Supporter"
            price="5"
            unit="Per month"
            action="Support Hearthscale"
            points={[
              'Funds independent development',
              'Early access to new releases',
              'Cancel any time',
            ]}
            delay="0.2s"
          />
          <Plan
            name="Enterprise"
            price={billing === 'yearly' ? '200' : '20'}
            unit={billing === 'yearly' ? 'Per user, per year' : 'Per user, per month'}
            action="Get a licence"
            points={[
              'Required for commercial use',
              'Become a featured organisation',
              'Priority support',
              'Invoiced billing',
            ]}
            delay="0.3s"
            control={
              <div className="site-billing" role="group" aria-label="Billing period">
                <ModeChip
                  label="Yearly"
                  selected={billing === 'yearly'}
                  onClick={() => setBilling('yearly')}
                />
                <ModeChip
                  label="Monthly"
                  selected={billing === 'monthly'}
                  onClick={() => setBilling('monthly')}
                />
              </div>
            }
          />
        </div>
      </section>
      <Faq />
    </>
  );
}

/** One line that installs on a machine with no desktop. Each address is
 *  served by the site. */
const INSTALL: { name: string; lines: { os: Os[]; label: string; command: string }[] }[] = [
  {
    name: 'Hearthscale, without the app',
    lines: [
      {
        os: ['macOS', 'Linux'],
        label: 'macOS and Linux',
        command: 'curl -fsSL https://hearthscale.com/install.sh | sh',
      },
      {
        os: ['Windows'],
        label: 'Windows',
        command: 'irm https://hearthscale.com/install.ps1 | iex',
      },
    ],
  },
  {
    name: 'Hearthscale Server',
    lines: [
      {
        os: ['macOS', 'Linux'],
        label: 'macOS and Linux',
        command: 'curl -fsSL https://hearthscale.com/install-server.sh | sh',
      },
      {
        os: ['Windows'],
        label: 'Windows',
        command: 'irm https://hearthscale.com/install-server.ps1 | iex',
      },
    ],
  },
];

/** Puts the text on the clipboard, and shows a check for a moment. */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <IconButton
      size="sm"
      aria-label="Copy the command"
      onClick={() => {
        void navigator.clipboard.writeText(text);
        setCopied(true);
      }}
    >
      {copied ? <CheckGlyph size={14} /> : <CopyGlyph size={14} />}
    </IconButton>
  );
}

function Command({ os, label, command }: { os: Os[]; label: string; command: string }) {
  return (
    <div className="site-cmd">
      <p className="site-cmd-label">
        {os.map((platform) => (
          <span key={platform} className="site-cmd-mark">
            <PlatformMark os={platform} />
          </span>
        ))}
        {label}
      </p>
      <div className="site-cmd-line">
        <pre>{command}</pre>
        <CopyButton text={command} />
      </div>
    </div>
  );
}

function Download({ os }: { os: Os | null }) {
  return (
    <div className="site-download">
      <section className="site-tier site-reveal">
        <span className="site-tier-icon site-reveal-item" data-kind="app">
          <Mark width={31} height={24} />
        </span>
        <h1
          className="site-tier-title site-reveal-item"
          style={{ '--delay': '0.05s' } as React.CSSProperties}
        >
          Download Hearthscale
        </h1>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          The app, Ash and the engine, in one install. Free.
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.15s' } as React.CSSProperties}>
          <GetButton os={os}>
            <div className="site-platforms">
              <a href={DOWNLOAD.Windows} className="site-glass-link" data-os="Windows">
                <PlatformMark os="Windows" />
                Windows
              </a>
              <a href={DOWNLOAD.Linux} className="site-glass-link" data-os="Linux">
                <PlatformMark os="Linux" />
                Linux
              </a>
            </div>
          </GetButton>
        </div>
        <p
          className="site-tier-note site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          Windows 10 or 11, 64-bit. Linux 64-bit, as an AppImage. The macOS build is not released
          yet. Every install updates itself.
        </p>
      </section>
      <section className="site-tier site-reveal">
        <span className="site-tier-icon site-reveal-item" data-kind="server">
          <Mark width={31} height={24} mono />
        </span>
        <h2
          className="site-tier-title site-reveal-item"
          style={{ '--delay': '0.05s' } as React.CSSProperties}
        >
          Download Hearthscale Server
        </h2>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          The engine and its dashboard, without the app. Run models on one machine and use them from
          every computer you own.
        </p>
        <div
          className="site-platforms site-reveal-item"
          style={{ '--delay': '0.15s' } as React.CSSProperties}
        >
          <a href={SERVER_DOWNLOAD.Windows} className="site-glass-link">
            <PlatformMark os="Windows" />
            Server for Windows
          </a>
          <a href={SERVER_DOWNLOAD.Linux} className="site-glass-link">
            <PlatformMark os="Linux" />
            Server for Linux
          </a>
        </div>
      </section>
      <section className="site-tier site-reveal">
        <span className="site-tier-icon site-reveal-item" data-kind="cli">
          <TerminalGlyph size={26} />
        </span>
        <h2
          className="site-tier-title site-reveal-item"
          style={{ '--delay': '0.05s' } as React.CSSProperties}
        >
          Install from the command line
        </h2>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          For servers, cloud machines and CI, with no desktop. One line installs the platform
          without the app, or Hearthscale Server on its own.
        </p>
        {INSTALL.map(({ name, lines }, index) => (
          <div
            key={name}
            className="site-cmd-group site-reveal-item"
            style={{ '--delay': `${0.15 + index * 0.05}s` } as React.CSSProperties}
          >
            <h3>{name}</h3>
            {lines.map((line) => (
              <Command key={line.label} {...line} />
            ))}
          </div>
        ))}
      </section>
      <section className="site-tier site-reveal">
        <h2
          className="site-tier-title site-reveal-item"
          style={{ '--delay': '0.05s' } as React.CSSProperties}
        >
          First run on Linux
        </h2>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          The AppImage is the whole program: make it executable and run it, and keep it where it is,
          because updates replace that file. On Ubuntu 24.04 and later, a program needs an AppArmor
          profile before it may open a sandbox, and the command sandbox needs bubblewrap, socat and
          ripgrep. Before Ubuntu 24.04 the FUSE package is named libfuse2.
        </p>
        <pre
          className="site-code site-reveal-item"
          style={{ '--delay': '0.15s' } as React.CSSProperties}
        >
          {`sudo apt install libfuse2t64 bubblewrap socat ripgrep
curl -LO ${FEED}/hearthscale.apparmor
sudo install -m 644 hearthscale.apparmor /etc/apparmor.d/hearthscale
sudo apparmor_parser -r /etc/apparmor.d/hearthscale
chmod +x Hearthscale-x86_64.AppImage
./Hearthscale-x86_64.AppImage`}
        </pre>
      </section>
    </div>
  );
}

function NotFound() {
  return (
    <section className="site-wrap site-missing">
      <h1 className="site-h2">Page not found.</h1>
      <p className="site-body">There is nothing at this address.</p>
      <a href="/" className="site-glass-link">
        Back to the front page
      </a>
    </section>
  );
}

/** The pages the site has, and the one a missing address gets under a 404
 *  status. */
export type Page = 'home' | 'pricing' | 'download' | 'not-found';

/** Each page's title, shown on the tab and written into the built page. */
export const PAGE_TITLE: Record<Page, string> = {
  home: 'Hearthscale - Own your intelligence',
  pricing: 'Pricing - Hearthscale',
  download: 'Download - Hearthscale',
  'not-found': 'Page not found - Hearthscale',
};

const PAGE_AT: Record<string, Page> = { '/pricing': 'pricing', '/download': 'download' };

/** The page at a path, for the dev server, which serves every path the
 *  same shell. */
export function pageAt(pathname: string): Page {
  return PAGE_AT[pathname.replace(/\/+$/, '')] ?? 'home';
}

function App({
  page,
  scheme,
  onScheme,
}: {
  page: Page;
  scheme: Scheme;
  onScheme: (scheme: Scheme) => void;
}) {
  const [os] = useState<Os | null>(visitorOs);
  useReveal();
  useEffect(() => {
    document.title = PAGE_TITLE[page];
  }, [page]);
  return (
    <>
      <div className="site-field" aria-hidden="true">
        <div className="site-tint" />
      </div>
      <div className="site-grain" aria-hidden="true" />
      <Nav page={page} />
      <main>
        {page === 'home' && (
          <>
            <Hero scheme={scheme} os={os} />
            <Statement />
            <Rows />
            <Close os={os} />
          </>
        )}
        {page === 'pricing' && <Pricing />}
        {page === 'download' && <Download os={os} />}
        {page === 'not-found' && <NotFound />}
      </main>
      <Footer scheme={scheme} onScheme={onScheme} />
    </>
  );
}

export function Site({ page }: { page: Page }) {
  const [scheme, choose] = useScheme();
  return (
    <ThemeRoot theme={scheme} className="site" style={{ minHeight: '100dvh' }}>
      <App page={page} scheme={scheme} onScheme={choose} />
    </ThemeRoot>
  );
}
