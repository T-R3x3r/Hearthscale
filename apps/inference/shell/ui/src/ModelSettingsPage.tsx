import { useEffect, useRef, useState } from 'react';
import {
  ModelHardwareRows,
  SettingsButton,
  InfoRow,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  SettingsTabs,
  SettingsTextArea,
  sizeWords,
} from '@hearthscale/ui';
import {
  isAuxiliaryRole,
  isDraftRole,
  type CatalogModel,
  type MemoryPlan,
  type ModelSettings,
  type ModelSettingsDocument,
} from '@hearthscale/contract';
import { del, get, post, put } from './daemon.ts';
import {
  buildLabel,
  formatLabel,
  isTextRole,
  params,
  roleLabel,
  tokens,
  type EngineSet,
} from './types.ts';
import { ModelPreview } from './ModelPreview.tsx';

type Tab = 'load' | 'generation' | 'prompt' | 'audio' | 'info' | 'try';
type Section = keyof ModelSettings;
const CACHE_TYPES = [
  { value: 'f32', label: 'F32' },
  { value: 'f16', label: 'F16' },
  { value: 'bf16', label: 'BF16' },
  { value: 'q8_0', label: 'Q8_0' },
  { value: 'q5_1', label: 'Q5_1' },
  { value: 'q5_0', label: 'Q5_0' },
  { value: 'q4_1', label: 'Q4_1' },
  { value: 'q4_0', label: 'Q4_0' },
  { value: 'iq4_nl', label: 'IQ4_NL' },
];
const settingsPath = (id: string) => `/local/models/${id}/settings`;
const draftMatchesMode = (model: CatalogModel, mode: string) =>
  mode === 'draft-simple'
    ? model.role === 'chat' || model.role === 'utility'
    : isDraftRole(mode) && model.role === mode;
export function ModelSettingsPage({
  model,
  models,
  installedIds,
  engines,
  onChanged,
  onClose,
}: {
  model: CatalogModel;
  models: CatalogModel[];
  installedIds: string[];
  engines: EngineSet;
  onChanged: () => void;
  onClose: () => void;
}) {
  const auxiliary = isAuxiliaryRole(model.role);
  const text = isTextRole(model.role) && !auxiliary;
  const generative = text && model.role !== 'embedding' && model.role !== 'rerank';
  const video = model.role === 'video';
  const image = model.role === 'image' || video;
  const music = model.role === 'music';
  const audio = music || model.role === 'speech' || model.role === 'transcription';
  const [tab, setTab] = useState<Tab>(
    auxiliary ? 'info' : text ? 'load' : image ? 'generation' : audio ? 'audio' : 'try',
  );
  const [document, setDocument] = useState<ModelSettingsDocument | null>(null);
  const [settings, setSettings] = useState<ModelSettings | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const [estimate, setEstimate] = useState<MemoryPlan | string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [listInputs, setListInputs] = useState<Record<string, string>>({});
  const [jsonInputs, setJsonInputs] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const invalidNumbers = useRef<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    setFailure(null);
    void get<ModelSettingsDocument>(settingsPath(model.id))
      .then((value) => {
        if (!live) return;
        setDocument(value);
        setSettings(value.overrides);
        setListInputs({});
        setJsonInputs({});
        invalidNumbers.current = {};
      })
      .catch((error: Error) => {
        if (live) setFailure(error.message);
      });
    return () => {
      live = false;
    };
  }, [model.id, retry]);

  useEffect(() => {
    if (!text || !settings || !document) return;
    let live = true;
    setEstimate(null);
    const timer = setTimeout(() => {
      void post<MemoryPlan>('/local/models/estimate', {
        id: model.id,
        config: { ...document.catalog.load, ...settings.load },
      })
        .then((value) => {
          if (live) setEstimate(value);
        })
        .catch((error: Error) => {
          if (live) setEstimate(error.message || 'Memory estimate unavailable.');
        });
    }, 450);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [settings, document, model.id, text]);

  const set = <S extends Section, K extends keyof NonNullable<ModelSettings[S]>>(
    section: S,
    key: K,
    value: NonNullable<ModelSettings[S]>[K] | undefined,
  ) => {
    setSettings((current) => {
      if (!current) return current;
      const values: Record<string, unknown> = { ...current[section] };
      if (value === undefined) delete values[String(key)];
      else values[String(key)] = value;
      if (section === 'load' && key === 'speculativeType') {
        const mode = String(value ?? document?.catalog.load?.speculativeType ?? 'draft-simple');
        const draft = models.find((entry) => entry.id === values.draftModel);
        if (values.draftModel && (!draft || !draftMatchesMode(draft, mode)))
          delete values.draftModel;
      }
      if (
        section === 'load' &&
        (values.speculativeType ?? document?.catalog.load?.speculativeType) !== 'draft-mtp' &&
        ((key === 'draftModel' && value === undefined) ||
          (key === 'speculativeType' && !values.draftModel))
      ) {
        for (const field of [
          'draftMinTokens',
          'draftMaxTokens',
          'draftGpuLayers',
          'draftProbability',
        ]) {
          delete values[field];
          delete invalidNumbers.current[`load.${field}`];
        }
      }
      const next = { ...current };
      if (Object.keys(values).length) next[section] = values as ModelSettings[S];
      else delete next[section];
      return next;
    });
  };
  const inherited = (section: Section, key: string, unset = 'Auto') => {
    const value = document?.catalog[section] as Record<string, unknown> | undefined;
    if (typeof value?.[key] === 'boolean') return value[key] ? 'On' : 'Off';
    return value?.[key] === undefined ? unset : String(value[key]);
  };
  const unavailable = (section: Section, key: string) =>
    document?.unavailableSettings[`${section}.${key}`];
  const supported = (section: Section, key: string) => !unavailable(section, key);
  /** The row's sub line while the daemon says the setting is unavailable. */
  const reasonSub = (section: Section, key: string) => {
    const reason = unavailable(section, key);
    return reason ? { sub: reason } : {};
  };
  /** A field's hint, with the daemon's reason appended while unavailable. */
  const hintWithReason = (hint: string, section: Section, key: string) => {
    const reason = unavailable(section, key);
    return reason ? `${hint} ${reason}` : hint;
  };
  const number = <S extends Section, K extends keyof NonNullable<ModelSettings[S]>>(
    section: S,
    key: K,
    label: string,
    {
      min = 0,
      max,
      step = 1,
      help,
      disabled = false,
    }: { min?: number; max?: number; step?: number; help?: string; disabled?: boolean } = {},
  ) => (
    <InfoRow
      key={`${section}.${String(key)}`}
      title={label}
      {...(help ? { help } : {})}
      {...reasonSub(section, String(key))}
      value={
        <SettingsInput
          aria-label={label}
          type="number"
          min={min}
          max={max}
          step={step}
          placeholder={inherited(section, String(key))}
          disabled={pending || disabled || !supported(section, String(key))}
          value={
            ((settings?.[section] as Record<string, unknown> | undefined)?.[String(key)] as
              number | undefined) ?? ''
          }
          onChange={(event) => {
            const field = `${section}.${String(key)}`;
            if (event.currentTarget.validity.valid) delete invalidNumbers.current[field];
            else
              invalidNumbers.current[field] = `${label}: ${event.currentTarget.validationMessage}`;
            set(
              section,
              key,
              (event.target.value === '' ? undefined : Number(event.target.value)) as
                NonNullable<ModelSettings[S]>[K] | undefined,
            );
          }}
        />
      }
    />
  );
  const choice = <S extends Section, K extends keyof NonNullable<ModelSettings[S]>>(
    section: S,
    key: K,
    label: string,
    options: { value: string; label: string }[],
    help?: string,
    disabled = false,
    unset?: string,
  ) => {
    const current = String(
      (settings?.[section] as Record<string, unknown> | undefined)?.[String(key)] ?? '',
    );
    const reason = unavailable(section, String(key));
    const allowed = reason ? [] : options;
    return (
      <InfoRow
        key={`${section}.${String(key)}`}
        title={label}
        {...(help ? { help } : {})}
        {...(reason ? { sub: reason } : {})}
        value={
          <SettingsSelect
            label={label}
            disabled={pending || disabled || (!!reason && !current)}
            value={current}
            options={[
              { value: '', label: `Default (${inherited(section, String(key), unset)})` },
              ...allowed,
              ...(current && !allowed.some((option) => option.value === current)
                ? [
                    {
                      value: current,
                      label: current,
                      disabled: true,
                      sub: reason ?? 'This runtime does not offer this value.',
                    },
                  ]
                : []),
            ]}
            onPick={(value) =>
              set(
                section,
                key,
                (value === '' ? undefined : value) as NonNullable<ModelSettings[S]>[K] | undefined,
              )
            }
          />
        }
      />
    );
  };
  const toggle = <S extends Section, K extends keyof NonNullable<ModelSettings[S]>>(
    section: S,
    key: K,
    label: string,
    help?: string,
  ) => {
    const current = (settings?.[section] as Record<string, unknown> | undefined)?.[String(key)];
    return (
      <InfoRow
        key={`${section}.${String(key)}`}
        title={label}
        {...(help ? { help } : {})}
        {...reasonSub(section, String(key))}
        value={
          <SettingsSelect
            label={label}
            disabled={pending || !supported(section, String(key))}
            value={current === undefined ? '' : current ? 'on' : 'off'}
            options={[
              { value: '', label: `Default (${inherited(section, String(key))})` },
              { value: 'on', label: 'On' },
              { value: 'off', label: 'Off' },
            ]}
            onPick={(value) =>
              set(
                section,
                key,
                (value === '' ? undefined : value === 'on') as
                  NonNullable<ModelSettings[S]>[K] | undefined,
              )
            }
          />
        }
      />
    );
  };
  const prose = <S extends Section, K extends keyof NonNullable<ModelSettings[S]>>(
    section: S,
    key: K,
    label: string,
    hint: string,
  ) => (
    <SettingsTextArea
      label={label}
      hint={hintWithReason(hint, section, String(key))}
      disabled={pending || !supported(section, String(key))}
      value={
        ((settings?.[section] as Record<string, unknown> | undefined)?.[String(key)] as
          string | undefined) ?? ''
      }
      placeholder={
        inherited(section, String(key)) === 'Auto'
          ? 'Use the model default'
          : inherited(section, String(key))
      }
      onChange={(event) =>
        set(
          section,
          key,
          (event.target.value || undefined) as NonNullable<ModelSettings[S]>[K] | undefined,
        )
      }
    />
  );
  const list = (
    section: 'load' | 'generation',
    key: 'stop' | 'devices' | 'tensorSplit',
    label: string,
    hint: string,
  ) => {
    const id = `${section}.${key}`;
    const current = (settings?.[section] as Record<string, unknown> | undefined)?.[key] as
      unknown[] | undefined;
    return (
      <SettingsTextArea
        label={label}
        hint={hintWithReason(hint, section, key)}
        rows={3}
        disabled={pending || !supported(section, key)}
        value={listInputs[id] ?? current?.join('\n') ?? ''}
        onChange={(event) =>
          setListInputs((previous) => ({ ...previous, [id]: event.target.value }))
        }
      />
    );
  };
  const json = (
    id:
      | 'generation.structuredOutput.schema'
      | 'generation.logitBias'
      | 'prompt.chatTemplateKwargs'
      | 'image.modelArgs',
    label: string,
    hint: string,
    current: unknown,
  ) => {
    const [section, key] = id.split('.');
    return (
      <SettingsTextArea
        label={label}
        hint={hintWithReason(hint, section as Section, key!)}
        rows={6}
        disabled={pending || !supported(section as Section, key!)}
        value={jsonInputs[id] ?? (current === undefined ? '' : JSON.stringify(current, null, 2))}
        placeholder="JSON object"
        onChange={(event) =>
          setJsonInputs((previous) => ({ ...previous, [id]: event.target.value }))
        }
      />
    );
  };
  const save = async (reset: boolean) => {
    if (!settings) return;
    if (!reset) {
      if (form.current && !form.current.reportValidity()) return;
      const invalid = Object.values(invalidNumbers.current)[0];
      if (invalid) {
        setFailure(invalid);
        return;
      }
    }
    setPending(true);
    setFailure(null);
    try {
      const next: ModelSettings = structuredClone(settings);
      for (const [id, source] of Object.entries(reset ? {} : jsonInputs)) {
        if (
          id === 'generation.structuredOutput.schema' &&
          next.generation?.structuredOutput?.type !== 'json_schema'
        )
          continue;
        let value: Record<string, unknown> | undefined;
        if (source.trim()) {
          try {
            const parsed: unknown = JSON.parse(source);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
            value = parsed as Record<string, unknown>;
          } catch {
            throw new Error(
              `${id === 'generation.structuredOutput.schema' ? 'JSON schema' : id === 'generation.logitBias' ? 'Logit bias' : id === 'image.modelArgs' ? 'Model arguments' : 'Chat template variables'} must be a valid JSON object.`,
            );
          }
        }
        if (id === 'generation.structuredOutput.schema') {
          if (!value) throw new Error('Enter a JSON schema before saving.');
          next.generation = {
            ...next.generation,
            structuredOutput: { type: 'json_schema', schema: value },
          };
        }
        if (id === 'generation.logitBias')
          next.generation = {
            ...next.generation,
            logitBias: value as Record<string, number> | undefined,
          };
        if (id === 'prompt.chatTemplateKwargs')
          next.prompt = { ...next.prompt, chatTemplateKwargs: value };
        if (id === 'image.modelArgs')
          next.image = {
            ...next.image,
            modelArgs:
              value &&
              Object.fromEntries(Object.entries(value).map(([key, item]) => [key, String(item)])),
          };
      }
      for (const [id, value] of Object.entries(reset ? {} : listInputs)) {
        const values = value
          .split('\n')
          .map((entry) => entry.trim())
          .filter(Boolean);
        if (id === 'generation.stop')
          next.generation = { ...next.generation, stop: values.length ? values : undefined };
        if (id === 'load.devices')
          next.load = { ...next.load, devices: values.length ? values : undefined };
        if (id === 'load.tensorSplit') {
          const split = values.map(Number);
          if (split.some((entry) => !Number.isFinite(entry) || entry < 0))
            throw new Error('GPU proportions must be non-negative numbers, one per line.');
          next.load = { ...next.load, tensorSplit: split.length ? split : undefined };
        }
      }
      const value = await (reset
        ? del<ModelSettingsDocument>(settingsPath(model.id))
        : put<ModelSettingsDocument>(settingsPath(model.id), next));
      setDocument(value);
      setSettings(value.overrides);
      setListInputs({});
      setJsonInputs({});
      invalidNumbers.current = {};
      onChanged();
      if (!reset) onClose();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  };
  const tabs: { value: Tab; label: string }[] = auxiliary
    ? [{ value: 'info', label: 'Info' }]
    : text
      ? [
          { value: 'load', label: 'Load' },
          ...(generative
            ? [
                { value: 'generation' as const, label: 'Generation' },
                { value: 'prompt' as const, label: 'Prompt' },
              ]
            : []),
          { value: 'try', label: 'Try model' },
          { value: 'info', label: 'Info' },
        ]
      : image
        ? [
            { value: 'generation', label: 'Generation' },
            { value: 'prompt', label: 'Prompt' },
            { value: 'try', label: 'Try model' },
            { value: 'info', label: 'Info' },
          ]
        : audio
          ? [
              { value: 'audio', label: music ? 'Music' : 'Audio' },
              { value: 'try', label: 'Try model' },
              { value: 'info', label: 'Info' },
            ]
          : [
              { value: 'try', label: 'Try model' },
              { value: 'info', label: 'Info' },
            ];
  const engine = engines.engines.find(
    (entry) => `${entry.name}@${entry.build}` === engines.selected[model.engine],
  );
  const effectiveFlash = settings?.load?.flashAttention ?? document?.catalog.load?.flashAttention;
  const dirty =
    !!settings &&
    !!document &&
    (JSON.stringify(settings) !== JSON.stringify(document.overrides) ||
      Object.entries(listInputs).some(([id, value]) => {
        const [section, key] = id.split('.');
        const original = (
          document.overrides[section as Section] as Record<string, unknown> | undefined
        )?.[key!] as unknown[] | undefined;
        return value !== (original?.join('\n') ?? '');
      }) ||
      Object.keys(jsonInputs).length > 0);
  const viewOnly = auxiliary || tab === 'try' || (tab === 'info' && !dirty);
  const speculativeMode =
    settings?.load?.speculativeType ?? document?.catalog.load?.speculativeType ?? 'draft-simple';
  const draftOptions = models.filter(
    (entry) =>
      entry.id !== model.id &&
      entry.engine === model.engine &&
      installedIds.includes(entry.id) &&
      draftMatchesMode(entry, speculativeMode),
  );
  const draftEnabled = speculativeMode === 'draft-simple' || isDraftRole(speculativeMode);
  const adapterOptions = models.filter(
    (entry) =>
      entry.role === 'adapter' &&
      installedIds.includes(entry.id) &&
      !!entry.fits?.includes(model.id),
  );
  const effectiveDraftModel = settings?.load?.draftModel ?? document?.catalog.load?.draftModel;
  const loras = settings?.load?.loras ?? document?.catalog.load?.loras ?? [];
  const loraWeight = (id: string) => loras.find((lora) => lora.adapter === id)?.weight ?? 1;
  const setLora = (id: string, weight: number | undefined) => {
    const next =
      weight === undefined
        ? loras.filter((lora) => lora.adapter !== id)
        : loras.some((lora) => lora.adapter === id)
          ? loras.map((lora) => (lora.adapter === id ? { ...lora, weight } : lora))
          : [...loras, { adapter: id, weight }];
    set('load', 'loras', next.length || document?.catalog.load?.loras?.length ? next : undefined);
  };
  const languageUnavailable = document?.unavailableSettings['audio.language'];
  const contextShiftUnavailable = document?.unavailableValues['load.contextShift']?.['true'];
  const estimateText =
    estimate === null
      ? 'Estimating memory…'
      : typeof estimate === 'string'
        ? estimate
        : estimate.words;

  return (
    <form
      ref={form}
      className="hs-model-settings-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!auxiliary) void save(false);
      }}
    >
      <SettingsTabs
        label="Settings category"
        value={tab}
        tabs={tabs}
        onPick={setTab}
        panelRef={panel}
      />
      <div
        ref={panel}
        className="hs-scroll hs-settings-scroll"
        role="tabpanel"
        aria-label={tabs.find((entry) => entry.value === tab)?.label}
      >
        <div className="hs-settings-content">
          {failure && (
            <p className="hs-model-error" role="alert">
              {failure}
            </p>
          )}
          {!settings ? (
            <p className="hs-model-settings-note">
              {failure ? (
                <SettingsButton onClick={() => setRetry((value) => value + 1)}>
                  Retry
                </SettingsButton>
              ) : (
                'Reading model settings…'
              )}
            </p>
          ) : (
            <fieldset className="hs-model-settings-fields" disabled={pending}>
              {tab === 'load' && (
                <>
                  <SettingsSection first>Context & performance</SettingsSection>
                  <SettingsCard>
                    {toggle(
                      'load',
                      'fit',
                      'Automatically fit memory',
                      'Let the runtime adjust memory allocation to the available hardware.',
                    )}
                    {number('load', 'contextLength', 'Context length', {
                      min: 1,
                      help: `Total token pool for this model. Separate KV caches divide it among concurrent requests; a unified cache shares the pool.${model.maxContextLength ? ` The model declares a context limit of ${tokens(model.maxContextLength)} tokens per request.` : ''}`,
                    })}
                    {generative && (
                      <InfoRow
                        title="Context overflow"
                        help={
                          contextShiftUnavailable
                            ? contextShiftUnavailable
                            : 'Truncate middle keeps the initial tokens and recent context, discarding older tokens between them. Stop at context limit ends generation when the window fills. Applies on the next load.'
                        }
                        {...reasonSub('load', 'contextShift')}
                        value={
                          <SettingsSelect
                            label="Context overflow"
                            disabled={pending || !supported('load', 'contextShift')}
                            value={
                              settings.load?.contextShift === undefined
                                ? ''
                                : settings.load.contextShift
                                  ? 'truncate'
                                  : 'stop'
                            }
                            options={[
                              {
                                value: '',
                                label: document?.catalog.load?.contextShift
                                  ? 'Default (Truncate middle)'
                                  : 'Default (Stop at context limit)',
                              },
                              {
                                value: 'truncate',
                                label: 'Truncate middle',
                                disabled: !!contextShiftUnavailable,
                                ...(contextShiftUnavailable
                                  ? { sub: contextShiftUnavailable }
                                  : {}),
                              },
                              { value: 'stop', label: 'Stop at context limit' },
                            ]}
                            onPick={(value) =>
                              set(
                                'load',
                                'contextShift',
                                value === '' ? undefined : value === 'truncate',
                              )
                            }
                          />
                        }
                      />
                    )}
                    {number('load', 'gpuLayers', 'GPU layers', {
                      min: 0,
                      help: 'The exact number of layers to offload. Leave empty for automatic placement.',
                      disabled: settings.load?.gpuOffload !== undefined,
                    })}
                    {settings.load?.gpuOffload !== undefined &&
                      choice(
                        'load',
                        'gpuOffload',
                        'GPU offload override',
                        [
                          { value: 'off', label: 'CPU only' },
                          { value: 'max', label: 'All layers' },
                        ],
                        'Clear this override to use an exact GPU layer count.',
                      )}
                    {number('load', 'cpuThreads', 'CPU threads', { min: 1 })}
                    {number('load', 'evalBatchSize', 'Evaluation batch size', { min: 1 })}
                    {number('load', 'microBatchSize', 'Physical batch size', { min: 1 })}
                    {number('load', 'parallel', 'Concurrent requests', { min: 1 })}
                    {toggle('load', 'flashAttention', 'Flash attention')}
                  </SettingsCard>
                  <SettingsSection>Memory</SettingsSection>
                  <SettingsCard>
                    {generative && (
                      <>
                        {toggle('load', 'kvCacheOnGpu', 'Offload KV cache to GPU')}
                        {toggle(
                          'load',
                          'unifiedKv',
                          'Unified KV cache',
                          'Share the token pool among concurrent requests. Set Concurrent requests before turning this off.',
                        )}
                        {number('load', 'contextCheckpoints', 'Context / SWA checkpoints', {
                          min: 0,
                        })}
                        {toggle(
                          'load',
                          'swaFull',
                          'Full sliding-window cache',
                          'Use a full-size cache for sliding-window attention layers. This can increase memory use.',
                        )}
                        {choice('load', 'kCacheQuant', 'K cache precision', CACHE_TYPES)}
                        {choice(
                          'load',
                          'vCacheQuant',
                          'V cache precision',
                          CACHE_TYPES,
                          effectiveFlash === true
                            ? undefined
                            : 'Quantized V cache requires flash attention. Enable it above before choosing a precision.',
                          effectiveFlash !== true,
                        )}
                      </>
                    )}
                    {choice('load', 'loadMode', 'Weight memory', [
                      { value: 'auto', label: 'Automatic' },
                      { value: 'mmap', label: 'Memory mapped' },
                      { value: 'mlock', label: 'Keep in RAM' },
                      { value: 'mmap+mlock', label: 'Memory mapped + keep in RAM' },
                      { value: 'dio', label: 'Direct disk access' },
                      { value: 'none', label: 'Standard read' },
                    ])}
                  </SettingsCard>
                  {generative && (
                    <>
                      <SettingsSection>Speculative decoding</SettingsSection>
                      <SettingsCard>
                        {choice(
                          'load',
                          'speculativeType',
                          'Mode',
                          [
                            { value: 'none', label: 'Off' },
                            { value: 'draft-simple', label: 'Draft model' },
                            { value: 'draft-mtp', label: 'Multi-token prediction' },
                            { value: 'draft-eagle3', label: 'EAGLE 3' },
                            { value: 'draft-dflash', label: 'DFlash' },
                            { value: 'draft-dspark', label: 'DSpark' },
                            { value: 'ngram-simple', label: 'N-gram (simple)' },
                            { value: 'ngram-map-k', label: 'N-gram (map)' },
                            { value: 'ngram-map-k4v', label: 'N-gram (map K4V)' },
                            { value: 'ngram-mod', label: 'N-gram (modified)' },
                            { value: 'ngram-cache', label: 'N-gram (cache)' },
                          ].filter((option) =>
                            document?.supportedValues['load.speculativeType']?.includes(
                              option.value,
                            ),
                          ),
                          'The selected mode must be supported by the runtime and compatible model weights.',
                        )}
                        {draftEnabled &&
                          choice(
                            'load',
                            'draftModel',
                            speculativeMode === 'draft-simple' ? 'Draft model' : 'Draft weights',
                            draftOptions.map((entry) => ({
                              value: entry.id,
                              label: [entry.name, entry.quantization].filter(Boolean).join(' '),
                            })),
                            speculativeMode === 'draft-mtp'
                              ? 'Leave at default to use the target model’s built-in MTP weights, when available. Separate MTP weights must match the target.'
                              : 'Choose downloaded weights for this mode. The runtime checks compatibility with the main model.',
                          )}
                        {draftEnabled && draftOptions.length === 0 && (
                          <p className="hs-settings-note">
                            {speculativeMode === 'draft-simple'
                              ? 'Download a compatible smaller chat model in Explore to use as a draft.'
                              : speculativeMode === 'draft-mtp'
                                ? 'No separate MTP weights are installed. Models with built-in MTP weights can use Default.'
                                : `No ${roleLabel(speculativeMode)} weights are installed. Find auxiliary weights under Draft weights in Explore.`}
                          </p>
                        )}
                        {draftEnabled &&
                          (effectiveDraftModel || speculativeMode === 'draft-mtp') && (
                            <>
                              {number('load', 'draftMinTokens', 'Minimum draft tokens', { min: 0 })}
                              {number('load', 'draftMaxTokens', 'Maximum draft tokens', { min: 1 })}
                              {number('load', 'draftGpuLayers', 'Draft GPU layers', { min: 0 })}
                              {number('load', 'draftProbability', 'Minimum draft probability', {
                                min: 0,
                                max: 1,
                                step: 0.01,
                              })}
                            </>
                          )}
                      </SettingsCard>
                      {(adapterOptions.length > 0 || loras.length > 0) && (
                        <>
                          <SettingsSection>LoRA adapters</SettingsSection>
                          <SettingsCard>
                            {[
                              ...adapterOptions.map((entry) => ({
                                id: entry.id,
                                label: entry.label,
                              })),
                              ...loras
                                .filter(
                                  (lora) => !adapterOptions.some((e) => e.id === lora.adapter),
                                )
                                .map((lora) => ({ id: lora.adapter, label: lora.adapter })),
                            ].map(({ id, label }) => {
                              const on = loras.some((lora) => lora.adapter === id);
                              return (
                                <InfoRow
                                  key={id}
                                  title={label}
                                  help="How strongly the adapter applies: 1 at full strength, 0 not at all, below 0 in reverse. Leave empty to load the model without it."
                                  value={
                                    <SettingsInput
                                      aria-label={`Weight of ${label}`}
                                      type="number"
                                      min={-2}
                                      max={2}
                                      step={0.05}
                                      placeholder="Off"
                                      disabled={pending}
                                      value={on ? loraWeight(id) : ''}
                                      onChange={(event) =>
                                        setLora(
                                          id,
                                          event.target.value === ''
                                            ? undefined
                                            : Number(event.target.value),
                                        )
                                      }
                                    />
                                  }
                                />
                              );
                            })}
                          </SettingsCard>
                        </>
                      )}
                    </>
                  )}
                  <SettingsSection
                    action={
                      <SettingsButton onClick={() => setAdvanced((value) => !value)}>
                        {advanced ? 'Hide' : 'Show'}
                      </SettingsButton>
                    }
                  >
                    Advanced
                  </SettingsSection>
                  {advanced && (
                    <SettingsCard>
                      {number('load', 'cpuThreadsBatch', 'Batch CPU threads', { min: 1 })}
                      {toggle('load', 'continuousBatching', 'Continuous batching')}
                      {toggle('load', 'cpuMoe', 'Run mixture-of-experts layers on CPU')}
                      {number('load', 'cpuMoeLayers', 'CPU expert layers', { min: 0 })}
                      {generative && model.capabilities.vision && (
                        <>
                          {toggle('load', 'offloadProjector', 'Offload vision projector to GPU')}
                          {number('load', 'imageMinTokens', 'Minimum image tokens', {
                            min: 1,
                            help: 'Minimum image-processing token budget, for models with a dynamic image resolution.',
                          })}
                          {number('load', 'imageMaxTokens', 'Maximum image tokens', {
                            min: 1,
                            help: 'Maximum image-processing token budget, for models with a dynamic image resolution. Higher values can use more memory.',
                          })}
                        </>
                      )}
                      {number('load', 'mainGpu', 'Main GPU', { min: 0 })}
                      {choice('load', 'splitMode', 'GPU split mode', [
                        { value: 'none', label: 'Single GPU' },
                        { value: 'layer', label: 'Layer' },
                        { value: 'row', label: 'Row' },
                        { value: 'tensor', label: 'Tensor' },
                      ])}
                      {list(
                        'load',
                        'devices',
                        'GPU devices',
                        'One runtime device identifier per line. Leave empty to use its default devices.',
                      )}
                      {list(
                        'load',
                        'tensorSplit',
                        'GPU proportions',
                        'One non-negative proportion per GPU, in device order.',
                      )}
                      {choice(
                        'load',
                        'ropeScaling',
                        'RoPE scaling',
                        ['none', 'linear', 'yarn'].map((value) => ({
                          value,
                          label: value === 'yarn' ? 'YaRN' : value === 'none' ? 'None' : 'Linear',
                        })),
                      )}
                      {number('load', 'ropeFrequencyBase', 'RoPE frequency base', {
                        min: 0,
                        step: 0.01,
                      })}
                      {number('load', 'ropeFrequencyScale', 'RoPE frequency scale', {
                        min: 0,
                        step: 0.01,
                      })}
                      {number('load', 'yarnOriginalContext', 'YaRN original context', { min: 1 })}
                    </SettingsCard>
                  )}
                  <p className="hs-model-settings-note">{estimateText}</p>
                </>
              )}
              {tab === 'generation' && text && (
                <>
                  <SettingsSection first>Generation</SettingsSection>
                  <SettingsCard>
                    {number('generation', 'temperature', 'Temperature', {
                      max: 100,
                      step: 0.01,
                      help: 'Lower values are more predictable; higher values vary more.',
                    })}
                    {number('generation', 'maxTokens', 'Response length limit', {
                      min: 1,
                      help: 'Maximum generated tokens. An empty field leaves the runtime default.',
                    })}
                    {number('generation', 'nKeep', 'Keep initial context tokens', { min: -1 })}
                    {number('generation', 'seed', 'Random seed', { min: -1 })}
                    {list(
                      'generation',
                      'stop',
                      'Stop sequences',
                      'One sequence per line. Generation ends when one appears.',
                    )}
                  </SettingsCard>
                  <SettingsSection>Output format</SettingsSection>
                  <SettingsCard>
                    <InfoRow
                      title="Structured output"
                      help="Constrain the response to text, a JSON object or a JSON schema. JSON constraints cannot be combined with a grammar."
                      {...reasonSub('generation', 'structuredOutput')}
                      value={
                        <SettingsSelect
                          label="Structured output"
                          disabled={pending || !supported('generation', 'structuredOutput')}
                          value={settings.generation?.structuredOutput?.type ?? ''}
                          options={[
                            { value: '', label: 'Default (Model setting)' },
                            { value: 'text', label: 'Text' },
                            { value: 'json_object', label: 'JSON object' },
                            { value: 'json_schema', label: 'JSON schema' },
                          ]}
                          onPick={(value) => {
                            set(
                              'generation',
                              'structuredOutput',
                              value === ''
                                ? undefined
                                : value === 'json_schema'
                                  ? {
                                      type: 'json_schema',
                                      schema:
                                        settings.generation?.structuredOutput?.type ===
                                        'json_schema'
                                          ? settings.generation.structuredOutput.schema
                                          : {},
                                    }
                                  : { type: value as 'text' | 'json_object' },
                            );
                            if (value !== settings.generation?.structuredOutput?.type)
                              setJsonInputs((previous) => {
                                const next = { ...previous };
                                delete next['generation.structuredOutput.schema'];
                                return next;
                              });
                          }}
                        />
                      }
                    />
                    {settings.generation?.structuredOutput?.type === 'json_schema' &&
                      json(
                        'generation.structuredOutput.schema',
                        'JSON schema',
                        'A JSON schema object. References must point within this schema.',
                        settings.generation.structuredOutput.schema,
                      )}
                    {prose(
                      'generation',
                      'grammar',
                      'Grammar',
                      'A runtime grammar that constrains generated text. Leave empty to inherit; use Text output when specifying a grammar.',
                    )}
                  </SettingsCard>
                  <SettingsSection>Sampling</SettingsSection>
                  <SettingsCard>
                    {number('generation', 'topK', 'Top K', { min: 0 })}
                    {number('generation', 'topP', 'Top P', { max: 1, step: 0.01 })}
                    {number('generation', 'minP', 'Min P', { max: 1, step: 0.01 })}
                    {number('generation', 'typicalP', 'Typical P', { max: 1, step: 0.01 })}
                    {number('generation', 'repeatPenalty', 'Repeat penalty', {
                      min: 0,
                      step: 0.01,
                    })}
                    {number('generation', 'repeatLastN', 'Repeat window', { min: 0 })}
                    {number('generation', 'presencePenalty', 'Presence penalty', {
                      min: -2,
                      max: 2,
                      step: 0.01,
                    })}
                    {number('generation', 'frequencyPenalty', 'Frequency penalty', {
                      min: -2,
                      max: 2,
                      step: 0.01,
                    })}
                  </SettingsCard>
                  <SettingsSection>Advanced sampling</SettingsSection>
                  <SettingsCard>
                    {number('generation', 'xtcProbability', 'XTC probability', {
                      max: 1,
                      step: 0.01,
                    })}
                    {number('generation', 'xtcThreshold', 'XTC threshold', { max: 1, step: 0.01 })}
                    {number('generation', 'dryMultiplier', 'DRY multiplier', { step: 0.01 })}
                    {number('generation', 'dryBase', 'DRY base', { min: 1, step: 0.01 })}
                    {number('generation', 'dryAllowedLength', 'DRY allowed length')}
                    {number('generation', 'dryPenaltyLastN', 'DRY penalty window', { min: 0 })}
                    <InfoRow
                      title="Mirostat"
                      value={
                        <SettingsSelect
                          label="Mirostat"
                          value={String(settings.generation?.mirostat ?? '')}
                          options={[
                            { value: '', label: 'Default (Auto)' },
                            { value: '0', label: 'Off' },
                            { value: '1', label: 'Mirostat 1' },
                            { value: '2', label: 'Mirostat 2' },
                          ]}
                          onPick={(value) =>
                            set('generation', 'mirostat', value === '' ? undefined : Number(value))
                          }
                        />
                      }
                    />
                    {number('generation', 'mirostatTau', 'Mirostat target entropy', { step: 0.1 })}
                    {number('generation', 'mirostatEta', 'Mirostat learning rate', {
                      min: 0,
                      step: 0.01,
                    })}
                  </SettingsCard>
                  <SettingsSection>Token probabilities</SettingsSection>
                  <SettingsCard>
                    {toggle(
                      'generation',
                      'logprobs',
                      'Return token log probabilities',
                      'Include token probabilities in API responses.',
                    )}
                    {number('generation', 'topLogprobs', 'Alternative tokens', {
                      min: 0,
                      max: 20,
                      help: 'Return probabilities for up to this many alternatives per token. Requires token log probabilities.',
                    })}
                    {json(
                      'generation.logitBias',
                      'Logit bias',
                      'Map token IDs to bias values between −100 and 100, for example {"123": -5}. Leave empty to inherit.',
                      settings.generation?.logitBias,
                    )}
                  </SettingsCard>
                </>
              )}
              {tab === 'generation' && image && (
                <>
                  <SettingsSection first>
                    {video ? 'Video generation' : 'Image generation'}
                  </SettingsSection>
                  <SettingsCard>
                    {number('image', 'width', 'Width', { min: 64, max: 8192, step: 8 })}
                    {number('image', 'height', 'Height', { min: 64, max: 8192, step: 8 })}
                    {video && number('video', 'frames', 'Frames', { min: 1, max: 481 })}
                    {video &&
                      number('video', 'frameRate', 'Frames per second', { min: 1, max: 60 })}
                    {number('image', 'steps', 'Sampling steps', { min: 1, max: 1000 })}
                    {number('image', 'cfgScale', 'Guidance scale', { min: 0, max: 100, step: 0.1 })}
                    {number('image', 'seed', 'Random seed', {
                      min: -1,
                      help: 'Leave empty, or set −1, for a random seed on each request.',
                    })}
                    {choice(
                      'image',
                      'sampler',
                      'Sampler',
                      (document?.supportedValues['image.sampler'] ?? []).map((value) => ({
                        value,
                        label: value,
                      })),
                    )}
                    {choice(
                      'image',
                      'scheduler',
                      'Scheduler',
                      (document?.supportedValues['image.scheduler'] ?? []).map((value) => ({
                        value,
                        label: value,
                      })),
                    )}
                    {json(
                      'image.modelArgs',
                      'Model arguments',
                      `A JSON object of the runtime's model arguments, for example {"qwen_image_zero_cond_t": "true"}. This runtime takes ${(document?.supportedValues['image.modelArgs'] ?? []).join(', ') || 'none'}. Leave empty to inherit.`,
                      settings.image?.modelArgs,
                    )}
                  </SettingsCard>
                  <SettingsSection>Memory</SettingsSection>
                  <SettingsCard>
                    {toggle(
                      'image',
                      'offloadToCpu',
                      'Offload idle weights to CPU',
                      'Move unused model weights out of GPU memory between generation stages.',
                    )}
                    {toggle(
                      'image',
                      'clipOnCpu',
                      'Run text encoders on CPU',
                      'Reduce GPU memory use by processing the prompt on the CPU.',
                    )}
                    {toggle(
                      'image',
                      'vaeOnCpu',
                      video ? 'Decode video on CPU' : 'Decode images on CPU',
                      video
                        ? 'Run the video decoder on the CPU to reduce GPU memory use.'
                        : 'Run the image decoder on the CPU to reduce GPU memory use.',
                    )}
                    {toggle(
                      'image',
                      'vaeTiling',
                      video ? 'Tile video decoding' : 'Tile image decoding',
                      video
                        ? 'Decode each frame in smaller tiles to reduce peak memory use.'
                        : 'Decode the image in smaller tiles to reduce peak memory use.',
                    )}
                  </SettingsCard>
                </>
              )}
              {tab === 'prompt' && (
                <>
                  <SettingsSection first>
                    {video ? 'Video prompt' : image ? 'Image prompt' : 'Prompt'}
                  </SettingsSection>
                  <SettingsCard>
                    {image ? (
                      prose(
                        'image',
                        'negativePrompt',
                        'Negative prompt',
                        video
                          ? 'Describe what generated videos should avoid.'
                          : 'Describe what generated images should avoid.',
                      )
                    ) : (
                      <>
                        {prose(
                          'prompt',
                          'systemPrompt',
                          'System prompt',
                          'Used when a request does not provide its own system message.',
                        )}
                        {toggle(
                          'prompt',
                          'enableThinking',
                          'Enable thinking',
                          'Ask the model’s chat template to include its reasoning mode, where supported.',
                        )}
                        {number('prompt', 'reasoningBudget', 'Reasoning token budget', {
                          min: -1,
                          help: '−1 lets the model choose. Zero ends the reasoning block at once; a model may then reason in its answer, so turn Enable thinking off to keep it from reasoning at all.',
                        })}
                        {prose(
                          'prompt',
                          'reasoningBudgetMessage',
                          'End-of-reasoning message',
                          'Inserted when the reasoning budget is exhausted. Leave empty for none.',
                        )}
                        {prose(
                          'prompt',
                          'chatTemplate',
                          'Chat template',
                          'A Jinja template for this model. Leave empty to use the template stored in its weights.',
                        )}
                        {json(
                          'prompt.chatTemplateKwargs',
                          'Chat template variables',
                          'A JSON object of variables for the Jinja template. Use Enable thinking above for enable_thinking.',
                          settings.prompt?.chatTemplateKwargs,
                        )}
                      </>
                    )}
                  </SettingsCard>
                </>
              )}
              {tab === 'audio' && music && (
                <>
                  <SettingsSection first>Music generation</SettingsSection>
                  <SettingsCard>
                    {number('music', 'durationSeconds', 'Maximum duration', {
                      min: 1,
                      max: 300,
                      step: 1,
                      help: 'Seconds of music, up to five minutes. The model may finish earlier. Leave empty for the pipeline default.',
                    })}
                    {number('music', 'steps', 'Diffusion steps', {
                      min: 1,
                      max: 100,
                      help: 'Leave empty for the pipeline default.',
                    })}
                    {number('music', 'guidanceScale', 'Guidance scale', {
                      min: 0,
                      max: 20,
                      step: 0.1,
                      help: 'How closely the diffusion stage follows its conditioning. Leave empty for the pipeline default.',
                    })}
                    {number('music', 'seed', 'Seed', {
                      min: 0,
                      max: 4294967295,
                      help: 'Leave empty for a random seed on each request.',
                    })}
                    {choice(
                      'music',
                      'offload',
                      'Memory mode',
                      [
                        { value: 'group', label: 'Low GPU memory' },
                        { value: 'model', label: 'CPU offloading' },
                        { value: 'none', label: 'Keep on GPU' },
                      ],
                      'Low GPU memory streams the heaviest component from RAM to the GPU as it runs. CPU offloading moves whole components between RAM and the GPU. Both need the whole model in RAM. Keep on GPU needs room for every component in GPU memory at once. With Default, the Server picks the mode that fits the GPU memory the job gets, and Low GPU memory for a job that runs one at a time.',
                    )}
                  </SettingsCard>
                </>
              )}
              {tab === 'audio' && !music && (
                <>
                  <SettingsSection first>Audio</SettingsSection>
                  <SettingsCard>
                    {number('audio', 'threads', 'CPU threads', { min: 1, max: 256 })}
                    <InfoRow
                      title="Language"
                      {...(languageUnavailable ? { sub: languageUnavailable } : {})}
                      help={
                        model.role === 'speech'
                          ? 'A language code for multilingual Kokoro voices, such as en or zh. Other voices use their model’s language.'
                          : 'A language code such as en or de. Leave empty for automatic detection.'
                      }
                      value={
                        <SettingsInput
                          aria-label="Language"
                          disabled={pending || !!languageUnavailable}
                          placeholder="Auto"
                          maxLength={16}
                          value={settings.audio?.language ?? ''}
                          onChange={(event) =>
                            set('audio', 'language', event.target.value || undefined)
                          }
                        />
                      }
                    />
                    {model.role === 'speech' ? (
                      <>
                        {number('audio', 'speaker', 'Speaker', { min: 0 })}
                        {number('audio', 'speed', 'Speech speed', {
                          min: 0.25,
                          max: 4,
                          step: 0.05,
                        })}
                      </>
                    ) : (
                      <>
                        <InfoRow
                          title="Translate to English"
                          value={
                            <SettingsSelect
                              label="Translate to English"
                              value={
                                settings.audio?.translate === undefined
                                  ? ''
                                  : settings.audio.translate
                                    ? 'on'
                                    : 'off'
                              }
                              options={[
                                { value: '', label: 'Default (Auto)' },
                                { value: 'on', label: 'On' },
                                { value: 'off', label: 'Off' },
                              ]}
                              onPick={(value) =>
                                set('audio', 'translate', value === '' ? undefined : value === 'on')
                              }
                            />
                          }
                        />
                      </>
                    )}
                    {document?.hardware && !document.unavailableSettings['audio.hardware'] && (
                      <ModelHardwareRows
                        hardware={settings.audio?.hardware}
                        unloadSeconds={settings.audio?.unloadSeconds}
                        devices={document.hardware}
                        onHardware={(value) => set('audio', 'hardware', value)}
                        onUnload={(value) => set('audio', 'unloadSeconds', value)}
                      />
                    )}
                  </SettingsCard>
                </>
              )}
              {tab === 'info' && (
                <>
                  <SettingsSection first>Model</SettingsSection>
                  {auxiliary && (
                    <p className="hs-model-settings-note">
                      These are auxiliary weights. Open a compatible chat model’s Load settings,
                      choose the matching speculative decoding mode, then select these draft
                      weights.
                    </p>
                  )}
                  <SettingsCard>
                    <InfoRow title="Repository" value={model.id} />
                    <InfoRow title="Type" value={roleLabel(model.role)} />
                    <InfoRow title="Format" value={formatLabel(model.format)} />
                    {model.quantization && (
                      <InfoRow title="Quantization" value={model.quantization} />
                    )}
                    {model.sizeBytes > 0 && (
                      <InfoRow title="Download size" value={sizeWords(model.sizeBytes)} />
                    )}
                    {!!model.params && <InfoRow title="Parameters" value={params(model.params)} />}
                    {!!model.maxContextLength && (
                      <InfoRow
                        title="Model context limit"
                        value={`${tokens(model.maxContextLength)} tokens`}
                      />
                    )}
                    <InfoRow title="Runtime" value={model.engine} />
                    {engine && <InfoRow title="Runtime build" value={buildLabel(engine)} />}
                    {document?.loaded && (
                      <InfoRow
                        title="Loaded context"
                        value={
                          document.loaded.contextLength
                            ? `${tokens(document.loaded.contextLength)} tokens`
                            : 'Chosen by runtime'
                        }
                      />
                    )}
                  </SettingsCard>
                  {document && document.files.length > 0 && (
                    <>
                      <SettingsSection>Model files</SettingsSection>
                      <SettingsCard>
                        {document.files.map((file) => (
                          <InfoRow
                            key={file.filename}
                            title={file.filename}
                            sub={file.part.replace(/[-_]+/g, ' ')}
                            value={sizeWords(file.sizeBytes)}
                          />
                        ))}
                      </SettingsCard>
                    </>
                  )}
                </>
              )}
              {tab === 'try' && <ModelPreview model={model} hasUnsavedSettings={dirty} />}
              {tab !== 'info' && tab !== 'try' && (
                <p className="hs-model-settings-note">
                  Empty fields inherit the model or runtime default.
                  {text && document?.loaded
                    ? ' Load settings apply the next time this model loads.'
                    : ''}{' '}
                  Generation settings can be overridden by each request.
                </p>
              )}
            </fieldset>
          )}
        </div>
      </div>
      <div className="hs-model-settings-footer" data-single={viewOnly ? 'true' : undefined}>
        {viewOnly ? (
          <SettingsButton disabled={pending} onClick={onClose}>
            Back to my models
          </SettingsButton>
        ) : (
          <>
            <SettingsButton disabled={pending || !settings} onClick={() => void save(true)}>
              Reset defaults
            </SettingsButton>
            <SettingsButton disabled={pending} onClick={onClose}>
              Cancel
            </SettingsButton>
            <SettingsButton type="submit" disabled={pending || !settings}>
              {pending ? 'Saving…' : 'Save'}
            </SettingsButton>
          </>
        )}
      </div>
    </form>
  );
}
