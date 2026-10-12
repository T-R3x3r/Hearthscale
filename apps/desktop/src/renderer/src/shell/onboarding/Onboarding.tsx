/**
 * The sequences the client draws in the walkthrough: its own first run,
 * the account, the sandbox, the performance reports, this device's models
 * and the apps, and an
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
  ModelCatalog,
  SandboxReport,
  TelemetryState,
} from '@hearthscale/contract';
import {
  ChartGlyph,
  ChatIcon,
  CheckGlyph,
  EyeGlyph,
  InfoRow,
  LockClosedGlyph,
  Mark,
  MarketGlyph,
  NetworkGlyph,
  PersonGlyph,
  PlugGlyph,
  SettingsButton,
  ShieldGlyph,
  Toggle,
  TuneGlyph,
  Walkthrough,
  percentWords,
  sizeWords,
  type WalkthroughCard,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { useAppPicture } from '../appPicture.ts';
import { accountWords, engineWords, problemWords } from '../words.ts';
import { PlatformEvents } from '../../events.ts';

/** The states that mean the file is on this computer. */
const HELD = new Set<CatalogModel['state']>(['present', 'loading', 'resident']);

function Prose({ children }: { children: ReactNode }) {
  return <span className="hs-onboarding-prose">{children}</span>;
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
      className={`hs-glassbtn hs-inktext hs-onboarding-row${press ? ' hs-hovink' : ''}`}
      data-ticked={settled ? 'true' : 'false'}
      data-press={press ? 'true' : undefined}
      onClick={press ? onPress : undefined}
    >
      <span className="hs-onboarding-row-mark">{icon}</span>
      <span className="hs-onboarding-row-label">{label}</span>
      {settled && (
        <span className="hs-onboarding-row-done">
          <CheckGlyph size={16} />
          {settledLabel}
        </span>
      )}
    </span>
  );
}

/** One full-width glass row that flips a switch at its end. */
function SwitchRow({
  icon,
  label,
  on,
  onFlip,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  onFlip: () => void;
}) {
  return (
    <span
      className="hs-glassbtn hs-inktext hs-onboarding-row hs-hovink"
      data-press="true"
      onClick={onFlip}
    >
      <span className="hs-onboarding-row-mark">{icon}</span>
      <span className="hs-onboarding-row-label">{label}</span>
      <Toggle checked={on} aria-label={label} />
    </span>
  );
}

/** A quiet line under a press: what the reader may want to know, and
 *  need not. */
function FinePrint({ children }: { children: ReactNode }) {
  return <span className="hs-onboarding-fine">{children}</span>;
}

function Problem({ children }: { children: ReactNode }) {
  return <span className="hs-onboarding-problem">{children}</span>;
}

/** A failure and the press that runs the same act again. */
function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <Problem>{message}</Problem>
      <div className="hs-onboarding-retry">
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
      sub={`${model.role}, ${sizeWords(model.sizeBytes)}${model.reason ? `. ${model.reason}` : ''}`}
      value={
        held ? (
          'On this computer'
        ) : running ? (
          `Downloading, ${percentWords(progress)}`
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

/** This computer's model library while `read` holds, and the share of
 *  each file a download has, kept from the residency frames by card id.
 *  A download's finish arrives on a residency frame, so every frame that
 *  is not a download's reads the library again. */
function useDeviceLibrary(read: boolean): {
  library: ModelCatalog | null;
  problem: string | null;
  pulling: Record<string, number>;
  retry: () => void;
} {
  const subscribe = useContext(PlatformEvents);
  const [library, setLibrary] = useState<ModelCatalog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pulling, setPulling] = useState<Record<string, number>>({});
  const retry = useCallback(() => {
    setProblem(null);
    void client.models
      .device()
      .then(setLibrary)
      .catch((e: unknown) => setProblem(engineWords(e)));
  }, []);
  useEffect(() => {
    if (read) retry();
  }, [read, retry]);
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
        if (read && event.state !== 'downloading') retry();
      }),
    [subscribe, read, retry],
  );
  return { library, problem, pulling, retry };
}

/** A picture out of an app's own package, in the card's picture band. */
function AppPicture({ app, version, name }: { app: string; version: string; name: string }) {
  const src = useAppPicture(app, version, name);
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
  const wanted = (intro?.cards ?? []).some((card) => card.download);
  const { library, problem: libraryProblem, pulling, retry } = useDeviceLibrary(wanted);
  const [pullProblem, setPullProblem] = useState<string | null>(null);

  if (!intro) return null;

  const download = (model: CatalogModel) => {
    setPullProblem(null);
    void client.models.pull(cardOf(model)).catch((e: unknown) => setPullProblem(engineWords(e)));
  };
  const problem = pullProblem ?? libraryProblem;

  const cards: WalkthroughCard[] = intro.cards.map((card) => {
    const model = card.download
      ? (library?.models.find((m) => m.id === card.download) ?? null)
      : null;
    return {
      ...(card.image && {
        image: <AppPicture app={id} version={app.manifest.version} name={card.image} />,
      }),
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
            {problem && (
              <Retry
                message={problem}
                onRetry={() => {
                  setPullProblem(null);
                  retry();
                }}
              />
            )}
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
  // Undefined until the account has answered; null where it could not be
  // read.
  const [account, setAccount] = useState<AccountState | null | undefined>(undefined);
  /** The name on the linked account, once the directory has answered. */
  const [accountName, setAccountName] = useState<string | null>(null);
  const { library, problem: libraryProblem, pulling, retry: readLibrary } = useDeviceLibrary(true);
  const [modelProblem, setModelProblem] = useState<string | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  /** The elevated sandbox step: whether its prompt is up, and what it
   *  answered. */
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [sandboxNote, setSandboxNote] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [showModels, setShowModels] = useState(false);
  // Undefined until this computer's Server has answered.
  const [reports, setReports] = useState<TelemetryState | undefined>(undefined);
  const [reportsProblem, setReportsProblem] = useState<string | null>(null);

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
      setSandboxNote(problemWords(e));
    }
    setSandboxBusy(false);
    readSandbox();
  };
  const readAccount = useCallback(() => {
    void client.account
      .state()
      .then(setAccount)
      .catch(() => setAccount((held) => held ?? null));
  }, []);

  const readReports = useCallback(() => {
    setReportsProblem(null);
    void client.models
      .telemetry()
      .then(setReports)
      .catch((e: unknown) => setReportsProblem(engineWords(e)));
  }, []);
  const share = async (on: boolean) => {
    try {
      setReports(await client.models.shareTelemetry(on));
      setReportsProblem(null);
    } catch (e) {
      setReportsProblem(engineWords(e));
    }
  };

  useEffect(() => {
    readSandbox();
    readAccount();
    readReports();
  }, [readSandbox, readAccount, readReports]);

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
      setAccountProblem(accountWords(e));
    }
    readAccount();
  };

  /** The last row a press asked for, so a failure can be run again. */
  const lastPull = useRef<string | null>(null);
  const download = (card: string) => {
    lastPull.current = card;
    setModelProblem(null);
    void client.models.pull(card).catch((e: unknown) => setModelProblem(engineWords(e)));
  };

  const steps: WalkthroughCard[] = [];

  steps.push({
    image: <HeatmapPicture scale={0.83} />,
    imageTheme: 'dark',
    title: 'Make it Hearthscale.',
    text: 'The simple way to run AI locally and privately.',
    rowLayout: 'grid',
    scrollable: false,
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
          className="hs-onboarding-link"
          onClick={() => void window.hearthscale.openExternal('https://iroh.computer')}
        >
          iroh
        </a>
        , with no port forwarding, VPN or setup required.
      </>
    ),
    rowLayout: 'open',
    scrollable: false,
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
    nextLabel: linked ? 'Next' : 'Skip',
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
      <div className="hs-onboarding-body">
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
              label="Open the approval page"
              settled={false}
              settledLabel="Signed in"
              onPress={() => void window.hearthscale.openExternal(linking)}
            />
            <FinePrint>Waiting for the approval in your browser…</FinePrint>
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
              className="hs-onboarding-link"
              onClick={() =>
                void window.hearthscale.openExternal(
                  'https://github.com/anthropic-experimental/sandbox-runtime',
                )
              }
            >
              Anthropic’s sandbox
            </a>
            , fenced from your system.
          </>
        ),
      },
    ],
    body: sandbox ? (
      <div className="hs-onboarding-body">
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

  steps.push({
    title: 'Help us improve Hearthscale.',
    text: 'Sharing performance data on how local models run on your device helps us better pick and suggest which model you and everyone else should run.',
    rowLayout: 'open',
    rows: [
      {
        icon: <ChartGlyph size={24} />,
        title: 'Data',
        text: 'Weekly: your hardware, the models you used and their speed.',
      },
      {
        icon: <LockClosedGlyph size={24} />,
        title: 'Privacy',
        text: 'Your conversations, files and anything you do are never sent.',
      },
      {
        icon: <EyeGlyph size={24} />,
        title: 'Transparency',
        text: 'Read each report in Settings › Privacy before it is sent.',
      },
    ],
    body: reports ? (
      <div className="hs-onboarding-body">
        <SwitchRow
          icon={<ChartGlyph size={20} />}
          label="Share performance reports"
          on={reports.sharing}
          onFlip={() => void share(!reports.sharing)}
        />
        {reportsProblem !== null && <Problem>{reportsProblem}</Problem>}
      </div>
    ) : reportsProblem !== null ? (
      <Retry message={reportsProblem} onRetry={readReports} />
    ) : undefined,
  });

  const rows = (library?.models ?? []).filter((m) => library?.tierModels.includes(m.id));
  const installing = library?.runtimesInstalling === true;
  const modelsReady = !installing && rows.length > 0 && rows.every((m) => HELD.has(m.state));
  const needsModels = libraryProblem !== null || installing || rows.some((m) => !HELD.has(m.state));
  // The Server installs its runtimes and raises nothing here, so the card
  // asks again while they install and at no other time.
  useEffect(() => {
    if (!installing) return;
    const timer = setInterval(readLibrary, 2000);
    return () => clearInterval(timer);
  }, [installing, readLibrary]);
  if (showModels)
    steps.push({
      title: 'Getting your models ready.',
      text: modelsReady
        ? 'Your local models are ready.'
        : 'Finish downloading, or skip to use another Server.',
      nextLabel: modelsReady ? 'Next' : 'Skip',
      body: (
        <>
          {library === null && libraryProblem === null && (
            <Prose>Asking this computer&apos;s engine what it holds…</Prose>
          )}
          {libraryProblem !== null && <Retry message={libraryProblem} onRetry={readLibrary} />}
          {installing && rows.length === 0 && (
            <Prose>Setting up this computer&apos;s engine…</Prose>
          )}
          {library && !installing && rows.length === 0 && (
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
    rows: [
      {
        icon: <MarketGlyph size={24} />,
        title: 'Apps',
        text: 'AI tools of every kind, running on your local models.',
      },
      {
        icon: <PlugGlyph size={24} />,
        title: 'Connectors',
        text: 'Give apps more tools through MCP servers.',
      },
    ],
  });

  const allRead =
    sandbox !== undefined && account !== undefined && (library !== null || libraryProblem !== null);
  useEffect(() => {
    if (at !== null || !allRead) return;
    setShowModels(needsModels);
    setAt(0);
  }, [at, allRead, needsModels]);

  if (at === null) return null;
  return (
    <Walkthrough
      cards={steps}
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
