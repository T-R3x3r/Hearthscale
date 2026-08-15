/**
 * hearthscale.com/roadmap — the roadmap page. The chrome is real; the body is
 * deliberately empty until the roadmap content lands.
 */
import { ThemeRoot } from '@hearthscale/ui';
import { SiteFooter } from './components/SiteFooter.tsx';
import { SiteHeader } from './components/SiteHeader.tsx';

export function RoadmapPage() {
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
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <SiteHeader />
        <main aria-label="Roadmap" style={{ flex: 1 }} />
        <SiteFooter />
      </div>
    </ThemeRoot>
  );
}
