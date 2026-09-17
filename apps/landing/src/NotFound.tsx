/**
 * The page every unknown URL renders. The api answers such a URL with a 404
 * status; this is the body that status carries.
 */
import { ThemeRoot } from '@hearthscale/ui';
import { SiteFooter } from './components/SiteFooter.tsx';
import { SiteHeader } from './components/SiteHeader.tsx';

export function NotFound() {
  return (
    <ThemeRoot theme="dark" className="site">
      <div
        style={{
          background: 'var(--bg)',
          color: 'var(--text)',
          fontFamily: 'var(--font-app)',
          minHeight: '100dvh',
          overflowX: 'hidden',
          paddingTop: 68,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <SiteHeader />
        <main
          aria-label="Page not found"
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: '64px 24px',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>This page does not exist</h1>
          <p style={{ color: 'var(--mut)', margin: 0 }}>
            The address has no page behind it.{' '}
            <a href="/" style={{ color: 'var(--accent)' }}>
              Go to the home page
            </a>
            .
          </p>
        </main>
        <SiteFooter />
      </div>
    </ThemeRoot>
  );
}
