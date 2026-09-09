/**
 * The first run, as a short list of real acts: the sandbox, an account, a
 * model and the app that talks to it. Every step draws the control its own
 * surface draws and asks the product whether it is already done, so the
 * flow holds no step of its own and can be left at any point. The one
 * thing it writes is that it has been walked through.
 */
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  AccountState,
  AppCatalogEntry,
  MarketEntry,
  ModelCatalog,
  SandboxCapabilities,
} from '@hearthscale/contract';
import {
  CloseGlyph,
  InfoRow,
  SettingsButton,
  SettingsSection,
  SettingsTitle,
} from '@hearthscale/ui';
import {
  getAccount,
  getDeviceModels,
  getHello,
  getMarket,
  installMarketEntry,
  listApps,
  pullModel,
  startAccountLink,
} from '../../api.ts';
import { PlatformEvents } from '../../events.ts';
import { sandboxEnforced } from '../../levels.ts';
import { EnableCard } from '../settings/EnableCard.tsx';
import { SandboxCard } from '../settings/SandboxCard.tsx';
import { formatGigabytes } from '../settings/format.ts';
import { OFFLINE_LINE } from '../settings/pages/Marketplace.tsx';

/** Whether a refusal says the host it needed could not be reached. The
 *  platform's own fetch and the engine's client each have their words for
 *  it, and a first run with no connection meets both. */
function unreachable(message: string): boolean {
  return /did not resolve|fetch failed|error sending request|dns error|connect/i.test(message);
}

/** Why the library could not be read. The platform answers 503 for an
 *  engine it cannot reach, which is a computer still starting up rather
 *  than one with no connection. */
function libraryLine(problem: string): string {
  if (problem.endsWith('HTTP 503')) return "This computer's engine has not answered yet.";
  return unreachable(problem) ? OFFLINE_LINE : problem;
}

function Prose({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        fontSize: 'var(--fs-row)',
        color: 'var(--mut)',
        lineHeight: 1.5,
        padding: '2px 2px 10px',
      }}
    >
      {children}
    </span>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)', padding: '6px 2px' }}>
      {children}
    </span>
  );
}

/** A failure and the press that runs the same act again. */
function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <Problem>{message}</Problem>
      <div style={{ padding: '6px 2px 0' }}>
        <SettingsButton label="Try again" onClick={onRetry} />
      </div>
    </>
  );
}

interface Step {
  title: string;
  /** True when the product already holds what the step offers. */
  done: boolean;
  body: ReactNode;
}

export function Onboarding({
  onClose,
  onAppsChanged,
}: {
  onClose: () => void;
  /** An app installed or enabled here belongs in the rail at once. */
  onAppsChanged: () => void;
}) {
  const subscribe = useContext(PlatformEvents);
  // Undefined until `hello` has answered; null where the machine reports
  // no sandbox at all.
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [library, setLibrary] = useState<ModelCatalog | null>(null);
  const [libraryProblem, setLibraryProblem] = useState<string | null>(null);
  const [entries, setEntries] = useState<MarketEntry[] | null>(null);
  const [apps, setApps] = useState<AppCatalogEntry[] | null>(null);
  const [pulling, setPulling] = useState<Record<string, number>>({});
  const [modelProblem, setModelProblem] = useState<string | null>(null);
  const [appProblem, setAppProblem] = useState<string | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [at, setAt] = useState<number | null>(null);

  const readSandbox = useCallback(() => {
    void getHello()
      .then((hello) => setSandbox(hello.sandbox ?? null))
      .catch(() => setSandbox(null));
  }, []);
  const readAccount = useCallback(() => {
    void getAccount()
      .then(setAccount)
      .catch(() => {});
  }, []);
  const readLibrary = useCallback(() => {
    setLibraryProblem(null);
    void getDeviceModels()
      .then(setLibrary)
      .catch((e: unknown) => setLibraryProblem(e instanceof Error ? e.message : String(e)));
  }, []);
  const readApps = useCallback(() => {
    void listApps()
      .then(setApps)
      .catch(() => {});
  }, []);
  const readMarket = useCallback(() => {
    void getMarket()
      .then((listing) => setEntries(listing.entries))
      .catch(() => setEntries([]));
  }, []);

  useEffect(() => {
    readSandbox();
    readAccount();
    readLibrary();
    readApps();
    readMarket();
  }, [readSandbox, readAccount, readLibrary, readApps, readMarket]);

  // A download's progress and its finish both arrive on the residency
  // frame; the row is re-read when one lands.
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== 'model/residency') return;
        setPulling((held) => {
          const next = { ...held };
          if (event.state === 'downloading' && event.progress?.totalBytes) {
            next[event.modelId] = event.progress.receivedBytes / event.progress.totalBytes;
          } else delete next[event.modelId];
          return next;
        });
        if (event.state !== 'downloading') readLibrary();
      }),
    [subscribe, readLibrary],
  );

  // The approval happens in a browser and raises nothing here, so the step
  // asks again while a link is in flight and at no other time.
  const linking = account?.linking ?? null;
  useEffect(() => {
    if (!linking) return;
    const timer = setInterval(readAccount, 2000);
    return () => clearInterval(timer);
  }, [linking, readAccount]);

  const link = async () => {
    const started = await startAccountLink();
    if ('linking' in started) {
      setAccountProblem(null);
      void window.hearthscale.openExternal(started.linking);
    } else {
      setAccountProblem(
        started.status === 502
          ? 'The account service did not answer.'
          : 'This computer names no account service.',
      );
    }
    readAccount();
  };

  /** The last row a press asked for, so a failure can be run again. */
  const lastPull = useRef<{ row: string; provider: string } | null>(null);
  const download = (row: string, provider: string) => {
    lastPull.current = { row, provider };
    setModelProblem(null);
    void pullModel(`${provider}/${row}`).catch((e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      setModelProblem(unreachable(message) ? OFFLINE_LINE : message);
    });
  };

  /** The catalogue's first app, which is what the seed offers a first run.
   *  Its id is data, and no surface here names it. */
  const offer =
    entries?.find((e): e is Exclude<MarketEntry, { kind: 'connector' }> => e.kind === 'app') ??
    null;
  const installed = offer ? (apps?.find((a) => a.manifest.id === offer.id) ?? null) : null;
  /** What the app recommends and this machine has not taken. */
  const recommended = (offer?.facts ?? [])
    .filter((fact) => fact.startsWith('recommends:'))
    .map((fact) => fact.slice('recommends:'.length))
    .flatMap((id) => {
      const entry = entries?.find((e) => e.id === id);
      return entry && !apps?.some((a) => a.manifest.id === id) ? [entry] : [];
    });

  const install = async () => {
    if (!offer) return;
    setAppProblem(null);
    setInstalling(true);
    // What the app recommends goes first, so the app's own enable is the
    // last answer the step asks for.
    for (const entry of [...recommended, offer]) {
      try {
        await installMarketEntry(entry.id);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setAppProblem(unreachable(message) ? OFFLINE_LINE : message);
        break;
      }
    }
    setInstalling(false);
    readApps();
    onAppsChanged();
  };

  const steps: Step[] = [];

  // The elevated step exists only where there is a sandbox to provision:
  // no macOS or Linux install has one, and there the step is absent rather
  // than present and refusing.
  if (sandbox && window.hearthscale.platform === 'win32') {
    steps.push({
      title: 'Command sandbox',
      done: sandboxEnforced(sandbox),
      body: (
        <>
          <Prose>
            Hearthscale can hold what a command writes and what it reaches. Setting that up asks for
            administrator rights once.
          </Prose>
          <SandboxCard sandbox={sandbox} onSetUp={readSandbox} />
          <Prose>
            What runs without asking starts at Manual. The composer&apos;s picker is where you
            change it.
          </Prose>
        </>
      ),
    });
  }

  steps.push({
    title: 'Account',
    done: account?.linked === true,
    body: (
      <>
        <Prose>An account makes it easy to set up remote compute on another computer.</Prose>
        {account?.linked ? (
          <InfoRow title="This computer is linked" value={null} />
        ) : linking ? (
          <InfoRow
            title="Waiting for approval in your browser…"
            value={
              <SettingsButton
                label="Re-open the approval page"
                onClick={() => void window.hearthscale.openExternal(linking)}
              />
            }
          />
        ) : (
          <div style={{ padding: '6px 2px 0' }}>
            <SettingsButton strong label="Create an account" onClick={() => void link()} />
          </div>
        )}
        {accountProblem && <Problem>{accountProblem}</Problem>}
      </>
    ),
  });

  const rows = (library?.models ?? []).filter((m) => m.curated);
  steps.push({
    title: 'Models',
    done: rows.some((m) => m.role === 'chat' && (m.state === 'present' || m.state === 'resident')),
    body: (
      <>
        {library === null && libraryProblem === null && (
          <Prose>Asking this computer&apos;s engine what it holds…</Prose>
        )}
        {libraryProblem !== null && (
          <Retry message={libraryLine(libraryProblem)} onRetry={readLibrary} />
        )}
        {library && (
          <>
            <Prose>
              This computer takes the {library.tier} set: {formatGigabytes(library.tierBytes)}.
            </Prose>
            {rows.length === 0 && (
              <InfoRow title="This computer's engine offers no model." value={null} />
            )}
            {rows.map((m) => {
              const fraction = pulling[m.id];
              const held = m.state === 'present' || m.state === 'resident';
              const running = m.state === 'downloading' || fraction !== undefined;
              return (
                <InfoRow
                  key={m.id}
                  title={m.name}
                  sub={`${m.role} · ${formatGigabytes(m.sizeBytes)}${m.reason ? ` · ${m.reason}` : ''}`}
                  value={
                    held ? (
                      'On this computer'
                    ) : running ? (
                      `Downloading · ${Math.round((fraction ?? 0) * 100)}%`
                    ) : m.state === 'unavailable' ? null : (
                      <SettingsButton
                        strong
                        label="Download"
                        onClick={() => download(m.id, m.provider)}
                      />
                    )
                  }
                />
              );
            })}
            {modelProblem && (
              <Retry
                message={modelProblem}
                onRetry={() => {
                  const again = lastPull.current;
                  if (again) download(again.row, again.provider);
                }}
              />
            )}
          </>
        )}
      </>
    ),
  });

  steps.push({
    title: offer ? `Install ${offer.name}` : 'Install an app',
    done: installed?.state === 'enabled',
    body:
      offer === null ? (
        <Retry message={OFFLINE_LINE} onRetry={readMarket} />
      ) : (
        <>
          <Prose>
            {offer.description} It is an app like any other, and the Marketplace is where an app
            comes from.
          </Prose>
          {installed ? (
            <EnableCard
              app={installed}
              onEnabled={() => {
                readApps();
                onAppsChanged();
              }}
            />
          ) : (
            <>
              {recommended.length > 0 && (
                <>
                  <SettingsSection>Installs with it</SettingsSection>
                  {recommended.map((entry) => (
                    <InfoRow
                      key={entry.id}
                      title={entry.name}
                      sub={entry.description}
                      value={null}
                    />
                  ))}
                </>
              )}
              <div style={{ padding: '12px 2px 0' }}>
                <SettingsButton
                  strong
                  label={installing ? 'Installing…' : `Install ${offer.name}`}
                  onClick={() => {
                    if (!installing) void install();
                  }}
                />
              </div>
            </>
          )}
          {appProblem && <Retry message={appProblem} onRetry={() => void install()} />}
        </>
      ),
  });

  // The flow opens at the first step this computer has not answered, and
  // at the last one when it has answered them all. Where it opens is
  // decided once: a step answered while it is on screen does not move the
  // window out from under the press that answered it.
  const latest = useRef(steps);
  latest.current = steps;
  const allRead =
    sandbox !== undefined &&
    account !== null &&
    apps !== null &&
    entries !== null &&
    (library !== null || libraryProblem !== null);
  useEffect(() => {
    if (at !== null || !allRead) return;
    const first = latest.current.findIndex((step) => !step.done);
    setAt(first === -1 ? latest.current.length - 1 : first);
  }, [at, allRead]);

  const finish = () => {
    window.hearthscale.markFirstRunSeen();
    onClose();
  };

  if (at === null) return null;
  const shown = Math.min(at, steps.length - 1);
  const step = steps[shown]!;
  const last = shown >= steps.length - 1;

  return (
    <div
      style={{ position: 'absolute', inset: 0, zIndex: 60, display: 'flex', padding: '0 6px 6px' }}
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          borderRadius: 'var(--r-card)',
          background: 'color-mix(in srgb, var(--win) calc(var(--wino) * 100%), transparent)',
          border: 'var(--bw) solid var(--winb)',
          boxShadow: 'var(--wshadow)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            height: 46,
            flex: 'none',
            padding: '0 12px 0 16px',
            borderBottom: 'var(--bw) solid var(--line)',
          }}
        >
          <span
            style={{
              fontSize: 'var(--fs-lead)',
              fontWeight: 'var(--fw-strong)',
              color: 'var(--text)',
            }}
          >
            Welcome to Hearthscale
          </span>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--dim)' }}>
            Step {shown + 1} of {steps.length}
          </span>
          <span
            className="hs-hovmut"
            onClick={onClose}
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 30,
              height: 30,
              borderRadius: 'var(--r-ctl)',
              color: 'var(--dim)',
              cursor: 'pointer',
            }}
          >
            <CloseGlyph size={13} />
          </span>
        </div>

        <div
          className="hs-scroll"
          style={{ flex: 1, minHeight: 0, overflow: 'hidden auto', padding: '30px 40px 36px' }}
        >
          <div
            style={{
              maxWidth: 720,
              margin: '0 auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <SettingsTitle title={step.title} />
            {step.body}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flex: 'none',
            padding: '12px 40px 16px',
            borderTop: 'var(--bw) solid var(--line)',
          }}
        >
          {shown > 0 && <SettingsButton label="Back" onClick={() => setAt(shown - 1)} />}
          <span style={{ flex: 1 }} />
          {last ? (
            <SettingsButton strong label="Finish" onClick={finish} />
          ) : (
            <SettingsButton
              label={step.done ? 'Next' : 'Skip'}
              onClick={() => setAt(shown + 1)}
              {...(step.done && { strong: true })}
            />
          )}
        </div>
      </div>
    </div>
  );
}
