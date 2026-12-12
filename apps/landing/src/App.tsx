import { api } from './api';
import { track } from './analytics.ts';
import { useNear } from './near.ts';
import { pictureSet } from './pictures.ts';
import { reveal } from './reveal.ts';
import {
  Fragment,
  Suspense,
  lazy,
  memo,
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
  AppsGlyph,
  BrainGlyph,
  ChartGlyph,
  ChatGlyph,
  ClockGlyph,
  LevelAutoGlyph,
  CheckGlyph,
  ChevronDownGlyph,
  Chip,
  CodeGlyph,
  DocGlyph,
  DownloadGlyph,
  EditGlyph,
  ExpandGlyph,
  FolderGlyph,
  GlobeGlyph,
  GraphicsGlyph,
  HelpGlyph,
  ImageGlyph,
  KeyboardGlyph,
  PencilGlyph,
  LaptopGlyph,
  SplitGlyph,
  TerminalGlyph,
  ThisDeviceGlyph,
  TrashGlyph,
  TuneGlyph,
  IconButton,
  CloseGlyph,
  DeviceGlyph,
  DocsCode,
  LockClosedGlyph,
  Lockup,
  MenuGlyph,
  MailGlyph,
  Mark,
  MarketGlyph,
  MoonGlyph,
  OfflineGlyph,
  PairedGlyph,
  PlayGlyph,
  SearchGlyph,
  PersonGlyph,
  ServerGlyph,
  ShieldGlyph,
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
import { LOCALES, LocaleContext, fill, useLocale, type Locale, type Messages } from './locales.ts';
import { en } from './messages/en.ts';
import { headOf, isLanding, localPath, pageIn, type Page } from './pages.ts';
import { COMPARE, isCompare } from './compare.ts';

/** The modules of the pages that only their own addresses load: the
 *  documentation, the changelog, the blog, the account, the Marketplace,
 *  the device link and the models a computer can run. */
const MODULES = {
  docs: () => import('./docs/Docs.tsx'),
  changelog: () => import('./Changelog.tsx'),
  blog: () => import('./Blog.tsx'),
  account: () => import('./Account.tsx'),
  publishing: () => import('./Publishing.tsx'),
  marketplace: () => import('./Marketplace.tsx'),
  link: () => import('./DeviceLink.tsx'),
  run: () => import('./Run.tsx'),
};

const Docs = lazy(() => MODULES.docs().then((m) => ({ default: m.Docs })));
const Changelog = lazy(() => MODULES.changelog().then((m) => ({ default: m.Changelog })));
const Blog = lazy(() => MODULES.blog().then((m) => ({ default: m.Blog })));
const Guides = lazy(() => MODULES.blog().then((m) => ({ default: m.Guides })));
const NewestGuides = lazy(() => MODULES.blog().then((m) => ({ default: m.NewestGuides })));
const Account = lazy(() => MODULES.account().then((m) => ({ default: m.Account })));
const Publishing = lazy(() => MODULES.publishing().then((m) => ({ default: m.Publishing })));
const Marketplace = lazy(() => MODULES.marketplace().then((m) => ({ default: m.Marketplace })));
const MarketplaceEntry = lazy(() =>
  MODULES.marketplace().then((m) => ({ default: m.MarketplaceEntry })),
);
const DeviceLink = lazy(() => MODULES.link().then((m) => ({ default: m.DeviceLink })));
const Run = lazy(() => MODULES.run().then((m) => ({ default: m.Run })));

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

/** One build in a download's menu; a `beta` build has image, music and
 *  video off. */
interface DownloadChoice {
  label: string;
  href: string;
  beta?: true;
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
        beta: true,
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
        beta: true,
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
 * the platform's own address and label before hydration, from the addresses
 * and the label carried here.
 */
function GetButton({ os, children }: { os: Os | null; children: ReactNode }) {
  const { m, to } = useLocale();
  return (
    <div
      className="site-get"
      data-os={os ?? undefined}
      data-label-for={m.get.labelFor}
      data-href-windows={DOWNLOAD.Windows}
      data-href-linux={DOWNLOAD.Linux}
    >
      <Button
        variant="primary"
        size="lg"
        href={(os && DOWNLOAD[os]) ?? to('/download')}
        onClick={(event) => countDownload(event.currentTarget.getAttribute('href'))}
        icon={
          <>
            <OsMark os="Windows" />
            <OsMark os="macOS" />
            <OsMark os="Linux" />
          </>
        }
      >
        <span className="site-get-label">
          {os ? m.get.labelFor.replace('{0}', os) : m.get.label}
        </span>
      </Button>
      {children}
    </div>
  );
}

/** The small link beneath the front page's download button. */
function MorePlatforms() {
  const { m, to } = useLocale();
  return (
    <a href={to('/download')} className="site-more">
      {m.get.more}
    </a>
  );
}

/** Lines of words, each under the one before. */
function Lines({ lines }: { lines: readonly string[] }) {
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 && <br />}
      {line}
    </Fragment>
  ));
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
  const { m, to } = useLocale();
  return (
    <header
      ref={bar}
      className="site-nav"
      data-ink={ink.nav ?? undefined}
      data-bar-ink={ink.bar ?? undefined}
      data-joined={joined}
    >
      <div className="site-nav-bar">
        <a href={to('/')} className="site-nav-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
        <button
          type="button"
          className="site-nav-menu"
          aria-label={m.nav.openMenu}
          data-label-open={m.nav.openMenu}
          data-label-close={m.nav.closeMenu}
          aria-expanded={false}
        >
          <MenuGlyph size={18} className="site-nav-menu-open" />
          <CloseGlyph size={16} className="site-nav-menu-close" />
        </button>
        <div className="site-nav-sheet">
          <div className="site-nav-sheet-box">
            <nav className="site-nav-links" aria-label={m.nav.label}>
              <a href={to('/download')} data-current={page === 'download'}>
                {m.nav.download}
              </a>
              <a href={to('/pricing')} data-current={page === 'pricing'}>
                {m.nav.pricing}
              </a>
              <a
                href="/marketplace"
                data-current={page === 'marketplace' || page === 'marketplace-entry'}
              >
                {m.nav.marketplace}
              </a>
              <div className="site-nav-more">
                <a href="/docs/app" data-current={page === 'changelog' || page === 'blog'}>
                  {m.nav.resources}
                </a>
                <div className="site-nav-more-menu">
                  <div className="hs-menu hs-menu-surface">
                    <a href="/docs/app">{m.nav.docs}</a>
                    <a href="/changelog" data-current={page === 'changelog'}>
                      {m.nav.changelog}
                    </a>
                    <a href="/blog" data-current={page === 'blog'}>
                      {m.nav.blog}
                    </a>
                  </div>
                </div>
              </div>
              <a href={to('/enterprise')} data-current={page === 'enterprise'}>
                {m.nav.enterprise}
              </a>
            </nav>
            <div className="site-nav-actions">
              <a href="/account" data-current={page === 'account'}>
                <PersonGlyph size={15} />
                {m.nav.account}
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

type SlideName = 'music-studio' | 'side-by-side' | 'meeting-notes' | 'image-studio' | 'ash';

/**
 * A picture of a carousel: an app at work, one capture per colour scheme,
 * its words under `key` in the messages, and the local models the line under
 * it names, in the order of the line's places.
 */
interface Slide {
  name: SlideName | 'dictation';
  key: keyof Messages['home']['slides'];
  models: Model[];
}

const SLIDES: Slide[] = [
  {
    name: 'music-studio',
    key: 'musicStudio',
    models: [
      { brand: 'minimax', name: 'MiniMax Music 3' },
      { brand: 'stepfun', name: 'ACE-Step 1.5' },
      { brand: 'stability', name: 'Stable Audio 3' },
    ],
  },
  {
    name: 'side-by-side',
    key: 'sideBySide',
    models: [{ brand: 'qwen', name: 'Qwen3.5' }],
  },
  {
    name: 'meeting-notes',
    key: 'meetingNotes',
    models: [
      { brand: 'nvidia', name: 'Nemotron 3.5 ASR' },
      { brand: 'qwen', name: 'Qwen3.8 27B' },
    ],
  },
  {
    name: 'image-studio',
    key: 'imageStudio',
    models: [
      { brand: 'bfl', name: 'FLUX 3 Image Klein' },
      { brand: 'qwen', name: 'Qwen-Image 2.1' },
    ],
  },
  {
    name: 'ash',
    key: 'ash',
    models: [
      { brand: 'qwen', name: 'Qwen3.8 27B' },
      { brand: 'google', name: 'Gemma 4' },
      { brand: 'deepseek', name: 'DeepSeek V4 Flash' },
      { brand: 'nvidia', name: 'RTX Spark' },
    ],
  },
];

/** Carousel pictures that only a landing page opens with; the front page's
 *  carousel leaves them out. */
const PAGE_SLIDES: Slide[] = [
  {
    name: 'dictation',
    key: 'dictation',
    models: [
      { brand: 'openai', name: 'Whisper' },
      { brand: 'nvidia', name: 'Parakeet' },
    ],
  },
];

/** The top of a page. The carousel opens on the `first` slide and keeps the
 *  others' order. */
function Hero({
  scheme,
  os,
  h1,
  lead,
  first,
}: {
  scheme: Scheme;
  os: Os | null;
  h1: string;
  lead: readonly string[];
  first?: Slide['name'];
}) {
  const { m } = useLocale();
  const [shown, setShown] = useState(0);
  const slides = first
    ? [
        ...[...SLIDES, ...PAGE_SLIDES].filter((s) => s.name === first),
        ...SLIDES.filter((s) => s.name !== first),
      ]
    : SLIDES;
  const slide = slides[shown]!;
  return (
    <section className="site-hero site-reveal">
      <div className="site-wrap site-hero-copy">
        <h1 className="site-h1 site-reveal-item">{h1}</h1>
        <p
          className="site-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          <Lines lines={lead} />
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
          label={m.home.carousel}
          names={slides.map((s) => m.home.slides[s.key].app)}
          className="site-hero-carousel"
          onShow={setShown}
        >
          {slides.map((s, i) => (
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
              alt={m.home.slides[s.key].alt}
              loading={i === 0 ? undefined : 'lazy'}
            />
          ))}
        </Carousel>
        <p className="site-hero-fine">
          {fill(
            m.home.slides[slide.key].line,
            ...slide.models.map((model) => (
              <span key={model.name} className="site-hero-model">
                <BrandMark brand={model.brand} size={14} />
                {model.name}
              </span>
            )),
          )}
        </p>
      </div>
    </section>
  );
}

function Statement() {
  const { m } = useLocale();
  return (
    <section className="site-wrap site-statement site-reveal">
      <h2 className="site-big site-reveal-item site-reveal-text">
        <Lines lines={m.home.statement} />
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

/** The name of one of the front page's rows, as the messages hold it. */
type RowName = keyof Messages['home']['rows'];

/** The front page's rows, in their order. */
const ROWS: RowName[] = ['apps', 'server', 'secure', 'yours'];

/** A picture that only a landing page's row stands beside. */
type PagePictureName = 'model-api' | 'image-editor';

/** A picture a row stands beside: a front page row's, a carousel slide's,
 *  or a landing page's own. */
type Picture = RowName | SlideName | PagePictureName;

/** The grounds' shaders hold still: one frame of each, chosen by eye. */
const STILL = { speed: 0 } as const;

/** Where a carousel slide's capture stands on a row's ground. */
const SLIDE_PLACE = { x: '9%', y: '12%', w: '150%' };

/**
 * The picture of each row: a still shader in the row's own colours, and the
 * part of the app drawn over it, with its size in pixels and the words for a
 * reader who cannot see it. `place` sets where the part's top left corner
 * sits on the ground and how wide it is drawn, as shares of the ground.
 */
const ART: Record<
  Picture,
  {
    ground: ReactNode;
    shot: string;
    width: number;
    height: number;
    place: { x: string; y: string; w: string };
    alt: (m: Messages) => string;
  }
> = {
  apps: {
    ground: (
      <MeshGradient
        {...STILL}
        frame={4000}
        colors={['#ffb347', '#ff7a3d', '#7a3cff', '#1d1340', '#ffd074']}
        distortion={0.8}
        swirl={0.35}
        grainMixer={0.25}
        grainOverlay={0.25}
      />
    ),
    shot: 'apps',
    width: 1900,
    height: 1500,
    place: { x: '9%', y: '12%', w: '128%' },
    alt: (m) => m.home.rows.apps.alt,
  },
  server: {
    ground: (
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
    ),
    shot: 'server',
    width: 1500,
    height: 1300,
    place: { x: '9%', y: '11%', w: '118%' },
    alt: (m) => m.home.rows.server.alt,
  },
  secure: {
    ground: (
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
    ),
    shot: 'asks',
    width: 1636,
    height: 1270,
    place: { x: '9%', y: '12%', w: '128%' },
    alt: (m) => m.home.rows.secure.alt,
  },
  yours: {
    ground: (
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
    ),
    shot: 'yours',
    width: 1600,
    height: 1700,
    place: { x: '-12%', y: '12%', w: '104%' },
    alt: (m) => m.home.rows.yours.alt,
  },
  'model-api': {
    ground: (
      <GrainGradient
        {...STILL}
        frame={9000}
        colorBack="#140a06"
        colors={['#ff7a3d', '#ffb347', '#7a3cff', '#2a1650']}
        softness={0.7}
        intensity={0.35}
        noise={0.35}
        shape="blob"
      />
    ),
    shot: 'model-api',
    width: 1406,
    height: 1444,
    place: { x: '6%', y: '6%', w: '96%' },
    alt: (m) => m.pictures.modelApi,
  },
  'image-editor': {
    ground: (
      <StaticMeshGradient
        colors={['#9be7ff', '#2f7bff', '#7a3cff', '#0e1a3a']}
        positions={63}
        waveX={0.5}
        waveXShift={0.2}
        waveY={0.6}
        waveYShift={0.4}
        mixing={0.6}
        grainMixer={0.2}
        grainOverlay={0.2}
      />
    ),
    shot: 'image-editor',
    width: 1620,
    height: 1494,
    place: { x: '7%', y: '8%', w: '108%' },
    alt: (m) => m.pictures.imageEditor,
  },
  'music-studio': {
    ground: (
      <StaticMeshGradient
        colors={['#ff8fb1', '#ff7a3d', '#7b4dff', '#2a1650']}
        positions={17}
        waveX={0.5}
        waveXShift={0.2}
        waveY={0.6}
        waveYShift={0.4}
        mixing={0.6}
        grainMixer={0.2}
        grainOverlay={0.2}
      />
    ),
    shot: 'hero-music-studio',
    width: 2560,
    height: 1600,
    place: SLIDE_PLACE,
    alt: (m) => m.home.slides.musicStudio.alt,
  },
  'meeting-notes': {
    ground: (
      <GrainGradient
        {...STILL}
        frame={2000}
        colorBack="#1a1206"
        colors={['#ffb347', '#ffd074', '#ff7a3d', '#7a3c12']}
        softness={0.7}
        intensity={0.35}
        noise={0.35}
        shape="blob"
      />
    ),
    shot: 'hero-meeting-notes',
    width: 2560,
    height: 1600,
    place: SLIDE_PLACE,
    alt: (m) => m.home.slides.meetingNotes.alt,
  },
  'image-studio': {
    ground: (
      <MeshGradient
        {...STILL}
        frame={9000}
        colors={['#2fd4c4', '#7a3cff', '#ff8fb1', '#0e1a3a', '#9be7ff']}
        distortion={0.8}
        swirl={0.35}
        grainMixer={0.25}
        grainOverlay={0.25}
      />
    ),
    shot: 'hero-image-studio',
    width: 2560,
    height: 1600,
    place: SLIDE_PLACE,
    alt: (m) => m.home.slides.imageStudio.alt,
  },
  ash: {
    ground: (
      <Warp
        {...STILL}
        frame={7000}
        colors={['#2a1650', '#ff7a3d', '#ffd074', '#7b4dff']}
        proportion={0.4}
        softness={1}
        distortion={0.25}
        swirl={0.8}
        swirlIterations={10}
        shape="checks"
        shapeScale={0.08}
      />
    ),
    shot: 'hero-ash',
    width: 2560,
    height: 1600,
    place: SLIDE_PLACE,
    alt: (m) => m.home.slides.ash.alt,
  },
  'side-by-side': {
    ground: (
      <MeshGradient
        {...STILL}
        frame={12000}
        colors={['#1b3a8c', '#2f7bff', '#ffb347', '#06121f', '#9be7ff']}
        distortion={0.8}
        swirl={0.35}
        grainMixer={0.25}
        grainOverlay={0.25}
      />
    ),
    shot: 'hero-side-by-side',
    width: 2560,
    height: 1600,
    place: SLIDE_PLACE,
    alt: (m) => m.home.slides.sideBySide.alt,
  },
};

/**
 * A row's picture: the part of the app drawn larger than it is, running off
 * the edge of its ground. The shader starts once the row comes near the
 * view, so a page compiles none it does not show.
 */
function Art({ scheme, name }: { scheme: Scheme; name: Picture }) {
  const { m } = useLocale();
  const { ground, shot, width, height, place, alt } = ART[name];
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
        {...shotSources(shot, width, scheme, artSizes(parseFloat(place.w) / 100))}
        width={width}
        height={height}
        alt={alt(m)}
        loading="lazy"
      />
    </div>
  );
}

/** A title and a paragraph beside the picture of a row; `heading` is the
 *  title's level on its page. */
function Row({
  scheme,
  art,
  title,
  body,
  flip = false,
  heading: Heading = 'h3',
}: {
  scheme: Scheme;
  art: Picture;
  title: string;
  body: string;
  flip?: boolean;
  heading?: 'h2' | 'h3';
}) {
  return (
    <article className="site-row site-reveal" data-flip={flip}>
      <div className="site-row-copy">
        <Heading className="site-h3 site-reveal-item">{title}</Heading>
        <p
          className="site-body site-reveal-item"
          style={{ '--delay': '0.12s' } as React.CSSProperties}
        >
          {body}
        </p>
      </div>
      <Art scheme={scheme} name={art} />
    </article>
  );
}

function Rows({ scheme }: { scheme: Scheme }) {
  const { m } = useLocale();
  return (
    <section className="site-wrap site-rows">
      {ROWS.map((name, index) => (
        <Row
          key={name}
          scheme={scheme}
          art={name}
          title={m.home.rows[name].title}
          body={m.home.rows[name].body}
          flip={index % 2 === 1}
        />
      ))}
    </section>
  );
}

function Close({ os }: { os: Os | null }) {
  const { m } = useLocale();
  return (
    <section className="site-wrap site-close site-reveal">
      <div className="site-reveal-item">
        <Mark width={54} height={42} />
      </div>
      <h2 className="site-h2 site-reveal-item" style={{ '--delay': '0.1s' } as React.CSSProperties}>
        {m.home.close}
      </h2>
      <div className="site-reveal-item" style={{ '--delay': '0.2s' } as React.CSSProperties}>
        <GetButton os={os}>
          <MorePlatforms />
        </GetButton>
      </div>
    </section>
  );
}

function Footer({
  page,
  scheme,
  onScheme,
}: {
  page: Page;
  scheme: Scheme;
  onScheme: (scheme: Scheme) => void;
}) {
  const { locale, m, to } = useLocale();
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-grid">
        <div className="site-footer-brand">
          <Lockup />
        </div>
        <div className="site-footer-col">
          <strong>{m.footer.product}</strong>
          <a href={to('/download')}>{m.nav.download}</a>
          <a href="/marketplace">{m.nav.marketplace}</a>
          <a href={to('/server')}>{m.footer.server}</a>
          <a href="/docs/app/extend/models">{m.footer.models}</a>
          <a href={to('/what-can-i-run')}>{m.footer.run}</a>
          <a href={to('/pricing')}>{m.nav.pricing}</a>
        </div>
        <div className="site-footer-col">
          <strong>{m.footer.uses}</strong>
          <a href={to('/dictation')}>{m.footer.dictation}</a>
          <a href={to('/ai-meeting-notes')}>{m.footer.meetingNotes}</a>
          <a href={to('/ai-image-generator')}>{m.footer.imageGenerator}</a>
          <a href={to('/ai-image-editor')}>{m.footer.imageEditor}</a>
          <a href={to('/ai-music-generator')}>{m.footer.musicGenerator}</a>
          <a href={to('/local-ai-agent')}>{m.footer.agent}</a>
          <a href={to('/claude-code-local-models')}>{m.footer.codingTools}</a>
          <a href={to('/chat-with-your-files')}>{m.footer.files}</a>
          <a href={to('/offline-ai')}>{m.footer.offline}</a>
          <a href={to('/private-ai')}>{m.footer.private}</a>
          <a href={to('/air-gapped-ai')}>{m.footer.airGapped}</a>
        </div>
        <div className="site-footer-col">
          <strong>{m.footer.compare}</strong>
          {Object.values(COMPARE).map(({ path, name }) => (
            <a key={path} href={path} hrefLang="en">
              {name}
            </a>
          ))}
        </div>
        <div className="site-footer-col">
          <strong>{m.footer.developers}</strong>
          <a href="/docs/app">{m.nav.docs}</a>
          <a href="/docs/developers">{m.footer.build}</a>
          <a href="/account/publishing">{m.footer.publish}</a>
          <a href="https://github.com/T-R3x3r/hearthscale-releases">GitHub</a>
          <a href="/llms.txt">llms.txt</a>
        </div>
        <div className="site-footer-col">
          <strong>{m.footer.company}</strong>
          <a href={to('/about')}>{m.footer.about}</a>
          <a href="/changelog">{m.nav.changelog}</a>
          <a href="/blog">{m.nav.blog}</a>
          <a href={CONTACT_URL}>{CONTACT_NAME}</a>
          <a href={to('/enterprise')}>{m.nav.enterprise}</a>
          <a href={to('/contact')}>{m.footer.contact}</a>
        </div>
        <div className="site-footer-col">
          <strong>{m.footer.legal}</strong>
          <a href="/legal/privacy">{m.footer.privacy}</a>
          <a href="/legal/terms">{m.footer.terms}</a>
        </div>
      </div>
      <nav className="site-wrap site-footer-languages" aria-label={m.footer.language}>
        {(Object.keys(LOCALES) as Locale[]).map((code) =>
          code === locale ? (
            <span key={code}>{LOCALES[code].name}</span>
          ) : (
            <a
              key={code}
              href={pageIn(code, page)}
              hrefLang={LOCALES[code].lang}
              lang={LOCALES[code].lang}
            >
              {LOCALES[code].name}
            </a>
          ),
        )}
      </nav>
      <div className="site-wrap site-footer-note">
        <span>© 2026 Hearthscale</span>
        <IconButton
          size="sm"
          aria-label={m.footer.scheme}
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
  points: readonly string[];
  delay: string;
  control?: ReactNode;
}) {
  const { m } = useLocale();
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
        {m.pricing.plans.soon}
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

function Faq({
  note,
  questions,
}: {
  note: string;
  questions: readonly { question: string; answer: string }[];
}) {
  const { m } = useLocale();
  return (
    <section className="site-wrap site-faq site-reveal">
      <h2 className="site-section-title site-reveal-item">{m.faq}</h2>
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
  const { m } = useLocale();
  const words = m.pricing;
  const [billing, setBilling] = useState<'yearly' | 'monthly'>('yearly');
  return (
    <>
      <section className="site-wrap site-page-hero site-reveal">
        <h1 className="site-h1 site-reveal-item">{words.h1}</h1>
        <p
          className="site-page-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          <Lines lines={words.lead} />
        </p>
      </section>
      <section className="site-wrap site-market site-reveal site-reveal-late">
        <h2 className="site-section-title site-reveal-item">{words.market.title}</h2>
        <p
          className="site-note site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          {words.market.body}
        </p>
        <a
          href="/marketplace"
          className="site-glass-link site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          <MarketGlyph size={15} />
          {words.market.browse}
        </a>
      </section>
      <section id="plans" className="site-wrap site-plans site-reveal site-reveal-late">
        <h2 className="site-section-title site-reveal-item">{words.plans.title}</h2>
        <p
          className="site-note site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          {words.plans.note}
        </p>
        <div className="site-plan-grid">
          <Plan
            name={words.plans.supporter.name}
            price="5"
            unit={words.plans.supporter.unit}
            points={words.plans.supporter.points}
            delay="0.2s"
          />
          <Plan
            name={words.plans.enterprise.name}
            price={billing === 'yearly' ? '200' : '20'}
            unit={
              billing === 'yearly'
                ? words.plans.enterprise.perYear
                : words.plans.enterprise.perMonth
            }
            points={words.plans.enterprise.points}
            delay="0.3s"
            control={
              <div className="site-billing" role="group" aria-label={words.plans.billing}>
                <Chip selected={billing === 'yearly'} onClick={() => setBilling('yearly')}>
                  {words.plans.yearly}
                </Chip>
                <Chip selected={billing === 'monthly'} onClick={() => setBilling('monthly')}>
                  {words.plans.monthly}
                </Chip>
              </div>
            }
          />
        </div>
      </section>
      <Faq note={words.faqNote} questions={words.faq} />
    </>
  );
}

/** The one-line installs for a machine with no desktop, by daemon, under
 *  the names `words` gives them. The Server installs itself and its command
 *  line from the release feed; the client's own backend has no such
 *  install, and its lines say so. */
function installs(words: Messages['download']['commandLine']): {
  name: string;
  soon?: boolean;
  lines: { marks: Brand[]; label: string; command: string }[];
}[] {
  return [
    {
      name: words.server,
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
      name: words.client,
      soon: true,
      lines: [
        {
          marks: ['apple', 'linux'],
          label: words.macAndLinux,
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
}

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
  const { m } = useLocale();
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
          <small>{m.download.soon}</small>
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
  const { m } = useLocale();
  return (
    <div className="site-stack">
      {rows.map(({ os, label, href, build, choices }) => {
        const row = (
          <>
            <span className="site-stack-mark">
              <PlatformMark brand={OS_MARK[os]} />
            </span>
            {fill(m.download.row, name, label)}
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
                aria-label={fill(m.download.otherBuilds, name, label).join('')}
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
                      <small className="site-stack-note" title={m.download.armBeta}>
                        {m.download.beta}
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
            <small>{m.download.soon}</small>
          </span>
        );
      })}
    </div>
  );
}

function Download() {
  const { m } = useLocale();
  const words = m.download;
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
          {words.title}
        </h1>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          {words.lead}
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.15s' } as React.CSSProperties}>
          <Stack name="Hearthscale" rows={APP_ROWS} />
        </div>
        <p
          className="site-tier-note site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          {words.systems}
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
          {words.server.title}
        </h2>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.1s' } as React.CSSProperties}
        >
          {words.server.lead}
        </p>
        <div className="site-reveal-item" style={{ '--delay': '0.15s' } as React.CSSProperties}>
          <Stack name={words.server.name} rows={SERVER_ROWS} />
        </div>
        <p
          className="site-tier-note site-reveal-item"
          style={{ '--delay': '0.2s' } as React.CSSProperties}
        >
          {words.systems}
          <br />
          {words.server.note}
        </p>
      </section>
      <section className="site-tier site-reveal">
        <h2 className="site-tier-title site-reveal-item">{words.commandLine.title}</h2>
        <p
          className="site-tier-lead site-reveal-item"
          style={{ '--delay': '0.05s' } as React.CSSProperties}
        >
          {words.commandLine.lead}
        </p>
        {installs(words.commandLine).map(({ name, soon, lines }, index) => (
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
  const { m } = useLocale();
  return (
    <article className="site-wrap site-legal site-plain">
      <h1 className="site-tier-title">{m.about.title}</h1>
      <p className="site-legal-lead">{fill(m.about.body, OPERATOR)}</p>
    </article>
  );
}

/** Where to reach Hearthscale, under the nav. */
function Contact() {
  const { m, to } = useLocale();
  return (
    <article className="site-wrap site-legal site-plain">
      <h1 className="site-tier-title">{m.contact.title}</h1>
      <p className="site-legal-lead">
        {fill(
          m.contact.body,
          OPERATOR,
          <a key="contact" href={CONTACT_URL}>
            {CONTACT_NAME}
          </a>,
          <a key="enterprise" href={to('/enterprise')}>
            {m.nav.enterprise}
          </a>,
        )}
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
function Enterprise() {
  const { m, to } = useLocale();
  const words = m.enterprise;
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
    const { ok } = await api('/enterprise/request', {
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
      setError(words.request.failed);
    }
    setBusy(false);
  };

  return (
    <>
      <section className="site-wrap site-enterprise site-reveal">
        <div className="site-enterprise-copy">
          <h1 className="site-h2 site-reveal-item">{words.h1}</h1>
          <p
            className="site-tier-lead site-reveal-item"
            style={{ '--delay': '0.1s' } as React.CSSProperties}
          >
            {words.lead}
          </p>
          <div
            className="site-enterprise-block site-reveal-item"
            style={{ '--delay': '0.2s' } as React.CSSProperties}
          >
            <h2 className="site-plan-name">{words.supporting.title}</h2>
            <p className="site-note">
              <Lines lines={words.supporting.note} />
            </p>
            <ul className="site-list">
              {m.pricing.plans.enterprise.points.map((point) => (
                <li key={point}>
                  <span className="site-list-mark">
                    <CheckGlyph size={14} />
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <a href={to('/pricing#plans')} className="site-glass-link">
              {words.supporting.licence}
            </a>
          </div>
        </div>
        <div
          className="site-request site-glass site-reveal-item"
          style={{ '--delay': '0.25s' } as React.CSSProperties}
        >
          <h2 className="site-plan-name">{words.request.title}</h2>
          <p className="site-note">{words.request.note}</p>
          {sent ? (
            <p className="site-note">{fill(words.request.thanks, email)}</p>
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
                  label={words.request.firstName}
                  placeholder={words.request.firstName}
                  autoComplete="given-name"
                  required
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                />
                <TextField
                  label={words.request.lastName}
                  placeholder={words.request.lastName}
                  autoComplete="family-name"
                  required
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                />
              </div>
              <TextField
                label={words.request.email}
                placeholder={words.request.email}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <TextField
                label={words.request.organisation}
                placeholder={words.request.organisation}
                autoComplete="organization"
                required
                value={organisation}
                onChange={(event) => setOrganisation(event.target.value)}
              />
              <label className="site-request-field">
                <span>{words.request.teamSize}</span>
                <span className="site-request-select">
                  <select
                    className="hs-field-input"
                    required
                    value={teamSize}
                    onChange={(event) => setTeamSize(event.target.value)}
                  >
                    <option value="" disabled>
                      {words.request.teamSize}
                    </option>
                    {/* The api takes a size in its English words. */}
                    {en.enterprise.request.sizes.map((size, index) => (
                      <option key={size} value={size}>
                        {words.request.sizes[index]}
                      </option>
                    ))}
                  </select>
                  <ChevronDownGlyph size={14} />
                </span>
              </label>
              <label className="site-request-field site-request-message">
                <span>{words.request.message}</span>
                <textarea
                  className="hs-field-input"
                  placeholder={words.request.placeholder}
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
                {words.request.send}
              </SignInMethod>
            </form>
          )}
        </div>
      </section>
      <Points
        points={words.points.map((point, index) => ({ ...point, mark: ENTERPRISE_MARKS[index]! }))}
      />
      <Faq note={words.faqNote} questions={words.faq} />
    </>
  );
}

type Glyph = typeof PersonGlyph;

/** A list as long as `Points`, of what stands for each one: the glyph on
 *  the point's card, or the picture the point stands beside as a row. */
type Marks<Points> = { [Index in keyof Points]: Glyph | Picture };

/** A list as long as `Points`, of the glyph on each one's card. */
type Glyphs<Points> = { [Index in keyof Points]: Glyph };

interface Point {
  title: string;
  body: string;
}

/** The words of a landing page: the headline and the two lines under it,
 *  the points, the steps from nothing to the job done, a comparison with
 *  the sources of its cells, and the questions a visitor who searched for
 *  the page's subject asks. */
interface LandingWords {
  h1: string;
  lead: readonly string[];
  points: readonly Point[];
  steps?: { title: string; items: readonly Point[] };
  compare?: {
    title: string;
    note: string;
    columns: readonly string[];
    rows: readonly { label: string; cells: readonly string[] }[];
    sources: readonly { label: string; url: string }[];
  };
  faqNote: string;
  faq: readonly { question: string; answer: string }[];
}

/** What a landing page shows beside its words: what stands for each point,
 *  the carousel slide its top opens on, the Marketplace app its steps
 *  install, the docs page its steps continue in, and whether its comparison
 *  comes before everything else. */
interface LandingArt<Points> {
  marks: Marks<Points>;
  slide?: Slide['name'];
  app?: { name: string; path: string };
  guide?: string;
  compareFirst?: true;
}

/** Glass cards, two abreast, each headed by its glyph and its title. */
function Points({ points }: { points: readonly (Point & { mark: Glyph })[] }) {
  return (
    <section className="site-wrap site-points site-reveal">
      {points.map(({ title, body, mark: Mark }) => (
        <article key={title} className="site-point site-glass site-reveal-item">
          <div className="site-point-head">
            <span className="site-point-mark">
              <Mark size={24} />
            </span>
            <h2 className="site-section-title">{title}</h2>
          </div>
          <p className="site-body">{body}</p>
        </article>
      ))}
    </section>
  );
}

/** The numbered steps from nothing to the job done, then the way to the
 *  app they install and to the docs page they continue in. */
function Steps({
  steps,
  app,
  guide,
}: {
  steps: NonNullable<LandingWords['steps']>;
  app?: { name: string; path: string };
  guide?: string;
}) {
  const { m } = useLocale();
  return (
    <section className="site-wrap site-steps site-reveal">
      <h2 className="site-section-title site-reveal-item">{steps.title}</h2>
      <ol className="site-steps-list">
        {steps.items.map(({ title, body }, index) => (
          <li
            key={title}
            className="site-step site-glass site-reveal-item"
            style={{ '--delay': `${0.1 * index}s` } as React.CSSProperties}
          >
            <span className="site-point-mark site-step-number" aria-hidden="true">
              {index + 1}
            </span>
            <h3 className="site-step-title">{title}</h3>
            <p className="site-body">{body}</p>
          </li>
        ))}
      </ol>
      {app && (
        <a href={app.path} className="site-glass-link site-reveal-item">
          {fill(m.landingApp, app.name)}
        </a>
      )}
      {guide && (
        <a href={guide} className="site-glass-link site-reveal-item">
          {m.landingGuide}
        </a>
      )}
    </section>
  );
}

/** A table that sets Hearthscale beside other products, row by row, with
 *  the pages its cells come from. */
function Compare({ compare }: { compare: NonNullable<LandingWords['compare']> }) {
  const { m } = useLocale();
  return (
    <section className="site-wrap site-compare site-reveal">
      <h2 className="site-section-title site-reveal-item">{compare.title}</h2>
      <p className="site-note site-reveal-item">{compare.note}</p>
      <div
        className="site-compare-scroll site-glass site-reveal-item"
        role="region"
        aria-label={compare.title}
        tabIndex={0}
      >
        <table className="site-compare-table">
          <thead>
            <tr>
              <td />
              {compare.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {compare.rows.map(({ label, cells }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {cells.map((cell, index) => (
                  <td key={index}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="site-compare-sources site-reveal-item">
        <span>{m.sources}</span>
        {compare.sources.map(({ label, url }) => (
          <a key={url} href={url} rel="noopener">
            {label}
          </a>
        ))}
      </p>
    </section>
  );
}

/**
 * What stands for each point of a landing page written in every locale, in
 * the order of its points, with the slide and the app of the page.
 */
const LANDING_ART: {
  [Name in keyof typeof en.landing]: LandingArt<(typeof en.landing)[Name]['points']>;
} = {
  offline: {
    marks: [OfflineGlyph, AppsGlyph, LockClosedGlyph, GraphicsGlyph, 'server'],
    guide: '/blog/run-ai-locally',
  },
  private: { marks: [LockClosedGlyph, PersonGlyph, 'secure', PairedGlyph] },
  airGapped: { marks: [OfflineGlyph, 'server', LockClosedGlyph, DeviceGlyph, ShieldGlyph] },
  server: {
    marks: [LockClosedGlyph, DeviceGlyph, ShieldGlyph, 'server', TerminalGlyph, LaptopGlyph],
  },
  agent: {
    marks: [OfflineGlyph, ChartGlyph, FolderGlyph, 'side-by-side', CodeGlyph, 'secure'],
    slide: 'ash',
    app: { name: 'Ash', path: '/marketplace/apps/ash' },
  },
  codingTools: {
    marks: [LockClosedGlyph, 'server', 'model-api', CheckGlyph, BrainGlyph, CodeGlyph],
    slide: 'ash',
    guide: '/docs/app/extend/coding-tools',
  },
  dictation: {
    marks: [KeyboardGlyph, OfflineGlyph, EditGlyph, DocGlyph, 'server', TerminalGlyph],
    slide: 'dictation',
    app: { name: 'Dictation', path: '/marketplace/apps/dictation' },
  },
  meetingNotes: {
    marks: ['meeting-notes', PencilGlyph, ChatGlyph, HelpGlyph, PlayGlyph, OfflineGlyph],
    slide: 'meeting-notes',
    app: { name: 'Meeting notes', path: '/marketplace/apps/meeting-notes' },
  },
  imageGenerator: {
    marks: ['image-studio', EditGlyph, BrainGlyph, OfflineGlyph, GraphicsGlyph, 'server'],
    slide: 'image-studio',
    app: { name: 'Image studio', path: '/marketplace/apps/image-studio' },
  },
  imageEditor: {
    marks: [
      'image-editor',
      EditGlyph,
      TrashGlyph,
      ImageGlyph,
      ExpandGlyph,
      BrainGlyph,
      OfflineGlyph,
    ],
    slide: 'image-studio',
    app: { name: 'Image studio', path: '/marketplace/apps/image-studio' },
  },
  musicGenerator: {
    marks: ['music-studio', EditGlyph, TuneGlyph, SplitGlyph, PlayGlyph, ThisDeviceGlyph],
    slide: 'music-studio',
    app: { name: 'Music studio', path: '/marketplace/apps/music-studio' },
  },
  files: {
    marks: [ChatGlyph, 'ash', DocGlyph, FolderGlyph, SearchGlyph],
    slide: 'ash',
    app: { name: 'Ash', path: '/marketplace/apps/ash' },
  },
};

/** What stands for each point of a comparison page, with the slide and the
 *  app of the page; the comparison comes first. */
const COMPARE_ART: {
  [Name in keyof typeof COMPARE]: LandingArt<(typeof COMPARE)[Name]['words']['points']>;
} = {
  compareOllama: {
    marks: ['ash', LaptopGlyph, 'image-studio', PlayGlyph, LockClosedGlyph, GlobeGlyph],
    slide: 'ash',
    app: { name: 'Ash', path: '/marketplace/apps/ash' },
    guide: '/blog/ollama-vs-lm-studio',
    compareFirst: true,
  },
  compareLmStudio: {
    marks: [FolderGlyph, ImageGlyph, 'music-studio', PairedGlyph, 'secure'],
    slide: 'image-studio',
    app: { name: 'Ash', path: '/marketplace/apps/ash' },
    guide: '/blog/ollama-vs-lm-studio',
    compareFirst: true,
  },
  compareCowork: {
    marks: ['ash', LockClosedGlyph, BrainGlyph, DownloadGlyph, ClockGlyph, ShieldGlyph],
    slide: 'ash',
    app: { name: 'Ash', path: '/marketplace/apps/ash' },
    compareFirst: true,
  },
  compareOpenclaw: {
    marks: [ChatGlyph, ShieldGlyph, 'secure', CheckGlyph, LevelAutoGlyph, 'server'],
    slide: 'ash',
    app: { name: 'Ash', path: '/marketplace/apps/ash' },
    compareFirst: true,
  },
  compareWisprFlow: {
    marks: [CheckGlyph, OfflineGlyph, TerminalGlyph, EditGlyph, 'server', LaptopGlyph],
    slide: 'dictation',
    app: { name: 'Dictation', path: '/marketplace/apps/dictation' },
    compareFirst: true,
  },
};

/** The blog's posts that a page sends its reader on to, by their slugs.
 *  The posts are in English, so only the English page lists them. */
const GUIDES: Partial<Record<Page, readonly string[]>> = {
  offline: [
    'run-ai-locally',
    'run-gpt-oss-locally',
    'local-ai-without-gpu',
    'local-ai-image-generator',
    'transcribe-audio-to-text',
  ],
  private: ['run-ai-locally', 'run-gpt-oss-locally'],
  airGapped: ['run-ai-locally', 'run-gpt-oss-locally'],
  server: ['run-ai-locally'],
  agent: [
    'openclaw-local-model',
    'local-llm-for-coding',
    'claude-code-local-model',
    'opencode-local-model',
  ],
  codingTools: [
    'claude-code-local-model',
    'local-llm-for-coding',
    'opencode-local-model',
    'ollama-vs-lm-studio',
    'open-webui-windows',
  ],
  dictation: ['transcribe-audio-to-text'],
  compareWisprFlow: ['transcribe-audio-to-text'],
  compareOpenclaw: ['openclaw-local-model', 'local-llm-for-coding', 'best-local-llm'],
  compareOllama: [
    'open-webui-windows',
    'openclaw-local-model',
    'claude-code-local-model',
    'opencode-local-model',
    'ollama-vs-lm-studio',
    'llama-cpp-windows',
  ],
  compareLmStudio: [
    'ollama-vs-lm-studio',
    'claude-code-local-model',
    'opencode-local-model',
    'llama-cpp-windows',
    'open-webui-windows',
  ],
  meetingNotes: ['transcribe-audio-to-text'],
  imageGenerator: ['local-ai-image-generator'],
  imageEditor: ['local-ai-image-generator'],
  musicGenerator: ['local-ai-music-generator', 'remove-vocals-from-a-song'],
  run: [
    'best-local-llm',
    'local-ai-nvidia-gpu',
    'local-ai-amd-gpu',
    'local-ai-intel-gpu',
    'local-ai-without-gpu',
    'local-llm-for-coding',
  ],
};

/** What a module of its own draws of a page, which stays the server's HTML
 *  until the module arrives. The component reads no context and skips the
 *  updates of the page around it: an update that reaches it before the
 *  module makes React drop that HTML and draw it again, out of the reveal's
 *  reach. */
const PageModule = memo(function PageModule({
  page,
  path,
  onStuck,
}: {
  page: Page;
  path: string;
  onStuck: (stuck: boolean) => void;
}) {
  return (
    <Suspense>
      {page === 'changelog' && <Changelog />}
      {page === 'blog' && <Blog path={path} />}
      {page === 'account' && <Account />}
      {page === 'link' && <DeviceLink path={path} />}
      {page === 'publishing' && <Publishing />}
      {page === 'marketplace' && <Marketplace path={path} onStuck={onStuck} />}
      {page === 'marketplace-entry' && <MarketplaceEntry path={path} />}
      {page === 'run' && <Run />}
    </Suspense>
  );
});

/** The guides of a page, from the blog's module. */
const PageGuides = memo(function PageGuides({ slugs }: { slugs: readonly string[] }) {
  return (
    <Suspense>
      <Guides slugs={slugs} />
    </Suspense>
  );
});

/** The newest guides, from the blog's module. */
const HomeGuides = memo(function HomeGuides() {
  return (
    <Suspense>
      <NewestGuides />
    </Suspense>
  );
});

/** What stands for each point of the Enterprise page. */
const ENTERPRISE_MARKS: Glyphs<typeof en.enterprise.points> = [
  ServerGlyph,
  OfflineGlyph,
  LockClosedGlyph,
  ShieldGlyph,
  DownloadGlyph,
  DeviceGlyph,
];

/** A landing page of one subject: the points with a picture as rows, the
 *  steps, the other points as cards, the comparison, the guides, and the
 *  questions. */
function Landing({
  guides,
  words,
  art,
  scheme,
  os,
}: {
  guides: readonly string[] | undefined;
  words: LandingWords;
  art: LandingArt<readonly Point[]>;
  scheme: Scheme;
  os: Os | null;
}) {
  const points = words.points.map((point, index) => ({ ...point, mark: art.marks[index]! }));
  return (
    <>
      <Hero scheme={scheme} os={os} h1={words.h1} lead={words.lead} first={art.slide} />
      {art.compareFirst && words.compare && <Compare compare={words.compare} />}
      <section className="site-wrap site-rows">
        {points.map(
          ({ title, body, mark }) =>
            typeof mark === 'string' && (
              <Row key={title} scheme={scheme} art={mark} title={title} body={body} heading="h2" />
            ),
        )}
      </section>
      {words.steps && <Steps steps={words.steps} app={art.app} guide={art.guide} />}
      <Points
        points={points.flatMap((point) =>
          typeof point.mark === 'string' ? [] : [{ ...point, mark: point.mark }],
        )}
      />
      {!art.compareFirst && words.compare && <Compare compare={words.compare} />}
      {guides && <PageGuides slugs={guides} />}
      <Faq note={words.faqNote} questions={words.faq} />
      <Close os={os} />
    </>
  );
}

/** The pages that show the visitor's own email address, name,
 *  repositories or devices. Analytics count their page views and read
 *  nothing of their content. */
const PERSONAL: Page[] = ['account', 'publishing', 'enterprise', 'link'];

/** The pages that stand alone, with the lockup in the corner and no nav. */
const ALONE: Page[] = ['account', 'link', 'privacy', 'terms'];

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
  const { locale, m, to } = useLocale();
  const guides = locale === 'en' ? GUIDES[page] : undefined;
  const [os] = useState<Os | null>(visitorOs);
  // The Marketplace's bar, stuck under the floating nav, joins it.
  const [joined, setJoined] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const ink = useInk(nav, scheme);
  useEffect(() => void reveal(), []);
  useEffect(() => {
    if (page !== 'docs' && page !== 'blog') document.title = headOf(page, m).title;
  }, [page, m]);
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
        <a href={to('/')} className="site-signin-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
      ) : (
        <Nav page={page} joined={joined} ink={ink} bar={nav} />
      )}
      <main className={PERSONAL.includes(page) ? 'ph-no-capture' : undefined}>
        {page === 'home' && (
          <>
            <Hero scheme={scheme} os={os} h1={m.home.h1} lead={m.home.lead} />
            <Statement />
            <Rows scheme={scheme} />
            {locale === 'en' && <HomeGuides />}
            <Faq note={m.home.faqNote} questions={m.home.faq} />
            <Close os={os} />
          </>
        )}
        {isLanding(page) && (
          <Landing
            guides={guides}
            words={m.landing[page]}
            art={LANDING_ART[page]}
            scheme={scheme}
            os={os}
          />
        )}
        {isCompare(page) && (
          <Landing
            guides={guides}
            words={COMPARE[page].words}
            art={COMPARE_ART[page]}
            scheme={scheme}
            os={os}
          />
        )}
        {page === 'pricing' && <Pricing />}
        {page === 'download' && <Download />}
        <PageModule page={page} path={path} onStuck={setJoined} />
        {page === 'blog' && <Close os={os} />}
        {page === 'run' && (
          <>
            {guides && <PageGuides slugs={guides} />}
            <Faq note={m.run.faqNote} questions={m.run.faq} />
            <Close os={os} />
          </>
        )}
        {page === 'enterprise' && <Enterprise />}
        {page === 'privacy' && <Legal text={PRIVACY} />}
        {page === 'terms' && <Legal text={TERMS} />}
        {page === 'about' && <About />}
        {page === 'contact' && <Contact />}
        {page === 'not-found' && <NotFound />}
      </main>
      {page !== 'account' && page !== 'link' && (
        <Footer page={page} scheme={scheme} onScheme={onScheme} />
      )}
    </>
  );
}

export function Site({
  page,
  path,
  locale,
  m,
}: {
  page: Page;
  path: string;
  locale: Locale;
  m: Messages;
}) {
  const [scheme, choose] = useScheme();
  return (
    <LocaleContext.Provider value={{ locale, m, to: (address) => localPath(locale, address) }}>
      <ThemeRoot theme={scheme} className="site" style={{ minHeight: '100dvh' }}>
        <App page={page} path={path} scheme={scheme} onScheme={choose} />
      </ThemeRoot>
    </LocaleContext.Provider>
  );
}
