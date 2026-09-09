/**
 * The sequences the client draws in the walkthrough: its own first run —
 * the sandbox, an account, a model and the app that talks to it — and an
 * app's introduction, whose cards its manifest declares.
 *
 * Every card draws the control its own surface draws and asks the product
 * whether it is already done, so a sequence holds no step of its own and
 * can be left at any point. The one thing it writes is that it reached its
 * end.
 */
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  AccountState,
  AppCatalogEntry,
  CatalogModel,
  MarketEntry,
  ModelCatalog,
  SandboxCapabilities,
} from '@hearthscale/contract';
import {
  ChatIcon,
  InfoRow,
  SettingsButton,
  SettingsSection,
  Walkthrough,
  type WalkthroughCard,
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
import { fetchAppAsset } from '../../appIcons.tsx';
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
        padding: '10px 2px 2px',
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

/** One curated row and the press that pulls it, as the dashboard and an
 *  app's Model row draw it. */
function ModelRow({
  model,
  fraction,
  onDownload,
}: {
  model: CatalogModel;
  /** The share of the file this computer has, while it is coming down. */
  fraction: number | undefined;
  onDownload: () => void;
}) {
  const held = model.state === 'present' || model.state === 'resident';
  const running = model.state === 'downloading' || fraction !== undefined;
  return (
    <InfoRow
      title={model.name}
      sub={`${model.role} · ${formatGigabytes(model.sizeBytes)}${
        model.reason ? ` · ${model.reason}` : ''
      }`}
      value={
        held ? (
          'On this computer'
        ) : running ? (
          `Downloading · ${Math.round((fraction ?? 0) * 100)}%`
        ) : model.state === 'unavailable' ? null : (
          <SettingsButton strong label="Download" onClick={onDownload} />
        )
      }
    />
  );
}

/** The share of each file a download has, kept from the residency frames. */
function usePulls(): Record<string, number> {
  const subscribe = useContext(PlatformEvents);
  const [pulling, setPulling] = useState<Record<string, number>>({});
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
      }),
    [subscribe],
  );
  return pulling;
}

/** A picture out of an app's own folder, in the card's picture band. */
function AppPicture({ app, name }: { app: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void fetchAppAsset(app, name).then((answer) => {
      if (live) setSrc(answer);
    });
    return () => {
      live = false;
    };
  }, [app, name]);
  return src ? (
    <img
      src={src}
      alt=""
      style={{ maxWidth: '100%', maxHeight: '100%', width: 'auto', objectFit: 'contain' }}
    />
  ) : null;
}

/** An app's own introduction: the cards its manifest declares, drawn once
 *  after it is enabled and again whenever the sequence's version rises. */
export function AppOnboarding({ app, onClose }: { app: AppCatalogEntry; onClose: () => void }) {
  const intro = app.manifest.onboarding;
  const id = app.manifest.id;
  const [index, setIndex] = useState(0);
  const [library, setLibrary] = useState<ModelCatalog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const pulling = usePulls();
  const wanted = (intro?.cards ?? []).some((card) => card.download);

  const readLibrary = useCallback(() => {
    setProblem(null);
    void getDeviceModels()
      .then(setLibrary)
      .catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => {
    if (wanted) readLibrary();
  }, [wanted, readLibrary]);

  if (!intro) return null;

  const download = (model: CatalogModel) => {
    setProblem(null);
    void pullModel(`${model.provider}/${model.id}`).catch((e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      setProblem(unreachable(message) ? OFFLINE_LINE : message);
    });
  };

  const cards: WalkthroughCard[] = intro.cards.map((card) => {
    const model = card.download
      ? (library?.models.find((m) => m.id === card.download) ?? null)
      : null;
    return {
      ...(card.image && { image: <AppPicture app={id} name={card.image} /> }),
      title: card.title,
      ...(card.text && { text: card.text }),
      ...(card.rows && {
        rows: card.rows.map((row) => ({
          icon: <ChatIcon name={row.icon} size={22} />,
          title: row.title,
          text: row.text,
        })),
      }),
      ...(card.download && {
        body: (
          <>
            {model ? (
              <ModelRow
                model={model}
                fraction={pulling[model.id]}
                onDownload={() => download(model)}
              />
            ) : (
              <InfoRow
                title={card.download}
                sub="This computer's engine does not offer this model."
                value={null}
              />
            )}
            {problem && <Retry message={problem} onRetry={readLibrary} />}
          </>
        ),
      }),
    };
  });

  return (
    <Walkthrough
      cards={cards}
      index={index}
      onIndex={setIndex}
      onClose={onClose}
      onDone={() => {
        window.hearthscale.markOnboardingSeen(id, intro.version);
        onClose();
      }}
    />
  );
}

/** The client's own first run. */
export function ClientOnboarding({
  onClose,
  onAppsChanged,
}: {
  onClose: () => void;
  /** An app installed or enabled here belongs in the rail at once. */
  onAppsChanged: () => void;
}) {
  // Undefined until `hello` has answered; null where the machine reports
  // no sandbox at all.
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [library, setLibrary] = useState<ModelCatalog | null>(null);
  const [libraryProblem, setLibraryProblem] = useState<string | null>(null);
  const [entries, setEntries] = useState<MarketEntry[] | null>(null);
  const [apps, setApps] = useState<AppCatalogEntry[] | null>(null);
  const [modelProblem, setModelProblem] = useState<string | null>(null);
  const [appProblem, setAppProblem] = useState<string | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const pulling = usePulls();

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

  // A download's finish arrives on the residency frame, and an install
  // reaches the catalogue after the call that started it has answered: both
  // are read again when the frame that carries them lands.
  const subscribe = useContext(PlatformEvents);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'model/residency' && event.state !== 'downloading') readLibrary();
        if (
          event.type === 'app/enabled' ||
          event.type === 'app/disabled' ||
          event.type === 'app/changed'
        ) {
          readApps();
        }
      }),
    [subscribe, readLibrary, readApps],
  );

  // The approval happens in a browser and raises nothing here, so the card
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
    // last answer the card asks for.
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

  /** Each card, and whether the product already holds what it offers. */
  const steps: (WalkthroughCard & { done: boolean })[] = [];

  // The elevated card exists only where there is a sandbox to provision:
  // no macOS or Linux install has one, and there the card is absent rather
  // than present and refusing.
  if (sandbox && window.hearthscale.platform === 'win32') {
    steps.push({
      title: 'Command sandbox',
      text: 'Hearthscale can hold what a command writes and what it reaches. Setting that up asks for administrator rights once.',
      done: sandboxEnforced(sandbox),
      body: (
        <>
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
    text: 'An account makes it easy to set up remote compute on another computer.',
    done: account?.linked === true,
    body: (
      <>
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
          <div style={{ padding: '14px 2px 0' }}>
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
    ...(library && {
      text: `This computer takes the ${library.tier} set: ${formatGigabytes(library.tierBytes)}.`,
    }),
    done: rows.some((m) => m.role === 'chat' && (m.state === 'present' || m.state === 'resident')),
    body: (
      <>
        {library === null && libraryProblem === null && (
          <Prose>Asking this computer&apos;s engine what it holds…</Prose>
        )}
        {libraryProblem !== null && (
          <Retry message={libraryLine(libraryProblem)} onRetry={readLibrary} />
        )}
        {library && rows.length === 0 && (
          <InfoRow title="This computer's engine offers no model." value={null} />
        )}
        {rows.map((m) => (
          <ModelRow
            key={m.id}
            model={m}
            fraction={pulling[m.id]}
            onDownload={() => download(m.id, m.provider)}
          />
        ))}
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
    ),
  });

  steps.push({
    title: offer ? `Install ${offer.name}` : 'Install an app',
    ...(offer && {
      text: `${offer.description} It is an app like any other, and the Marketplace is where an app comes from.`,
    }),
    done: installed?.state === 'enabled',
    body:
      offer === null ? (
        <Retry message={OFFLINE_LINE} onRetry={readMarket} />
      ) : (
        <>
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
              <div style={{ padding: '14px 2px 0' }}>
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

  // The sequence opens at the first card this computer has not answered,
  // and at the last one when it has answered them all. Where it opens is
  // decided once: a card answered while it is on screen does not move the
  // dialog out from under the press that answered it.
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

  if (at === null) return null;
  return (
    <Walkthrough
      cards={steps.map(({ done, ...card }) => ({ ...card, nextLabel: done ? 'Next' : 'Skip' }))}
      index={at}
      onIndex={setAt}
      onClose={onClose}
      onDone={() => {
        window.hearthscale.markOnboardingSeen('client', true);
        onClose();
      }}
    />
  );
}
