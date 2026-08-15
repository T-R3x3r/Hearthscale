import { Navigate, Outlet, useLocation, useMatch } from 'react-router-dom';
import { authClient } from './auth-client.ts';
import { AppDataProvider } from './app-data.tsx';
import { LoginPage } from './LoginPage.tsx';
import { SettingsModal } from './SettingsModal.tsx';
import { Sidebar } from './Sidebar.tsx';
import { AppPathProvider, appPath } from './route-paths.tsx';
import { ThemeContext, useThemePreference } from './theme.ts';

/**
 * Chrome and auth gate for the product surface, per the 2026-07 design study:
 * one full-viewport frame — the conversation sidebar on the left, the routed
 * page filling the rest. Production routes live at the root of
 * app.hearthscale.com; localhost keeps the legacy `/app` base.
 *
 * The `.hs-app` class scopes the product theme (light/dark via the system
 * preference) so none of it leaks into the marketing page.
 */
export function AppShell({ basePath }: { basePath: '' | '/app' }) {
  const { data: session, isPending, error } = authClient.useSession();
  const location = useLocation();
  const { theme, preference, setPreference } = useThemePreference();
  const toApp = (path: string) => appPath(basePath, path);
  const appHome = toApp('/');
  const loginPath = toApp('/login');
  const loginRoute = location.pathname === loginPath;
  const chatMatch = useMatch(toApp('/chat/:conversationId'));

  if (!isPending && !session && !loginRoute) {
    return <Navigate to={loginPath} replace />;
  }
  if (!isPending && session && loginRoute) {
    return <Navigate to={appHome} replace />;
  }

  return (
    <AppPathProvider basePath={basePath}>
      <ThemeContext.Provider value={{ preference, setPreference }}>
        <div className="hs-app flex h-dvh flex-col overflow-hidden" data-theme={theme}>
          {isPending ? (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm" style={{ color: 'var(--fg2)' }}>
                Checking your session…
              </p>
            </div>
          ) : !session ? (
            <LoginPage sessionError={error?.message} callbackPath={appHome} errorPath={loginPath} />
          ) : (
            <AppDataProvider>
              {/* Below lg the main pane keeps the width it has beside the
                  rail, and an expanding sidebar shoves it off-screen — its
                  layout must never reflow to a squeezed aspect. Phones drop
                  the sidebar from the flow entirely (it becomes a drawer). */}
              <div className="flex min-h-0 flex-1 max-lg:overflow-x-clip">
                <Sidebar
                  userEmail={session.user.email}
                  userName={session.user.name ?? null}
                  currentConversationId={chatMatch?.params.conversationId ?? null}
                  onSignOut={() => void signOut(appHome)}
                />
                {/* A landmark, not a div: the sidebar repeats device and
                    conversation names that also appear in the page, so both
                    assistive tech and tests need to tell the two apart. */}
                <main
                  className="flex min-h-0 min-w-0 flex-1 flex-col max-md:w-full md:max-lg:w-[calc(100vw-58px)] md:max-lg:flex-none"
                  style={{ background: 'var(--bg)' }}
                >
                  <Outlet />
                </main>
              </div>
              <SettingsModal />
            </AppDataProvider>
          )}
        </div>
      </ThemeContext.Provider>
    </AppPathProvider>
  );
}

async function signOut(destination: string): Promise<void> {
  await authClient.signOut();
  window.location.assign(destination);
}
