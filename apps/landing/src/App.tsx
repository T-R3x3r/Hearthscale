import { useEffect, useState, type ReactNode } from 'react';
import {
  BrandMark,
  Button,
  CheckGlyph,
  ChevronDownGlyph,
  DownloadGlyph,
  IconButton,
  Lockup,
  MailGlyph,
  Mark,
  MarketGlyph,
  ModeChip,
  MoonGlyph,
  PersonGlyph,
  SunGlyph,
  TextField,
  ThemeRoot,
  type Brand,
} from '@hearthscale/ui';
import {
  CONTACT_NAME,
  CONTACT_URL,
  LEGAL_UPDATED,
  OPERATOR,
  PRIVACY,
  TERMS,
  type LegalText,
} from './legal.tsx';
import { Docs } from './docs/Docs.tsx';
import { Publishing } from './Publishing.tsx';
import { Marketplace, MarketplaceEntry } from './Marketplace.tsx';
import { KIND_SEGMENTS } from '@hearthscale/ui';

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

const OS_MARK: Record<Os, Brand> = { macOS: 'apple', Windows: 'windows', Linux: 'linux' };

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

/** One platform's mark. The Windows tile carries its own white square, so
 *  it is drawn larger than the bare Apple and Linux marks. */
function PlatformMark({ os, small = false }: { os: Os; small?: boolean }) {
  const size = os === 'Windows' ? 22 : 18;
  return <BrandMark brand={OS_MARK[os]} size={small ? size - 4 : size} />;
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
 * it lands first. A page opened at an anchor shows everything at once: the
 * reader was sent to one place on it, and nothing should move on arrival.
 */
function useReveal() {
  useEffect(() => {
    if (location.hash) {
      document.documentElement.classList.add('site-still');
      document.querySelectorAll<HTMLElement>('.site-reveal').forEach((el) => {
        el.dataset.revealed = 'true';
      });
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
      return;
    }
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
          <a
            href="/marketplace"
            data-current={page === 'marketplace' || page === 'marketplace-entry'}
          >
            Marketplace
          </a>
          <a href="/docs">Resources</a>
          <a href="/enterprise" data-current={page === 'enterprise'}>
            Enterprise
          </a>
        </nav>
        <div className="site-nav-actions">
          <a href="/account" data-current={page === 'account'}>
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
          <a href="/docs">Docs</a>
          <a href="/docs/marketplace#authoring">Build an app</a>
          <a href="/account/publishing">Publish</a>
          <a href="https://github.com/T-R3x3r/hearthscale-releases">GitHub</a>
          <a href="/llms.txt">llms.txt</a>
        </div>
        <div className="site-footer-col">
          <strong>Company</strong>
          <a href="#">About</a>
          <a href="/enterprise">Enterprise</a>
          <a href="#">Contact</a>
        </div>
        <div className="site-footer-col">
          <strong>Legal</strong>
          <a href="/legal/privacy">Privacy</a>
          <a href="/legal/terms">Terms</a>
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
          href="/marketplace"
          className="site-glass-link site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          <MarketGlyph size={15} />
          Browse the Marketplace
        </a>
      </section>
      <section id="plans" className="site-wrap site-plans site-reveal site-reveal-late">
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

/** The one-line installs for a machine with no desktop, by daemon. The
 *  site serves none of these addresses yet, and the page says so. */
const INSTALL: { name: string; lines: { os: Os[]; label: string; command: string }[] }[] = [
  {
    name: 'Headless server (hearthd)',
    lines: [
      {
        os: ['macOS', 'Linux'],
        label: 'macOS and Linux',
        command: 'curl -fsSL https://hearthscale.com/install-hearthd.sh | sh',
      },
      {
        os: ['Windows'],
        label: 'Windows',
        command: 'irm https://hearthscale.com/install-hearthd.ps1 | iex',
      },
    ],
  },
  {
    name: 'Headless client backend (hearthp)',
    lines: [
      {
        os: ['macOS', 'Linux'],
        label: 'macOS and Linux',
        command: 'curl -fsSL https://hearthscale.com/install-hearthp.sh | sh',
      },
      {
        os: ['Windows'],
        label: 'Windows',
        command: 'irm https://hearthscale.com/install-hearthp.ps1 | iex',
      },
    ],
  },
];

function Command({ os, label, command }: { os: Os[]; label: string; command: string }) {
  return (
    <div className="site-cmd">
      <p className="site-cmd-label">
        {os.map((platform) => (
          <span key={platform} className="site-cmd-mark">
            <PlatformMark os={platform} small />
          </span>
        ))}
        {label}
      </p>
      <div className="site-cmd-line">
        <pre>{command}</pre>
        <small>Coming soon</small>
      </div>
    </div>
  );
}

/** The tile a download is known by. Under the pointer it grows a little. */
function Tile({ kind }: { kind: 'app' | 'server' }) {
  return (
    <span className="site-tier-icon" data-kind={kind}>
      <Mark width={100} height={78} mono={kind === 'server'} />
    </span>
  );
}

/** A download for each platform, stacked, the same width; a platform with
 *  no build is shown greyed, as coming. */
function Stack({ name, links }: { name: string; links: Partial<Record<Os, string>> }) {
  const platforms: Os[] = ['Windows', 'macOS', 'Linux'];
  return (
    <div className="site-stack">
      {platforms.map((os) => {
        const href = links[os];
        const row = (
          <>
            <span className="site-stack-mark">
              <PlatformMark os={os} />
            </span>
            {name} for {os}
          </>
        );
        return href ? (
          <a key={os} href={href} className="site-glass-link">
            {row}
            <span className="site-stack-get">
              <DownloadGlyph size={15} />
            </span>
          </a>
        ) : (
          <span key={os} className="site-glass-link site-soon">
            {row}
            <small>Coming soon</small>
          </span>
        );
      })}
    </div>
  );
}

function Download() {
  return (
    <div className="site-download">
      <section className="site-tier site-reveal">
        <div className="site-reveal-item">
          <Tile kind="app" />
        </div>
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
          Everything in one install. Free.
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.15s' } as React.CSSProperties}>
          <Stack name="Hearthscale" links={DOWNLOAD} />
        </div>
        <p
          className="site-tier-note site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          Windows 10 or 11, and Linux, 64-bit. macOS is coming.
        </p>
      </section>
      <section className="site-tier site-reveal">
        <div className="site-reveal-item">
          <Tile kind="server" />
        </div>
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
          The standalone Hearthscale Server install.* It turns any device into a Hearthscale server
          that serves AI models to Hearthscale clients.
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.15s' } as React.CSSProperties}>
          <Stack name="Server" links={SERVER_DOWNLOAD} />
        </div>
        <p
          className="site-tier-note site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          Windows 10 or 11, and Linux, 64-bit. macOS is coming.
          <br />* Not required to run Hearthscale.
        </p>
      </section>
      <section className="site-tier site-reveal">
        <h2 className="site-tier-title site-reveal-item">Install from the command line</h2>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.05s' } as React.CSSProperties}
        >
          For technical users: headless installs of the server (hearthd) and the client backend
          (hearthp), for servers and cloud instance deployment.
        </p>
        {INSTALL.map(({ name, lines }, index) => (
          <div
            key={name}
            className="site-cmd-group site-reveal-item"
            style={{ '--delay': `${0.1 + index * 0.05}s` } as React.CSSProperties}
          >
            <h3>{name}</h3>
            {lines.map((line) => (
              <Command key={line.label} {...line} />
            ))}
          </div>
        ))}
      </section>
    </div>
  );
}

/** The social sign-ins the page can offer, in the order they stand. */
const SOCIAL = [
  { id: 'google', name: 'Google', brand: 'google' },
  { id: 'huggingface', name: 'Hugging Face', brand: 'huggingface' },
  { id: 'github', name: 'GitHub', brand: 'github' },
] as const;

type SocialId = (typeof SOCIAL)[number]['id'];

interface Session {
  user: { email: string; name: string };
}

/** One call to the api on this origin; the body, when there is one, is
 *  JSON, and so is the answer. */
export async function api(path: string, body?: unknown): Promise<{ ok: boolean; data: unknown }> {
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      accept: 'application/json',
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { ok: response.ok, data };
}

/** A string field of an answer, when it carries one. */
export function field(data: unknown, key: string): string | undefined {
  const value = (data as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' ? value : undefined;
}

/** The method the last sign-in in this browser used, from the cookie the
 *  api leaves for the purpose. It names a method, and nothing more. */
function lastUsedMethod(): string | null {
  const entry = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith('better-auth.last_used_login_method='));
  return entry ? decodeURIComponent(entry.slice(entry.indexOf('=') + 1)) : null;
}

/** A sign-in method, or a step of one, drawn as the glass row. */
function MethodButton({
  children,
  last = false,
  ...rest
}: { children: ReactNode; last?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className="site-glass-link">
      {children}
      {last && <small>Last used</small>}
    </button>
  );
}

/**
 * Log in or sign up, reset a forgotten password, and, signed in, log out
 * or delete the account. The session and the methods on offer are read
 * from the api once the page is in the browser; until then the page stands
 * as built, signed out, with every method. A reset link lands here with a
 * token in the address, which the page takes and clears.
 */
function Account() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [social, setSocial] = useState<SocialId[]>(SOCIAL.map(({ id }) => id));
  const [passwordReset, setPasswordReset] = useState(false);
  const [lastUsed, setLastUsed] = useState<string | null>(null);
  const [view, setView] = useState<'in' | 'up' | 'forgot' | 'reset'>('in');
  const [resetToken, setResetToken] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ needsPassword: boolean } | null>(null);

  const refresh = async () => {
    const [current, methods] = await Promise.all([
      api('/auth/get-session'),
      api('/sign-in/methods'),
    ]);
    setSession(current.ok && current.data ? (current.data as Session) : null);
    if (methods.ok) {
      const { social, passwordReset } = methods.data as {
        social: SocialId[];
        passwordReset: boolean;
      };
      setSocial(social);
      setPasswordReset(passwordReset === true);
    }
    setLastUsed(lastUsedMethod());
  };
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const token = query.get('token');
    if (token) {
      setResetToken(token);
      setView('reset');
    } else if (query.get('error') === 'INVALID_TOKEN') {
      setError('That reset link is no longer valid. Ask for a new one.');
    }
    if (token || query.has('error')) history.replaceState(null, '', location.pathname);
    void refresh();
  }, []);

  const failed = (data: unknown, fallback: string) => setError(field(data, 'message') ?? fallback);

  const show = (next: 'in' | 'up' | 'forgot') => {
    setView(next);
    setError(null);
    setNotice(null);
  };

  const continueWith = async (provider: SocialId) => {
    setBusy(true);
    setError(null);
    const { ok, data } = await api('/auth/sign-in/social', { provider, callbackURL: '/account' });
    const url = field(data, 'url');
    if (ok && url) {
      location.href = url;
      return;
    }
    failed(data, 'Sign-in with this provider did not start.');
    setBusy(false);
  };

  const continueWithEmail = async () => {
    setBusy(true);
    setError(null);
    const { ok, data } =
      view === 'in'
        ? await api('/auth/sign-in/email', { email, password })
        : await api('/auth/sign-up/email', { email, password, name });
    if (ok) {
      setPassword('');
      await refresh();
    } else {
      failed(
        data,
        view === 'in' ? 'That email and password do not match.' : 'The account was not created.',
      );
    }
    setBusy(false);
  };

  const requestReset = async () => {
    setBusy(true);
    setError(null);
    const { ok, data } = await api('/auth/request-password-reset', {
      email,
      redirectTo: '/account',
    });
    if (ok) {
      setView('in');
      setNotice('If that email has an account, a reset link is on its way.');
    } else {
      failed(data, 'The reset link was not sent.');
    }
    setBusy(false);
  };

  const resetPassword = async () => {
    setBusy(true);
    setError(null);
    const { ok, data } = await api('/auth/reset-password', {
      newPassword: password,
      token: resetToken,
    });
    if (ok) {
      setPassword('');
      setResetToken('');
      setView('in');
      setNotice('Your password is set. Log in with it.');
    } else {
      failed(data, 'The password was not set. Ask for a new link.');
    }
    setBusy(false);
  };

  const logOut = async () => {
    setBusy(true);
    await api('/auth/sign-out', {});
    setDeleting(null);
    setNotice(null);
    setView('in');
    await refresh();
    setBusy(false);
  };

  const startDeleting = async () => {
    setError(null);
    const { ok, data } = await api('/auth/list-accounts');
    const needsPassword =
      ok &&
      Array.isArray(data) &&
      data.some((entry) => field(entry, 'providerId') === 'credential');
    setDeleting({ needsPassword });
  };

  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    const { ok, data } = await api(
      '/auth/delete-user',
      deleting?.needsPassword ? { password } : {},
    );
    if (ok) {
      setName('');
      setEmail('');
      setPassword('');
      setDeleting(null);
      setView('in');
      setNotice('Your account is deleted.');
      await refresh();
    } else if (field(data, 'code') === 'SESSION_EXPIRED') {
      setError('Log out, log in again, and then delete your account.');
    } else {
      failed(data, 'The account was not deleted.');
    }
    setBusy(false);
  };

  const submit = (action: () => Promise<void>) => (event: React.FormEvent) => {
    event.preventDefault();
    void action();
  };

  // The fields are named inside themselves; the label stays for readers
  // that need it, and the stylesheet keeps it out of sight.
  const emailField = (
    <TextField
      label="Email"
      placeholder="Email"
      type="email"
      autoComplete="email"
      required
      value={email}
      onChange={(event) => setEmail(event.target.value)}
    />
  );
  const passwordField = (fresh: boolean) => {
    const label = fresh && view === 'reset' ? 'New password' : 'Password';
    return (
      <TextField
        label={label}
        placeholder={label}
        type="password"
        autoComplete={fresh ? 'new-password' : 'current-password'}
        minLength={fresh ? 8 : undefined}
        required
        hint={fresh ? 'At least 8 characters.' : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
    );
  };

  let title: string;
  let body: ReactNode;
  if (session) {
    title = 'Your account';
    body = (
      <>
        <p className="site-tier-lead">Logged in as {session.user.email}.</p>
        <div className="site-stack">
          <a href="/account/publishing" className="site-glass-link">
            Publishing
          </a>
          <MethodButton type="button" disabled={busy} onClick={logOut}>
            Log out
          </MethodButton>
          {!deleting && (
            <MethodButton type="button" disabled={busy} onClick={startDeleting}>
              Delete your account
            </MethodButton>
          )}
        </div>
        {deleting && (
          <form className="site-signin-form" onSubmit={submit(deleteAccount)}>
            <p className="site-tier-note">
              This deletes your account and its list of computers. It cannot be undone.
            </p>
            {deleting.needsPassword && passwordField(false)}
            {error && <p className="site-form-error">{error}</p>}
            <MethodButton type="submit" disabled={busy}>
              Delete my account
            </MethodButton>
            <button type="button" className="site-more" onClick={() => setDeleting(null)}>
              Keep my account
            </button>
          </form>
        )}
      </>
    );
  } else if (view === 'forgot') {
    title = 'Reset your password';
    body = (
      <form className="site-signin-form" onSubmit={submit(requestReset)}>
        <p className="site-tier-note">A link to set a new password goes to your email.</p>
        {emailField}
        {error && <p className="site-form-error">{error}</p>}
        <MethodButton type="submit" disabled={busy}>
          <MailGlyph size={16} />
          Send a reset link
        </MethodButton>
        <button type="button" className="site-more" onClick={() => show('in')}>
          Back to log in
        </button>
      </form>
    );
  } else if (view === 'reset') {
    title = 'Set a new password';
    body = (
      <form className="site-signin-form" onSubmit={submit(resetPassword)}>
        {passwordField(true)}
        {error && <p className="site-form-error">{error}</p>}
        <MethodButton type="submit" disabled={busy}>
          Set new password
        </MethodButton>
      </form>
    );
  } else {
    title = 'Log in or sign up';
    body = (
      <>
        {view === 'up' && (
          <p className="site-signin-lead">
            A Hearthscale account allows you to seamlessly connect Hearthscale devices, purchase
            apps &amp; licenses. Creating an account is not required to download or use the app.
          </p>
        )}
        {notice && <p className="site-tier-note">{notice}</p>}
        {social.length > 0 && (
          <div className="site-stack">
            {SOCIAL.filter(({ id }) => social.includes(id)).map(({ id, name: label, brand }) => (
              <MethodButton
                key={id}
                type="button"
                disabled={busy}
                last={lastUsed === id}
                onClick={() => continueWith(id)}
              >
                <BrandMark brand={brand} size={18} />
                Continue with {label}
              </MethodButton>
            ))}
          </div>
        )}
        {social.length > 0 && (
          <div className="site-or">
            <span>or</span>
          </div>
        )}
        <form className="site-signin-form" onSubmit={submit(continueWithEmail)}>
          {view === 'up' && (
            <TextField
              label="Name"
              placeholder="Name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
          {emailField}
          {passwordField(view === 'up')}
          {error && <p className="site-form-error">{error}</p>}
          <MethodButton type="submit" disabled={busy} last={view === 'in' && lastUsed === 'email'}>
            <MailGlyph size={16} />
            {view === 'in' ? 'Continue with email' : 'Create account'}
          </MethodButton>
          <div className="site-signin-links">
            <button
              type="button"
              className="site-more"
              onClick={() => show(view === 'in' ? 'up' : 'in')}
            >
              {view === 'in'
                ? 'New to Hearthscale? Create an account'
                : 'Already have an account? Log in'}
            </button>
            {view === 'in' && passwordReset && (
              <button type="button" className="site-more" onClick={() => show('forgot')}>
                Forgot your password?
              </button>
            )}
          </div>
        </form>
        <p className="site-tier-note">
          By creating an account, you agree to the <a href="/legal/terms">Terms of Service</a> and
          the <a href="/legal/privacy">Privacy Policy</a>.
        </p>
      </>
    );
  }

  return (
    <section className="site-wrap site-signin site-reveal">
      <div className="site-reveal-item">
        <Mark width={72} height={56} />
      </div>
      <h1
        className="site-tier-title site-reveal-item"
        style={{ '--delay': '0.05s' } as React.CSSProperties}
      >
        {title}
      </h1>
      <div
        className="site-signin-body site-reveal-item"
        style={{ '--delay': '0.1s' } as React.CSSProperties}
      >
        {body}
      </div>
    </section>
  );
}

/** A legal page: the title, the date it was last changed, a lead, and its
 *  sections, in one reading column. */
function Legal({ text }: { text: LegalText }) {
  return (
    <article className="site-wrap site-legal">
      <h1 className="site-tier-title">{text.title}</h1>
      <p className="site-legal-date">Last updated {LEGAL_UPDATED}</p>
      <p className="site-legal-lead">{text.lead}</p>
      {text.sections.map(({ heading, body }) => (
        <section key={heading}>
          <h2>{heading}</h2>
          {body.map((part, index) =>
            typeof part === 'string' ? (
              <p key={index}>{part}</p>
            ) : (
              <ul key={index}>
                {part.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
      <section>
        <h2>{text.contactHeading}</h2>
        <p>
          Hearthscale is operated by {OPERATOR}. Questions? Find us on{' '}
          <a href={CONTACT_URL}>{CONTACT_NAME}</a>.
        </p>
      </section>
    </article>
  );
}

/**
 * Hearthscale for organisations: what it offers them, the licence with the
 * way to it, and a form whose message goes to the inbox by mail. The form
 * stands only while the api takes requests, which it says on load.
 */
const TEAM_SIZES = [
  '1 to 10',
  '11 to 50',
  '51 to 200',
  '201 to 1,000',
  'More than 1,000',
  'Not sure yet',
];

function Enterprise() {
  const [enabled, setEnabled] = useState(true);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api('/enterprise/request').then(({ ok, data }) =>
      setEnabled(ok && (data as { enabled?: boolean } | null)?.enabled === true),
    );
  }, []);

  const send = async () => {
    setBusy(true);
    setError(null);
    const { ok, data } = await api('/enterprise/request', {
      firstName,
      lastName,
      email,
      organisation,
      teamSize,
      message,
    });
    if (ok) {
      setSent(true);
    } else {
      setError(field(data, 'error') ?? 'The request was not sent.');
    }
    setBusy(false);
  };

  return (
    <section className="site-wrap site-enterprise site-reveal">
      <div className="site-enterprise-copy">
        <h1 className="site-h2 site-reveal-item">Only local is truly private.</h1>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          Your data is valuable and deserves to stay yours. Hearthscale lets an organisation build,
          use and serve local AI applications with ease: agents, and the AI in everyday tools such
          as email, autocomplete and voice dictation. It is built with data privacy, auditability
          and organisations in mind. One capable machine running Hearthscale Server can serve
          inference to an entire team.
        </p>
        <div
          className="site-enterprise-block site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          <h2 className="site-plan-name">Supporting organisations</h2>
          <p className="site-note">
            Organisations keep Hearthscale 100% user-supported. Trying it at work is free; using it
            for the long term needs an Enterprise licence.
            <br />
            20 USD per user a month, or 200 USD per user a year.
          </p>
          <ul className="site-list">
            {[
              'Required for commercial use',
              'Become a featured organisation',
              'Priority support',
              'Invoiced billing',
            ].map((point) => (
              <li key={point}>
                <span className="site-list-mark">
                  <CheckGlyph size={14} />
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
          <a href="/pricing#plans" className="site-glass-link">
            See the licence
          </a>
        </div>
      </div>
      <div
        className="site-request site-glass site-reveal-item"
        style={{ '--delay': '0.25s' } as React.CSSProperties}
      >
        <h2 className="site-plan-name">Tell us what you need.</h2>
        <p className="site-note">
          A feature, a deployment, a question about the licence: write to us.
        </p>
        {!enabled ? (
          <p className="site-note">
            Requests are not taken here yet. Find us on <a href={CONTACT_URL}>{CONTACT_NAME}</a>.
          </p>
        ) : sent ? (
          <p className="site-note">Thank you. We reply to {email}.</p>
        ) : (
          <form
            className="site-signin-form"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <div className="site-request-pair">
              <TextField
                label="First name"
                placeholder="First name"
                autoComplete="given-name"
                required
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
              />
              <TextField
                label="Last name"
                placeholder="Last name"
                autoComplete="family-name"
                required
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
              />
            </div>
            <TextField
              label="Work email"
              placeholder="Work email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <TextField
              label="Organisation"
              placeholder="Organisation"
              autoComplete="organization"
              required
              value={organisation}
              onChange={(event) => setOrganisation(event.target.value)}
            />
            <label className="site-request-field">
              <span>How many people will use Hearthscale?</span>
              <span className="site-request-select">
                <select
                  className="hs-field-input"
                  required
                  value={teamSize}
                  onChange={(event) => setTeamSize(event.target.value)}
                >
                  <option value="" disabled>
                    How many people will use Hearthscale?
                  </option>
                  {TEAM_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
                <ChevronDownGlyph size={14} />
              </span>
            </label>
            <label className="site-request-field site-request-message">
              <span>Message</span>
              <textarea
                className="hs-field-input"
                placeholder="What does your organisation need?"
                required
                rows={4}
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </label>
            {error && <p className="site-form-error">{error}</p>}
            <MethodButton type="submit" disabled={busy}>
              <MailGlyph size={16} />
              Send
            </MethodButton>
          </form>
        )}
      </div>
    </section>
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
export type Page =
  | 'home'
  | 'pricing'
  | 'download'
  | 'account'
  | 'publishing'
  | 'marketplace'
  | 'marketplace-entry'
  | 'privacy'
  | 'terms'
  | 'enterprise'
  | 'docs'
  | 'not-found';

/** Each page's title, shown on the tab and written into the built page. */
export const PAGE_TITLE: Record<Page, string> = {
  home: 'Hearthscale - Own your intelligence',
  pricing: 'Pricing - Hearthscale',
  download: 'Download - Hearthscale',
  account: 'Account - Hearthscale',
  publishing: 'Publishing - Hearthscale',
  marketplace: 'Marketplace - Hearthscale',
  'marketplace-entry': 'Marketplace - Hearthscale',
  privacy: 'Privacy Policy - Hearthscale',
  terms: 'Terms of Service - Hearthscale',
  enterprise: 'Enterprise - Hearthscale',
  docs: 'Docs - Hearthscale',
  'not-found': 'Page not found - Hearthscale',
};

const PAGE_AT: Record<string, Page> = {
  '/pricing': 'pricing',
  '/download': 'download',
  '/account': 'account',
  '/account/publishing': 'publishing',
  '/legal/privacy': 'privacy',
  '/legal/terms': 'terms',
  '/enterprise': 'enterprise',
};

/** The page at a path, for the dev server, which serves every path the
 *  same shell. */
export function pageAt(pathname: string): Page {
  const clean = pathname.replace(/\/+$/, '');
  if (clean === '/docs' || clean.startsWith('/docs/')) return 'docs';
  if (clean === '/marketplace') return 'marketplace';
  if (clean.startsWith('/marketplace/')) {
    return KIND_SEGMENTS.includes(clean.slice('/marketplace/'.length))
      ? 'marketplace'
      : 'marketplace-entry';
  }
  return PAGE_AT[clean] ?? 'home';
}

function App({
  page,
  path,
  scheme,
  onScheme,
}: {
  page: Page;
  path: string;
  scheme: Scheme;
  onScheme: (scheme: Scheme) => void;
}) {
  const [os] = useState<Os | null>(visitorOs);
  useReveal();
  useEffect(() => {
    if (page !== 'docs') document.title = PAGE_TITLE[page];
  }, [page]);
  if (page === 'docs') {
    return (
      <>
        <div className="site-grain" aria-hidden="true" />
        <Docs path={path} scheme={scheme} onScheme={onScheme} />
      </>
    );
  }
  return (
    <>
      <div className="site-field" aria-hidden="true">
        <div className="site-tint" />
      </div>
      <div className="site-grain" aria-hidden="true" />
      {page === 'account' || page === 'privacy' || page === 'terms' ? (
        <a href="/" className="site-signin-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
      ) : (
        <Nav page={page} />
      )}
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
        {page === 'download' && <Download />}
        {page === 'account' && <Account />}
        {page === 'publishing' && <Publishing />}
        {page === 'marketplace' && <Marketplace path={path} />}
        {page === 'marketplace-entry' && <MarketplaceEntry path={path} />}
        {page === 'enterprise' && <Enterprise />}
        {page === 'privacy' && <Legal text={PRIVACY} />}
        {page === 'terms' && <Legal text={TERMS} />}
        {page === 'not-found' && <NotFound />}
      </main>
      {page !== 'account' && <Footer scheme={scheme} onScheme={onScheme} />}
    </>
  );
}

export function Site({ page, path }: { page: Page; path: string }) {
  const [scheme, choose] = useScheme();
  return (
    <ThemeRoot theme={scheme} className="site" style={{ minHeight: '100dvh' }}>
      <App page={page} path={path} scheme={scheme} onScheme={choose} />
    </ThemeRoot>
  );
}
