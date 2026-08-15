/**
 * hearthscale.com chrome — the fixed bar every marketing page mounts on top.
 * The pages reserve its 68px with `paddingTop` on their root, so anchored
 * sections scroll in under it rather than behind it.
 *
 * Desktop shows the nav links and the Log in / Download pair. Phones collapse
 * to lockup + burger; the links and both actions move into a full-screen menu.
 */
import { useEffect, useState } from 'react';
import { Button, CloseIcon, Lockup, MenuIcon } from '@hearthscale/ui';
import { appHomeHref } from '../surface.ts';
import { useDownloadHref } from '../download.ts';
import '../site.css';

const LINKS = [
  ['How it works', '/#how'],
  ['Pricing', '/#pricing'],
  ['Questions', '/#questions'],
  ['Roadmap', '/roadmap'],
] as const;

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const loginHref = appHomeHref();
  const downloadHref = useDownloadHref();

  // Close on Escape, and whenever the viewport grows back to the desktop bar.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const mq = window.matchMedia('(min-width: 880px)');
    const onChange = () => {
      if (mq.matches) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onChange);
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onChange);
    };
  }, [open]);

  // The menu owns the screen while it is open, so the page must not scroll.
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <>
      <header
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 60,
          background: 'var(--side)',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div className="site-nav-inner">
          <a
            href="/"
            className="no-tint"
            aria-label="Hearthscale home"
            style={{ display: 'flex', alignItems: 'center' }}
          >
            <Lockup />
          </a>
          <nav style={{ display: 'flex', alignItems: 'center', gap: 28 }} aria-label="Primary">
            {LINKS.map(([label, href]) => (
              <a key={href} className="site-link" href={href}>
                {label}
              </a>
            ))}
            <div className="site-actions">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  window.location.assign(loginHref);
                }}
              >
                Log in
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  window.location.assign(downloadHref);
                }}
              >
                Download
              </Button>
            </div>
            <button
              type="button"
              className="site-burger"
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => {
                setOpen((v) => !v);
              }}
            >
              {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
            </button>
          </nav>
        </div>
      </header>

      {/* Always mounted so closing can animate out; visibility gates focus. */}
      <nav
        className={open ? 'site-menu is-open' : 'site-menu'}
        id="site-menu"
        aria-label="Menu"
        aria-hidden={!open}
      >
        {LINKS.map(([label, href]) => (
          <a
            key={href}
            href={href}
            tabIndex={open ? undefined : -1}
            onClick={() => {
              setOpen(false);
            }}
          >
            {label}
          </a>
        ))}
        <div className="site-menu-actions">
          {/* Close before navigating: a signed-in Download serves an attachment,
              which never unloads the page — the menu (and its scroll lock)
              would otherwise stay up over a page that looks frozen. */}
          <Button
            variant="outline"
            fullWidth
            tabIndex={open ? undefined : -1}
            onClick={() => {
              setOpen(false);
              window.location.assign(downloadHref);
            }}
          >
            Download
          </Button>
          <Button
            variant="ghost"
            fullWidth
            tabIndex={open ? undefined : -1}
            onClick={() => {
              setOpen(false);
              window.location.assign(loginHref);
            }}
          >
            Log in
          </Button>
        </div>
      </nav>
    </>
  );
}
