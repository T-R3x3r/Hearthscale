import { Link, NavLink, Outlet } from 'react-router-dom';

/**
 * Chrome for the product surface at /app/*.
 *
 * Flat and industrial per docs/BRAND.md: hard 1px hairlines instead of card
 * shadows, square corners, Molten Gold as a solid fill only.
 */
export function AppShell() {
  return (
    <div className="min-h-dvh bg-ink font-display text-fg">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-5 py-4">
          <Link to="/" className="flex items-center gap-2 text-sm tracking-wide">
            <Mark />
            <span className="font-semibold">Hearthscale</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Tab to="/app/devices">Devices</Tab>
            <Tab to="/app/pair">Pair a device</Tab>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10">
        <Outlet />
      </main>
    </div>
  );
}

function Tab({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        [
          'border px-3 py-1.5 transition-colors',
          isActive
            ? 'border-gold bg-gold text-gold-ink'
            : 'border-transparent text-fg-muted hover:border-line-strong hover:text-fg',
        ].join(' ')
      }
    >
      {children}
    </NavLink>
  );
}

function Mark() {
  return (
    <svg width={26} height={20} viewBox="9 14 46 36" fill="none" aria-hidden="true">
      <g stroke="#ff9d2e" strokeWidth="6" strokeLinecap="round">
        <path d="M14 46V31" />
        <path d="M23 46V24" />
        <path d="M32 46V19" />
        <path d="M41 46V24" />
        <path d="M50 46V31" />
      </g>
    </svg>
  );
}
