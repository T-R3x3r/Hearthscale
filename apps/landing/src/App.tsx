import { api, field } from './api';
import { track } from './analytics.ts';
import { pictureSet } from './pictures.ts';
import { reveal } from './reveal.ts';
import {
  Fragment,
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  BrandMark,
  SignInMethod,
  Button,
  Carousel,
  CheckGlyph,
  ChevronDownGlyph,
  Chip,
  DownloadGlyph,
  IconButton,
  CloseGlyph,
  DocsCode,
  Lockup,
  MenuGlyph,
  MailGlyph,
  Mark,
  MarketGlyph,
  MoonGlyph,
  PersonGlyph,
  SunGlyph,
  TextField,
  ThemeRoot,
  colourLuminance,
  luminanceBehind,
  type Brand,
} from '@hearthscale/ui';
import {
  CONTACT_NAME,
  CONTACT_URL,
  LEGAL_UPDATED,
  OPERATOR,
  PRIVACY,
  PRIVACY_EMAIL,
  TERMS,
  type LegalText,
} from './legal.tsx';
import { GrainGradient, MeshGradient, StaticMeshGradient, Warp } from '@hearthscale/ui/shaders';
import { NotFound } from './NotFound.tsx';
import { KIND_SEGMENTS, entryAt } from '@hearthscale/ui';

/** The modules of the pages that only their own addresses load: the
 *  documentation, the changelog, the blog, the account, the Marketplace and
 *  the device link. */
const MODULES = {
  docs: () => import('./docs/Docs.tsx'),
  changelog: () => import('./Changelog.tsx'),
  blog: () => import('./Blog.tsx'),
  account: () => import('./Account.tsx'),
  publishing: () => import('./Publishing.tsx'),
  marketplace: () => import('./Marketplace.tsx'),
  link: () => import('./DeviceLink.tsx'),
};

const Docs = lazy(() => MODULES.docs().then((m) => ({ default: m.Docs })));
const Changelog = lazy(() => MODULES.changelog().then((m) => ({ default: m.Changelog })));
const Blog = lazy(() => MODULES.blog().then((m) => ({ default: m.Blog })));
const Account = lazy(() => MODULES.account().then((m) => ({ default: m.Account })));
const Publishing = lazy(() => MODULES.publishing().then((m) => ({ default: m.Publishing })));
const Marketplace = lazy(() => MODULES.marketplace().then((m) => ({ default: m.Marketplace })));
const MarketplaceEntry = lazy(() =>
  MODULES.marketplace().then((m) => ({ default: m.MarketplaceEntry })),
);
const DeviceLink = lazy(() => MODULES.link().then((m) => ({ default: m.DeviceLink })));

/** Starts loading a page's own module, so that it arrives while the rest
 *  of the page's script does. */
export function preload(page: Page): void {
  const key = page === 'marketplace-entry' ? 'marketplace' : page;
  if (key in MODULES) void MODULES[key as keyof typeof MODULES]();
}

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
  Linux: `${FEED}/Hearthscale-x86_64.deb`,
};

/** One build in a download's menu; `beta` says what a beta build lacks. */
interface DownloadChoice {
  label: string;
  href: string;
  beta?: string;
}

/** One row of a list of downloads; a row with no address has no build yet.
 *  `build` says which build the row itself downloads, the first of its
 *  `choices`, which open from the button at its end. */
interface DownloadRow {
  os: Os;
  label: string;
  href?: string;
  build?: string;
  choices?: DownloadChoice[];
}

const ARM_BETA = 'Image, music and video are off in this build.';

const APP_ROWS: DownloadRow[] = [
  {
    os: 'Windows',
    label: 'Windows',
    href: DOWNLOAD.Windows,
    build: 'x64',
    choices: [
      { label: 'Windows x64', href: DOWNLOAD.Windows! },
      {
        label: 'Windows ARM64',
        href: `${FEED}/Hearthscale-Setup-arm64.exe`,
        beta: ARM_BETA,
      },
    ],
  },
  { os: 'macOS', label: 'macOS' },
  {
    os: 'Linux',
    label: 'Linux',
    href: DOWNLOAD.Linux,
    build: '.deb',
    choices: [
      { label: 'Linux .deb', href: DOWNLOAD.Linux! },
      { label: 'Linux AppImage', href: `${FEED}/Hearthscale-x86_64.AppImage` },
    ],
  },
];

const SERVER_ROWS: DownloadRow[] = [
  {
    os: 'Windows',
    label: 'Windows',
    href: `${FEED}/Hearthscale-Server-Setup-x64.exe`,
    build: 'x64',
    choices: [
      { label: 'Windows x64', href: `${FEED}/Hearthscale-Server-Setup-x64.exe` },
      {
        label: 'Windows ARM64',
        href: `${FEED}/Hearthscale-Server-Setup-arm64.exe`,
        beta: ARM_BETA,
      },
    ],
  },
  { os: 'macOS', label: 'macOS' },
  {
    os: 'Linux',
    label: 'Linux',
    href: `${FEED}/Hearthscale-Server-x86_64.deb`,
    build: '.deb',
    choices: [
      { label: 'Linux .deb', href: `${FEED}/Hearthscale-Server-x86_64.deb` },
      { label: 'Linux AppImage', href: `${FEED}/Hearthscale-Server-x86_64.AppImage` },
    ],
  },
];

/** Counts a press of a link to a file of the release feed; a link to the
 *  download page is not a download. */
function countDownload(href: string | null) {
  if (href?.startsWith(`${FEED}/`)) {
    track('download_clicked', { file: href.slice(FEED.length + 1) });
  }
}

/** One platform's mark. The Windows tile carries its own white square, so
 *  it is drawn larger than the bare marks. */
function PlatformMark({ brand, small = false }: { brand: Brand; small?: boolean }) {
  const size = brand === 'windows' ? 22 : 18;
  return <BrandMark brand={brand} size={small ? size - 4 : size} />;
}

/** A platform's mark inside the download button, shown only when the button
 *  names that platform. */
function OsMark({ os }: { os: Os }) {
  return (
    <span className="site-os-mark" data-os={os}>
      <PlatformMark brand={OS_MARK[os]} />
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
        variant="primary"
        size="lg"
        href={(os && DOWNLOAD[os]) ?? '/download'}
        onClick={(event) => countDownload(event.currentTarget.getAttribute('href'))}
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

/** Where along the nav its ground is read, as shares of its width. */
const ACROSS = [0.12, 0.3, 0.5, 0.7, 0.88];

/** The luminance above which dark words stand out from a ground better
 *  than white ones do: where their contrast ratios meet. */
const DARK_WORDS_ABOVE = 0.179;

/** The contrast the page's muted words keep their own colour at. */
const ENOUGH_CONTRAST = 4.5;

/** The contrast ratio of two luminances. */
function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The colour all the words take where the page's muted words would stand
 *  out too little: `light` or `dark`, whichever stands out more, or null
 *  for the page's own colours. */
type Ink = Scheme | null;

/**
 * The colour of the nav's words and of the words of the store's bar joined
 * under it. The ground under each is read through the nav's glass, along
 * it, whenever the page scrolls, the window changes size, or a picture
 * under it loads or turns; the glass itself never changes.
 */
function useInk(nav: RefObject<HTMLElement | null>, scheme: Scheme): { nav: Ink; bar: Ink } {
  const [ink, setInk] = useState<{ nav: Ink; bar: Ink }>({ nav: null, bar: null });
  useEffect(() => {
    const element = nav.current;
    if (!element) return;
    const bar = element.querySelector<HTMLElement>('.site-nav-bar')!;
    const muted = colourLuminance(
      getComputedStyle(element.closest<HTMLElement>('.site')!).getPropertyValue('--mut'),
    );
    let live = true;
    let frame = 0;
    const inkOver = async (over: HTMLElement, veil: string): Promise<Ink> => {
      const seen = await luminanceBehind(over, ACROSS, veil);
      if (seen === null || muted === null || contrast(muted, seen) >= ENOUGH_CONTRAST) return null;
      return seen > DARK_WORDS_ABOVE ? 'dark' : 'light';
    };
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const veil = getComputedStyle(bar, '::before').backgroundColor;
        const joined = element.dataset.joined === 'true';
        const store = joined ? document.querySelector<HTMLElement>('.hs-market-bar') : null;
        void Promise.all([inkOver(element, veil), store ? inkOver(store, veil) : null]).then(
          ([forNav, forBar]) => {
            if (live) setInk({ nav: forNav, bar: forBar });
          },
        );
      });
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    const timer = setInterval(read, 1500);
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      clearInterval(timer);
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, [nav, scheme]);
  return ink;
}

/** The nav. On a narrow screen the links and the account sit in a sheet
 *  under a menu button; `menus.ts` opens and closes it. */
function Nav({
  page,
  joined,
  ink,
  bar,
}: {
  page: Page;
  joined: boolean;
  ink: { nav: Ink; bar: Ink };
  bar: RefObject<HTMLElement | null>;
}) {
  return (
    <header
      ref={bar}
      className="site-nav"
      data-ink={ink.nav ?? undefined}
      data-bar-ink={ink.bar ?? undefined}
      data-joined={joined}
    >
      <div className="site-nav-bar">
        <a href="/" className="site-nav-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
        <button
          type="button"
          className="site-nav-menu"
          aria-label="Open the menu"
          aria-expanded={false}
        >
          <MenuGlyph size={18} className="site-nav-menu-open" />
          <CloseGlyph size={16} className="site-nav-menu-close" />
        </button>
        <div className="site-nav-sheet">
          <div className="site-nav-sheet-box">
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
              <div className="site-nav-more">
                <a href="/docs" data-current={page === 'changelog' || page === 'blog'}>
                  Resources
                </a>
                <div className="site-nav-more-menu">
                  <div className="hs-menu hs-menu-surface">
                    <a href="/docs">Docs</a>
                    <a href="/changelog" data-current={page === 'changelog'}>
                      Changelog
                    </a>
                    <a href="/blog" data-current={page === 'blog'}>
                      Blog
                    </a>
                  </div>
                </div>
              </div>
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
        </div>
      </div>
    </header>
  );
}

/** A model the line under a picture names: its maker's mark and its name. */
interface Model {
  brand: Brand;
  name: string;
}

/**
 * A picture of the front page's carousel: an app at work, one capture per
 * colour scheme, the words for a reader who cannot see it, and the line
 * under it that says what the app does and with which local models.
 */
interface Slide {
  name: string;
  app: string;
  line: (string | Model)[];
  alt: string;
}

const SLIDES: Slide[] = [
  {
    name: 'music-studio',
    app: 'Music studio',
    line: [
      'Make songs from a few words in Music studio, with music models like ',
      { brand: 'minimax', name: 'MiniMax Music 3' },
      ', ',
      { brand: 'stepfun', name: 'ACE-Step 1.5' },
      ' and ',
      { brand: 'stability', name: 'Stable Audio 3' },
      '.',
    ],
    alt: 'Music studio with a song made from a description, split into its drums and its other parts on their own tracks',
  },
  {
    name: 'side-by-side',
    app: 'Ash and the Browser',
    line: [
      'Put up to four apps side by side: click Split, or drag a tab to an edge. Ash works with the apps beside it; here it reads the Browser’s page with ',
      { brand: 'qwen', name: 'Qwen3.5' },
      '.',
    ],
    alt: 'Ash and the Browser side by side: asked "where are these from? could I make them at home?", Ash answers from the Wikipedia page on pastel de nata that the Browser beside it shows',
  },
  {
    name: 'meeting-notes',
    app: 'Meeting notes',
    line: [
      'Turn every meeting into a transcript and clear notes. Pick the models Meeting notes listens and writes with, such as ',
      { brand: 'nvidia', name: 'Nemotron 3.5 ASR' },
      ' to listen and ',
      { brand: 'qwen', name: 'Qwen3.8 27B' },
      ' to write.',
    ],
    alt: 'Meeting notes with the notes of a café opening meeting, written from its recording, beside the transcript of Tom and Anna',
  },
  {
    name: 'image-studio',
    app: 'Image studio',
    line: [
      'Create and edit pictures in Image studio. Try ',
      { brand: 'bfl', name: 'FLUX.3 Image Klein' },
      ', ',
      { brand: 'qwen', name: 'Qwen-Image 2.1' },
      ' or any other image model you install.',
    ],
    alt: 'Image studio with a picture of the Harbour Street Café made from a description, and the other pictures of the day',
  },
  {
    name: 'ash',
    app: 'Ash',
    line: [
      'Chat, plan and get work done on your files with Ash. It works with any chat model you choose: ',
      { brand: 'qwen', name: 'Qwen3.8 27B' },
      ' and ',
      { brand: 'google', name: 'Gemma 4' },
      ' on a PC with a graphics card, or ',
      { brand: 'deepseek', name: 'DeepSeek V4 Flash' },
      ' on an ',
      { brand: 'nvidia', name: 'RTX Spark' },
      '.',
    ],
    alt: 'Ash with an opening-day checklist made from the notes in the Café opening folder, beside the projects and conversations',
  },
];

function Hero({ scheme, os }: { scheme: Scheme; os: Os | null }) {
  const [shown, setShown] = useState(0);
  const slide = SLIDES[shown]!;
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
          Text, voice, image, video and music models. Free, private, no setup needed.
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
        <Carousel
          label="Apps at work"
          names={SLIDES.map((s) => s.app)}
          className="site-hero-carousel"
          onShow={setShown}
        >
          {SLIDES.map((s, i) => (
            <img
              key={s.name}
              {...shotSources(
                `hero-${s.name}`,
                2560,
                scheme,
                '(max-width: 1100px) calc(100vw - 48px), min(1488px, calc(100vw - 58px))',
              )}
              width={2560}
              height={1600}
              alt={s.alt}
              loading={i === 0 ? undefined : 'lazy'}
            />
          ))}
        </Carousel>
        <p className="site-hero-fine">
          {slide.line.map((part, i) => (
            <Fragment key={i}>
              {typeof part === 'string' ? (
                part
              ) : (
                <span className="site-hero-model">
                  <BrandMark brand={part.brand} size={14} />
                  {part.name}
                </span>
              )}
            </Fragment>
          ))}
        </p>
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

/**
 * The sources of a picture under `/shots` in one colour scheme: the file
 * and every smaller width of it, for a screen to pick the one it needs at
 * `sizes`, with both schemes' sources for the inline script in
 * `index.html` to choose from before the page hydrates.
 */
function shotSources(name: string, width: number, scheme: Scheme, sizes: string) {
  const set = (s: Scheme) => pictureSet(`/shots/${name}-${s}.webp`, width);
  return {
    src: `/shots/${name}-${scheme}.webp`,
    srcSet: set(scheme),
    sizes,
    'data-src-light': `/shots/${name}-light.webp`,
    'data-src-dark': `/shots/${name}-dark.webp`,
    'data-srcset-light': set('light'),
    'data-srcset-dark': set('dark'),
  };
}

/** The width a row's part of the app is drawn at, `share` of its ground:
 *  the ground fills the page's column on a narrow screen and half of it,
 *  less the gap, beside the copy; above 1100px the page is zoomed. */
function artSizes(share: number): string {
  const half = share / 2;
  return [
    `(max-width: 960px) calc((100vw - 48px) * ${share})`,
    `(max-width: 1100px) calc((100vw - 88px) * ${half})`,
    `calc((min(1488px, 100vw - 58px) - 48px) * ${half})`,
  ].join(', ');
}

/** A part of the app as a row shows it: one picture per colour scheme, its
 *  size in pixels, and the words for a reader who cannot see it. */
interface Shot {
  name: string;
  width: number;
  height: number;
  alt: string;
}

/** Whether an element has come within half a screen of the view; once
 *  it has, it stays true. */
function useNear(ref: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: '50% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return near;
}

/**
 * A row's picture: a still shader in the row's own colours, and over it a
 * part of the app, drawn larger than it is and running off the ground's
 * edge. `place` sets where the part's top left corner sits on the ground
 * and how wide it is drawn, as shares of the ground. The shader starts once
 * the row comes near the view, so a page compiles none it does not show.
 */
function Art({
  scheme,
  ground,
  shot,
  place,
}: {
  scheme: Scheme;
  ground: ReactNode;
  shot: Shot;
  place: { x: string; y: string; w: string };
}) {
  const frame = useRef<HTMLDivElement>(null);
  const near = useNear(frame);
  return (
    <div
      ref={frame}
      className="site-art site-reveal-item site-reveal-far"
      style={
        {
          '--delay': '0.2s',
          '--x': place.x,
          '--y': place.y,
          '--w': place.w,
        } as React.CSSProperties
      }
    >
      <div className="site-art-ground" aria-hidden="true">
        {near && ground}
      </div>
      <img
        className="site-art-shot"
        {...shotSources(shot.name, shot.width, scheme, artSizes(parseFloat(place.w) / 100))}
        width={shot.width}
        height={shot.height}
        alt={shot.alt}
        loading="lazy"
      />
    </div>
  );
}

function Row({
  flip = false,
  title,
  children,
  art,
}: {
  flip?: boolean;
  title: string;
  children: ReactNode;
  art: ReactNode;
}) {
  return (
    <article className="site-row site-reveal" data-flip={flip}>
      <div className="site-row-copy">
        <h3 className="site-h3 site-reveal-item">{title}</h3>
        <p
          className="site-body site-reveal-item"
          style={{ '--delay': '0.12s' } as React.CSSProperties}
        >
          {children}
        </p>
      </div>
      {art}
    </article>
  );
}

/** The grounds' shaders hold still: one frame of each, chosen by eye. */
const STILL = { speed: 0 } as const;

function Rows({ scheme }: { scheme: Scheme }) {
  return (
    <section className="site-wrap site-rows">
      <Row
        title="Apps, not a chat box."
        art={
          <Art
            scheme={scheme}
            ground={
              <MeshGradient
                {...STILL}
                frame={4000}
                colors={['#ffb347', '#ff7a3d', '#7a3cff', '#1d1340', '#ffd074']}
                distortion={0.8}
                swirl={0.35}
                grainMixer={0.25}
                grainOverlay={0.25}
              />
            }
            shot={{
              name: 'apps',
              width: 1900,
              height: 1500,
              alt: 'The Marketplace in the Hearthscale app: Music studio on a large cover, and the apps listed under it',
            }}
            place={{ x: '9%', y: '12%', w: '128%' }}
          />
        }
      >
        Install apps from the Marketplace or build your own on top of local models: an AI notetaker
        for meetings, a music or video editor, an email client with AI built in. Apps make it easy
        to try open models of every kind, and your data stays private on your device.
      </Row>
      <Row
        flip
        title="Scale with Hearthscale Server."
        art={
          <Art
            scheme={scheme}
            ground={
              <GrainGradient
                {...STILL}
                frame={4000}
                colorBack="#06121f"
                colors={['#2f7bff', '#2fd4c4', '#9be7ff', '#1b3a8c']}
                softness={0.7}
                intensity={0.35}
                noise={0.35}
                shape="blob"
              />
            }
            shot={{
              name: 'server',
              width: 1500,
              height: 1300,
              alt: 'Hearthscale Server with models for chat, vision, transcription, music, embeddings, speech and image generation',
            }}
            place={{ x: '9%', y: '11%', w: '118%' }}
          />
        }
      >
        Run Hearthscale Server on your most capable device, and every other device with Hearthscale
        can use the models there. Connections are end-to-end encrypted and work on a local network
        without internet access. A single device can serve models to an entire organisation.
      </Row>
      <Row
        title="Secure by default."
        art={
          <Art
            scheme={scheme}
            ground={
              <Warp
                {...STILL}
                frame={4000}
                colors={['#0f3d3a', '#1fbf8f', '#b9f5d0', '#12715e']}
                proportion={0.4}
                softness={1}
                distortion={0.25}
                swirl={0.8}
                swirlIterations={10}
                shape="checks"
                shapeScale={0.08}
              />
            }
            shot={{
              name: 'asks',
              width: 1636,
              height: 1270,
              alt: 'Ash asked to turn the menu into a PDF: the sandbox holds a command that needs pypi.org to install reportlab, with the answers Not now and Allow',
            }}
            place={{ x: '9%', y: '12%', w: '128%' }}
          />
        }
      >
        Every app runs in a sandbox with access only to the files and folders you grant it. You set
        a permission level for each app, and on Auto, a classifier checks tool calls and blocks
        risky ones.
      </Row>
      <Row
        flip
        title="Make it yours."
        art={
          <Art
            scheme={scheme}
            ground={
              <StaticMeshGradient
                colors={['#ff8fb1', '#7b4dff', '#ffb36b', '#2a1650']}
                positions={42}
                waveX={0.6}
                waveXShift={0.3}
                waveY={0.7}
                waveYShift={0.2}
                mixing={0.6}
                grainMixer={0.2}
                grainOverlay={0.2}
              />
            }
            shot={{
              name: 'yours',
              width: 1600,
              height: 1700,
              alt: 'The Appearance settings: the colour scheme, the themes Hearthscale, Compact and Cupertino, and the colourways',
            }}
            place={{ x: '-12%', y: '12%', w: '104%' }}
          />
        }
      >
        Customise Hearthscale with light and dark modes, colourways, themes and fonts. Create your
        own themes or download them from the Marketplace, for example to match an organisation's
        corporate identity.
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
          <a href="/marketplace">Marketplace</a>
          <a href="/docs/app/extend/models">Models</a>
          <a href="/pricing">Pricing</a>
        </div>
        <div className="site-footer-col">
          <strong>Developers</strong>
          <a href="/docs">Docs</a>
          <a href="/docs/developers">Build an app</a>
          <a href="/account/publishing">Publish</a>
          <a href="https://github.com/T-R3x3r/hearthscale-releases">GitHub</a>
          <a href="/llms.txt">llms.txt</a>
        </div>
        <div className="site-footer-col">
          <strong>Company</strong>
          <a href="/about">About</a>
          <a href="/changelog">Changelog</a>
          <a href="/blog">Blog</a>
          <a href={CONTACT_URL}>{CONTACT_NAME}</a>
          <a href="/enterprise">Enterprise</a>
          <a href="/contact">Contact</a>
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
  points,
  delay,
  control,
}: {
  name: string;
  price: string;
  unit: string;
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
      <Button size="md" fullWidth disabled>
        Coming soon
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

/** A question of an FAQ and its answer, rendered on the page and written
 *  into its structured data by the build. */
export interface Question {
  question: string;
  answer: string;
}

/** The questions a visitor new to Hearthscale asks, on the front page. */
export const HOME_FAQ: Question[] = [
  {
    question: 'What is Hearthscale?',
    answer:
      'Hearthscale is a free app for Windows and Linux for running AI models on your own device. macOS is coming soon. Install apps to chat, take meeting notes, make music, create pictures and more. You don’t need to know anything about AI.',
  },
  {
    question: 'Is Hearthscale secure?',
    answer:
      'Yes. Your AI models run in Hearthscale Server, on the device you work on or on a more powerful one that your other devices connect to. Between devices, the connection is end-to-end encrypted with iroh, an open-source network library, so only those two devices can read it. Only the devices you approve can connect, and they never get access to the files on the Server’s device.',
  },
  {
    question: 'What do I need to run it?',
    answer:
      'A 64-bit computer with Windows 10 or 11, or Linux. A graphics card makes models faster, but you don’t need one. The Server shows which models your device can run before you download one.',
  },
  {
    question: 'Can I run any model?',
    answer:
      'Yes, as long as a runtime of Hearthscale Server can run it. Search Hugging Face from the Server, or import a GGUF file you already have. You can also connect Ollama, LM Studio or a cloud service.',
  },
  {
    question: 'Is Hearthscale tied to one runtime?',
    answer:
      'No. Hearthscale Server comes with several, such as llama.cpp, stable-diffusion.cpp and whisper.cpp, and installs the builds that suit your device. New runtimes come with updates.',
  },
  {
    question: 'What does Hearthscale Server do?',
    answer:
      'It runs the models for all your apps. Apps name the models they need, and the Server downloads, loads and runs them. It comes with Hearthscale and also installs standalone.',
  },
  {
    question: 'Can the Server run on another device?',
    answer:
      'Yes. Run it on your most capable device, and your other devices can use the models there. On the same network, you need no account and no internet. The Server asks you before each new device connects.',
  },
  {
    question: 'Does my data leave my device?',
    answer:
      'With local models, your conversations and files stay on your device, and we never see them. By default, usage data is sent to us, and you can turn it off in Settings → Privacy. Browsing and connectors send what they need to the services they use.',
  },
  {
    question: 'Is Hearthscale free?',
    answer:
      'Yes. Hearthscale and the apps made by Hearthscale are free, with no account needed. Early access is free for everyone; the optional Supporter plan and the Enterprise licence for organisations come later.',
  },
  {
    question: 'Which apps can I use?',
    answer:
      'You install the apps you want from the Marketplace. Hearthscale’s own apps are free: Ash, an AI assistant for your files, and the Browser, Files, Diff, Terminal, Schedules and Artifacts.',
  },
  {
    question: 'What do the permission levels do?',
    answer:
      'On Supervised, the default, an app asks before it does anything you haven’t allowed. On Auto, a model reviews those actions and refuses the ones it doesn’t approve. On Full access, they run without review. Bypass all permissions turns every check off for one app, after a warning.',
  },
  {
    question: 'Can I build apps for Hearthscale?',
    answer:
      'Yes. Build apps, connectors and themes with the developer docs and the SDK on npm, and publish them from GitHub. Apps made with OpenAI’s Apps SDK run too, and the Server has an OpenAI-compatible API.',
  },
];

/** The pricing questions, on the pricing page. */
export const PRICING_FAQ: Question[] = [
  {
    question: 'Do I have to pay for commercial use?',
    answer:
      'Not during early access: Hearthscale is free for everyone, at work too. When the Enterprise licence comes, using Hearthscale at work for the long term will need it: 20 USD per user a month, or 200 USD per user a year.',
  },
  {
    question: 'What does the Supporter plan get me?',
    answer:
      'It keeps Hearthscale independent. Supporters get early access to new releases. The plan is optional, and you can cancel any time.',
  },
  {
    question: 'Are the apps in the Marketplace free?',
    answer:
      'Some are, and Hearthscale’s own apps always are: Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts. Each developer sets the price of their own app, and a purchase pays that developer.',
  },
  {
    question: 'Do you store, access or process my data?',
    answer:
      'We never see your conversations, prompts or files: Hearthscale runs on your devices, and they stay there. By default, the app and the Server send us usage data: which features you use, how models run, and what hardware they run on. You can read each event before it leaves, and turn it off in Settings → Privacy. Supporting Hearthscale or buying a licence does need an account, and we keep no more about you than our payment processor and the law require. That changes nothing about where models run or what we can see. Your sessions stay private.',
  },
];

function Faq({ note, questions }: { note: string; questions: Question[] }) {
  return (
    <section className="site-wrap site-faq site-reveal">
      <h2 className="site-section-title site-reveal-item">FAQ</h2>
      <p
        className="site-note site-reveal-item"
        style={{ '--delay': '0.1s' } as React.CSSProperties}
      >
        {note}
      </p>
      <div
        className="site-faq-list site-reveal-item"
        style={{ '--delay': '0.2s' } as React.CSSProperties}
      >
        {questions.map(({ question, answer }) => (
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
          Hearthscale’s own apps are free: Ash, a powerful general-purpose agent built for
          Hearthscale and local models, and the Browser, Files, Diff, Terminal, Schedules and
          Artifacts. Other apps can be downloaded or purchased from the App Marketplace. Pricing is
          up to the developer, and purchases support third-party developers.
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
          Early access is free. The Supporter plan and the Enterprise licence come later.
        </p>
        <div className="site-plan-grid">
          <Plan
            name="Supporter"
            price="5"
            unit="Per month"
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
            points={[
              'Required for commercial use',
              'Become a featured organisation',
              'Priority support',
              'Invoiced billing',
            ]}
            delay="0.3s"
            control={
              <div className="site-billing" role="group" aria-label="Billing period">
                <Chip selected={billing === 'yearly'} onClick={() => setBilling('yearly')}>
                  Yearly
                </Chip>
                <Chip selected={billing === 'monthly'} onClick={() => setBilling('monthly')}>
                  Monthly
                </Chip>
              </div>
            }
          />
        </div>
      </section>
      <Faq note="Frequently asked questions about pricing." questions={PRICING_FAQ} />
    </>
  );
}

/** The one-line installs for a machine with no desktop, by daemon. The
 *  Server installs itself and its command line from the release feed; the
 *  client's own backend has no such install, and its lines say so. */
const INSTALL: {
  name: string;
  soon?: boolean;
  lines: { marks: Brand[]; label: string; command: string }[];
}[] = [
  {
    name: 'Headless server (hearthd)',
    lines: [
      {
        marks: ['linux'],
        label: 'Linux',
        command: 'curl -fsSL https://hearthscale.com/install-hearthd.sh | sh',
      },
      {
        marks: ['windows'],
        label: 'Windows',
        command: 'irm https://hearthscale.com/install-hearthd.ps1 | iex',
      },
      {
        marks: ['docker'],
        label: 'Docker',
        command:
          'docker run -d --name hearthscale --hostname homelab --restart unless-stopped -p 7285:7285 -v hearthscale:/data hearthscale/server',
      },
    ],
  },
  {
    name: 'Headless client backend (hearthp)',
    soon: true,
    lines: [
      {
        marks: ['apple', 'linux'],
        label: 'macOS and Linux',
        command: 'curl -fsSL https://hearthscale.com/install-hearthp.sh | sh',
      },
      {
        marks: ['windows'],
        label: 'Windows',
        command: 'irm https://hearthscale.com/install-hearthp.ps1 | iex',
      },
    ],
  },
];

function Command({
  marks,
  label,
  command,
  soon,
}: {
  marks: Brand[];
  label: string;
  command: string;
  soon?: boolean;
}) {
  return (
    <div className="site-cmd">
      <p className="site-cmd-label">
        {marks.map((brand) => (
          <span key={brand} className="site-cmd-mark">
            <PlatformMark brand={brand} small />
          </span>
        ))}
        {label}
      </p>
      {soon ? (
        <div className="site-cmd-line">
          <pre>{command}</pre>
          <small>Coming soon</small>
        </div>
      ) : (
        <div className="site-cmd-code">
          <DocsCode code={command} language="text" />
        </div>
      )}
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

/** A download for each platform, stacked, the same width; a platform with no
 *  build is shown greyed, as coming. A platform with several builds downloads
 *  the first, and lists them all from the button at its end, which opens and
 *  closes in `menus.ts`, so it answers before the page's script has loaded. */
function Stack({ name, rows }: { name: string; rows: DownloadRow[] }) {
  return (
    <div className="site-stack">
      {rows.map(({ os, label, href, build, choices }) => {
        const row = (
          <>
            <span className="site-stack-mark">
              <PlatformMark brand={OS_MARK[os]} />
            </span>
            {name} for {label}
          </>
        );
        if (href && choices) {
          return (
            <div key={label} className="site-split">
              <a href={href} className="site-glass-link" onClick={() => countDownload(href)}>
                {row}
                <small className="site-stack-note">{build}</small>
              </a>
              <button
                type="button"
                className="site-glass-link site-split-more"
                aria-label={`Other builds of ${name} for ${label}`}
                aria-expanded={false}
              >
                <ChevronDownGlyph size={16} />
              </button>
              <div className="site-split-menu hs-menu hs-menu-surface">
                {choices.map((choice) => (
                  <a
                    key={choice.label}
                    href={choice.href}
                    onClick={() => countDownload(choice.href)}
                  >
                    <DownloadGlyph size={15} />
                    {choice.label}
                    {choice.beta && (
                      <small className="site-stack-note" title={choice.beta}>
                        Beta
                      </small>
                    )}
                  </a>
                ))}
              </div>
            </div>
          );
        }
        return href ? (
          <a
            key={label}
            href={href}
            className="site-glass-link"
            onClick={() => countDownload(href)}
          >
            {row}
            <span className="site-stack-get">
              <DownloadGlyph size={15} />
            </span>
          </a>
        ) : (
          <span key={label} className="site-glass-link site-soon">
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
          <Stack name="Hearthscale" rows={APP_ROWS} />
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
          <Stack name="Server" rows={SERVER_ROWS} />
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
        {INSTALL.map(({ name, soon, lines }, index) => (
          <div
            key={name}
            className="site-cmd-group site-reveal-item"
            style={{ '--delay': `${0.1 + index * 0.05}s` } as React.CSSProperties}
          >
            <h3>{name}</h3>
            {lines.map((line) => (
              <Command key={line.label} {...line} soon={soon} />
            ))}
          </div>
        ))}
      </section>
    </div>
  );
}

/** What Hearthscale is, in one paragraph, under the nav. */
function About() {
  return (
    <article className="site-wrap site-legal site-plain">
      <h1 className="site-tier-title">About Hearthscale</h1>
      <p className="site-legal-lead">
        Hearthscale is a desktop app for Windows and Linux for running AI models on your own device,
        and the platform for the apps and agents that use them. It is free and needs no account.
        Apps come from the Marketplace, each runs in a sandbox at the permission level you set, and
        with Hearthscale Server, a model runs on one machine for every device you own. Hearthscale
        is made by {OPERATOR}.
      </p>
    </article>
  );
}

/** Where to reach Hearthscale, under the nav. */
function Contact() {
  return (
    <article className="site-wrap site-legal site-plain">
      <h1 className="site-tier-title">Contact</h1>
      <p className="site-legal-lead">
        Hearthscale is operated by {OPERATOR}. Find us on <a href={CONTACT_URL}>{CONTACT_NAME}</a>.
        Organisations can send their requirements through the <a href="/enterprise">Enterprise</a>{' '}
        page.
      </p>
    </article>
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
          <a href={CONTACT_URL}>{CONTACT_NAME}</a>. For your data, write to{' '}
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
        </p>
      </section>
    </article>
  );
}

/** Hearthscale for organisations, and the request form that mails the
 *  inbox. */
const TEAM_SIZES = [
  '1 to 10',
  '11 to 50',
  '51 to 200',
  '201 to 1,000',
  'More than 1,000',
  'Not sure yet',
];

function Enterprise() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          Your data is valuable and deserves to stay yours. With Hearthscale, an organisation can
          build, use and serve local AI applications with ease: agents, and the AI in everyday tools
          such as email, autocomplete and voice dictation. It is built with data privacy,
          auditability and organisations in mind. One capable machine running Hearthscale Server can
          serve inference to an entire team.
        </p>
        <div
          className="site-enterprise-block site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          <h2 className="site-plan-name">Supporting organisations</h2>
          <p className="site-note">
            Organisations keep Hearthscale 100% user-supported. Early access is free, at work too;
            the Enterprise licence comes later.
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
        {sent ? (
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
            <SignInMethod className="site-glass-link" type="submit" disabled={busy}>
              <MailGlyph size={16} />
              Send
            </SignInMethod>
          </form>
        )}
      </div>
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
  | 'about'
  | 'contact'
  | 'docs'
  | 'changelog'
  | 'blog'
  | 'link'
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
  about: 'About - Hearthscale',
  contact: 'Contact - Hearthscale',
  docs: 'Docs - Hearthscale',
  changelog: 'Changelog - Hearthscale',
  blog: 'Blog - Hearthscale',
  link: 'Link this device - Hearthscale',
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
  '/about': 'about',
  '/contact': 'contact',
  '/changelog': 'changelog',
};

/** The pages that show the visitor's own email address, name,
 *  repositories or devices. Analytics count their page views and read
 *  nothing of their content. */
const PERSONAL: Page[] = ['account', 'publishing', 'enterprise', 'link'];

/** The pages that stand alone, with the lockup in the corner and no nav. */
const ALONE: Page[] = ['account', 'link', 'privacy', 'terms'];

/** The page at a path, for the dev server, which serves every path the
 *  same shell. */
export function pageAt(pathname: string): Page {
  const clean = pathname.replace(/\/+$/, '');
  if (clean === '/docs' || clean.startsWith('/docs/')) return 'docs';
  if (clean === '/blog' || clean.startsWith('/blog/')) return 'blog';
  if (/^\/link\/[A-Za-z0-9_-]{22}$/.test(clean)) return 'link';
  if (clean === '/marketplace') return 'marketplace';
  if (KIND_SEGMENTS.some((k) => clean === `/marketplace/${k}`)) return 'marketplace';
  if (entryAt(clean)) return 'marketplace-entry';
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
  // The Marketplace's bar, stuck under the floating nav, joins it.
  const [joined, setJoined] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const ink = useInk(nav, scheme);
  useEffect(() => void reveal(), []);
  useEffect(() => {
    if (page !== 'docs' && page !== 'blog') document.title = PAGE_TITLE[page];
  }, [page]);
  if (page === 'docs') {
    return (
      <>
        <div className="site-grain" aria-hidden="true" />
        <Suspense>
          <Docs path={path} scheme={scheme} onScheme={onScheme} />
        </Suspense>
      </>
    );
  }
  return (
    <>
      <div className="site-field" aria-hidden="true">
        <div className="site-tint" />
      </div>
      <div className="site-grain" aria-hidden="true" />
      {ALONE.includes(page) ? (
        <a href="/" className="site-signin-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
      ) : (
        <Nav page={page} joined={joined} ink={ink} bar={nav} />
      )}
      <main className={PERSONAL.includes(page) ? 'ph-no-capture' : undefined}>
        {page === 'home' && (
          <>
            <Hero scheme={scheme} os={os} />
            <Statement />
            <Rows scheme={scheme} />
            <Faq note="Frequently asked questions about Hearthscale." questions={HOME_FAQ} />
            <Close os={os} />
          </>
        )}
        {page === 'pricing' && <Pricing />}
        {page === 'download' && <Download />}
        <Suspense>
          {page === 'changelog' && <Changelog />}
          {page === 'blog' && <Blog path={path} />}
          {page === 'account' && <Account />}
          {page === 'link' && <DeviceLink path={path} />}
          {page === 'publishing' && <Publishing />}
          {page === 'marketplace' && <Marketplace path={path} onStuck={setJoined} />}
          {page === 'marketplace-entry' && <MarketplaceEntry path={path} />}
        </Suspense>
        {page === 'enterprise' && <Enterprise />}
        {page === 'privacy' && <Legal text={PRIVACY} />}
        {page === 'terms' && <Legal text={TERMS} />}
        {page === 'about' && <About />}
        {page === 'contact' && <Contact />}
        {page === 'not-found' && <NotFound />}
      </main>
      {page !== 'account' && page !== 'link' && <Footer scheme={scheme} onScheme={onScheme} />}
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
