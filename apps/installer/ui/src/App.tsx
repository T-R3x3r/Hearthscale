/**
 * The installer's window: the walkthrough every host of this flow draws,
 * as the whole of the window under the grab bar — the window is the card.
 * The first card takes the install folder, and its forward press starts
 * the run. The crate runs it and emits a `step` for every stage it enters:
 * the package's stages on the second card, the offer the survey earns on
 * the third, whose answer is the window's, and the downloads agreed to on
 * the fourth. The last step it can emit is a failure the card of its stage
 * names. The run is the crate's, so a window that opens — or reopens,
 * after WebView2 has reclaimed it — reads the step it has reached and
 * follows from there. The product's name, the folder it offers and the
 * cards after the last come from the crate too: one renderer serves both
 * downloads.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  BrandMark,
  brandOfModel,
  brandOfPublisher,
  CheckedGlyph,
  CheckGlyph,
  CloseGlyph,
  FolderGlyph,
  GraphicsGlyph,
  MemoryGlyph,
  RetryGlyph,
  SettingsButton,
  UncheckedGlyph,
  Walkthrough,
  type WalkthroughCard,
} from '@hearthscale/ui';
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

interface EngineProgress {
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
interface Model {
  id: string;
  name: string;
  role: string;
  bytes: number;
  present: boolean;
}
/** What the survey found and what the set-up offers to download. */
interface Offer {
  devices: Device[];
  memoryMib: number;
  tier: string;
  pack: Pack | null;
  models: Model[];
}
interface Pull {
  id: string;
  name: string;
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
  | { stage: 'installing' }
  | { stage: 'preparing'; engine: EngineProgress | null }
  | { stage: 'surveying' }
  | { stage: 'offering'; offer: Offer }
  | { stage: 'pack'; pack: Pack; received: number; total: number; note: string | null }
  | { stage: 'pulling'; models: Pull[] }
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
const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
const mebibytes = (mib: number) => `${Math.round(mib / 1024)} GB`;

/** The maker's mark beside a model, where its publisher or its name
 *  states one. */
function ModelMark({ id, name }: { id: string; name: string }) {
  const brand = brandOfPublisher(id.split('/')[0] ?? '') ?? brandOfModel(name);
  return brand ? <BrandMark brand={brand} size={16} /> : null;
}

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
        0.2 * (step.engine && step.engine.total > 0 ? step.engine.received / step.engine.total : 0)
      );
    case 'surveying':
      return 0.96;
    case 'failed':
      return 0;
    default:
      return 1;
  }
};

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
  const color = {
    done: 'var(--mut)',
    current: 'var(--text)',
    pending: 'var(--dim)',
    failed: 'var(--bad)',
  }[state];
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '5px 2px',
        fontSize: 'var(--fs-row)',
        color,
      }}
    >
      <span style={{ flex: 'none', width: 16, display: 'grid', placeItems: 'center' }}>
        {state === 'done' && <CheckGlyph size={14} />}
        {state === 'failed' && <CloseGlyph size={12} />}
        {state === 'current' && (
          <i
            style={{
              width: 8,
              height: 8,
              borderRadius: 'var(--r-round)',
              background: 'var(--gold)',
              boxShadow: '0 0 8px color-mix(in srgb, var(--gold) 55%, transparent)',
            }}
          />
        )}
        {state === 'pending' && (
          <i
            style={{
              width: 8,
              height: 8,
              borderRadius: 'var(--r-round)',
              border: 'var(--bw) solid currentColor',
              opacity: 0.6,
            }}
          />
        )}
      </span>
      {mark && (
        <span style={{ flex: 'none', width: 16, display: 'grid', placeItems: 'center' }}>
          {mark}
        </span>
      )}
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      {detail && <span style={{ flex: 'none', color: 'var(--dim)' }}>{detail}</span>}
    </div>
  );
}

/** One fact of the machine: its mark and its words, in a quiet line. */
function Spec({ icon, value }: { icon: ReactNode; value: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        fontSize: 'var(--fs-row)',
        color: 'var(--mut)',
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', color: 'var(--dim)' }}>{icon}</span>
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
  onToggle,
}: {
  checked: boolean;
  fixed?: boolean;
  mark?: ReactNode;
  label: string;
  detail: string;
  onToggle?: () => void;
}) {
  return (
    <span
      className={`hs-glassbtn hs-inktext${fixed ? '' : ' hs-hovink'}`}
      onClick={fixed ? undefined : onToggle}
      style={{
        minHeight: 36,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 12px',
        fontSize: 'var(--fs-body)',
        cursor: fixed ? 'default' : 'pointer',
        userSelect: 'none',
      }}
    >
      <span
        style={{
          flex: 'none',
          display: 'grid',
          placeItems: 'center',
          color: checked ? 'var(--accent)' : 'var(--dim)',
        }}
      >
        {checked ? <CheckedGlyph size={16} /> : <UncheckedGlyph size={16} />}
      </span>
      {mark && (
        <span style={{ flex: 'none', width: 16, display: 'grid', placeItems: 'center' }}>
          {mark}
        </span>
      )}
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      <span style={{ flex: 'none', fontSize: 'var(--fs-row)', color: 'var(--dim)' }}>{detail}</span>
    </span>
  );
}

/** One bar of the mark laid on its side: a glass pill, and in it the
 *  mark's two golds, deep at the start and pale at the end, uncovered as
 *  far as the run has got. */
function Bar({ fraction }: { fraction: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div className="hs-installer-bar" style={{ height: 10, borderRadius: 999 }}>
      <div
        style={{
          height: '100%',
          background:
            'linear-gradient(180deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0) 55%), linear-gradient(90deg, #ff9d2e, #ffd074)',
          boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.55)',
          clipPath: `inset(0 ${100 - percent}% 0 0 round 999px)`,
          transition: 'clip-path var(--dur)',
        }}
      />
    </div>
  );
}

/** A run's card body: the bar over the list. */
function Run({ fraction, children }: { fraction: number; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Bar fraction={fraction} />
      <div style={{ display: 'flex', flexDirection: 'column' }}>{children}</div>
    </div>
  );
}

/** A failure's sentence and, where starting again could end differently,
 *  its Retry. */
function Stopped({
  message,
  retry,
  onRetry,
}: {
  message: string;
  retry: boolean;
  onRetry: () => void;
}) {
  return (
    <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span style={{ fontSize: 'var(--fs-row)', lineHeight: 1.5, color: 'var(--mut)' }}>
        {message}
      </span>
      {retry && (
        <span>
          <SettingsButton label="Retry" strong icon={<RetryGlyph size={14} />} onClick={onRetry} />
        </span>
      )}
    </div>
  );
}

export function App() {
  const [step, setStep] = useState<Step>({ stage: 'ready' });
  const [product, setProduct] = useState<Product | null>(null);
  const [directory, setDirectory] = useState('');
  const [index, setIndex] = useState(0);
  // The offer, once the survey has made one, and the window's answer to it.
  const [offer, setOffer] = useState<Offer | null>(null);
  // The ids of the offer's models ticked on the receipt, every absent one
  // to begin with, and the ids the window answered with.
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [accepted, setAccepted] = useState<Set<string> | null>(null);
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
      setOffer(step.offer);
      setChosen(new Set(step.offer.models.filter((m) => !m.present).map((m) => m.id)));
    }
    if (step.stage === 'pack' && step.note) setPackNote(step.note);
    if (step.stage === 'pulling') setLastPulls(step.models);
    if (step.stage !== 'failed') setInstallProgress(installFraction(step));
  }, [step]);

  const begin = () => void invoke('begin', { directory });
  const browse = () =>
    void invoke<string | null>('pick_directory', { current: directory }).then((picked) => {
      if (picked) setDirectory(picked);
    });
  const answer = (models: Set<string>) => {
    setAccepted(models);
    void invoke('accept', { models: [...models] });
  };
  const toggle = (id: string) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
        : stage === 'preparing' && step.stage === 'preparing' && step.engine
          ? `${step.engine.name} · ${megabytes(step.engine.received)} of ${megabytes(step.engine.total)} MB`
          : undefined;
    return { stage, state, detail };
  });

  // The set-up's list is the offer's rows: the pack, then the models agreed
  // to, then the start. A window that reopens mid-run reads the models from
  // the step that carries them.
  const pack = offer?.pack ?? (step.stage === 'pack' ? step.pack : null);
  const past = (stage: Stage) => {
    const order: Stage[] = ['pack', 'pulling', 'starting'];
    return order.indexOf(at) > order.indexOf(stage);
  };
  const pulls: Pull[] | null =
    step.stage === 'pulling'
      ? step.models
      : lastPulls
        ? lastPulls.map((p) =>
            past('pulling') ? { ...p, received: p.bytes, state: 'present' } : p,
          )
        : accepted && offer
          ? offer.models
              .filter((m) => accepted.has(m.id))
              .map((m) => ({
                id: m.id,
                name: m.name,
                bytes: m.bytes,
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
  const setupTotal = (pack?.bytes ?? 0) + (pulls?.reduce((sum, p) => sum + p.bytes, 0) ?? 0);
  const setupReceived =
    (step.stage === 'pack' ? step.received : packState === 'done' ? (pack?.bytes ?? 0) : 0) +
    (pulls?.reduce((sum, p) => sum + p.received, 0) ?? 0);
  useEffect(() => {
    if (step.stage === 'failed') return;
    if (step.stage === 'starting') setSetupProgress(1);
    else if (cardOf(step.stage) === 3)
      setSetupProgress(setupTotal > 0 ? setupReceived / setupTotal : 0);
  }, [step, setupTotal, setupReceived]);

  const offered = offer ? offer.models.filter((m) => !m.present) : [];
  const toDownload =
    (offer?.pack?.bytes ?? 0) +
    offered.filter((m) => chosen.has(m.id)).reduce((sum, m) => sum + m.bytes, 0);
  const allChosen = offered.length > 0 && offered.every((m) => chosen.has(m.id));
  const device = offer?.devices[0];

  const cards: WalkthroughCard[] = product
    ? [
        {
          title: `Install ${product.name}`,
          text: 'Choose the install folder.',
          // The path is the press: the whole row opens the folder dialog.
          body: (
            <span
              className="hs-glassbtn hs-inktext hs-hovink"
              aria-label="Choose a folder"
              onClick={browse}
              style={{
                marginTop: 16,
                minHeight: 40,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '8px 14px',
                overflowWrap: 'anywhere',
                fontSize: 'var(--fs-body)',
                lineHeight: 1.5,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <span style={{ flex: 'none', display: 'grid', placeItems: 'center' }}>
                <FolderGlyph size={16} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>{directory}</span>
            </span>
          ),
          nextLabel: 'Install',
          nextDisabled: directory.trim() === '',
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
          text: `${product.name} picks the models that fit this computer and keeps them up to date. It needs them, unless another computer running ${product.name} Server lends its own. You can pick others in the Server settings later.`,
          body: offer ? (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  flexWrap: 'wrap',
                  gap: '6px 22px',
                }}
              >
                <Spec
                  icon={<GraphicsGlyph size={14} />}
                  value={
                    device
                      ? `${device.name} · ${gigabytes(device.totalMib * 1024 * 1024)}`
                      : 'No graphics device'
                  }
                />
                <Spec icon={<MemoryGlyph size={14} />} value={mebibytes(offer.memoryMib)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {offer.pack && (
                  <PickRow
                    checked
                    fixed
                    mark={<BrandMark brand="nvidia" size={16} />}
                    label={`${offer.pack.framework} engine`}
                    detail={gigabytes(offer.pack.bytes)}
                  />
                )}
                {offer.models.map((m) => (
                  <PickRow
                    key={m.id}
                    checked={m.present || chosen.has(m.id)}
                    fixed={m.present}
                    mark={<ModelMark id={m.id} name={m.name} />}
                    label={m.name}
                    detail={m.present ? 'on this computer' : gigabytes(m.bytes)}
                    onToggle={() => toggle(m.id)}
                  />
                ))}
                {offered.length > 1 && (
                  <PickRow
                    checked={allChosen}
                    label="Select all"
                    detail={`${gigabytes(toDownload)} to download`}
                    onToggle={() =>
                      setChosen(allChosen ? new Set() : new Set(offered.map((m) => m.id)))
                    }
                  />
                )}
              </div>
            </div>
          ) : undefined,
          nextLabel: offered.length > 0 ? 'Download' : 'Continue',
          nextDisabled: step.stage !== 'offering',
          ...(offered.length > 0 && {
            aside: {
              label: 'Skip',
              onPress: () => {
                if (step.stage === 'offering') {
                  answer(new Set());
                  setIndex(3);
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
                {pack && (
                  <StageRow
                    state={packState}
                    mark={<BrandMark brand="nvidia" size={16} />}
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
                    mark={<ModelMark id={p.id} name={p.name} />}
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
    <div
      className="hs-shell"
      style={{
        position: 'relative',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--fadeL)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--glass)',
          backdropFilter: 'var(--blur-sheet)',
          WebkitBackdropFilter: 'var(--blur-sheet)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--gloss)',
          boxShadow: 'inset 0 1px 0 var(--glossline)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 90,
          opacity: 'var(--grain)' as unknown as number,
          backgroundImage: 'var(--grain-image)',
          backgroundSize: '140px 140px',
        }}
      />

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
            if (index === 2 && next === 3 && step.stage === 'offering') answer(chosen);
            setIndex(next);
          }}
          onClose={close}
          onDone={close}
          doneLabel="Close"
        />
      )}
    </div>
  );
}
