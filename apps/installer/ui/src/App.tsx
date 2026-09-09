/**
 * The installer's window: the walkthrough every host of this flow draws,
 * as the whole of the window under the grab bar — the window is the card.
 * The crate runs the install and emits a `step` for every stage it enters;
 * the last one it can emit is a failure the first card names. The run is
 * the crate's, so a window that opens — or reopens, after WebView2 has
 * reclaimed it — reads the step it has reached and follows from there, and
 * the run, not a press, decides which card is on screen. The product's name
 * and the cards after the first come from the crate too: one renderer
 * serves both downloads.
 */
import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  HearthPulse,
  ProgressGlyph,
  RetryGlyph,
  SettingsButton,
  Walkthrough,
  type WalkthroughCard,
} from '@hearthscale/ui';
import { TitleBar } from './TitleBar.tsx';

type Step =
  | { stage: 'resolving' }
  | { stage: 'downloading'; received: number; total: number }
  | { stage: 'verifying' }
  | { stage: 'installing' }
  | { stage: 'starting' }
  | { stage: 'failed'; message: string; retry: boolean };

/** The name on screen, and the cards this download walks through after the
 *  one the run itself draws. */
interface Product {
  name: string;
  steps: { title: string; text: string }[];
}

const labels = (name: string): Record<Exclude<Step['stage'], 'failed'>, string> => ({
  resolving: 'Finding the latest version…',
  downloading: `Downloading ${name}`,
  verifying: 'Checking the download…',
  installing: `Installing ${name}…`,
  starting: `Starting ${name}…`,
});

const megabytes = (bytes: number) => (bytes / 1_000_000).toFixed(1);

export function App() {
  const [step, setStep] = useState<Step>({ stage: 'resolving' });
  const [product, setProduct] = useState<Product | null>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    void invoke<Product>('product').then(setProduct);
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

  // The payload comes down while the list is read: the window turns to the
  // list once the download is running, and back to the run's own card for
  // every stage that is not it.
  useEffect(() => setIndex(step.stage === 'downloading' ? 1 : 0), [step.stage]);

  const close = () => void getCurrentWindow().close();

  const cards: WalkthroughCard[] = product
    ? [
        {
          image:
            step.stage === 'downloading' ? (
              <ProgressGlyph
                eighth={Math.max(1, Math.ceil((step.received / step.total) * 8))}
                size={64}
                style={{ color: 'var(--accent)' }}
              />
            ) : (
              <HearthPulse state="thinking" size={64} />
            ),
          title: step.stage === 'failed' ? 'The install stopped' : labels(product.name)[step.stage],
          ...(step.stage === 'failed' && { text: step.message }),
          ...(step.stage === 'downloading' && {
            text: `${megabytes(step.received)} of ${megabytes(step.total)} MB`,
          }),
          ...(step.stage === 'failed' &&
            step.retry && {
              body: (
                <div style={{ padding: '14px 2px 0' }}>
                  <SettingsButton
                    label="Retry"
                    strong
                    icon={<RetryGlyph size={14} />}
                    onClick={() => void invoke('begin')}
                  />
                </div>
              ),
            }),
        },
        ...product.steps.map((card, n) => ({
          title: card.title,
          text: card.text,
          // The last card ends the window, and only once the run has
          // handed over: until then there is nothing to end.
          ...(n === product.steps.length - 1 &&
            step.stage !== 'starting' && { nextDisabled: true }),
        })),
      ]
    : [];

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
          onIndex={setIndex}
          onClose={close}
          onDone={close}
          doneLabel="Close"
        />
      )}
    </div>
  );
}
