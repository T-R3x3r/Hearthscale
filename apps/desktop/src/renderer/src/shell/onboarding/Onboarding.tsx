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
import { AppsPicture, HeatmapPicture, ServerPicture } from '@hearthscale/ui/shaders';
import type {
  AccountState,
  AppCatalogEntry,
  CatalogModel,
  ModelCatalog,
  SandboxCapabilities,
} from '@hearthscale/contract';
import {
  ChatIcon,
  InfoRow,
  TuneGlyph,
  CheckGlyph,
  IntegrationsGlyph,
  LockClosedGlyph,
  Mark,
  MarketGlyph,
  PersonGlyph,
  NetworkGlyph,
  PlugGlyph,
  SettingsButton,
  ShieldGlyph,
  Walkthrough,
  type WalkthroughCard,
} from '@hearthscale/ui';
import {
  getAccount,
  getAccountDirectory,
  getDeviceModels,
  getHello,
  pullModel,
  startAccountLink,
} from '../../api.ts';
import { fetchAppAsset } from '../../appIcons.tsx';
import { PlatformEvents } from '../../events.ts';
import { sandboxEnforced } from '../../levels.ts';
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
  const held = ['present', 'loading', 'resident'].includes(model.state);
  const running = model.state === 'downloading' || fraction !== undefined;
  const progress =
    fraction ??
    (model.progress?.totalBytes ? model.progress.receivedBytes / model.progress.totalBytes : 0);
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
export function ClientOnboarding({ onClose }: { onClose: () => void }) {
  // Undefined until `hello` has answered; null where the machine reports
  // no sandbox at all.
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null | undefined>(undefined);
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

  const readSandbox = useCallback(() => {
    void getHello()
      .then((hello) => setSandbox(hello.sandbox ?? null))
      .catch(() => setSandbox(null));
  }, []);
  const enableSandbox = async () => {
    setSandboxBusy(true);
    const outcome = await window.hearthscale.sandboxSetup();
    setSandboxNote(outcome.status);
    setSandboxBusy(false);
    readSandbox();
  };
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
        if (event.type === 'model/residency' && event.state !== 'downloading') readLibrary();
      }),
    [subscribe, readLibrary],
  );

  const linked = account?.linked === true;
  useEffect(() => {
    if (!linked) return;
    let live = true;
    void getAccountDirectory().then((listing) => {
      if (live && typeof listing !== 'string') setAccountName(listing.account.name);
    });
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
      {
        icon: <MarketGlyph size={28} />,
        title: 'AI apps that get things done',
      },
      {
        icon: <NetworkGlyph size={28} />,
        title: 'Local or remote AI. No network setup.',
      },
      {
        icon: <LockClosedGlyph size={28} />,
        title: 'Keep data and execution on-device',
      },
      {
        icon: <TuneGlyph size={28} />,
        title: 'Models matched to your machine',
      },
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
            sandboxEnforced(sandbox)
              ? 'Sandbox'
              : sandboxBusy
                ? 'Waiting for the administrator prompt…'
                : 'Enable the sandbox (Needs administrator rights)'
          }
          settled={sandboxEnforced(sandbox)}
          settledLabel="Enabled"
          onPress={
            window.hearthscale.platform === 'win32' && !sandboxBusy
              ? () => void enableSandbox()
              : undefined
          }
        />
        {sandboxNote !== null ? (
          <FinePrint>{sandboxNote} A restart of Hearthscale applies it.</FinePrint>
        ) : (
          !sandboxEnforced(sandbox) &&
          window.hearthscale.platform !== 'win32' && <FinePrint>{sandbox.status}</FinePrint>
        )}
      </div>
    ) : (
      <Retry message="The command sandbox status is unavailable." onRetry={readSandbox} />
    ),
  });

  const rows = (library?.models ?? []).filter((m) => library?.tierModels.includes(m.id));
  const modelsReady =
    rows.length > 0 && rows.every((m) => ['present', 'loading', 'resident'].includes(m.state));
  const needsModels =
    libraryProblem !== null ||
    rows.some((m) => !['present', 'loading', 'resident'].includes(m.state));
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
    image: <AppsPicture />,
    imageTheme: 'dark',
    title: 'Make it yours.',
    text: 'A toolbox you can make into whatever you want.',
    rowLayout: 'open',
    scrollable: false,
    done: false,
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
