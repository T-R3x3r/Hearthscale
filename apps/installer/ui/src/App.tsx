/**
 * The installer's one screen: the client's glass frame around the payload's
 * progress. The crate runs the install and emits a `step` for every stage
 * it enters; the last one it can emit is a failure the window names. The
 * run is the crate's, so a window that opens — or reopens, after WebView2
 * has reclaimed it — reads the step it has reached and follows from there.
 * The product's name and the list it walks through come from the crate too:
 * one renderer serves both downloads.
 */
import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { HearthPulse, ProgressGlyph, RetryGlyph, SettingsButton } from '@hearthscale/ui';
import { TitleBar } from './TitleBar.tsx';

type Step =
  | { stage: 'resolving' }
  | { stage: 'downloading'; received: number; total: number }
  | { stage: 'verifying' }
  | { stage: 'installing' }
  | { stage: 'starting' }
  | { stage: 'failed'; message: string; retry: boolean };

/** The name on screen, and the steps this download walks through. */
interface Product {
  name: string;
  steps: string[];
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

      <TitleBar />

      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          display: 'grid',
          placeItems: 'center',
          padding: '0 44px 42px',
          textAlign: 'center',
        }}
      >
        {!product ? null : step.stage === 'failed' ? (
          <div style={{ display: 'grid', justifyItems: 'center', gap: 14 }}>
            <span style={{ fontSize: 'var(--fs-lead)', color: 'var(--bad)' }}>{step.message}</span>
            {step.retry && (
              <SettingsButton
                label="Retry"
                strong
                icon={<RetryGlyph size={14} />}
                onClick={() => void invoke('begin')}
              />
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
            {step.stage === 'downloading' ? (
              <ProgressGlyph
                eighth={Math.max(1, Math.ceil((step.received / step.total) * 8))}
                size={30}
                style={{ color: 'var(--accent)' }}
              />
            ) : (
              <HearthPulse state="thinking" size={30} />
            )}
            <span
              style={{
                fontSize: 'var(--fs-lead)',
                fontWeight: 'var(--fw-strong)',
                color: 'var(--text)',
              }}
            >
              {labels(product.name)[step.stage]}
            </span>
            {step.stage === 'downloading' && (
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 'var(--fs-mono-xs)',
                  color: 'var(--dim)',
                }}
              >
                {megabytes(step.received)} of {megabytes(step.total)} MB
              </span>
            )}
            {product.steps.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gap: 8,
                  marginTop: 6,
                  textAlign: 'left',
                  fontSize: 'var(--fs-sm)',
                  lineHeight: 1.45,
                  color: 'var(--dim)',
                }}
              >
                {product.steps.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
