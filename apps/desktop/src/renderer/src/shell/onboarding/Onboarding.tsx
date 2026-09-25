/**
 * The sequences the client draws in the walkthrough: its own first run,
 * the account, the sandbox, this device's models and the apps, and an
 * app's introduction, whose cards its manifest declares. Every card draws
 * the control its own surface draws and asks the daemon whether it is
 * already done, so a sequence holds no step of its own and can be left at
 * any point. The one thing it writes is that it reached its end.
 */
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppsPicture, HeatmapPicture, ServerPicture } from '@hearthscale/ui/shaders';
import type {
  AccountState,
  AppRecord,
  CatalogModel,
  MarketEntry,
  ModelCatalog,
  SandboxReport,
} from '@hearthscale/contract';
import {
  ChatIcon,
  CheckGlyph,
  InfoRow,
  IntegrationsGlyph,
  LockClosedGlyph,
  Mark,
  MarketGlyph,
  MarketMark,
  NetworkGlyph,
  PersonGlyph,
  PlugGlyph,
  SettingsButton,
  ShieldGlyph,
  TuneGlyph,
  Walkthrough,
  type WalkthroughCard,
} from '@hearthscale/ui';
import { client, servedUrl } from '../../platform.ts';
import { PlatformEvents } from '../../events.ts';

const gigabytes = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** The states that mean the file is on this computer. */
const HELD = new Set<CatalogModel['state']>(['present', 'loading', 'resident']);

const words = (e: unknown): string => (e instanceof Error ? e.message : String(e));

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

/** One full-width glass row: the press that starts an act, with a glyph
 *  and a strong label, or the settled row that says the act is done, with
 *  a check and a word for it on the right. */
function GlassRow({
  icon,
  label,
  settled,
  settledLabel,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  settled: boolean;
  settledLabel: string;
  onPress?: (() => void) | undefined;
}) {
  const press = !settled && onPress !== undefined;
  return (
    <span
      className={`hs-glassbtn hs-inktext${press ? ' hs-hovink' : ''}`}
      data-ticked={settled ? 'true' : 'false'}
      onClick={press ? onPress : undefined}
      style={{
        minHeight: 48,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '10px 16px',
        fontSize: 'var(--fs-md)',
        fontWeight: press ? 'var(--fw-strong)' : 'inherit',
        cursor: press ? 'pointer' : 'default',
        userSelect: 'none',
      }}
    >
      <span style={{ flex: 'none', display: 'grid', placeItems: 'center' }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      {settled && (
        <span
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 'var(--fs-row)',
            color: 'var(--accent)',
          }}
        >
          <CheckGlyph size={16} />
          {settledLabel}
        </span>
      )}
    </span>
  );
}

/** A quiet line under a press: what the reader may want to know, and
 *  need not. */
function FinePrint({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontSize: 'var(--fs-row)', color: 'var(--dim)', textAlign: 'center' }}>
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

/** One library row and the press that pulls it. */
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
  const held = HELD.has(model.state);
  const running = model.state === 'downloading' || fraction !== undefined;
  const progress =
    fraction ??
    (model.progress?.totalBytes ? model.progress.receivedBytes / model.progress.totalBytes : 0);
  return (
    <InfoRow
      title={model.name}
      sub={`${model.role} · ${gigabytes(model.sizeBytes)}${model.reason ? ` · ${model.reason}` : ''}`}
      value={
        held ? (
          'On this computer'
        ) : running ? (
          `Downloading · ${Math.round(progress * 100)}%`
        ) : model.state === 'unavailable' ? null : (
          <SettingsButton
            strong
            label={model.state === 'failed' ? 'Retry download' : 'Download'}
            onClick={onDownload}
          />
        )
      }
    />
  );
}

/** The card id a library row pulls under. */
const cardOf = (model: CatalogModel): string => `${model.provider}/${model.id}`;

/** The share of each file a download has, kept from the residency frames
 *  by card id. */
function usePulls(): Record<string, number> {
  const subscribe = useContext(PlatformEvents);
  const [pulling, setPulling] = useState<Record<string, number>>({});
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== 'model.residency') return;
        setPulling((held) => {
          const next = { ...held };
          if (event.state === 'downloading' && event.progress?.totalBytes) {
            next[event.model] = event.progress.receivedBytes / event.progress.totalBytes;
          } else delete next[event.model];
          return next;
        });
      }),
    [subscribe],
  );
  return pulling;
}

/** A picture out of an app's own package, in the card's picture band. */
function AppPicture({ app, name }: { app: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void servedUrl(`/apps/${app}/ui/${name}`)
      .then((url) => {
        if (live) setSrc(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => {});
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
export function AppOnboarding({ app, onClose }: { app: AppRecord; onClose: () => void }) {
  const intro = app.manifest.onboarding;
  const id = app.manifest.id;
  const [index, setIndex] = useState(0);
  const [library, setLibrary] = useState<ModelCatalog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const pulling = usePulls();
  const wanted = (intro?.cards ?? []).some((card) => card.download);

  const readLibrary = useCallback(() => {
    setProblem(null);
    void client.models
      .device()
      .then(setLibrary)
      .catch((e: unknown) => setProblem(words(e)));
  }, []);
  useEffect(() => {
    if (wanted) readLibrary();
  }, [wanted, readLibrary]);

  if (!intro) return null;

  const download = (model: CatalogModel) => {
    setProblem(null);
    void client.models.pull(cardOf(model)).catch((e: unknown) => setProblem(words(e)));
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
                fraction={pulling[cardOf(model)]}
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
export function ClientOnboarding({ onClose }: { onClose: () => void }) {
  // Undefined until `hello` has answered; null where the daemon could not
  // be asked.
  const [sandbox, setSandbox] = useState<SandboxReport | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountState | null>(null);
  /** The name on the linked account, once the directory has answered. */
  const [accountName, setAccountName] = useState<string | null>(null);
  const [library, setLibrary] = useState<ModelCatalog | null>(null);
  const [libraryProblem, setLibraryProblem] = useState<string | null>(null);
  const [modelProblem, setModelProblem] = useState<string | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  /** The elevated sandbox step: whether its prompt is up, and what it
   *  answered. */
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [sandboxNote, setSandboxNote] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [showModels, setShowModels] = useState(false);
  const pulling = usePulls();
  /** The catalogue's entries marked for a first run, and which of them
   *  this computer already holds. */
  const [offered, setOffered] = useState<MarketEntry[]>([]);
  const [held, setHeld] = useState<Set<string>>(new Set());
  const [installing, setInstalling] = useState<Record<string, string>>({});
  // The daemon fetches the catalogue only for what it installed, and a
  // first run installed nothing: the offers come from a fetch of their
  // own, and read what the fetch answered even when it failed.
  const readOffers = useCallback(() => {
    void client.market
      .refresh()
      .catch(() => undefined)
      .then(() => client.market.list())
      .then((listing) =>
        setOffered(
          listing.entries.filter((e) => e.kind !== 'theme' && e.recommendedAtFirstRun === true),
        ),
      )
      .catch(() => {});
    void Promise.all([client.apps.list(), client.connectors.list()])
      .then(([apps, connectors]) =>
        setHeld(new Set([...apps.map((a) => a.id), ...connectors.map((c) => c.config.id)])),
      )
      .catch(() => {});
  }, []);
  useEffect(readOffers, [readOffers]);
  const installOffer = (id: string) => {
    setInstalling((m) => ({ ...m, [id]: 'Installing…' }));
    void client.market.install(id).catch((e: unknown) => {
      setInstalling((m) => ({ ...m, [id]: words(e) }));
    });
  };

  const readSandbox = useCallback(() => {
    void client
      .hello()
      .then((hello) => setSandbox(hello.sandbox))
      .catch(() => setSandbox(null));
  }, []);
  const enableSandbox = async () => {
    setSandboxBusy(true);
    try {
      const outcome = await client.sandbox.setup();
      setSandboxNote(outcome.status);
    } catch (e) {
      setSandboxNote(words(e));
    }
    setSandboxBusy(false);
    readSandbox();
  };
  const readAccount = useCallback(() => {
    void client.account
      .state()
      .then(setAccount)
      .catch(() => {});
  }, []);
  const readLibrary = useCallback(() => {
    setLibraryProblem(null);
    void client.models
      .device()
      .then(setLibrary)
      .catch((e: unknown) => setLibraryProblem(words(e)));
  }, []);

  useEffect(() => {
    readSandbox();
    readAccount();
    readLibrary();
  }, [readSandbox, readAccount, readLibrary]);

  // A download's finish arrives on the residency frame, so the library is
  // read again when the frame that carries it lands.
  const subscribe = useContext(PlatformEvents);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'model.residency' && event.state !== 'downloading') readLibrary();
        if (
          event.type === 'app.changed' ||
          event.type === 'connector.changed' ||
          event.type === 'market.changed'
        ) {
          readOffers();
        }
        if (event.type === 'market.install') {
          setInstalling((m) => {
            const next = { ...m };
            if (event.phase === 'installed') delete next[event.id];
            else if (event.phase === 'failed')
              next[event.id] = event.error ?? 'The install failed.';
            return next;
          });
          if (event.phase === 'installed') readOffers();
        }
      }),
    [subscribe, readLibrary, readOffers],
  );

  const linked = account?.linked === true;
  useEffect(() => {
    if (!linked) return;
    let live = true;
    void client.account
      .directory()
      .then((listing) => {
        if (live) setAccountName(listing.account.name);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [linked]);

  // The approval happens in a browser and raises nothing here, so the card
  // asks again while a link is in flight and at no other time.
  const linking = account?.linking ?? null;
  useEffect(() => {
    if (!linking) return;
    const timer = setInterval(readAccount, 2000);
    return () => clearInterval(timer);
  }, [linking, readAccount]);

  const link = async () => {
    try {
      const started = await client.account.link();
      setAccountProblem(null);
      void window.hearthscale.openExternal(started.linking);
    } catch (e) {
      setAccountProblem(words(e));
    }
    readAccount();
  };

  /** The last row a press asked for, so a failure can be run again. */
  const lastPull = useRef<string | null>(null);
  const download = (card: string) => {
    lastPull.current = card;
    setModelProblem(null);
    void client.models.pull(card).catch((e: unknown) => setModelProblem(words(e)));
  };

  /** Each card, and whether the product already holds what it offers. An
   *  introduction card holds nothing and is never done, so a first run
   *  opens on it. */
  const steps: (WalkthroughCard & { done: boolean })[] = [];

  steps.push({
    image: <HeatmapPicture scale={0.83} />,
    imageTheme: 'dark',
    title: 'Make it Hearthscale.',
    text: 'The simple way to run AI locally and privately.',
    rowLayout: 'grid',
    scrollable: false,
    done: false,
    nextLabel: 'Next',
    rows: [
      { icon: <MarketGlyph size={28} />, title: 'AI apps that get things done' },
      { icon: <NetworkGlyph size={28} />, title: 'Local or remote AI. No network setup.' },
      { icon: <LockClosedGlyph size={28} />, title: 'Keep data and execution on-device' },
      { icon: <TuneGlyph size={28} />, title: 'Models matched to your machine' },
    ],
  });
  steps.push({
    image: <ServerPicture />,
    imageTheme: 'dark',
    title: 'Encrypted, anywhere.',
    text: (
      <>
        Connected end to end by{' '}
        <a
          onClick={() => void window.hearthscale.openExternal('https://iroh.computer')}
          style={{
            cursor: 'pointer',
            color: 'inherit',
            textDecoration: 'underline',
            textUnderlineOffset: 3,
          }}
        >
          iroh
        </a>
        , with no port forwarding, VPN or setup required.
      </>
    ),
    rowLayout: 'open',
    scrollable: false,
    done: false,
    nextLabel: 'Next',
    rows: [
      {
        icon: <Mark width={26} height={20} mono />,
        title: 'Hearthscale Server',
        text: 'Turn any computer into a Server with the standalone installer.',
      },
      {
        icon: <Mark width={26} height={20} />,
        title: 'Hearthscale',
        text: 'This app has a Server built in, so a second computer is optional.',
      },
    ],
  });

  steps.push({
    title: 'Link your computers.',
    text: 'Sign in and your computers will find each other.',
    rowLayout: 'open',
    done: linked,
    rows: [
      {
        icon: <NetworkGlyph size={24} />,
        title: 'Find your Servers',
        text: 'Discover your Servers over your network, or anywhere on earth.',
      },
      {
        icon: <ShieldGlyph size={24} />,
        title: 'Only devices you approve',
        text: 'Servers only serve models to devices you approve.',
      },
    ],
    body: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 0 0' }}>
        {linked ? (
          <GlassRow
            icon={<PersonGlyph size={20} />}
            label={accountName ?? 'Your account'}
            settled
            settledLabel="Signed in"
          />
        ) : linking ? (
          <>
            <GlassRow
              icon={<PersonGlyph size={20} />}
              label="Re-open the approval page"
              settled={false}
              settledLabel="Signed in"
              onPress={() => void window.hearthscale.openExternal(linking)}
            />
            <FinePrint>Waiting for approval in your browser…</FinePrint>
          </>
        ) : (
          <>
            <GlassRow
              icon={<PersonGlyph size={20} />}
              label="Sign in or create an account"
              settled={false}
              settledLabel="Signed in"
              onPress={() => void link()}
            />
            <FinePrint>Optional. Downloaded models work here without an account.</FinePrint>
          </>
        )}
        {accountProblem && <Problem>{accountProblem}</Problem>}
      </div>
    ),
  });

  steps.push({
    title: 'Privacy and security.',
    text: 'Hearthscale is built with privacy & security at its core.',
    rowLayout: 'open',
    done: false,
    nextLabel: 'Next',
    rows: [
      {
        icon: <LockClosedGlyph size={24} />,
        title: 'Know where inputs go',
        text: 'Your inputs stay on this computer and/or your own servers.',
      },
      {
        icon: <PlugGlyph size={24} />,
        title: 'Control app access',
        text: 'Third-party apps run behind permissions and approvals you control.',
      },
      {
        icon: <ShieldGlyph size={24} />,
        title: 'Sandbox',
        text: (
          <>
            Commands run in{' '}
            <a
              onClick={() =>
                void window.hearthscale.openExternal(
                  'https://github.com/anthropic-experimental/sandbox-runtime',
                )
              }
              style={{
                cursor: 'pointer',
                color: 'inherit',
                textDecoration: 'underline',
                textUnderlineOffset: 3,
              }}
            >
              Anthropic’s sandbox
            </a>
            , fenced from your system.
          </>
        ),
      },
    ],
    body: sandbox ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 0 0' }}>
        <GlassRow
          icon={<ShieldGlyph size={20} />}
          label={
            sandbox.enforced
              ? 'Sandbox'
              : sandboxBusy
                ? 'Waiting for the administrator prompt…'
                : 'Enable the sandbox (Needs administrator rights)'
          }
          settled={sandbox.enforced}
          settledLabel="Enabled"
          onPress={
            window.hearthscale.platformName === 'win32' && !sandboxBusy
              ? () => void enableSandbox()
              : undefined
          }
        />
        {sandboxNote !== null ? (
          <FinePrint>{sandboxNote} A restart of Hearthscale applies it.</FinePrint>
        ) : (
          !sandbox.enforced &&
          window.hearthscale.platformName !== 'win32' && <FinePrint>{sandbox.status}</FinePrint>
        )}
      </div>
    ) : (
      <Retry message="The command sandbox status is unavailable." onRetry={readSandbox} />
    ),
  });

  const rows = (library?.models ?? []).filter((m) => library?.tierModels.includes(m.id));
  const modelsReady = rows.length > 0 && rows.every((m) => HELD.has(m.state));
  const needsModels = libraryProblem !== null || rows.some((m) => !HELD.has(m.state));
  if (showModels)
    steps.push({
      title: 'Getting your models ready.',
      text: modelsReady
        ? 'Your local models are ready.'
        : 'Finish downloading, or skip to use another Server.',
      done: modelsReady,
      body: (
        <>
          {library === null && libraryProblem === null && (
            <Prose>Asking this computer&apos;s engine what it holds…</Prose>
          )}
          {libraryProblem !== null && <Retry message={libraryProblem} onRetry={readLibrary} />}
          {library && rows.length === 0 && (
            <InfoRow title="This computer's engine offers no model." value={null} />
          )}
          {rows.map((m) => (
            <ModelRow
              key={m.id}
              model={m}
              fraction={pulling[cardOf(m)]}
              onDownload={() => download(cardOf(m))}
            />
          ))}
          {modelProblem && (
            <Retry
              message={modelProblem}
              onRetry={() => {
                if (lastPull.current) download(lastPull.current);
              }}
            />
          )}
        </>
      ),
    });

  steps.push({
    image: <AppsPicture />,
    imageTheme: 'dark',
    title: 'Make it yours.',
    text: 'A toolbox you can make into whatever you want.',
    rowLayout: 'open',
    scrollable: false,
    done: false,
    ...(offered.length > 0 && {
      body: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 0 0' }}>
          {offered.map((entry) => (
            <GlassRow
              key={entry.id}
              icon={<MarketMark entry={entry} size={20} />}
              label={
                held.has(entry.id) ? entry.name : (installing[entry.id] ?? `Install ${entry.name}`)
              }
              settled={held.has(entry.id)}
              settledLabel="Installed"
              onPress={
                installing[entry.id] === undefined ? () => installOffer(entry.id) : undefined
              }
            />
          ))}
        </div>
      ),
    }),
    rows: [
      {
        icon: <MarketGlyph size={24} />,
        title: 'Apps',
        text: 'AI tools of every kind, running on your local models.',
      },
      {
        icon: <IntegrationsGlyph size={24} />,
        title: 'Plugins',
        text: 'Add tools and abilities that any app can use.',
      },
      {
        icon: <PlugGlyph size={24} />,
        title: 'Connectors',
        text: 'Give apps access to your files, browser and MCP servers.',
      },
    ],
  });

  const allRead =
    sandbox !== undefined && account !== null && (library !== null || libraryProblem !== null);
  useEffect(() => {
    if (at !== null || !allRead) return;
    setShowModels(needsModels);
    setAt(0);
  }, [at, allRead, needsModels]);

  if (at === null) return null;
  return (
    <Walkthrough
      cards={steps.map(({ done, ...card }) => ({
        ...card,
        nextLabel: card.nextLabel ?? (done ? 'Next' : 'Skip'),
      }))}
      // The picture band takes two fifths, so the client's card stands
      // taller than the plate a settings walkthrough draws.
      size={{ width: 520, height: 660 }}
      index={at}
      onIndex={setAt}
      onClose={onClose}
      doneLabel="Finish"
      onDone={() => {
        window.hearthscale.markOnboardingSeen('client', true);
        onClose();
      }}
    />
  );
}
