/**
 * Site header — the bar every page mounts at the top of the sheet.
 *
 * Desktop (>=1024px) renders the design's 62px bar: bottom-aligned lockup left,
 * mono caps links right, LOG IN as a bordered secondary, and GET STARTED as
 * the Molten Gold primary action (docs/DESIGN.md §4).
 *
 * Below 1024px the bar becomes sticky and collapses to lockup + burger, and the
 * links move into a full-screen ink drawer. The drawer is the app's chrome
 * surface (docs/DESIGN.md §7): once auth lands, the product's own surfaces —
 * chat, paired devices, connection status — mount inside it as additional
 * `.drawer-group` sections above the actions, without changing this shell.
 */
import { useCallback, useEffect, useState } from 'react';
import { appHomeHref } from '../surface.ts';
import { Mark } from './Mark.tsx';

/** Matches the reflow breakpoint in `design-system.css`. */
const DESKTOP_MQ = '(min-width: 1200px)';

export interface NavLink {
  label: string;
  href: string;
  /** Mono caps index shown on the right of the drawer row. */
  idx?: string;
}

const LINKS: NavLink[] = [
  { label: 'HOW IT WORKS', href: '#how', idx: '§ 01' },
  { label: 'WHY HEARTH', href: '#why', idx: '§ 02' },
  { label: 'THE CONNECTION', href: '#security', idx: '§ 03' },
  { label: 'PRICING', href: '#pricing', idx: '§ 04' },
  { label: 'QUESTIONS', href: '#questions', idx: '§ 05' },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const loginHref = appHomeHref();
  const close = useCallback(() => {
    setOpen(false);
  }, []);

  // Close on Escape, and whenever the viewport grows back to the desktop bar.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const mq = window.matchMedia(DESKTOP_MQ);
    const onChange = () => {
      if (mq.matches) close();
    };
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onChange);
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onChange);
    };
  }, [open, close]);

  // The drawer owns the screen while it is open, so the page must not scroll.
  useEffect(() => {
    document.body.classList.toggle('is-locked', open);
    return () => {
      document.body.classList.remove('is-locked');
    };
  }, [open]);

  return (
    <>
      <header className="site-nav">
        <a className="lockup" href="/" onClick={close}>
          <Mark width={38} height={30} />
          <span className="wm">Hearthscale</span>
        </a>

        <button
          type="button"
          className="burger"
          aria-expanded={open}
          aria-controls="site-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => {
            setOpen((v) => !v);
          }}
        >
          <span className={open ? 'burger-x' : 'burger-bars'} aria-hidden="true">
            <i />
            {!open && <i />}
            <i />
          </span>
        </button>

        <nav className="nav-right" aria-label="Primary">
          <a className="nav-link" href="#how">
            HOW IT WORKS
          </a>
          <a className="nav-link" href="#security">
            THE CONNECTION
          </a>
          <a className="nav-link" href="#pricing">
            PRICING
          </a>
          <a className="btn btn-nav-ghost" href={loginHref}>
            LOG IN
          </a>
          <a className="btn btn-nav-primary" href={loginHref}>
            GET STARTED
          </a>
        </nav>
      </header>

      <div className="drawer on-ink" id="site-menu" hidden={!open}>
        <nav className="drawer-group" aria-label="Menu">
          <span className="drawer-label">NAVIGATE</span>
          {LINKS.map((l) => (
            <a className="drawer-link" href={l.href} key={l.label} onClick={close}>
              <span>{l.label}</span>
              {l.idx !== undefined && <span className="idx">{l.idx}</span>}
            </a>
          ))}
        </nav>

        {/*
          Product surfaces mount here as further <section className="drawer-group">
          blocks once auth lands — paired devices, connection status, and the
          chat entry point. See docs/ARCHITECTURE.md §6–7.
        */}

        <div className="drawer-group">
          <span className="drawer-label">ACCOUNT</span>
          <div className="drawer-actions">
            <a className="btn btn-primary" href={loginHref} onClick={close}>
              GET STARTED
            </a>
            <a className="btn btn-secondary" href={loginHref} onClick={close}>
              LOG IN
            </a>
          </div>
          <p className="drawer-note">GOOGLE SIGN-IN · MACOS + WINDOWS</p>
        </div>
      </div>
    </>
  );
}
