/**
 * The installer's window: the walkthrough every host of this flow draws,
 * as the whole of the window under the grab bar — the window is the card.
 * The crate runs the install and emits the run's state on every change;
 * a window that opens — or reopens, after WebView2 has reclaimed it —
 * reads the state it has reached and follows from there. The cards are
 * the folder while nothing has run, then the download list, the model the
 * machine's memory earns, the product's own cards and the hand over. The
 * product's name and its cards come from the crate: one renderer serves
 * both downloads.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  CheckGlyph,
  DownloadGlyph,
  FolderGlyph,
  ProgressGlyph,
  RetryGlyph,
  SettingsButton,
  TextField,
  Walkthrough,
  type WalkthroughCard,
} from '@hearthscale/ui';
import hfMark from './hf-mark.svg';
import { TitleBar } from './TitleBar.tsx';

interface Download {
  title: string;
  text: string;
  bytes: number;
  received: number;
  state: 'waiting' | 'running' | 'done';
}

interface Model {
  id: string;
  name: string;
  repo: string;
  avatar: string | null;
  bytes: number;
  received: number;
  state: string;
  reason: string | null;
}

interface Run {
  phase: 'location' | 'installing' | 'ready';
  dir: string;
  downloads: Download[];
  tier: string | null;
  models: Model[];
  pull: 'running' | 'done' | 'skipped';
  failure: { message: string; retry: boolean } | null;
}

/** The name on screen, and the cards this download walks through between
 *  the model and the hand over. */
interface Product {
  name: string;
  steps: { title: string; text: string }[];
}

const size = (bytes: number) =>
  bytes >= 1_000_000_000
    ? `${(bytes / 1_000_000_000).toFixed(1)} GB`
    : `${Math.round(bytes / 1_000_000)} MB`;

const percent = (received: number, bytes: number) =>
  `${Math.min(100, Math.floor((received / Math.max(1, bytes)) * 100))}%`;

const eighths = (received: number, bytes: number) =>
  Math.max(1, Math.ceil((received / Math.max(1, bytes)) * 8));

/** The list row's mark: what is waiting, coming down, or here. */
function DownloadMark({ row }: { row: Download }) {
  if (row.state === 'done') return <CheckGlyph size={16} />;
  if (row.state === 'running' && row.bytes > 0) {
    return (
      <ProgressGlyph
        eighth={eighths(row.received, row.bytes)}
        size={16}
        style={{ color: 'var(--accent)' }}
      />
    );
  }
  return <DownloadGlyph size={16} style={{ color: 'var(--dim)' }} />;
}

/** The right-hand words of a list row. A row whose bytes are all here but
 *  is not done is being unpacked or installed. */
function downloadValue(row: Download): string {
  if (row.state === 'done') return 'Done';
  if (row.state === 'waiting') return 'Waiting';
  if (row.bytes === 0) return 'Starting…';
  return row.received >= row.bytes ? 'Installing…' : percent(row.received, row.bytes);
}

/** One model of the tier: the publisher's picture, the name, the repository
 *  it comes from on Hugging Face, and where its download is. */
function ModelPlate({ model }: { model: Model }) {
  const held = model.state === 'present' || model.state === 'loading' || model.state === 'resident';
  const line =
    model.state === 'downloading'
      ? `Downloading · ${percent(model.received, model.bytes)} of ${size(model.bytes)}`
      : held
        ? 'On this computer'
        : model.reason
          ? model.reason
          : `Waiting · ${size(model.bytes)}`;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0' }}>
      <span
        style={{
          flex: 'none',
          width: 44,
          height: 44,
          borderRadius: 'var(--r-card)',
          overflow: 'hidden',
          background: 'var(--bg)',
          border: 'var(--bw) solid var(--line)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {model.avatar ? (
          <img src={model.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <img src={hfMark} alt="" style={{ width: 28, height: 26 }} />
        )}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span
          style={{ fontSize: 'var(--fs-md)', fontWeight: 'var(--fw-strong)', color: 'var(--text)' }}
        >
          {model.name}
        </span>
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 'var(--fs-row)',
            color: 'var(--mut)',
          }}
        >
          <img src={hfMark} alt="Hugging Face" style={{ width: 14, height: 13 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {model.repo}
          </span>
        </span>
        <span style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)' }}>{line}</span>
      </span>
    </div>
  );
}

function Plate({ children }: { children: ReactNode }) {
  return <div style={{ padding: '4px 0' }}>{children}</div>;
}

export function App() {
  const [run, setRun] = useState<Run | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [dir, setDir] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    void invoke<Product>('product').then(setProduct);
  }, []);

  useEffect(() => {
    let heard = false;
    const stop = listen<Run>('run', (event) => {
      heard = true;
      setRun(event.payload);
    });
    void stop
      .then(() => invoke<Run>('run'))
      .then((reached) => {
        if (!heard) setRun(reached);
      });
    return () => void stop.then((unlisten) => unlisten());
  }, []);

  // The folder field starts on the crate's default and is the reader's
  // from then on.
  useEffect(() => {
    if (run && dir === '') setDir(run.dir);
  }, [run, dir]);

  // The list replaces the folder card once the run starts, from its
  // first card.
  const choosing = run?.phase === 'location';
  useEffect(() => setIndex(0), [choosing]);

  const close = () => void getCurrentWindow().close();
  const browse = () =>
    void invoke<string | null>('pick_folder', { current: dir }).then((picked) => {
      if (picked) setDir(picked);
    });

  if (!run || !product) return null;

  const retry = run.failure?.retry && (
    <Plate>
      <SettingsButton
        label="Retry"
        strong
        icon={<RetryGlyph size={14} />}
        onClick={() => void invoke('begin', { dir: run.dir })}
      />
    </Plate>
  );

  const pulling = run.models.some((m) => m.state === 'downloading');
  const coming = run.models.find((m) => m.state === 'downloading');

  const cards: WalkthroughCard[] =
    run.phase === 'location'
      ? [
          {
            title: `Install ${product.name}`,
            // A run refused before it began — a running copy — is named
            // here, and Install is its retry.
            text:
              run.failure?.message ??
              'Choose where the program goes. Nothing is written under Program Files, and no administrator rights are asked for.',
            body: (
              <div style={{ padding: '14px 0 6px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <TextField
                  label="Program folder"
                  value={dir}
                  onChange={(e) => setDir(e.target.value)}
                  spellCheck={false}
                  hint="Models, conversations and settings stay in %LOCALAPPDATA%\Hearthscale."
                />
                <SettingsButton label="Browse…" icon={<FolderGlyph size={14} />} onClick={browse} />
              </div>
            ),
          },
        ]
      : [
          {
            title: run.failure ? 'The install stopped' : 'Setting up',
            text: run.failure
              ? run.failure.message
              : `Everything ${product.name} runs on, downloaded once.`,
            rows: run.downloads.map((row) => ({
              icon: <DownloadMark row={row} />,
              title: row.title,
              text: `${row.bytes > 0 ? `${size(row.bytes)} · ` : ''}${row.text}`,
              trailing: (
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                  {downloadValue(row)}
                </span>
              ),
            })),
            ...(retry && { body: retry }),
            ...(run.phase !== 'ready' && { nextDisabled: true }),
          },
          {
            title: 'Your first model',
            text: run.tier
              ? `Chosen for this computer's graphics memory, from the ${run.tier} tier. It downloads while you read on.`
              : 'Reading this computer…',
            ...(run.models.length > 0 && {
              body: (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {run.models.map((model, n) => (
                    <div
                      key={model.id}
                      style={n > 0 ? { borderTop: 'var(--bw) solid var(--line)' } : undefined}
                    >
                      <ModelPlate model={model} />
                    </div>
                  ))}
                  {pulling && run.pull === 'running' && (
                    <div style={{ padding: '4px 0 8px' }}>
                      <SettingsButton
                        label="Skip for now"
                        onClick={() => void invoke('skip_model')}
                      />
                    </div>
                  )}
                </div>
              ),
            }),
          },
          ...product.steps.map((card) => ({ title: card.title, text: card.text })),
          {
            title: run.pull === 'running' ? 'Almost there' : 'Ready',
            text:
              run.pull === 'running'
                ? coming
                  ? `${coming.name} is still coming down · ${percent(coming.received, coming.bytes)}. ${product.name} opens once it is here.`
                  : `The model is on its way. ${product.name} opens once it is here.`
                : run.pull === 'skipped'
                  ? `No model was downloaded. Pick one from the Models page whenever you like.`
                  : `Everything is in place.`,
            ...(run.failure && !run.failure.retry && { text: run.failure.message }),
            ...(run.pull === 'running' && { nextDisabled: true }),
          },
        ];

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

      <Walkthrough
        host="window"
        cards={cards}
        index={index}
        onIndex={setIndex}
        onClose={close}
        onDone={() =>
          run.phase === 'location'
            ? void invoke('begin', { dir })
            : void invoke('finish')
        }
        doneLabel={run.phase === 'location' ? 'Install' : `Open ${product.name}`}
      />
    </div>
  );
}
