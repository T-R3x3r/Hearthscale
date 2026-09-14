/**
 * The installer's window: the walkthrough every host of this flow draws,
 * as the whole of the window under the grab bar — the window is the card.
 * The first card takes the install folder, and its forward press starts
 * the run. The crate runs it and emits a `step` for every stage it enters;
 * the last one it can emit is a failure the run's card names. The run is
 * the crate's, so a window that opens — or reopens, after WebView2 has
 * reclaimed it — reads the step it has reached and follows from there. The
 * product's name, the folder it offers and the cards after the run's come
 * from the crate too: one renderer serves both downloads.
 */
import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  CheckGlyph,
  CloseGlyph,
  FolderGlyph,
  RetryGlyph,
  SettingsButton,
  Walkthrough,
  type WalkthroughCard,
} from '@hearthscale/ui';
import { TitleBar } from './TitleBar.tsx';

/** The run's stages, in the order the run walks them. */
const STAGES = ['resolving', 'downloading', 'verifying', 'installing', 'starting'] as const;
type Stage = (typeof STAGES)[number];

type Step =
  | { stage: 'ready' }
  | { stage: 'resolving' }
  | { stage: 'downloading'; received: number; total: number }
  | { stage: 'verifying' }
  | { stage: 'installing' }
  | { stage: 'starting' }
  | { stage: 'failed'; message: string; at: Stage; retry: boolean };

/** The name on screen, the folder offered before the run, and the cards
 *  this download walks through after the one the run itself draws. */
interface Product {
  name: string;
  directory: string;
  steps: { title: string; text: string }[];
}

const words = (name: string): Record<Stage, string> => ({
  resolving: 'Finding the latest version',
  downloading: `Downloading ${name}`,
  verifying: 'Checking the download',
  installing: `Installing ${name}`,
  starting: `Starting ${name}`,
});

const megabytes = (bytes: number) => (bytes / 1_000_000).toFixed(1);

/** How far along the whole run a step is: the download is most of it. */
const fraction = (step: Step): number => {
  switch (step.stage) {
    case 'ready':
    case 'resolving':
      return 0.03;
    case 'downloading':
      return 0.05 + 0.8 * (step.total > 0 ? step.received / step.total : 0);
    case 'verifying':
      return 0.87;
    case 'installing':
      return 0.92;
    case 'starting':
      return 1;
    case 'failed':
      return 0;
  }
};

/** One line of the run's list: the stage's words, and where it stands. */
function StageRow({
  state,
  label,
  detail,
}: {
  state: 'done' | 'current' | 'pending' | 'failed';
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
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      {detail && <span style={{ flex: 'none', color: 'var(--dim)' }}>{detail}</span>}
    </div>
  );
}

export function App() {
  const [step, setStep] = useState<Step>({ stage: 'ready' });
  const [product, setProduct] = useState<Product | null>(null);
  const [directory, setDirectory] = useState('');
  const [index, setIndex] = useState(0);
  // The bar holds where the run got to when it stops, rather than emptying.
  const [progress, setProgress] = useState(0);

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

  // A run under way puts the window on the run's card, so a reopened
  // window lands there rather than on the folder card behind it.
  useEffect(() => {
    if (step.stage !== 'ready') setIndex((n) => Math.max(n, 1));
  }, [step.stage]);

  useEffect(() => {
    if (step.stage !== 'failed') setProgress(fraction(step));
  }, [step]);

  const begin = () => void invoke('begin', { directory });
  const browse = () =>
    void invoke<string | null>('pick_directory', { current: directory }).then((picked) => {
      if (picked) setDirectory(picked);
    });
  const close = () => void getCurrentWindow().close();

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
            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* One bar of the mark laid on its side: a glass pill, and in
                  it the mark's two golds, deep at the start and pale at the
                  end, uncovered as far as the run has got. */}
              <div className="hs-installer-bar" style={{ height: 10, borderRadius: 999 }}>
                <div
                  style={{
                    height: '100%',
                    background:
                      'linear-gradient(180deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0) 55%), linear-gradient(90deg, #ff9d2e, #ffd074)',
                    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.55)',
                    clipPath: `inset(0 ${100 - Math.round(progress * 100)}% 0 0 round 999px)`,
                    transition: 'clip-path var(--dur)',
                  }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {STAGES.map((stage) => {
                  const at = step.stage === 'failed' ? step.at : step.stage;
                  const reached = STAGES.indexOf(at as Stage);
                  const n = STAGES.indexOf(stage);
                  const state =
                    n < reached
                      ? 'done'
                      : n > reached
                        ? 'pending'
                        : step.stage === 'failed'
                          ? 'failed'
                          : 'current';
                  return (
                    <StageRow
                      key={stage}
                      state={state}
                      label={words(product.name)[stage]}
                      {...(stage === 'downloading' &&
                        step.stage === 'downloading' && {
                          detail: `${megabytes(step.received)} of ${megabytes(step.total)} MB`,
                        })}
                    />
                  );
                })}
              </div>
              {step.stage === 'failed' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <span style={{ fontSize: 'var(--fs-row)', lineHeight: 1.5, color: 'var(--mut)' }}>
                    {step.message}
                  </span>
                  {step.retry && (
                    <span>
                      <SettingsButton
                        label="Retry"
                        strong
                        icon={<RetryGlyph size={14} />}
                        onClick={begin}
                      />
                    </span>
                  )}
                </div>
              )}
            </div>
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
