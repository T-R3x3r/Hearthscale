import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { authClient } from './auth-client.ts';
import { MACOS_CLIENT_DOWNLOAD_URL } from './api.ts';
import { AppPathProvider, appPath } from './route-paths.tsx';

/**
 * Chrome and auth gate for the product surface. Production routes live at the
 * root of app.hearthscale.com; localhost keeps the legacy `/app` base.
 *
 * Flat and industrial per docs/BRAND.md: hard 1px hairlines instead of card
 * shadows, square corners, Molten Gold as a solid fill only.
 */
export function AppShell({ basePath }: { basePath: '' | '/app' }) {
  const { data: session, isPending, error } = authClient.useSession();
  const location = useLocation();
  const toApp = (path: string) => appPath(basePath, path);
  const appHome = toApp('/');
  const loginPath = toApp('/login');
  const chatPath = toApp('/chat');
  const loginRoute = location.pathname === loginPath;
  const chatRoute = location.pathname === chatPath || location.pathname.startsWith(`${chatPath}/`);
  const boundedChatRoute = chatRoute && Boolean(session);

  if (!isPending && !session && !loginRoute) {
    return <Navigate to={loginPath} replace />;
  }
  if (!isPending && session && loginRoute) {
    return <Navigate to={appHome} replace />;
  }

  return (
    <AppPathProvider basePath={basePath}>
      <div
        className={`${boundedChatRoute ? 'flex h-dvh flex-col overflow-hidden' : 'min-h-dvh'} bg-ink font-display text-fg`}
      >
        <header className={`border-b border-line ${boundedChatRoute ? 'shrink-0' : ''}`}>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-5 py-4 sm:gap-6">
            <Link to={appHome} className="flex items-center gap-2 text-sm tracking-wide">
              <Mark />
              <span className="font-semibold">Hearthscale</span>
            </Link>
            {session && (
              <>
                <nav className="flex items-center gap-1 text-sm">
                  <Tab to={chatPath}>Chat</Tab>
                  <Tab to={toApp('/devices')}>Devices</Tab>
                  <Tab to={toApp('/pair')}>Pair a device</Tab>
                  <a
                    href={MACOS_CLIENT_DOWNLOAD_URL}
                    download
                    className="border border-transparent px-3 py-1.5 text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
                  >
                    Download
                  </a>
                </nav>
                <div className="ml-auto flex items-center gap-3 text-xs text-fg-muted">
                  <span className="hidden sm:inline">{session.user.email}</span>
                  <button
                    type="button"
                    onClick={() => void signOut(appHome)}
                    className="border border-line-strong px-3 py-1.5 transition-colors hover:border-fg-muted hover:text-fg"
                  >
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main
          className={
            boundedChatRoute
              ? 'mx-auto min-h-0 w-full max-w-7xl flex-1 px-0 py-0'
              : 'mx-auto max-w-5xl px-5 py-10'
          }
        >
          {isPending ? (
            <p className="text-sm text-fg-muted">Checking your session…</p>
          ) : session ? (
            <Outlet />
          ) : (
            <SignIn error={error?.message} callbackPath={appHome} errorPath={loginPath} />
          )}
        </main>
      </div>
    </AppPathProvider>
  );
}

async function signOut(destination: string): Promise<void> {
  await authClient.signOut();
  window.location.assign(destination);
}

function SignIn({
  error: sessionError,
  callbackPath,
  errorPath,
}: {
  error: string | undefined;
  callbackPath: string;
  errorPath: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  const signIn = async () => {
    setSubmitting(true);
    setSignInError(null);
    const origin = window.location.origin;
    const result = await authClient.signIn.social({
      provider: 'google',
      callbackURL: `${origin}${callbackPath}`,
      errorCallbackURL: `${origin}${errorPath}`,
    });

    // A successful request redirects to Google, so this branch normally only
    // renders when Better Auth rejected the request before navigation.
    if (result.error) {
      setSubmitting(false);
      setSignInError(result.error.message ?? 'Could not start Google sign-in');
    }
  };

  return (
    <section className="mx-auto max-w-md border border-line bg-panel p-6">
      <p className="mb-2 font-mono text-xs uppercase tracking-[0.16em] text-gold">
        Hearthscale account
      </p>
      <h1 className="mb-2 text-2xl font-semibold">Sign in to your local AI</h1>
      <p className="mb-6 text-sm text-fg-muted">
        Use Google to manage devices and pair the machine running Hearth.
      </p>

      {(signInError || sessionError) && (
        <p className="mb-4 border border-line-strong bg-ink px-3 py-2 text-sm text-gold-light">
          {signInError ?? 'Sign-in is temporarily unavailable'}
        </p>
      )}

      <button
        type="button"
        onClick={() => void signIn()}
        disabled={submitting}
        className="w-full bg-gold px-4 py-2 font-medium text-gold-ink disabled:opacity-50"
      >
        {submitting ? 'Opening Google…' : 'Continue with Google'}
      </button>
    </section>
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
