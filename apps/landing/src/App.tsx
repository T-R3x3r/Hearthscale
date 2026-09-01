/**
 * hearthscale.com — the marketing landing page.
 *
 * It renders on the product's own design system: `<ThemeRoot theme="dark">`
 * supplies every token, the components come from `@hearthscale/ui`, and the
 * assistant character is the `<hearth-face>` rig that package registers. In
 * copy, "Hearth" names only the avatar and the agent it fronts; the product is
 * always "Hearthscale" or "the Hearthscale client" (`docs/PLATFORM.md` §12).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode, Ref } from 'react';
import {
  Button,
  ChatBubble,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  GearIcon,
  GuardIcon,
  HearthAvatar,
  IconButton,
  LaptopIcon,
  Lockup,
  Mark,
  MenuIcon,
  Modal,
  MonoLabel,
  NewChatIcon,
  OverflowIcon,
  PairIcon,
  PlusIcon,
  RegenerateIcon,
  SearchIcon,
  SendIcon,
  SidebarIcon,
  StatusDot,
  ThemeRoot,
  ToolsIcon,
} from '@hearthscale/ui';
import { SiteFooter } from './components/SiteFooter.tsx';
import { SiteHeader } from './components/SiteHeader.tsx';
import { appHomeHref } from './surface.ts';
import { request } from './app/api.ts';
import { landingOs, useDownloadHref } from './download.ts';

/* ------------------------------------------------------------- the avatar */

interface FaceEl extends HTMLElement {
  morphTo?: (target: unknown, secs?: number) => void;
  lookAt?: (x: number, y: number) => void;
}

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** A rig preset, with its scripted behaviour and blink stripped under reduced motion. */
function facePreset(name: string): unknown {
  const spec = window.HearthFacePresets?.[name];
  return reducedMotion() && spec ? { ...spec, anim: null, blink: { on: 0 } } : name;
}

/* The eyes are holes in the gradient plate; `--hs-eye` paints them so they
 * read as eyes on the page rather than showing it through. */
const FACE_STYLE = { '--hs-eye': '#0d1219' } as CSSProperties;

/**
 * The face inside the headline: `looking` with cursor-tracked eyes, and a
 * click sequence (surprised → smiling → looking). Sized off the headline's
 * own font so it keeps its proportion as the clamp scales down.
 */
function HeroFace() {
  const ref = useRef<FaceEl>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setAttribute('morph', '0.9');
    let last = 0;
    const size = () => {
      const h1 = el.closest('h1');
      const px = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 92;
      const next = Math.round((px * 98) / 92);
      // The headline font is a clamp(), so most resize events land on the
      // same rounded value; skipping those spares the rig a full spec re-sync.
      if (next === last) return;
      last = next;
      el.setAttribute('size', String(next));
    };
    size();
    window.addEventListener('resize', size);
    return () => {
      window.removeEventListener('resize', size);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el?.morphTo) return;
    const reduce = reducedMotion();
    el.morphTo(facePreset('looking'), reduce ? 0 : 0.01);
    if (reduce) return;

    let busy = false;
    let t1 = 0;
    let t2 = 0;
    const onClick = () => {
      if (busy) return;
      busy = true;
      el.morphTo?.('surprised', 0.12);
      t1 = window.setTimeout(() => el.morphTo?.('smiling', 0.45), 1500);
      t2 = window.setTimeout(() => {
        el.morphTo?.('looking', 0.6);
        busy = false;
      }, 4600);
    };
    el.addEventListener('click', onClick);

    // The rect is cached rather than read per pointer sample: the rig rewrites
    // this element's attributes every animation frame, so a rect read inside
    // pointermove would force a layout flush at mouse-move frequency.
    let rect = el.getBoundingClientRect();
    const refresh = () => {
      rect = el.getBoundingClientRect();
    };
    window.addEventListener('resize', refresh);
    window.addEventListener('scroll', refresh, { passive: true });

    const onMove = (e: PointerEvent) => {
      if (busy) return;
      if (!rect.width) refresh();
      if (!rect.width) return;
      const nx = (e.clientX - (rect.left + rect.width / 2)) / (window.innerWidth * 0.34);
      const ny = (e.clientY - (rect.top + rect.height / 2)) / (window.innerHeight * 0.32);
      el.lookAt?.(Math.max(-1.15, Math.min(1.15, nx)), Math.max(-1.25, Math.min(1.25, ny)));
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      el.removeEventListener('click', onClick);
      window.removeEventListener('resize', refresh);
      window.removeEventListener('scroll', refresh);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <hearth-face
      ref={ref as Ref<HTMLElement>}
      aria-hidden="true"
      style={{ cursor: 'pointer', ...FACE_STYLE }}
    />
  );
}

/**
 * Mounts its child only while scrolled near the viewport. The rig runs an
 * animation frame loop for as long as its element is connected, so a face far
 * below the fold would otherwise animate for visitors who never see it;
 * unmounting stops the loop. The wrapper keeps the child's exact box so
 * nothing shifts when it mounts.
 */
function WhenVisible({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShown(entry?.isIntersecting ?? false);
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <span
      ref={ref}
      style={{
        display: 'inline-flex',
        width,
        height,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {shown ? children : null}
    </span>
  );
}

/* ------------------------------------------------------------ the actions */

function AppleGlyph() {
  return (
    <svg
      width={17}
      height={17}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M13.6 10.6c0-2 1.6-2.9 1.7-3-.9-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.2 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2 2.5 2 1 0 1.4-.6 2.6-.6s1.5.6 2.6.6c1.1 0 1.8-1 2.4-2 .8-1.1 1.1-2.2 1.1-2.3 0 0-2.2-.8-2.2-3.1zM11.8 4.7c.5-.7.9-1.6.8-2.6-.8 0-1.8.5-2.4 1.2-.5.6-1 1.6-.8 2.5.9.1 1.8-.4 2.4-1.1z" />
    </svg>
  );
}

function WindowsGlyph() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M2.8 3.2h6.4v6.4H2.8V3.2zM10.8 3.2h6.4v6.4h-6.4V3.2zM2.8 11.2h6.4v6.4H2.8v-6.4zM10.8 11.2h6.4v6.4h-6.4v-6.4z" />
    </svg>
  );
}

/** Gold pill: the installer when signed in, the sign-in page when not. */
function DownloadCta() {
  const href = useDownloadHref();
  const os = landingOs();
  return (
    <a
      className="no-tint dl-cta"
      href={href}
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: '12px 18px',
        borderRadius: 'var(--r-sm)',
        background: 'var(--grad)',
        color: 'var(--goldink)',
        fontSize: 14.5,
        fontWeight: 500,
        whiteSpace: 'nowrap',
      }}
    >
      {os === 'mac' ? <AppleGlyph /> : <WindowsGlyph />}
      {os === 'mac' ? 'Download for macOS' : 'Download for Windows'}
    </a>
  );
}

/**
 * The Hearth Agent waitlist: a pill that opens a small dialog, takes an email,
 * posts it to `/api/waitlist`, and confirms. Signing up twice reads exactly
 * like signing up once.
 */
function WaitlistCta() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [phase, setPhase] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setPhase('idle');
    setEmail('');
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (phase === 'sending') return;
    setPhase('sending');
    setError(null);
    const result = await request<{ ok: true }>('/api/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!result.ok) {
      setError(result.error);
      setPhase('idle');
      return;
    }
    setPhase('done');
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '12px 18px',
          borderRadius: 'var(--r-sm)',
          background: 'var(--bubble)',
          border: '1px solid var(--line)',
          color: 'var(--fg)',
          font: 'inherit',
          fontSize: 14.5,
          fontWeight: 500,
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        Get on the waitlist
      </button>
      {open && (
        <Modal title="Hearth Agent waitlist" onClose={close}>
          <div style={{ padding: 20 }}>
            {phase === 'done' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>You're on the waitlist!</p>
                <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: 'var(--fg2)' }}>
                  We'll email you when Hearth Agent launches.
                </p>
                <div style={{ marginTop: 12 }}>
                  <Button variant="outline" fullWidth onClick={close}>
                    Done
                  </Button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(event) => {
                  void submit(event);
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: 'var(--fg2)' }}>
                  Enter your email to get notified when Hearth Agent launches!
                </p>
                <div>
                  <input
                    className="waitlist-input"
                    type="email"
                    required
                    autoFocus
                    aria-label="Email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                    }}
                  />
                  {error !== null && (
                    <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--danger)' }}>
                      {error}
                    </p>
                  )}
                </div>
                <Button variant="gold" fullWidth type="submit" disabled={phase === 'sending'}>
                  {phase === 'sending' ? 'Joining…' : 'Join the waitlist'}
                </Button>
              </form>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

/* -------------------------------------------------------- the app mockup */

function MockChatRow({ title, active = false }: { title: string; active?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        borderRadius: 'var(--r)',
        padding: '7px 6px 7px 8px',
        ...(active ? { background: 'var(--hover)' } : {}),
      }}
    >
      <span
        style={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 13.5,
          lineHeight: 1.3,
        }}
      >
        {title}
      </span>
      {active && (
        <span
          style={{
            display: 'grid',
            width: 22,
            height: 22,
            placeItems: 'center',
            color: 'var(--fg3)',
            opacity: 0.55,
          }}
        >
          <OverflowIcon size={14} />
        </span>
      )}
    </div>
  );
}

const mockSectionLabel: CSSProperties = {
  margin: '0 0 4px',
  padding: '0 8px',
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '.04em',
  color: 'var(--fg3)',
};

/** A still of app.hearthscale.com, rebuilt from the shipped app's own layout. */
function AppMockup() {
  return (
    <div
      style={{
        border: '1px solid var(--line)',
        borderRadius: 'var(--r-lg)',
        overflow: 'hidden',
        background: 'var(--bg)',
        boxShadow: 'var(--shadow)',
        textAlign: 'left',
      }}
    >
      <div className="mock-grid">
        <aside
          className="mock-side"
          style={{
            flexDirection: 'column',
            background: 'var(--side)',
            borderRight: '1px solid var(--line)',
            padding: '12px 0 10px',
            minHeight: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', height: 38, flex: 'none' }}>
            <Lockup />
            <span
              style={{
                marginLeft: 'auto',
                marginRight: 8,
                display: 'grid',
                placeItems: 'center',
                width: 32,
                height: 32,
                color: 'var(--fg2)',
              }}
            >
              <SidebarIcon size={17} />
            </span>
          </div>

          <div
            style={{
              margin: '8px 8px 0',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              height: 38,
              padding: '0 8px',
              borderRadius: 'var(--r)',
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            <span style={{ display: 'grid', width: 24, placeItems: 'center' }}>
              <NewChatIcon size={18} stroke="var(--fg3)" />
            </span>
            <span>New chat</span>
          </div>
          <div
            style={{
              margin: '2px 8px 0',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              height: 38,
              padding: '0 8px',
              borderRadius: 'var(--r)',
            }}
          >
            <span style={{ display: 'grid', width: 24, placeItems: 'center' }}>
              <SearchIcon size={18} stroke="var(--fg3)" />
            </span>
            <span style={{ fontSize: 13.5, color: 'var(--fg3)' }}>Search conversations</span>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: '14px 8px 4px' }}>
            <p style={mockSectionLabel}>Today</p>
            <MockChatRow title="Dinner from what's in the fridge" active />
            <MockChatRow title="Sort out my Downloads folder" />
            <MockChatRow title="Summarise the lease agreement" />
            <p style={{ ...mockSectionLabel, margin: '14px 0 4px' }}>Yesterday</p>
            <MockChatRow title="Rewrite the onboarding email" />
            <MockChatRow title="Find every mention of “Q3 forecast”" />
          </div>

          <div style={{ flex: 'none', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <div
              style={{
                margin: '0 8px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                height: 38,
                padding: '0 8px',
                borderRadius: 'var(--r)',
              }}
            >
              <span style={{ display: 'grid', width: 24, placeItems: 'center' }}>
                <StatusDot size={10} on ring />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p
                  style={{
                    margin: 0,
                    fontSize: 13,
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  Mac mini (living room)
                </p>
                <p
                  style={{
                    margin: '1px 0 0',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    letterSpacing: '.06em',
                    textTransform: 'uppercase',
                    color: 'var(--fg3)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Online · 2 models
                </p>
              </div>
            </div>
            <div
              style={{
                margin: '4px 8px 0',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                height: 38,
                padding: '0 8px',
                borderRadius: 'var(--r)',
              }}
            >
              <span
                style={{
                  display: 'grid',
                  width: 24,
                  height: 24,
                  flex: 'none',
                  placeItems: 'center',
                  borderRadius: 5,
                  border: '1px solid var(--line2)',
                  background: 'var(--bubble)',
                  fontSize: 10.5,
                  fontWeight: 600,
                }}
              >
                SB
              </span>
              <span
                style={{
                  minWidth: 0,
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: 13,
                  color: 'var(--fg2)',
                }}
              >
                simon@hearthscale.com
              </span>
              <ChevronUpIcon size={16} stroke="var(--fg3)" />
            </div>
          </div>
        </aside>

        <div
          style={{ display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--bg)' }}
        >
          <div className="mock-head">
            <span className="mock-menu" aria-hidden="true">
              <MenuIcon size={18} />
            </span>
            <p
              className="mock-title"
              style={{
                margin: 0,
                maxWidth: 280,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontSize: 14.5,
                fontWeight: 600,
              }}
            >
              Dinner from what's in the fridge
            </p>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                border: '1px solid var(--line)',
                background: 'var(--panel)',
                color: 'var(--fg2)',
                borderRadius: 'var(--r-sm)',
                padding: '6px 10px',
                fontSize: 12.5,
                whiteSpace: 'nowrap',
              }}
            >
              <StatusDot size={6} on />
              <span className="mock-chip-label">Mac mini (living room) · Qwen3 14B</span>
              <ChevronDownIcon size={13} />
            </span>
            <span
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: '.12em',
                textTransform: 'uppercase',
                color: 'var(--fg3)',
                whiteSpace: 'nowrap',
              }}
            >
              <StatusDot size={6} on />
              <span className="mock-relay-text">Relay connected</span>
            </span>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <div className="mock-body">
              <ChatBubble>
                Help me plan dinner from what I have — chicken thighs, a lemon, rice and half a bag
                of spinach.
              </ChatBubble>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
                  <Mark width={22} height={17} />
                  <span
                    style={{
                      position: 'relative',
                      top: -1.5,
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10.5,
                      letterSpacing: '.04em',
                      color: 'var(--fg3)',
                    }}
                  >
                    QWEN3 14B · LOCAL
                  </span>
                </div>
                <div style={{ fontSize: 15, lineHeight: 1.7, color: 'var(--fg)' }}>
                  <p style={{ margin: '0 0 12px' }}>
                    Lemon chicken with spinach rice — one pan, about 35 minutes.
                  </p>
                  <p style={{ margin: '0 0 12px', color: 'var(--fg2)' }}>
                    Season the thighs and sear them skin-side down until the fat renders. Cook the
                    rice in the same pan with the lemon zest, then fold the spinach through at the
                    end so it keeps its colour.
                  </p>
                  <p style={{ margin: 0, color: 'var(--fg2)' }}>
                    Want me to write it up as a recipe card and save it to your Documents folder?
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 2, marginTop: 12 }}>
                  <IconButton aria-label="Copy">
                    <CopyIcon size={16} />
                  </IconButton>
                  <IconButton aria-label="Regenerate">
                    <RegenerateIcon size={16} />
                  </IconButton>
                </div>
              </div>
            </div>
          </div>

          <div className="mock-composer-wrap">
            <div style={{ maxWidth: 720, margin: '0 auto' }}>
              <div
                style={{
                  borderRadius: 18,
                  background: 'var(--panel)',
                  border: '1px solid var(--line2)',
                  boxShadow: 'var(--shadow)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '15px 18px 0',
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      minHeight: 44,
                      fontSize: 15.5,
                      lineHeight: 1.5,
                      color: 'var(--fg3)',
                    }}
                  >
                    Message your local model
                  </p>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px 10px',
                  }}
                >
                  <span
                    style={{
                      display: 'grid',
                      width: 32,
                      height: 32,
                      placeItems: 'center',
                      borderRadius: 'var(--r)',
                      color: 'var(--fg2)',
                    }}
                  >
                    <PlusIcon size={20} />
                  </span>
                  <span
                    style={{
                      display: 'flex',
                      height: 32,
                      alignItems: 'center',
                      gap: 7,
                      padding: '0 9px',
                      color: 'var(--fg2)',
                    }}
                  >
                    <ToolsIcon size={20} />
                    <span
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 11, whiteSpace: 'nowrap' }}
                    >
                      12 tools
                    </span>
                  </span>
                  <span
                    style={{
                      display: 'flex',
                      height: 32,
                      alignItems: 'center',
                      gap: 7,
                      padding: '0 9px',
                      borderRadius: 'var(--r)',
                      color: 'var(--fg)',
                    }}
                  >
                    <GuardIcon size={20} />
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Auto</span>
                    <ChevronDownIcon size={16} />
                  </span>
                  <span style={{ flex: 1 }} />
                  <span
                    style={{
                      display: 'grid',
                      width: 32,
                      height: 32,
                      placeItems: 'center',
                      borderRadius: 'var(--r)',
                      color: 'var(--fg3)',
                      opacity: 0.5,
                    }}
                  >
                    <SendIcon size={20} />
                  </span>
                </div>
              </div>
              <p
                style={{
                  margin: '8px 0 0',
                  textAlign: 'center',
                  fontSize: 11,
                  lineHeight: 1.5,
                  color: 'var(--fg3)',
                }}
              >
                Hearthscale can make mistakes. Check important work and info.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ page data */

const FEATURES = [
  ['Guided setup', 'Hearthscale handles the inference engine, model setup, and secure connection.'],
  [
    'Encrypted traffic',
    'TLS protects traffic between your browser, the relay, and the Hearthscale client.',
  ],
  [
    'Open it anywhere',
    'Phone, tablet, or laptop — sign in and open your AI directly from the browser.',
  ],
] as const;

const STEPS = [
  {
    n: '1',
    title: 'Log in to Hearthscale',
    copy: 'Use your Google account. This is the same account you will use to set up the Hearthscale client and open your AI elsewhere.',
    numStyle: { transform: 'translateY(7px)' } as CSSProperties,
  },
  {
    n: '2',
    title: 'Install the Hearthscale client',
    copy: 'The client sets up the inference engine and chooses a model for you. No terminal, Docker, or config files.',
    numStyle: {} as CSSProperties,
  },
  {
    n: '3',
    title: 'Use your AI from any device',
    copy: 'Open app.hearthscale.com in a browser. Your request travels over encrypted connections to the Hearthscale client for local inference.',
    numStyle: {} as CSSProperties,
  },
] as const;

interface WhyCard {
  title: string;
  copy: string;
  icon: ReactNode;
  iconStyle: CSSProperties;
}

const WHY_CARDS: WhyCard[] = [
  {
    title: 'A guided path from zero to local AI',
    copy: 'You do not need to know which runtime to install, which flags to set, or which commands to run.',
    icon: <GearIcon size={300} strokeWidth={0.9} />,
    iconStyle: { right: -56, bottom: -70, transform: 'rotate(-14deg)' },
  },
  {
    title: 'A sensible model, chosen for you',
    copy: 'Hearthscale handles model selection so you can start with a sensible default instead of comparing formats and sizes.',
    icon: <SearchIcon size={280} strokeWidth={0.9} />,
    iconStyle: { right: -70, top: -64, transform: 'rotate(10deg)' },
  },
  {
    title: 'Nothing to change on your router',
    copy: 'The client makes an outbound connection. There are no ports to open and no static IP to configure.',
    icon: <PairIcon size={300} strokeWidth={0.9} />,
    iconStyle: { left: -64, bottom: -76, transform: 'rotate(-8deg)' },
  },
  {
    title: 'Your AI, available in your browser',
    copy: 'Sign in from another computer, your tablet, or your phone and use your AI directly from the browser.',
    icon: <LaptopIcon size={290} strokeWidth={0.9} />,
    iconStyle: { right: -60, bottom: -64, transform: 'rotate(6deg)' },
  },
];

const CONNECTION_SPEC = [
  ['Inference', 'Runs locally'],
  ['Web traffic', 'Encrypted in transit'],
  ['Connection', 'Outbound from the client'],
  ['Router changes', 'None'],
] as const;

const FAQ_ITEMS = [
  [
    'Do I need local AI already installed?',
    'No. The Hearthscale client includes and manages its own inference engine, so you do not need to set up runtimes, model formats, Docker, or terminal commands first.',
  ],
  ['Which platforms are supported?', 'macOS and Windows, with Linux coming soon.'],
  [
    'Do I need to be technical?',
    'No. If you can install an app and sign in, you can use Hearthscale. It handles model setup and the connection for you.',
  ],
  ['How much does Hearthscale cost?', 'Personal use is free. Pro and Enterprise are coming soon.'],
] as const;

/* ------------------------------------------------------------- sections */

const specRow: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 20,
  padding: '18px 0',
  borderTop: '1px solid var(--line)',
};

const specType: CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
  letterSpacing: '.13em',
  textTransform: 'uppercase',
};

function Faq() {
  const [open, setOpen] = useState(-1);
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', borderBottom: '1px solid var(--line)' }}
    >
      {FAQ_ITEMS.map(([q, a], i) => (
        <div key={q} style={{ borderTop: '1px solid var(--line)' }}>
          <button
            type="button"
            aria-expanded={open === i}
            onClick={() => {
              setOpen((v) => (v === i ? -1 : i));
            }}
            style={{
              display: 'flex',
              width: '100%',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              padding: '22px 0',
              background: 'transparent',
              border: 0,
              cursor: 'pointer',
              textAlign: 'left',
              font: 'inherit',
              color: 'var(--fg)',
            }}
          >
            <span style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-.015em' }}>{q}</span>
            <span
              style={{
                display: 'grid',
                placeItems: 'center',
                flex: 'none',
                color: 'var(--fg3)',
                transform: open === i ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform .28s cubic-bezier(.22,1,.36,1)',
              }}
            >
              <ChevronDownIcon size={18} />
            </span>
          </button>
          <div
            style={{
              display: 'grid',
              gridTemplateRows: open === i ? '1fr' : '0fr',
              opacity: open === i ? 1 : 0,
              transition: 'grid-template-rows .28s cubic-bezier(.22,1,.36,1), opacity .22s ease',
            }}
          >
            <div style={{ minHeight: 0, overflow: 'hidden' }}>
              <p
                style={{
                  margin: 0,
                  padding: '0 0 22px',
                  fontSize: 15,
                  lineHeight: 1.7,
                  color: 'var(--fg2)',
                  maxWidth: '62ch',
                }}
              >
                {a}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface Plan {
  name: string;
  price: string;
  note: string;
  featuresHead: string;
  features: readonly string[];
  current: boolean;
}

const PLANS: Plan[] = [
  {
    name: 'Personal',
    price: 'Free',
    note: 'For one account',
    featuresHead: 'Includes:',
    features: ['1 account', 'Up to 3 devices', 'Web chat in any browser'],
    current: true,
  },
  {
    name: 'Pro',
    price: 'Soon',
    note: 'Pricing to be announced',
    featuresHead: 'Includes:',
    features: [
      '1 account',
      'Unlimited devices',
      'Web chat',
      'OpenAI-compatible endpoint for agentic models',
    ],
    current: false,
  },
  {
    name: 'Enterprise',
    price: 'Soon',
    note: 'Pricing per seat',
    featuresHead: 'Everything in Pro, plus:',
    features: ['Pricing per seat', 'Roles and access control', 'Shared billing'],
    current: false,
  },
];

function PlanCard({ plan }: { plan: Plan }) {
  const appHref = appHomeHref();
  return (
    <div
      style={{
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        border: `1px solid ${plan.current ? 'var(--gold)' : 'var(--line)'}`,
        borderRadius: 'var(--r-lg)',
        background: 'var(--panel)',
        padding: 28,
      }}
    >
      <div>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--fg2)' }}>{plan.name}</p>
        <p
          style={{
            margin: '10px 0 0',
            fontSize: 40,
            fontWeight: 600,
            letterSpacing: '-.03em',
            lineHeight: 1,
          }}
        >
          {plan.price}
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 13.5, color: 'var(--fg3)' }}>{plan.note}</p>
      </div>
      {plan.current ? (
        <Button
          variant="gold"
          fullWidth
          onClick={() => {
            window.location.assign(appHref);
          }}
        >
          Get started
        </Button>
      ) : (
        <Button variant="outline" fullWidth aria-disabled="true">
          Coming soon
        </Button>
      )}
      <div style={{ flex: 1 }}>
        <p style={{ margin: '0 0 12px', fontSize: 13.5, fontWeight: 600 }}>{plan.featuresHead}</p>
        <ul
          style={{
            margin: 0,
            padding: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {plan.features.map((feature) => (
            <li
              key={feature}
              style={{ display: 'flex', gap: 10, fontSize: 14.5, color: 'var(--fg2)' }}
            >
              <CheckIcon size={15} stroke={plan.current ? 'var(--gold)' : 'var(--fg3)'} />
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- page */

export function App() {
  return (
    <ThemeRoot theme="dark" className="site">
      <div
        style={{
          background: 'var(--bg)',
          color: 'var(--fg)',
          fontFamily: 'var(--font-app)',
          minHeight: '100dvh',
          overflowX: 'hidden',
          paddingTop: 68,
        }}
      >
        <SiteHeader />

        <main id="top">
          <section
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              padding: 'clamp(72px,10vw,132px) 32px clamp(64px,8vw,104px)',
            }}
          >
            <h1
              className="hero-h1"
              style={{
                margin: 0,
                lineHeight: 1.06,
                letterSpacing: '-.042em',
                fontWeight: 600,
                maxWidth: '19ch',
                textWrap: 'balance',
              }}
            >
              {/* Two unbreakable chunks: the avatar stays glued to "Local AI."
                  and the rest of the sentence lands whole on the next line. */}
              <span style={{ whiteSpace: 'nowrap' }}>
                Local AI.{' '}
                <span
                  style={{
                    display: 'inline-block',
                    lineHeight: 0,
                    verticalAlign: 'middle',
                    transform: 'translateY(-.34em)',
                    margin: '0 -.08em',
                  }}
                >
                  <HeroFace />
                </span>
              </span>{' '}
              <span style={{ whiteSpace: 'nowrap' }}>Without the setup.</span>
            </h1>
            <p
              style={{
                margin: '28px 0 0',
                fontSize: 'clamp(16px,1.5vw,19px)',
                lineHeight: 1.55,
                color: 'var(--fg2)',
                maxWidth: '52ch',
              }}
            >
              Sign in, install the Hearthscale client, and use your own AI from any browser.
              Personal use is free.
            </p>
            <p
              style={{
                margin: '14px 0 0',
                fontSize: 15,
                lineHeight: 1.6,
                color: 'var(--fg3)',
                maxWidth: '56ch',
              }}
            >
              Get on the waitlist for Hearth Agent — fully local, fully private. GPT Work / Claude
              Cowork / Grokbot, coming soon.
            </p>
            <div
              style={{
                margin: '32px 0 0',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <DownloadCta />
              <WaitlistCta />
            </div>

            <div style={{ width: '100%', maxWidth: 1240, margin: 'clamp(56px,7vw,92px) auto 0' }}>
              <AppMockup />
              <p style={{ margin: '14px 0 0', textAlign: 'center' }}>
                <MonoLabel>app.hearthscale.com — your AI, in any browser</MonoLabel>
              </p>
            </div>
          </section>

          <section style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{
                maxWidth: 1240,
                margin: '0 auto',
                padding: 'clamp(52px,6vw,76px) 32px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))',
                gap: 'clamp(28px,5vw,72px)',
              }}
            >
              {FEATURES.map(([title, copy]) => (
                <div key={title} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <p style={{ margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: '-.015em' }}>
                    {title}
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 14.5,
                      lineHeight: 1.6,
                      color: 'var(--fg3)',
                      maxWidth: '36ch',
                    }}
                  >
                    {copy}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section id="how" style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{
                maxWidth: 1040,
                margin: '0 auto',
                padding: 'clamp(80px,11vw,152px) 32px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: 'clamp(30px,4.4vw,54px)',
                  lineHeight: 1.04,
                  letterSpacing: '-.035em',
                  fontWeight: 600,
                  maxWidth: '24ch',
                  textWrap: 'balance',
                }}
              >
                Three simple steps. Hearthscale handles the hard parts.
              </h2>
              <p
                style={{
                  margin: '22px 0 0',
                  fontSize: 17,
                  lineHeight: 1.6,
                  color: 'var(--fg2)',
                  maxWidth: '62ch',
                  textWrap: 'pretty',
                }}
              >
                No terminal. No Docker. No model hunting. No port forwarding. If you can install an
                app, you can run local AI.
              </p>

              <div
                style={{
                  width: '100%',
                  marginTop: 'clamp(48px,6vw,80px)',
                  display: 'flex',
                  flexDirection: 'column',
                  textAlign: 'left',
                }}
              >
                {STEPS.map((step, i) => (
                  <div
                    key={step.n}
                    className="step-row"
                    style={{
                      borderTop: '1px solid var(--line)',
                      ...(i === STEPS.length - 1 ? { borderBottom: '1px solid var(--line)' } : {}),
                    }}
                  >
                    <div
                      style={{
                        alignSelf: 'stretch',
                        overflow: 'hidden',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        maxHeight: 88,
                      }}
                    >
                      <span
                        className="step-num"
                        style={{
                          lineHeight: 0.72,
                          fontWeight: 600,
                          letterSpacing: '-.05em',
                          color: 'var(--gold)',
                          display: 'block',
                          ...step.numStyle,
                        }}
                      >
                        {step.n}
                      </span>
                    </div>
                    <div>
                      <h3
                        style={{
                          margin: 0,
                          fontSize: 23,
                          fontWeight: 600,
                          letterSpacing: '-.02em',
                        }}
                      >
                        {step.title}
                      </h3>
                      <p
                        style={{
                          margin: '10px 0 0',
                          fontSize: 15.5,
                          lineHeight: 1.65,
                          color: 'var(--fg2)',
                          maxWidth: '62ch',
                        }}
                      >
                        {step.copy}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="why" style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{ maxWidth: 1120, margin: '0 auto', padding: 'clamp(80px,11vw,152px) 32px' }}
            >
              <h2
                style={{
                  margin: '0 auto',
                  textAlign: 'center',
                  fontSize: 'clamp(30px,4.4vw,54px)',
                  lineHeight: 1.04,
                  letterSpacing: '-.035em',
                  fontWeight: 600,
                  maxWidth: '22ch',
                  textWrap: 'balance',
                }}
              >
                Local AI without becoming your own IT department.
              </h2>
              <div
                style={{
                  marginTop: 'clamp(48px,6vw,84px)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,420px),1fr))',
                  gap: 16,
                }}
              >
                {WHY_CARDS.map((card) => (
                  <div
                    key={card.title}
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      isolation: 'isolate',
                      border: '1px solid var(--line)',
                      borderRadius: 'var(--r-lg)',
                      background: 'var(--panel)',
                      padding: '34px 30px 34px',
                      minHeight: 230,
                      boxSizing: 'border-box',
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        color: 'var(--side)',
                        pointerEvents: 'none',
                        zIndex: 0,
                        ...card.iconStyle,
                      }}
                    >
                      {card.icon}
                    </span>
                    <h3
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        margin: '0 0 10px',
                        fontSize: 21,
                        fontWeight: 600,
                        letterSpacing: '-.02em',
                        maxWidth: '22ch',
                      }}
                    >
                      {card.title}
                    </h3>
                    <p
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        margin: 0,
                        fontSize: 15.5,
                        lineHeight: 1.65,
                        color: 'var(--fg2)',
                        maxWidth: '44ch',
                      }}
                    >
                      {card.copy}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="security" style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{
                maxWidth: 980,
                margin: '0 auto',
                padding: 'clamp(80px,11vw,152px) 32px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: 'clamp(30px,4.4vw,54px)',
                  lineHeight: 1.04,
                  letterSpacing: '-.035em',
                  fontWeight: 600,
                }}
              >
                Your AI runs locally.
              </h2>
              <p
                style={{
                  margin: '22px 0 0',
                  fontSize: 17,
                  lineHeight: 1.7,
                  color: 'var(--fg2)',
                  maxWidth: '66ch',
                  textWrap: 'pretty',
                }}
              >
                Your browser and the Hearthscale client connect using encrypted transport. Requests
                pass through the Hearthscale relay to the client, where the model actually runs. No
                router changes or inbound ports are required.
              </p>
              <dl
                style={{
                  width: '100%',
                  maxWidth: 640,
                  margin: 'clamp(44px,5vw,72px) 0 0',
                  textAlign: 'left',
                }}
              >
                {CONNECTION_SPEC.map(([term, value], i) => (
                  <div
                    key={term}
                    style={{
                      ...specRow,
                      ...(i === CONNECTION_SPEC.length - 1
                        ? { borderBottom: '1px solid var(--line)' }
                        : {}),
                    }}
                  >
                    <dt style={{ ...specType, color: 'var(--fg3)' }}>{term}</dt>
                    <dd style={{ ...specType, margin: 0 }}>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section id="pricing" style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{ maxWidth: 1120, margin: '0 auto', padding: 'clamp(80px,11vw,152px) 32px' }}
            >
              <h2
                style={{
                  margin: 0,
                  textAlign: 'center',
                  fontSize: 'clamp(30px,4.4vw,54px)',
                  lineHeight: 1.04,
                  letterSpacing: '-.035em',
                  fontWeight: 600,
                }}
              >
                Plans and pricing.
              </h2>
              <div
                style={{
                  marginTop: 'clamp(44px,5vw,72px)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))',
                  gap: 16,
                }}
              >
                {PLANS.map((plan) => (
                  <PlanCard key={plan.name} plan={plan} />
                ))}
              </div>
            </div>
          </section>

          <section id="questions" style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{
                maxWidth: 1120,
                margin: '0 auto',
                padding: 'clamp(80px,11vw,152px) 32px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))',
                gap: 'clamp(32px,5vw,80px)',
                alignItems: 'start',
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: 'clamp(30px,4.4vw,52px)',
                  lineHeight: 1.04,
                  letterSpacing: '-.035em',
                  fontWeight: 600,
                }}
              >
                Straight answers.
              </h2>
              <Faq />
            </div>
          </section>

          <section style={{ borderTop: '1px solid var(--line)' }}>
            <div
              style={{
                maxWidth: 900,
                margin: '0 auto',
                padding: 'clamp(88px,12vw,168px) 32px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 24,
              }}
            >
              {/* 131×101 is the box a size-76 face renders at (width 76·62/36, height 76·48/36). */}
              <WhenVisible width={131} height={101}>
                <HearthAvatar preset="wavingLoop" size={76} morph={0.9} />
              </WhenVisible>
              <h2
                style={{
                  margin: 0,
                  fontSize: 'clamp(34px,5.4vw,68px)',
                  lineHeight: 1.02,
                  letterSpacing: '-.04em',
                  fontWeight: 600,
                  maxWidth: '16ch',
                  textWrap: 'balance',
                }}
              >
                Local AI should be this easy.
              </h2>
              <div
                style={{
                  marginTop: 4,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  justifyContent: 'center',
                }}
              >
                <DownloadCta />
                <WaitlistCta />
              </div>
            </div>
          </section>
        </main>

        <SiteFooter />
      </div>
    </ThemeRoot>
  );
}
