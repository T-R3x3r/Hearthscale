import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Lockup, MonoLabel, SignOutIcon } from '@hearthscale/ui';
import { getAdminAccess } from '../api.ts';
import { authClient } from '../auth-client.ts';
import { LoginPage } from '../LoginPage.tsx';
import { useThemePreference } from '../theme.ts';
import { appHomeHref } from '../../surface.ts';
import { SectionMessage } from './parts.tsx';

/**
 * The operator console's own chrome — `admin.hearthscale.com`, or `/admin` on
 * a development localhost.
 *
 * Deliberately outside `AppShell`: this surface has no conversation sidebar,
 * no relay socket and no settings modal, because none of them belong next to
 * a list of other people's accounts. It also means the admin bundle carries
 * none of the chat machinery.
 *
 * Sign-in happens right here rather than bouncing to the app. Better Auth's
 * Google redirect URI is fixed to the app host, so this needs no extra OAuth
 * client configuration — only `admin.<domain>` in the API's trusted origins,
 * which is what lets the callback come back to this surface.
 */

const SECTIONS = [
  { path: '', label: 'Overview' },
  { path: '/accounts', label: 'Accounts' },
  { path: '/devices', label: 'Devices' },
  { path: '/activity', label: 'Activity' },
] as const;

interface AdminContext {
  /** The signed-in admin's own address — the Accounts list needs it to
   * refuse self-demotion before the server does. */
  selfEmail: string;
}

export function useAdminContext(): AdminContext {
  return useOutletContext<AdminContext>();
}

export function AdminShell({ basePath }: { basePath: '' | '/admin' }) {
  const { data: session, isPending, error } = authClient.useSession();
  const { theme } = useThemePreference();
  const navigate = useNavigate();
  const location = useLocation();
  const [access, setAccess] = useState<{ admin: boolean; email: string } | null>(null);
  const [checked, setChecked] = useState(false);

  const home = basePath || '/';
  const section = location.pathname.slice(basePath.length).replace(/\/$/, '');

  // The index.html title is the marketing one. A separate host deserves a
  // separate tab label — an operator usually has the app open beside it.
  useEffect(() => {
    document.title = 'Hearthscale Admin';
  }, []);

  useEffect(() => {
    if (!session) return;
    void getAdminAccess().then((result) => {
      if (result.ok) setAccess({ admin: result.data.admin, email: result.data.email });
      setChecked(true);
    });
  }, [session]);

  return (
    <div
      className="hs-app flex h-dvh flex-col overflow-hidden"
      data-theme={theme}
      style={{ background: 'var(--bg)' }}
    >
      {isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <SectionMessage>Checking your session…</SectionMessage>
        </div>
      ) : !session ? (
        <LoginPage sessionError={error?.message} callbackPath={home} errorPath={home} />
      ) : (
        <>
          <header
            className="flex shrink-0 items-center gap-3 border-b px-4 py-2 max-md:px-2"
            style={{ borderColor: 'var(--line)' }}
          >
            <Lockup />
            {/* Gold hairline, ordinary ink — flat `--gold` is for strokes,
                never for a fill or a label. */}
            <span
              className="rounded-(--r-sm) border px-1.5 py-px font-mono text-[10px] tracking-[0.14em] uppercase"
              style={{ borderColor: 'var(--gold)', color: 'var(--fg2)' }}
            >
              Admin
            </span>

            <a
              href={appHomeHref()}
              className="ml-auto text-[13px] no-underline hover:text-(--fg) max-md:hidden"
              style={{ color: 'var(--fg2)' }}
            >
              Open the app ↗
            </a>
            <span className="max-md:hidden">
              <MonoLabel>{session.user.email}</MonoLabel>
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              title="Sign out"
              aria-label="Sign out"
              className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover) hover:text-(--fg) max-md:ml-auto"
              style={{ color: 'var(--fg3)' }}
            >
              <SignOutIcon size={16} />
            </button>
          </header>

          {/* The section nav is chrome, not page content: it stays put while
              the body below it scrolls, and it is hidden until access is
              confirmed so a non-admin is never shown tabs that would 403. */}
          {checked && access?.admin && (
            <nav
              aria-label="Admin sections"
              className="flex shrink-0 gap-1 overflow-x-auto border-b px-4 max-md:px-2"
              style={{ borderColor: 'var(--line)' }}
            >
              {SECTIONS.map((entry) => {
                const active = section === entry.path;
                return (
                  <button
                    key={entry.label}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => void navigate(`${basePath}${entry.path}` || '/')}
                    className="relative cursor-pointer border-0 bg-transparent px-3 py-2.5 text-[13.5px] whitespace-nowrap hover:text-(--fg)"
                    style={{
                      color: active ? 'var(--fg)' : 'var(--fg2)',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {entry.label}
                    {/* A rule, not a border: a border takes one flat colour,
                        and the accent is a gradient. 90deg because the run is
                        horizontal — the same treatment as the streaming
                        banner's gold rule. */}
                    {active && (
                      <span
                        className="absolute inset-x-0 -bottom-px h-0.5"
                        style={{
                          backgroundImage: 'linear-gradient(90deg, var(--gold2), var(--gold))',
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          <main className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1080px] px-7 py-9 max-md:px-4 max-md:py-6">
              {!checked ? (
                <SectionMessage>Checking your access…</SectionMessage>
              ) : !access?.admin ? (
                <>
                  <h1 className="m-0 mb-1.5 text-[26px] font-semibold tracking-[-0.02em]">
                    Not available
                  </h1>
                  <p className="m-0 mb-[26px] text-[14.5px]" style={{ color: 'var(--fg2)' }}>
                    This console is limited to administrator accounts.
                  </p>
                  <SectionMessage>
                    If you believe you should have access, ask an existing administrator to grant
                    it. Otherwise,{' '}
                    {/* The design system's accent-text treatment: the gradient
                        clipped to the glyphs, not a flat orange. */}
                    <a
                      href={appHomeHref()}
                      className="hs-gold-text underline"
                      style={{
                        backgroundImage: 'linear-gradient(90deg, var(--gold2), var(--gold))',
                        textDecorationColor: 'var(--gold)',
                      }}
                    >
                      open the app
                    </a>
                    .
                  </SectionMessage>
                </>
              ) : (
                <Outlet context={{ selfEmail: access.email } satisfies AdminContext} />
              )}
            </div>
          </main>
        </>
      )}
    </div>
  );
}

async function signOut(): Promise<void> {
  await authClient.signOut();
  window.location.assign(appHomeHref());
}
