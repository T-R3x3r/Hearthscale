/**
 * The per-model load defaults: the public five in the open, the advanced
 * seven behind one disclosure, and the engine's own estimate for the set
 * refreshed on every change — so a context length that cannot fit is seen
 * before the load rather than after it. A field whose dependency is unmet
 * is drawn inert and says what would meet it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Modal, SettingsSelect, TextField } from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { get, post, put } from './daemon.ts';
import { gb, tokens, type CacheType, type Estimate, type LoadConfig } from './types.ts';

/** What a field is greyed for: the setting it needs, and the value that
 *  setting must hold. LM Studio's declarative shape, so a greyed field
 *  explains itself rather than needing prose beside it. */
interface Dependency {
  key: keyof LoadConfig;
  condition: { type: 'equals'; value: unknown };
}

const LABELS: Partial<Record<keyof LoadConfig, string>> = {
  flashAttention: 'Flash attention',
};

const CACHE_TYPES: CacheType[] = [
  'f32',
  'f16',
  'bf16',
  'q8_0',
  'q5_1',
  'q5_0',
  'q4_1',
  'q4_0',
  'iq4_nl',
];

/** The V cache is held in anything but f16 only with flash attention on;
 *  the daemon refuses the pair, and the field says so first. */
const V_CACHE_NEEDS: Dependency[] = [
  { key: 'flashAttention', condition: { type: 'equals', value: true } },
];

function unmet(dependencies: Dependency[], config: LoadConfig): string | null {
  for (const dependency of dependencies) {
    if (config[dependency.key] !== dependency.condition.value) {
      const label = LABELS[dependency.key] ?? dependency.key;
      return `Needs ${label.toLowerCase()} on.`;
    }
  }
  return null;
}

const defaultsPath = (id: string) => `/local/models/${id}/defaults`;

/** One line about an estimate, which is what the engine's fit tool
 *  projects for these settings and never what the load will do. */
function estimateLine(e: Estimate): string {
  if (e.gpuBytes === null || e.freeBytes === null) {
    return 'Estimate — the fit tool reported no numbers for these settings.';
  }
  const tail = 'This is an estimate, not a promise.';
  if (e.fits) {
    return `Estimate — fits: ${gb(e.gpuBytes)} on the card, ${gb(e.freeBytes)} free. ${tail}`;
  }
  const over =
    e.gpuBytes > e.freeBytes ? `, ${gb(e.gpuBytes - e.freeBytes)} more than the card has` : '';
  return (
    `Estimate — does not fit: ${gb(e.gpuBytes)} wanted, ${gb(e.freeBytes)} free${over}. ` +
    `The engine would move layers to the processor. ${tail}`
  );
}

export function LoadDefaults({ model, onClose }: { model: CatalogModel; onClose: () => void }) {
  const [config, setConfig] = useState<LoadConfig | null>(null);
  const [estimate, setEstimate] = useState<Estimate | string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    get<LoadConfig>(defaultsPath(model.id))
      .then(setConfig)
      .catch(() => setConfig({}));
  }, [model.id]);

  useEffect(() => {
    if (!config) return;
    setEstimate(null);
    const timer = setTimeout(() => {
      void post('/local/models/estimate', { id: model.id, config })
        .then(async (r) => {
          const body = await r.json();
          setEstimate(r.ok ? (body as Estimate) : String(body.error.message));
        })
        .catch(() => setEstimate('Estimate — the fit tool did not answer.'));
    }, 400);
    return () => clearTimeout(timer);
  }, [config, model.id]);

  const set = (patch: LoadConfig, clear?: keyof LoadConfig) =>
    setConfig((current) => {
      const next = { ...current, ...patch };
      if (clear) delete next[clear];
      return next;
    });

  const number = (
    key: 'contextLength' | 'evalBatchSize' | 'cpuThreads' | 'parallel' | 'seed',
    label: string,
    note: string,
    hint?: string,
  ) => (
    <TextField
      label={label}
      labelNote={note}
      type="number"
      value={config?.[key] ?? ''}
      onChange={(e) => (e.target.value ? set({ [key]: Number(e.target.value) }) : set({}, key))}
      {...(hint && { hint })}
    />
  );

  const cacheSelect = (key: 'kCacheQuant' | 'vCacheQuant', dependencies: Dependency[]) => {
    const blocked = config ? unmet(dependencies, config) : null;
    return (
      <Row label={key === 'kCacheQuant' ? 'K cache type' : 'V cache type'} note={blocked}>
        <span
          style={{
            opacity: blocked ? 0.45 : undefined,
            pointerEvents: blocked ? 'none' : undefined,
          }}
        >
          <SettingsSelect
            value={config?.[key] ?? ''}
            options={[
              { value: '', label: "The engine's choice" },
              ...CACHE_TYPES.map((type) => ({ value: type, label: type })),
            ]}
            onPick={(value) => (value === '' ? set({}, key) : set({ [key]: value as CacheType }))}
          />
        </span>
      </Row>
    );
  };

  const offload = config?.gpuOffload;
  return (
    <Modal title={`${model.name} — load settings`} onClose={onClose} width={520}>
      <div
        className="hs-scroll"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: '18px 20px 22px',
          maxHeight: '70vh',
          overflow: 'hidden auto',
        }}
      >
        {number(
          'contextLength',
          'Context length',
          '(tokens)',
          `The weights support ${
            model.maxContextLength ? tokens(model.maxContextLength) : 'an unstated number of'
          } tokens.`,
        )}
        <Row label="GPU offload">
          <SettingsSelect
            value={offload === undefined ? '' : String(offload)}
            options={[
              { value: '', label: "The engine's choice" },
              { value: 'off', label: 'Off — every layer on the CPU' },
              { value: '0.25', label: 'A quarter of the layers' },
              { value: '0.5', label: 'Half the layers' },
              { value: '0.75', label: 'Three quarters of the layers' },
              { value: 'max', label: 'Max — every layer on the card' },
            ]}
            onPick={(value) =>
              value === ''
                ? set({}, 'gpuOffload')
                : set({ gpuOffload: value === 'off' || value === 'max' ? value : Number(value) })
            }
          />
        </Row>
        <Row label="Flash attention">
          <TriState
            value={config?.flashAttention}
            onPick={(v) =>
              v === undefined ? set({}, 'flashAttention') : set({ flashAttention: v })
            }
          />
        </Row>
        <Row label="KV cache on the card">
          <TriState
            value={config?.kvCacheOnGpu}
            onPick={(v) => (v === undefined ? set({}, 'kvCacheOnGpu') : set({ kvCacheOnGpu: v }))}
          />
        </Row>
        {number('evalBatchSize', 'Evaluation batch size', '(tokens)')}

        <span
          className="hs-hovink hs-inkmut"
          onClick={() => setAdvanced((shown) => !shown)}
          style={{
            fontSize: 'var(--fs-body)',
            cursor: 'pointer',
            userSelect: 'none',
            borderTop: 'var(--bw) solid var(--cardb)',
            paddingTop: 14,
          }}
        >
          {advanced ? 'Hide the advanced settings' : 'Advanced settings'}
        </span>
        {advanced && (
          <>
            {cacheSelect('kCacheQuant', [])}
            {cacheSelect('vCacheQuant', V_CACHE_NEEDS)}
            {number('cpuThreads', 'CPU threads', '(count)')}
            {number('parallel', 'Parallel sequences', '(count)')}
            <Row label="Keep the weights in memory">
              <TriState
                value={config?.keepInMemory}
                onPick={(v) =>
                  v === undefined ? set({}, 'keepInMemory') : set({ keepInMemory: v })
                }
              />
            </Row>
            <Row label="Memory-map the weights">
              <TriState
                value={config?.mmap}
                onPick={(v) => (v === undefined ? set({}, 'mmap') : set({ mmap: v }))}
              />
            </Row>
            {number('seed', 'Seed', '(number)')}
          </>
        )}

        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)', minHeight: 32 }}>
          {estimate === null
            ? 'Estimating…'
            : typeof estimate === 'string'
              ? estimate
              : estimateLine(estimate)}
        </span>
        {refusal && (
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--bad)' }}>{refusal}</span>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void put(defaultsPath(model.id), config ?? {}).then(async (r) => {
                if (r.ok) return onClose();
                setRefusal(String((await r.json()).error.message));
              });
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Row({
  label,
  note,
  children,
}: {
  label: string;
  note?: string | null;
  children: ReactNode;
}) {
  return (
    <div
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
    >
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{label}</span>
        {note && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>{note}</span>}
      </span>
      {children}
    </div>
  );
}

/** On, off, or left to the engine — the third state a boolean setting
 *  needs while no layer of the resolution order states it. */
function TriState({
  value,
  onPick,
}: {
  value: boolean | undefined;
  onPick: (value: boolean | undefined) => void;
}) {
  return (
    <SettingsSelect
      value={value === undefined ? '' : value ? 'on' : 'off'}
      options={[
        { value: '', label: "The engine's choice" },
        { value: 'on', label: 'On' },
        { value: 'off', label: 'Off' },
      ]}
      onPick={(picked) => onPick(picked === '' ? undefined : picked === 'on')}
    />
  );
}
