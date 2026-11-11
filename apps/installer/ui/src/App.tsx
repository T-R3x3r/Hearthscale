/**
 * The installer's window: the walkthrough as the whole of the window
 * under the grab bar. The crate runs the install and emits a `step` for
 * every stage; the window reads the step reached and follows from there,
 * so one that reopens after WebView2 reclaimed it lands where the run is.
 * The product's name, the folder offered and the cards after the last
 * come from the crate too: one renderer serves both downloads.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  BRAND_NAMES,
  BrandMark,
  ModelAvatar,
  PublisherPicturesContext,
  CheckedGlyph,
  CheckGlyph,
  CloseGlyph,
  CopyGlyph,
  FolderPicker,
  GraphicsGlyph,
  MemoryGlyph,
  RestartGlyph,
  SendGlyph,
  SettingsButton,
  UncheckedGlyph,
  Walkthrough,
  limitingLicense,
  modelHeld,
  modelOfferRows,
  useFloatingTips,
  type Brand,
  type WalkthroughCard,
} from '@hearthscale/ui';
import type { CatalogModel, ModelRecommendations } from '@hearthscale/contract';
import { TitleBar } from './TitleBar.tsx';

/** The package's stages, in the order the run walks them. */
const INSTALL = [
  'resolving',
  'downloading',
  'verifying',
  'installing',
  'preparing',
  'surveying',
] as const;
type InstallStage = (typeof INSTALL)[number];

/** A download in flight: what it brings, and its bytes so far. The total
 *  is 0 where the source names no size. */
interface Fetch {
  name: string;
  received: number;
  total: number;
}
interface Device {
  name: string;
  totalMib: number;
}
interface Pack {
  name: string;
  selection: string;
  framework: string;
  make: string;
  bytes: number;
}
/** What the survey found and what the set-up offers to download. */
interface Offer {
  devices: Device[];
  memoryMib: number;
  pack: Pack | null;
  /** The rows of the Server's catalogue and its recommendations. */
  models: CatalogModel[];
  recommendations: ModelRecommendations;
  /** The folder the Server keeps its models in, and the bytes free on its
   *  drive. */
  modelsFolder: string;
  modelsFree: number;
}
/** A folder the models may go into, and the bytes free on its drive. */
interface ModelsPlace {
  path: string;
  free: number;
}
interface Pull {
  id: string;
  name: string;
  identity: CatalogModel['identity'];
  bytes: number;
  received: number;
  state: 'waiting' | 'downloading' | 'present' | 'failed';
  reason?: string;
}

type Step =
  | { stage: 'ready' }
  | { stage: 'resolving' }
  | { stage: 'downloading'; received: number; total: number }
  | { stage: 'verifying' }
  | { stage: 'installing'; fetch: Fetch | null }
  | { stage: 'preparing'; fetch: Fetch | null }
  | { stage: 'surveying' }
  | { stage: 'offering'; offer: Offer }
  | { stage: 'moving'; moved: number; total: number }
  | { stage: 'pack'; pack: Pack; received: number; total: number; note: string | null }
  | { stage: 'pulling'; models: Pull[] }
  | { stage: 'runtimes'; fetch: Fetch | null }
  | { stage: 'starting' }
  | { stage: 'failed'; message: string; at: Stage; retry: boolean };
type Stage = Exclude<Step['stage'], 'failed'>;

/** The name on screen, the folder offered before the run, and the cards
 *  this download walks through after the set-up's. */
interface Product {
  name: string;
  directory: string;
  steps: { title: string; text: string }[];
}

const installWords = (name: string): Record<InstallStage, string> => ({
  resolving: 'Finding the latest version',
  downloading: `Downloading ${name}`,
  verifying: 'Checking the download',
  installing: `Installing ${name}`,
  preparing: 'Preparing the engine',
  surveying: 'Surveying this computer',
});

const megabytes = (bytes: number) => (bytes / 1_000_000).toFixed(1);
/** A fetch's name, and its bytes while it downloads. */
const fetchWords = (fetch: Fetch) =>
  fetch.total > 0 && fetch.received < fetch.total
    ? `${fetch.name}, ${megabytes(fetch.received)} of ${megabytes(fetch.total)} MB`
    : fetch.name;
const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
const mebibytes = (mib: number) => `${Math.round(mib / 1024)} GB`;

/** The card a stage is drawn on. */
const cardOf = (stage: Stage): number => {
  if (stage === 'ready') return 0;
  if ((INSTALL as readonly string[]).includes(stage)) return 1;
  if (stage === 'offering') return 2;
  return 3;
};

/** How far along the package's card a step is: the download is most of
 *  it, then the engine's own fetch. */
const installFraction = (step: Step): number => {
  switch (step.stage) {
    case 'ready':
    case 'resolving':
      return 0.03;
    case 'downloading':
      return 0.05 + 0.55 * (step.total > 0 ? step.received / step.total : 0);
    case 'verifying':
      return 0.62;
    case 'installing':
      return 0.68;
    case 'preparing':
      return (
        0.74 +
        0.2 * (step.fetch && step.fetch.total > 0 ? step.fetch.received / step.fetch.total : 0)
      );
    case 'surveying':
      return 0.96;
    case 'failed':
      return 0;
    default:
      return 1;
  }
};

/** The mark of a graphics make, where the brand marks hold one. */
function makeMark(make: string): ReactNode {
  const brand = make.toLowerCase();
  return brand in BRAND_NAMES ? <BrandMark brand={brand as Brand} size={16} /> : undefined;
}

type RowState = 'done' | 'current' | 'pending' | 'failed';

/** One line of a run's list: the stage's words, and where it stands,
 *  with the maker's mark before the words where there is one. */
function StageRow({
  state,
  mark,
  label,
  detail,
}: {
  state: RowState;
  mark?: ReactNode;
  label: string;
  detail?: string;
}) {
  return (
    <div className="hs-installer-stage" data-state={state}>
      <span className="hs-installer-slot">
        {state === 'done' && <CheckGlyph size={14} />}
        {state === 'failed' && <CloseGlyph size={12} />}
        {(state === 'current' || state === 'pending') && <i className="hs-installer-dot" />}
      </span>
      {mark && <span className="hs-installer-slot">{mark}</span>}
      <span className="hs-installer-label">{label}</span>
      {detail && <span className="hs-installer-detail">{detail}</span>}
    </div>
  );
}

/** One fact of the machine: its mark and its words, in a quiet line. */
function Spec({ icon, value }: { icon: ReactNode; value: string }) {
  return (
    <span className="hs-installer-spec">
      <span className="hs-installer-spec-mark">{icon}</span>
      {value}
    </span>
  );
}

/** One thing the receipt offers, as a glass press with a box at its left:
 *  a press ticks or clears it. A fixed row is ticked and takes no press. */
function PickRow({
  checked,
  fixed,
  mark,
  label,
  detail,
  tip,
  onToggle,
}: {
  checked: boolean;
  fixed?: boolean;
  mark?: ReactNode;
  label: string;
  detail: string;
  tip?: string;
  onToggle?: () => void;
}) {
  const { hover, tip: floating } = useFloatingTips()(label, tip);
  return (
    <span
      className={`hs-glassbtn hs-inktext hs-installer-pick${fixed ? '' : ' hs-hovink'}`}
      data-ticked={checked ? 'true' : 'false'}
      data-fixed={fixed ? 'true' : undefined}
      onClick={fixed ? undefined : onToggle}
      {...hover}
    >
      {floating}
      <span className="hs-installer-tick">
        {checked ? <CheckedGlyph size={16} /> : <UncheckedGlyph size={16} />}
      </span>
      {mark && <span className="hs-installer-slot">{mark}</span>}
      <span className="hs-installer-label">{label}</span>
      <span className="hs-installer-detail">{detail}</span>
    </span>
  );
}

/** One bar of the mark laid on its side: a glass pill, and in it the
 *  mark's two golds, deep at the start and pale at the end, uncovered as
 *  far as the run has got. */
function Bar({ fraction }: { fraction: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div className="hs-installer-bar">
      <div
        className="hs-installer-fill"
        style={{ clipPath: `inset(0 ${100 - percent}% 0 0 round var(--r-pill))` }}
      />
    </div>
  );
}

/** A run's card body: the bar over the list. */
function Run({ fraction, children }: { fraction: number; children: React.ReactNode }) {
  return (
    <div className="hs-installer-run">
      <Bar fraction={fraction} />
      <div className="hs-installer-rows">{children}</div>
    </div>
  );
}

const MODELS_FOLDER_TIP = 'Choose where the models go';

/** What a sent report holds, which the press that sends it names: the
 *  press is the person's consent. */
const REPORT_TIP =
  "Sends Hearthscale this failure with this computer's Windows version and settings, antivirus, processor, memory, free space, graphics and runtime libraries. It names no person and no file.";

/** A failure's sentence; its Retry, where starting again could end
 *  differently; and the failure's report, sent to Hearthscale or copied
 *  as lines. A report that could not be sent or copied says why. */
function Stopped({
  message,
  retry,
  onRetry,
}: {
  message: string;
  retry: boolean;
  onRetry: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { hover, tip } = useFloatingTips()('report', sent ? undefined : REPORT_TIP);
  const send = () => {
    setSending(true);
    setProblem(null);
    void invoke('send_report')
      .then(
        () => setSent(true),
        (cause: unknown) => setProblem(String(cause)),
      )
      .finally(() => setSending(false));
  };
  const copy = () => {
    setProblem(null);
    void invoke<string>('report_lines').then(
      (lines) =>
        navigator.clipboard.writeText(lines).then(
          () => setCopied(true),
          () => setProblem('The details could not be put on the clipboard.'),
        ),
      (cause: unknown) => setProblem(String(cause)),
    );
  };
  return (
    <div className="hs-installer-stopped">
      <span className="hs-installer-stopped-text">{message}</span>
      <div className="hs-installer-stopped-actions">
        {retry && (
          <SettingsButton
            label="Retry"
            strong
            icon={<RestartGlyph size={14} />}
            onClick={onRetry}
          />
        )}
        <span {...hover}>
          <SettingsButton
            label={sent ? 'Report sent' : 'Send report'}
            icon={sent ? <CheckGlyph size={14} /> : <SendGlyph size={14} />}
            disabled={sending || sent}
            onClick={send}
          />
          {tip}
        </span>
        <SettingsButton
          label={copied ? 'Details copied' : 'Copy details'}
          icon={copied ? <CheckGlyph size={14} /> : <CopyGlyph size={14} />}
          onClick={copy}
        />
      </div>
      {problem && (
        <span className="hs-installer-stopped-text" data-tone="bad" role="alert">
          {problem}
        </span>
      )}
    </div>
  );
}

/** The pictures of the Server the run set up, each asked for once. A publisher
 *  the Server knows no picture of shows its brand mark or its initial. */
function useServerPictures() {
  const [held, setHeld] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<string>());
  return useCallback(
    (_server: string | undefined, owner: string) => {
      const key = owner.toLowerCase();
      if (key in held) return held[key] ?? undefined;
      if (!asked.current.has(key)) {
        asked.current.add(key);
        void invoke<string | null>('publisher_picture', { owner }).then((picture) =>
          setHeld((known) => ({ ...known, [key]: picture })),
        );
      }
      return undefined;
    },
    [held],
  );
}

export function App() {
  const pictures = useServerPictures();
  const [step, setStep] = useState<Step>({ stage: 'ready' });
  const [product, setProduct] = useState<Product | null>(null);
  const [directory, setDirectory] = useState('');
  // Why the run cannot install into the folder; undefined while the check
  // is under way.
  const [folderProblem, setFolderProblem] = useState<string | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  // The offer, once the survey has made one, and the window's answer to it.
  const [offer, setOffer] = useState<Offer | null>(null);
  // The ids of the offer's models ticked on the receipt, every absent one
  // to begin with, and the ids the window answered with.
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [accepted, setAccepted] = useState<Set<string> | null>(null);
  // The folder the models go into, the Server's own to begin with; why a
  // folder picked could not be taken; and whether the answer moves them.
  const [place, setPlace] = useState<ModelsPlace | null>(null);
  const [placeProblem, setPlaceProblem] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const selectionLocked = useRef(false);
  const [moveAsked, setMoveAsked] = useState(false);
  // The move as the last moving step stood, kept past it.
  const [lastMove, setLastMove] = useState<{ moved: number; total: number } | null>(null);
  // Why a pack that landed stays unselected, from the step that said so.
  const [packNote, setPackNote] = useState<string | null>(null);
  // The models as the last pulling step listed them, kept past it.
  const [lastPulls, setLastPulls] = useState<Pull[] | null>(null);
  // The bars hold where the run got to when it stops, rather than emptying.
  const [installProgress, setInstallProgress] = useState(0);
  const [setupProgress, setSetupProgress] = useState(0);

  useEffect(() => {
    void invoke<Product>('product').then((read) => {
      setProduct(read);
      setDirectory(read.directory);
    });
  }, []);

  useEffect(() => {
    if (directory === '') return;
    let live = true;
    setFolderProblem(undefined);
    void invoke<string | null>('check_directory', { directory }).then((problem) => {
      if (live) setFolderProblem(problem);
    });
    return () => {
      live = false;
    };
  }, [directory]);

  useEffect(() => {
    let heard = false;
    const stop = listen<Step>('step', (event) => {
      heard = true;
      setStep(event.payload);
    });
    void stop
      .then(() => invoke<Step>('step'))
      .then((reached) => {
        if (!heard) setStep(reached);
      });
    return () => void stop.then((unlisten) => unlisten());
  }, []);

  // The run decides which card is on screen: each stage pulls the window
  // to its card, so a reopened window lands where the run is.
  useEffect(() => {
    if (step.stage === 'failed') return;
    setIndex(cardOf(step.stage));
  }, [step.stage]);

  useEffect(() => {
    if (step.stage === 'offering') {
      selectionLocked.current = false;
      setAccepted(null);
      setOffer(step.offer);
      setChosen(
        new Set(
          modelOfferRows(step.offer)
            .filter(({ model, ticked }) => ticked && !modelHeld(model))
            .map(({ model }) => model.id),
        ),
      );
      setPlace({ path: step.offer.modelsFolder, free: step.offer.modelsFree });
      setPlaceProblem(null);
      setMoveAsked(false);
      setLastMove(null);
      setPackNote(null);
      setLastPulls(null);
    }
    if (step.stage === 'moving') setLastMove({ moved: step.moved, total: step.total });
    if (step.stage === 'pack' && step.note) setPackNote(step.note);
    if (step.stage === 'pulling') setLastPulls(step.models);
    if (step.stage !== 'failed') setInstallProgress(installFraction(step));
  }, [step]);

  const begin = () => void invoke('begin', { directory });
  const browse = () =>
    void invoke<string | null>('pick_directory', { current: directory }).then((picked) => {
      if (picked) setDirectory(picked);
    });
  const browseModels = () => {
    if (!place || selectionLocked.current) return;
    void invoke<ModelsPlace | null>('pick_models_folder', { current: place.path }).then(
      (picked) => {
        if (!picked || selectionLocked.current) return;
        setPlace(picked);
        setPlaceProblem(null);
      },
      (cause: unknown) => {
        if (!selectionLocked.current) setPlaceProblem(String(cause));
      },
    );
  };
  const answer = async (models: Set<string>) => {
    if (!offer || !place || selectionLocked.current) return;
    selectionLocked.current = true;
    setChecking(true);
    setPlaceProblem(null);
    try {
      await invoke('accept', { models: [...models], modelsFolder: place.path });
      setAccepted(models);
      setMoveAsked(place.path !== offer.modelsFolder);
      setIndex(3);
    } catch (error) {
      selectionLocked.current = false;
      setPlaceProblem(String(error));
    } finally {
      setChecking(false);
    }
  };
  const toggle = (id: string) => {
    if (selectionLocked.current) return;
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const close = () => void getCurrentWindow().close();

  const at: Stage = step.stage === 'failed' ? step.at : step.stage;
  const failedAt = (stage: Stage) => step.stage === 'failed' && step.at === stage;

  // The package's list: every stage before the one reached is done, the
  // one reached is current or failed, the rest wait. A step past the card
  // leaves every row done.
  const installReached = (INSTALL as readonly string[]).includes(at)
    ? INSTALL.indexOf(at as InstallStage)
    : INSTALL.length;
  const installRows = INSTALL.map((stage) => {
    const n = INSTALL.indexOf(stage);
    const state: RowState =
      n < installReached
        ? 'done'
        : n > installReached
          ? 'pending'
          : failedAt(stage)
            ? 'failed'
            : 'current';
    const detail =
      stage === 'downloading' && step.stage === 'downloading'
        ? `${megabytes(step.received)} of ${megabytes(step.total)} MB`
        : (stage === 'installing' && step.stage === 'installing' && step.fetch) ||
            (stage === 'preparing' && step.stage === 'preparing' && step.fetch)
          ? fetchWords(step.fetch)
          : undefined;
    return { stage, state, detail };
  });

  // The set-up's list is the offer's rows: the move of the models to the
  // folder chosen, the pack, then the models agreed to, the other engines,
  // then the start. A
  // window that reopens mid-run reads the move and the models from the
  // step that carries them.
  const pack = offer?.pack ?? (step.stage === 'pack' ? step.pack : null);
  const past = (stage: Stage) => {
    const order: Stage[] = ['moving', 'pack', 'pulling', 'runtimes', 'starting'];
    return order.indexOf(at) > order.indexOf(stage);
  };
  const move = step.stage === 'moving' ? { moved: step.moved, total: step.total } : lastMove;
  const moveState: RowState =
    step.stage === 'moving'
      ? 'current'
      : failedAt('moving')
        ? 'failed'
        : past('moving')
          ? 'done'
          : 'pending';
  const rows = offer ? modelOfferRows(offer) : [];
  const pulls: Pull[] | null =
    step.stage === 'pulling'
      ? step.models
      : lastPulls
        ? lastPulls.map((p) =>
            past('pulling') ? { ...p, received: p.bytes, state: 'present' } : p,
          )
        : accepted
          ? rows
              .filter(({ model }) => accepted.has(model.id))
              .map(({ model }) => ({
                id: model.id,
                name: model.label,
                identity: model.identity,
                bytes: model.sizeBytes,
                received: 0,
                state: 'waiting',
              }))
          : null;
  const packState: RowState = !pack
    ? 'pending'
    : step.stage === 'pack'
      ? 'current'
      : failedAt('pack')
        ? 'failed'
        : past('pack')
          ? 'done'
          : 'pending';
  const setupTotal =
    (move?.total ?? 0) + (pack?.bytes ?? 0) + (pulls?.reduce((sum, p) => sum + p.bytes, 0) ?? 0);
  const setupReceived =
    (moveState === 'done' ? (move?.total ?? 0) : (move?.moved ?? 0)) +
    (step.stage === 'pack' ? step.received : packState === 'done' ? (pack?.bytes ?? 0) : 0) +
    (pulls?.reduce((sum, p) => sum + p.received, 0) ?? 0);
  useEffect(() => {
    if (step.stage === 'failed') return;
    // The other engines' bytes are not counted: the bar is full once
    // everything before them is.
    if (step.stage === 'starting' || (step.stage === 'runtimes' && setupTotal === 0))
      setSetupProgress(1);
    else if (cardOf(step.stage) === 3)
      setSetupProgress(setupTotal > 0 ? setupReceived / setupTotal : 0);
  }, [step, setupTotal, setupReceived]);

  const offered = rows.map(({ model }) => model).filter((model) => !modelHeld(model));
  const modelBytes = offered
    .filter((model) => chosen.has(model.id))
    .reduce((sum, model) => sum + model.sizeBytes, 0);
  const toDownload = (offer?.pack?.bytes ?? 0) + modelBytes;
  const allChosen = offered.length > 0 && offered.every((m) => chosen.has(m.id));
  const device = offer?.devices[0];

  const cards: WalkthroughCard[] = product
    ? [
        {
          title: `Install ${product.name}`,
          text: folderProblem ?? 'Choose the install folder.',
          body: <FolderPicker path={directory} label="Choose a folder" onPress={browse} />,
          nextLabel: 'Install',
          nextDisabled: directory.trim() === '' || folderProblem !== null,
        },
        {
          title: `Installing ${product.name}`,
          body: (
            <>
              <Run fraction={installProgress}>
                {installRows.map((row) => (
                  <StageRow
                    key={row.stage}
                    state={row.state}
                    label={installWords(product.name)[row.stage]}
                    detail={row.detail}
                  />
                ))}
              </Run>
              {step.stage === 'failed' && cardOf(step.at) === 1 && (
                <Stopped message={step.message} retry={step.retry} onRetry={begin} />
              )}
            </>
          ),
          // The offer is what the forward press moves to.
          nextDisabled: offer === null,
        },
        {
          title: 'Your setup',
          text:
            placeProblem ??
            (offer && rows.length === 0
              ? (offer.recommendations.problem ??
                'No models are recommended for this device. You can add a model later in the Server settings.')
              : `These models are recommended for this device. You can skip them if another device runs ${product.name} Server for you. You can add any model later in the Server settings.`),
          body: offer ? (
            <div className="hs-installer-offer">
              <div className="hs-installer-specs">
                <Spec
                  icon={<GraphicsGlyph size={14} />}
                  value={device ? device.name : 'No graphics device'}
                />
                <Spec icon={<MemoryGlyph size={14} />} value={mebibytes(offer.memoryMib)} />
              </div>
              {place && (
                <FolderPicker
                  path={place.path}
                  detail={`${gigabytes(place.free)} free`}
                  label={MODELS_FOLDER_TIP}
                  tip={MODELS_FOLDER_TIP}
                  disabled={checking || accepted !== null || step.stage !== 'offering'}
                  onPress={browseModels}
                />
              )}
              <div className="hs-installer-picks">
                {offer.pack && (
                  <PickRow
                    checked
                    fixed
                    mark={makeMark(offer.pack.make)}
                    label={`${offer.pack.framework} engine`}
                    detail={gigabytes(offer.pack.bytes)}
                  />
                )}
                {rows.map(({ model }) => {
                  const held = modelHeld(model);
                  const license = limitingLicense(model);
                  return (
                    <PickRow
                      key={model.id}
                      checked={held || chosen.has(model.id)}
                      fixed={held || checking || accepted !== null || step.stage !== 'offering'}
                      mark={<ModelAvatar identity={model.identity} size={16} />}
                      label={model.label}
                      detail={
                        held
                          ? 'on this device'
                          : license
                            ? `${license}, ${gigabytes(model.sizeBytes)}`
                            : gigabytes(model.sizeBytes)
                      }
                      {...(license && { tip: `${license} limits commercial use` })}
                      onToggle={() => toggle(model.id)}
                    />
                  );
                })}
                {offered.length > 1 && (
                  <PickRow
                    checked={allChosen}
                    fixed={checking || accepted !== null || step.stage !== 'offering'}
                    label="Select all"
                    detail={`${gigabytes(toDownload)} to download`}
                    onToggle={() => {
                      if (!selectionLocked.current)
                        setChosen(allChosen ? new Set() : new Set(offered.map((m) => m.id)));
                    }}
                  />
                )}
              </div>
            </div>
          ) : undefined,
          nextLabel: checking ? 'Checking…' : offered.length > 0 ? 'Download' : 'Continue',
          nextDisabled: step.stage !== 'offering' || place === null || checking,
          ...(offered.length > 0 && {
            aside: {
              label: 'Skip',
              onPress: () => {
                if (step.stage === 'offering') {
                  void answer(new Set());
                }
              },
            },
          }),
        },
        {
          title: `Setting up ${product.name}`,
          body: (
            <>
              <Run fraction={setupProgress}>
                {(moveAsked || move) && (
                  <StageRow
                    state={moveState}
                    label="Moving the models"
                    detail={
                      move && move.total > 0
                        ? moveState === 'done'
                          ? gigabytes(move.total)
                          : `${gigabytes(move.moved)} of ${gigabytes(move.total)}`
                        : undefined
                    }
                  />
                )}
                {pack && (
                  <StageRow
                    state={packState}
                    mark={makeMark(pack.make)}
                    label={`Installing the ${pack.framework} engine`}
                    detail={
                      step.stage === 'pack'
                        ? `${megabytes(step.received)} of ${megabytes(step.total)} MB`
                        : (packNote ?? undefined)
                    }
                  />
                )}
                {pulls?.map((p) => (
                  <StageRow
                    key={p.id}
                    state={
                      p.state === 'present'
                        ? 'done'
                        : p.state === 'downloading'
                          ? 'current'
                          : p.state === 'failed'
                            ? 'failed'
                            : 'pending'
                    }
                    mark={<ModelAvatar identity={p.identity} size={16} />}
                    label={`Downloading ${p.name}`}
                    detail={
                      p.state === 'downloading'
                        ? `${gigabytes(p.received)} of ${gigabytes(p.bytes)}`
                        : p.state === 'present'
                          ? gigabytes(p.bytes)
                          : (p.reason ?? undefined)
                    }
                  />
                ))}
                <StageRow
                  state={
                    step.stage === 'runtimes'
                      ? 'current'
                      : failedAt('runtimes')
                        ? 'failed'
                        : past('runtimes')
                          ? 'done'
                          : 'pending'
                  }
                  label="Installing the other engines"
                  detail={
                    step.stage === 'runtimes' && step.fetch ? fetchWords(step.fetch) : undefined
                  }
                />
                <StageRow
                  state={
                    step.stage === 'starting'
                      ? 'current'
                      : failedAt('starting')
                        ? 'failed'
                        : 'pending'
                  }
                  label={`Starting ${product.name}`}
                />
              </Run>
              {step.stage === 'failed' && cardOf(step.at) === 3 && (
                <Stopped message={step.message} retry={step.retry} onRetry={begin} />
              )}
            </>
          ),
        },
        ...product.steps.map((card) => ({ title: card.title, text: card.text })),
      ]
    : [];

  // The last card ends the window, and only once the run has handed over:
  // until then there is nothing to end.
  if (cards.length > 0 && step.stage !== 'starting') {
    cards[cards.length - 1] = { ...cards[cards.length - 1], nextDisabled: true };
  }

  return (
    <PublisherPicturesContext value={pictures}>
      <div className="hs-shell-frame">
        <div className="hs-frame-tint" />
        <div className="hs-frame-glass" />
        <div className="hs-frame-gloss" />
        <div className="hs-frame-grain" />

        {/* WebView2 draws no caption of its own, so the bar the page draws is
          the only way to move or close this window, and it is the card's
          way out. */}
        <TitleBar />

        {cards.length > 0 && (
          <Walkthrough
            host="window"
            cards={cards}
            index={index}
            onIndex={(next) => {
              if (index === 0 && next === 1) begin();
              if (index === 2 && next === 3 && step.stage === 'offering') {
                void answer(chosen);
                return;
              }
              // A run that asked nothing has no offer to go back to.
              setIndex(next === 2 && offer === null ? 1 : next);
            }}
            onClose={close}
            onDone={close}
            doneLabel="Close"
          />
        )}
      </div>
    </PublisherPicturesContext>
  );
}
