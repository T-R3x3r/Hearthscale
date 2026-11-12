/**
 * The sequences the client draws in the walkthrough: its own first run,
 * the account, the sandbox, the sharing of usage data, this device's
 * models and the apps, and an
 * app's introduction, whose cards its manifest declares. Every card draws
 * the control its own surface draws and asks the daemon whether it is
 * already done, so a sequence holds no step of its own and can be left at
 * any point. It writes that it reached its end, and the client's first
 * run records each card the person leaves forward as a usage event.
 */
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppsPicture, HeatmapPicture, ServerPicture } from '@hearthscale/ui/shaders';
import {
  discoverTask,
  manifestKind,
  type AccountState,
  type AppRecord,
  type CatalogModel,
  type HubFile,
  type ModelKind,
  type HubListing,
  type ModelCatalog,
  type OnboardingDownload,
  type SandboxReport,
} from '@hearthscale/contract';
import {
  ChartGlyph,
  ChatIcon,
  CheckGlyph,
  InfoRow,
  ListRow,
  ownLanguages,
  LockClosedGlyph,
  Mark,
  MarketGlyph,
  ModelAvatar,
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
import type { DesktopRecord } from '../../../../shared/telemetry.ts';
import { client } from '../../platform.ts';
import { useAppPicture } from '../appPicture.ts';
import { record } from '../telemetry.ts';
import { accountWords, engineWords, problemWords } from '../words.ts';
import { recommendedBy } from '../settings/ModelRows.tsx';
import { PlatformEvents, usePlatformEvent } from '../../events.ts';

/** A card of the client's first run, as `onboarding_step` names it. */
type OnboardingStep = Extract<DesktopRecord, { event: 'onboarding_step' }>['properties']['step'];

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
    <ListRow
      mark={<ModelAvatar identity={model.identity} server={model.provider} size={24} />}
      title={model.label}
      sub={`${model.role}, ${sizeWords(model.sizeBytes)}${
        model.license && !model.license.commercial
          ? `, ${model.license.name} limits commercial use`
          : ''
      }${model.reason ? `. ${model.reason}` : ''}`}
      actions={
        held ? (
          'On this device'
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

/** This computer's own Server, by its id; the platform always lists it. */
async function localServer(): Promise<string> {
  return (await client.models.servers()).find((server) => server.here)!.id;
}

/** The listings of the repositories a Hugging Face file names, by
 *  repository, and the Server's words why one of them did not read. */
interface HubRead {
  /** The Server that read them, whose pictures the row shows. */
  server: string | null;
  listings: Record<string, HubListing>;
  problem: string | null;
}

/** Reads, once each, the listing of every repository a Hugging Face file
 *  names: its own, which holds the file and its projector, and the
 *  repository of each companion. */
async function readHub(file: HubFile): Promise<HubRead> {
  const repos = [...new Set([file.repo, ...(file.companions ?? []).map((c) => c.repo)])];
  try {
    const server = await localServer();
    const answers = await Promise.allSettled(
      repos.map((repo) => client.models.repository(server, repo)),
    );
    const read: HubRead = { server, listings: {}, problem: null };
    answers.forEach((answer, at) => {
      if (answer.status === 'fulfilled') read.listings[repos[at]!] = answer.value;
      else read.problem ??= engineWords(answer.reason);
    });
    return read;
  } catch (e) {
    return { server: null, listings: {}, problem: engineWords(e) };
  }
}

/** What an introduction card takes for a kind: the file the app's own tool
 *  recommends, where its manifest names one; else the first model Hearthscale
 *  recommends for this computer, by its id; else the first model a search of the
 *  person's first language finds. */
async function bestModel(app: AppRecord, kind: ModelKind): Promise<HubFile | string | null> {
  const server = await localServer();
  if (!app.manifest.models?.[kind]?.recommend) {
    const local = (await client.models.recommended(kind)).find((card) => card.provider === server);
    if (local) return local.id.slice(local.provider.length + 1);
  }
  const task = discoverTask(kind);
  if (!task) return null;
  const language = ownLanguages()[0]!;
  const rows = await client.models.discover(server, { task, sort: 'downloads', language });
  const recommended = await recommendedBy(app, kind, [language], rows);
  const repo = recommended[0]?.repo ?? rows[0]?.repo;
  if (!repo) return null;
  const file = (await client.models.repository(server, repo)).fileToTake;
  return file ? { kind, repo, file } : null;
}

/** The row of a Hugging Face file before its press, as a library row
 *  says it: the name its repository's listing gives the file's model, or
 *  the file's name until that listing reads; then its role and every byte
 *  the press installs, each part by the listing of its own repository: the
 *  file with its shards and its one projector, the projector it names
 *  among several and each companion it names. A part no listing holds
 *  leaves the size out. The Server's words follow where it cannot install
 *  the file, and stand alone where a listing did not read. */
function hubRow(read: HubRead, file: HubFile): { title: string; sub: string } {
  const candidate = read.listings[file.repo]?.candidates.find((c) => c.path === file.file);
  const title = candidate?.name ?? file.file.split('/').pop() ?? file.file;
  if (read.problem !== null) return { title, sub: read.problem };
  const projector =
    file.projector && candidate && candidate.projectorOptions.length > 0
      ? candidate.projectorOptions.find((p) => p.path === file.projector)?.sizeBytes
      : 0;
  const parts = [
    candidate?.sizeBytes,
    projector,
    ...(file.companions ?? []).map(
      (companion) =>
        read.listings[companion.repo]?.companions.find((o) => o.path === companion.file)?.sizeBytes,
    ),
  ];
  const size = parts.every((part): part is number => part !== undefined)
    ? `, ${sizeWords(parts.reduce((sum, part) => sum + part, 0))}`
    : '';
  return {
    title,
    sub: `${candidate?.role ?? file.kind}${size}${candidate?.reason ? `. ${candidate.reason}` : ''}`,
  };
}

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
function AppPicture({ app, content, name }: { app: string; content: string | null; name: string }) {
  const src = useAppPicture(app, content, name);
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
  /** The installs pressed, by card: null while the install is planned,
   *  then the card the model installs as. */
  const [installs, setInstalls] = useState<Record<number, string | null>>({});
  /** The listings each Hugging Face card's row reads, by card, asked once
   *  for every card when the introduction opens. */
  const [hubReads, setHubReads] = useState<Record<number, HubRead>>({});
  const hubAsked = useRef(new Set<number>());
  const [bests, setBests] = useState<Record<number, HubFile | string | null>>({});
  useEffect(() => {
    intro?.cards.forEach((card, at) => {
      const want = card.download;
      if (!want || hubAsked.current.has(at)) return;
      hubAsked.current.add(at);
      const file =
        'best' in want
          ? bestModel(app, want.best).then(
              (found) => {
                setBests((held) => ({ ...held, [at]: found }));
                return found;
              },
              () => {
                setBests((held) => ({ ...held, [at]: null }));
                return null;
              },
            )
          : Promise.resolve(want);
      void file.then(async (found) => {
        if (!found || typeof found === 'string') return;
        const read = await readHub(found);
        setHubReads((held) => ({ ...held, [at]: read }));
      });
    });
  }, [intro]);

  if (!intro) return null;

  /** Installs a card's model on this computer's Server for the app, a
   *  library row by its card or a Hugging Face file, and reads the
   *  library again once the Server took it. */
  const install = async (at: number, target: string | HubFile) => {
    setPullProblem(null);
    setInstalls((held) => ({ ...held, [at]: null }));
    try {
      const { card } = await client.apps.installModel(
        id,
        typeof target === 'string' ? target : { ...target, server: await localServer() },
      );
      setInstalls((held) => ({ ...held, [at]: card }));
      retry();
    } catch (e) {
      setInstalls(({ [at]: _failed, ...rest }) => rest);
      setPullProblem(engineWords(e));
    }
  };
  const problem = pullProblem ?? libraryProblem;

  /** What a card's download names: for `best`, the model found for its
   *  kind, undefined while the search runs and null where none was found. */
  const wantOf = (at: number, asked: OnboardingDownload) => ('best' in asked ? bests[at] : asked);

  /** The row of a card's download: the library's row of the model, or, for
   *  a Hugging Face file the library does not list yet, the row its
   *  repositories' listings make. */
  const downloadRow = (at: number, asked: OnboardingDownload) => {
    const want = wantOf(at, asked);
    if (!want) {
      return (
        <InfoRow title={want === null ? 'No model was found.' : 'Finding a model…'} value={null} />
      );
    }
    if (typeof want === 'string') {
      const model = library?.models.find((m) => m.id === want) ?? null;
      return model ? (
        <ModelRow
          model={model}
          fraction={pulling[cardOf(model)] ?? (installs[at] === null ? 0 : undefined)}
          onDownload={() => void install(at, cardOf(model))}
        />
      ) : (
        <InfoRow title={want} sub="This device's engine does not offer this model." value={null} />
      );
    }
    const card = installs[at];
    const model = card ? (library?.models.find((m) => cardOf(m) === card) ?? null) : null;
    if (model) {
      return (
        <ModelRow
          model={model}
          fraction={pulling[cardOf(model)]}
          onDownload={() => void install(at, want)}
        />
      );
    }
    const read = hubReads[at] ?? { server: null, listings: {}, problem: null };
    const { title, sub } = hubRow(read, want);
    return (
      <ListRow
        mark={
          <ModelAvatar
            identity={
              read.listings[want.repo]?.model.identity ?? {
                publisher: want.repo.split('/')[0]!,
                repository: want.repo,
              }
            }
            {...(read.server && { server: read.server })}
            size={24}
          />
        }
        title={title}
        sub={sub}
        actions={
          at in installs ? (
            `Downloading, ${percentWords(0)}`
          ) : (
            <SettingsButton strong label="Download" onClick={() => void install(at, want)} />
          )
        }
      />
    );
  };

  const cards: WalkthroughCard[] = intro.cards.map((card, at) => ({
    ...(card.image && {
      image: <AppPicture app={id} content={app.content} name={card.image} />,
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
          {downloadRow(at, card.download)}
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
  }));

  return (
    <Walkthrough
      cards={cards}
      index={index}
      onIndex={setIndex}
      onClose={() => {
        // A headless app has nothing to open, so its introduction would come
        // back at each start: **Show introduction** in Settings reopens it.
        if (manifestKind(app.manifest) === 'headless') {
          window.hearthscale.markOnboardingSeen(id, intro.version);
        }
        onClose();
      }}
      onDone={() => {
        // A card's model this computer already holds is the app's as much
        // as one its press downloads: the same install answers its card
        // and makes it the app's model where the app has none. A Hugging
        // Face file shows as held only after its press, which installs it.
        intro.cards.forEach((card, at) => {
          const want = card.download && wantOf(at, card.download);
          if (typeof want !== 'string') return;
          const model = library?.models.find((m) => m.id === want);
          if (model && HELD.has(model.state) && !(at in installs)) {
            client.apps.installModel(id, cardOf(model)).catch((e: unknown) => {
              console.error(`${id}: ${want} did not become its model: ${engineWords(e)}`);
            });
          }
        });
        window.hearthscale.markOnboardingSeen(id, intro.version);
        onClose();
      }}
    />
  );
}

/** The client's own first run. */
export function ClientOnboarding({
  onClose,
  onFinish,
}: {
  onClose: () => void;
  /** The walkthrough's end, past its last card. */
  onFinish: () => void;
}) {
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
  const [at, setAt] = useState<number | null>(null);
  const [showModels, setShowModels] = useState(false);
  // Null until the main process has answered.
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [shareProblem, setShareProblem] = useState<string | null>(null);
  /** The cards the walkthrough recorded leaving. */
  const left = useRef(new Set<OnboardingStep>());

  const readSandbox = useCallback(() => {
    void client
      .hello()
      .then((hello) => setSandbox(hello.sandbox))
      .catch(() => setSandbox(null));
  }, []);
  const readAccount = useCallback(() => {
    void client.account
      .state()
      .then(setAccount)
      .catch(() => setAccount((held) => held ?? null));
  }, []);

  const share = async (on: boolean) => {
    setShareProblem(null);
    try {
      setSharing((await window.hearthscale.telemetry.share(on)).sharing);
    } catch (e) {
      setShareProblem(problemWords(e));
    }
  };

  useEffect(() => {
    readSandbox();
    readAccount();
    void window.hearthscale.telemetry.state().then((state) => setSharing(state.sharing));
  }, [readSandbox, readAccount]);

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

  usePlatformEvent(['account.changed'], readAccount);
  const linking = account?.linking ?? null;

  const link = async () => {
    try {
      window.hearthscale.telemetry.account('onboarding');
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
  /** The step each card is, in the cards' order. */
  const ids: OnboardingStep[] = [];
  const add = (id: OnboardingStep, card: WalkthroughCard) => {
    ids.push(id);
    steps.push(card);
  };

  add('welcome', {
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
      { icon: <TuneGlyph size={28} />, title: 'Models matched to your device' },
    ],
  });
  add('remote', {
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
        text: 'Turn any device into a Server with the standalone installer.',
      },
      {
        icon: <Mark width={26} height={20} />,
        title: 'Hearthscale',
        text: 'Hearthscale includes a Server, so a second device is optional.',
      },
    ],
  });

  add('account', {
    title: 'Link your devices.',
    text: 'Sign in and your devices will find each other.',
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

  add('security', {
    title: 'Privacy and security.',
    text: 'Hearthscale is built for privacy and security.',
    rowLayout: 'open',
    rows: [
      {
        icon: <LockClosedGlyph size={24} />,
        title: 'Know where inputs go',
        text: 'Your inputs stay on this device or your own servers.',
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
                void window.hearthscale.openExternal('https://github.com/microsoft/mxc')
              }
            >
              Microsoft’s MXC sandbox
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
          label="Sandbox"
          settled={sandbox.enforced}
          settledLabel="Enabled"
        />
        {!sandbox.enforced && <FinePrint>{sandbox.status}</FinePrint>}
      </div>
    ) : (
      <Retry message="The command sandbox status is unavailable." onRetry={readSandbox} />
    ),
  });

  add('sharing', {
    title: 'Help us improve Hearthscale.',
    text: 'Share which features you use, how models run, and what hardware they run on. Never your conversations, files or anything you type.',
    rowLayout: 'open',
    body:
      sharing === null ? undefined : (
        <div className="hs-onboarding-body">
          <SwitchRow
            icon={<ChartGlyph size={20} />}
            label="Share usage data"
            on={sharing}
            onFlip={() => void share(!sharing)}
          />
          {shareProblem && <Problem>{shareProblem}</Problem>}
        </div>
      ),
  });

  // A Server older than the api's answer names only what its first run takes.
  const offered = library?.recommendations
    ? library.recommendations.firstInstall.map(({ id }) => id)
    : Object.values(library?.recommended ?? {});
  const taken = Object.values(library?.recommended ?? {});
  const rows = (library?.models ?? []).filter((m) => offered.includes(m.id));
  const takenRows = rows.filter((m) => taken.includes(m.id));
  // The Server asks the api once its text engine is in, and until the
  // answer or the words of its failure arrive it ranks nothing.
  const asking =
    library?.recommendations !== undefined &&
    library.recommendations.problem === undefined &&
    Object.keys(library.recommendations.ranked).length === 0;
  const installing = library?.runtimesInstalling === true || asking;
  const modelsReady =
    !installing && takenRows.length > 0 && takenRows.every((m) => HELD.has(m.state));
  const needsModels =
    libraryProblem !== null || installing || takenRows.some((m) => !HELD.has(m.state));
  // The Server installs its runtimes and asks the api, and raises nothing
  // here, so the card asks again until both are done and at no other time.
  useEffect(() => {
    if (!installing) return;
    const timer = setInterval(readLibrary, 2000);
    return () => clearInterval(timer);
  }, [installing, readLibrary]);
  if (showModels)
    add('models', {
      title: 'Getting your models ready.',
      text: modelsReady
        ? 'Your local models are ready.'
        : 'Finish downloading, or skip to use another Server.',
      nextLabel: modelsReady ? 'Next' : 'Skip',
      body: (
        <>
          {library === null && libraryProblem === null && (
            <Prose>Asking this device&apos;s engine what it holds…</Prose>
          )}
          {libraryProblem !== null && <Retry message={libraryProblem} onRetry={readLibrary} />}
          {installing && rows.length === 0 && <Prose>Setting up this device&apos;s engine…</Prose>}
          {library && !installing && rows.length === 0 && (
            <InfoRow
              title={library.recommendations?.problem ?? 'No model is available on this device.'}
              value={null}
            />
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

  add('apps', {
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
  /** Records leaving the card on screen forward, once for each card: by
   *  its Skip press it is skipped, by any other way forward completed. */
  const leave = () => {
    const step = ids[at];
    const card = steps[at];
    if (!step || !card || left.current.has(step)) return;
    left.current.add(step);
    record({
      event: 'onboarding_step',
      properties: { step, outcome: card.nextLabel === 'Skip' ? 'skipped' : 'completed' },
    });
  };
  return (
    <Walkthrough
      cards={steps}
      // The picture band takes two fifths, so the client's card stands
      // taller than the plate a settings walkthrough draws.
      size={{ width: 520, height: 660 }}
      index={at}
      onIndex={(next) => {
        if (next > at) leave();
        setAt(next);
      }}
      onClose={onClose}
      doneLabel="Finish"
      onDone={() => {
        leave();
        record({ event: 'onboarding_finished', properties: {} });
        window.hearthscale.markOnboardingSeen('client', true);
        onFinish();
      }}
    />
  );
}
