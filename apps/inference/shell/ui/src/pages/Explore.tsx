import { useEffect, useState } from 'react';
import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import {
  Chip,
  MultiSelect,
  SPOKEN_SECONDS,
  errorGrade,
  speechWords,
  useFloatingTips,
  ModelBrowser,
  ModelAvatar,
  ModelDetails,
  ModelCapabilities,
  ModelBrowserRow,
  ModelFit,
  ModelHeader,
  ModelStat,
  TextField,
  BrandMark,
  GoGlyph,
  DownloadGlyph,
  HeartGlyph,
  ServerGlyph,
  SettingsBreadcrumbs,
  InfoRow,
  SettingsButton,
  SettingsSearch,
  SettingsSection,
  SettingsSelect,
  SettingsCard,
  Modal,
  languageName,
  orderLanguages,
  ownLanguages,
  sizeWords,
  spaces,
} from '@hearthscale/ui';
import type {
  CatalogModel,
  HubListing,
  HubRepository,
  HubSort,
  HubTask,
  InstallPlan,
  ModelRecommendations,
  SpeechFacts,
} from '@hearthscale/contract';
import { get, getText, post } from '../daemon.ts';
import { host as windowHost, type RecommendedModel } from '../host.ts';
import { useHubRelations, type HubRelations } from '../hub-discovery.ts';
import { HubDownloads } from './HubDownloads.tsx';
import { formatLabel, kindsOffWords, roleLabel, stateLabel, tokens, type Host } from '../types.ts';

interface ModelPack {
  id: string;
  name: string;
  description: string;
  engine: string;
  format: string;
  role: string;
  quantization: string;
  sizeBytes: number;
}

const SORTS: { value: HubSort; label: string }[] = [
  { value: 'trending', label: 'Trending' },
  { value: 'downloads', label: 'Most downloaded' },
  { value: 'likes', label: 'Most liked' },
  { value: 'updated', label: 'Recently updated' },
];

/** The rows with what the app recommends first, then those measured in the
 *  languages. */
function recommendedFirst(
  rows: HubRepository[],
  recommended: RecommendedModel[],
  languages: string[],
): HubRepository[] {
  const rank = (row: HubRepository) => {
    const at = recommended.findIndex(({ repo }) => repo === row.repo);
    if (at >= 0) return at;
    const measured = languages.some((code) => row.speech?.errors[code] !== undefined);
    return recommended.length + (measured ? 0 : 1);
  };
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

function repoOf(text: string): string | null {
  const trimmed = text.trim().replace(/^https?:\/\/huggingface\.co\//, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length < 2 || !/^[\w.-]+$/.test(parts[0]!) || !/^[\w.-]+$/.test(parts[1]!)) {
    return null;
  }
  return `${parts[0]}/${parts[1]}`;
}

function nameOf(repo: string): string {
  return (repo.split('/')[1] ?? repo).replace(/[-_.]?gguf$/i, '').replace(/[-_]+/g, ' ');
}

function shortParams(count: number): string {
  if (count >= 1e9) return `${(count / 1e9).toFixed(count >= 1e10 ? 0 : 1)}B`;
  return `${(count / 1e6).toFixed(0)}M`;
}

function compact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`;
  return String(n);
}

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return 'today';
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

type Sorting = HubSort | 'recommended';

/** The kinds of model the Server's answer ranks for a task of the page. */
function kindsOf(task: HubTask | 'speech-packs'): string[] {
  if (task === 'text') return ['chat'];
  if (task === 'all') return ['chat', 'image', 'video', 'music', 'transcription', 'embedding'];
  return [task];
}

function RecommendedDetail({
  host,
  model,
  installed,
  onChanged,
  onDownloadFailure,
}: {
  host: Host;
  model: CatalogModel;
  installed: boolean;
  onChanged: () => void;
  onDownloadFailure: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const downloading = model.state === 'downloading';
  return (
    <>
      <ModelHeader
        tile={<ModelAvatar identity={model.identity} size={56} />}
        name={model.label}
        sub={roleLabel(model.role)}
      />
      <SettingsSection>Download</SettingsSection>
      <SettingsCard>
        <div className="hs-model-download">
          <div className="hs-model-download-facts">
            {formatLabel(model.format)}, {model.quantization}, {sizeWords(model.sizeBytes)}
          </div>
          <div className="hs-model-download-controls">
            <SettingsButton
              disabled={pending || installed || downloading}
              onClick={() => {
                setPending(true);
                void post('/local/models/pull', { catalogue: model.id })
                  .then(onChanged)
                  .catch((error: Error) => onDownloadFailure(error.message))
                  .finally(() => setPending(false));
              }}
            >
              {pending
                ? 'Starting…'
                : installed
                  ? 'Installed'
                  : downloading
                    ? stateLabel(model)
                    : 'Download'}
            </SettingsButton>
          </div>
          <ModelFit
            bytes={model.sizeBytes}
            projectorBytes={model.projectorBytes}
            role={model.role}
            computer={host.computer}
            acceleratorRequired={model.engine === 'diffusers'}
          />
          {!installed && model.reason && (
            <p className="hs-model-error" role="alert">
              {model.reason}
            </p>
          )}
        </div>
      </SettingsCard>
      <SettingsSection>Details</SettingsSection>
      <SettingsCard>
        <InfoRow title="Runtime" value={model.engine} />
        {model.license && (
          <InfoRow
            title="Licence"
            {...(!model.license.commercial && {
              help: `${model.license.name} limits commercial use`,
            })}
            value={model.license.name}
          />
        )}
      </SettingsCard>
    </>
  );
}

function HubRow({
  f,
  selected,
  onPick,
  languages,
  word,
}: {
  f: HubRepository;
  selected: boolean;
  onPick: () => void;
  languages: string[];
  word: string | undefined;
}) {
  const count = f.speech?.languages.length ?? 0;
  const facts = [
    f.author,
    ...(f.params ? [shortParams(f.params)] : []),
    `${compact(f.downloads)} downloads`,
    ...(f.speech ? [speechWords(f.speech, languages)] : []),
    ...(count > 1 ? [`${count} languages`] : []),
  ]
    .filter(Boolean)
    .join(', ');
  const measured = useFloatingTips()(
    'measured',
    Object.keys(f.speech?.errors ?? {}).length > 0
      ? 'Errors on a public test set, and speed on reference hardware, as the publisher measured them.'
      : undefined,
  );
  return (
    <ModelBrowserRow
      selected={selected}
      onPick={onPick}
      tile={<ModelAvatar identity={f.identity} size={40} />}
      name={nameOf(f.repo)}
      status={word ? <Chip>{word}</Chip> : <ModelCapabilities capabilities={f} />}
      facts={
        <span {...measured.hover}>
          {facts}
          {measured.tip}
        </span>
      }
    />
  );
}

function SpeechAccuracy({ facts, languages }: { facts: SpeechFacts; languages: string[] }) {
  return (
    <>
      <SettingsSection>Accuracy and speed</SettingsSection>
      <SettingsCard>
        {languages.map((code) => {
          const error = facts.errors[code];
          return (
            <InfoRow
              key={code}
              title={languageName(code)}
              value={
                error === undefined
                  ? 'Not measured'
                  : `${errorGrade(error)}, ${error.toFixed(1)}% errors`
              }
            />
          );
        })}
        {facts.seconds !== null && (
          <InfoRow
            title="Speed"
            value={`${facts.seconds.toFixed(1)} s for ${SPOKEN_SECONDS} s of speech`}
          />
        )}
      </SettingsCard>
    </>
  );
}

function HubDetail({
  repo,
  file,
  host,
  languages,
  f: searchModel,
  models,
  plans,
  installedIds,
  pendingIds,
  onFailure,
  onRepositoryPick,
  onDownloadFailure,
  onChanged,
}: {
  repo: string;
  /** The file of the repository chosen first, where one is named. */
  file: string | null;
  host: Host;
  languages: string[];
  f: HubRepository | undefined;
  models: CatalogModel[];
  plans: InstallPlan[];
  installedIds: string[];
  pendingIds: string[];
  onFailure: (message: string) => void;
  onRepositoryPick: (repository: HubRepository) => void;
  onDownloadFailure: (message: string) => void;
  onChanged: () => void;
}) {
  const [listing, setListing] = useState<HubListing | null | 'unreadable'>(null);
  const [card, setCard] = useState<string | null>(null);
  const [cardFailure, setCardFailure] = useState(false);
  const [readFailure, setReadFailure] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const quantizations = useHubRelations(repo, 'quantized');
  useEffect(() => {
    setListing(null);
    setCard(null);
    setCardFailure(false);
    setReadFailure(null);
    setCardError(null);
    let live = true;
    get<HubListing>(`/local/discover/${repo}`)
      .then((l) => {
        if (!live) return;
        setListing(l);
        if (!searchModel) onRepositoryPick(l.model);
      })
      .catch((error: Error) => {
        if (live) {
          setListing('unreadable');
          setReadFailure(error.message);
        }
      });
    getText(`/local/discover/${repo}/readme`)
      .then((text) => live && setCard(text))
      .catch((error: Error) => {
        if (live) {
          setCardFailure(true);
          setCardError(error.message);
          setCard(null);
        }
      });
    return () => {
      live = false;
    };
  }, [repo, retry]);

  const f = listing && listing !== 'unreadable' ? listing.model : searchModel;
  const page = `https://huggingface.co/${repo}`;
  const capabilities = listing && listing !== 'unreadable' ? listing.capabilities : f;
  const resolve = (url: string, key: string) => {
    if (url.startsWith('#')) return url;
    try {
      const resolved = new URL(url, `${page}/${key === 'src' ? 'resolve' : 'blob'}/main/`);
      return resolved.protocol === 'https:' ? resolved.href : '';
    } catch {
      return '';
    }
  };
  const formats = new Set(f?.formats ?? []);
  if (listing && listing !== 'unreadable') {
    for (const candidate of listing.candidates) formats.add(candidate.format);
  }
  const facts = [
    { label: 'Parameters', values: f?.params ? [shortParams(f.params)] : [] },
    { label: 'Architecture', values: f?.architecture ? [f.architecture] : [] },
    { label: 'Formats', values: [...formats].map(formatLabel) },
  ];
  const secondary = [
    { label: 'Context', values: f?.contextLength ? [`${tokens(f.contextLength)} tokens`] : [] },
    { label: 'Based on', values: f?.baseModel ? [f.baseModel] : [] },
  ];

  return (
    <>
      <ModelHeader
        tile={
          <ModelAvatar
            identity={f?.identity ?? { publisher: repo.split('/')[0]!, repository: repo }}
            size={56}
          />
        }
        name={nameOf(repo)}
        sub={repo}
        stats={
          f && (
            <>
              <ModelStat>
                <DownloadGlyph size={13} />
                {compact(f.downloads)} downloads
              </ModelStat>
              <ModelStat>
                <HeartGlyph size={13} />
                {compact(f.likes)} likes
              </ModelStat>
              {f.updatedAt && <ModelStat>Updated {ago(f.updatedAt)}</ModelStat>}
              {f.gated && <ModelStat>Gated, needs your token</ModelStat>}
            </>
          )
        }
        action={
          <SettingsButton
            label="Open on Hugging Face"
            icon={<BrandMark brand="huggingface" size={16} />}
            trailingIcon={<GoGlyph size={13} />}
            onClick={() =>
              void windowHost()
                .openExternal(page)
                .catch((e: Error) => onFailure(e.message))
            }
          />
        }
      />

      {f?.speech && languages.length > 0 && (
        <SpeechAccuracy facts={f.speech} languages={languages} />
      )}

      <SettingsSection>Download options</SettingsSection>
      {listing === null && <InfoRow title="Reading the repository…" value={null} />}
      {listing === 'unreadable' && (
        <InfoRow
          title="This repository could not be read."
          sub={
            readFailure ??
            (windowHost().remote === null
              ? 'Check the address and your access token.'
              : 'Check the address.')
          }
          value={<SettingsButton label="Retry" onClick={() => setRetry((n) => n + 1)} />}
        />
      )}
      {listing && listing !== 'unreadable' && (
        <HubDownloads
          key={`${repo}:${retry}`}
          original={listing}
          file={file}
          quantizations={quantizations}
          host={host}
          models={models}
          plans={plans}
          installedIds={installedIds}
          pendingIds={pendingIds}
          onChanged={onChanged}
          onDownloadFailure={onDownloadFailure}
        />
      )}

      {capabilities && (
        <>
          <SettingsSection>Details</SettingsSection>
          <SettingsCard>
            <ModelDetails facts={facts} capabilities={capabilities} secondary={secondary} />
          </SettingsCard>
        </>
      )}

      <RelatedModels
        key={repo}
        repo={repo}
        base={f?.baseModel ?? null}
        quantizations={quantizations}
        onPick={onRepositoryPick}
      />

      <SettingsSection>Model card</SettingsSection>
      {cardFailure && (
        <InfoRow
          title="The model card could not be read."
          {...(cardError ? { sub: cardError } : {})}
          value={<SettingsButton label="Retry" onClick={() => setRetry((n) => n + 1)} />}
        />
      )}
      {!cardFailure && card === null && <InfoRow title="Reading the card…" value={null} />}
      {card === '' && <InfoRow title="This repository publishes no card." value={null} />}
      {card && (
        <div className="hs-md hs-setrow hs-model-card">
          <Markdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeRaw, rehypeSanitize]}
            urlTransform={resolve}
            components={{
              a: ({ href, children }) => (
                <a
                  href={href}
                  onClick={(e) => {
                    e.preventDefault();
                    if (href?.startsWith('https://'))
                      void windowHost()
                        .openExternal(href)
                        .catch((e: Error) => onFailure(e.message));
                  }}
                >
                  {children}
                </a>
              ),
              img: ({ src, alt }) => <img src={src} alt={alt ?? ''} />,
            }}
          >
            {card}
          </Markdown>
        </div>
      )}
    </>
  );
}

function PackDetail({
  pack,
  model,
  installed,
  incomplete,
  onChanged,
  onDownloadFailure,
}: {
  pack: ModelPack;
  model: CatalogModel | undefined;
  installed: boolean;
  incomplete: boolean;
  onChanged: () => void;
  onDownloadFailure: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const downloading = model?.state === 'downloading';
  return (
    <>
      <ModelHeader
        tile={
          <ModelAvatar
            identity={{ publisher: pack.id.split('/')[0]!, repository: null }}
            size={56}
          />
        }
        name={pack.name}
        sub="Speech synthesis"
      />
      <p className="hs-model-settings-note">{pack.description}</p>
      <SettingsSection>Download</SettingsSection>
      <SettingsCard>
        <div className="hs-model-download">
          <div className="hs-model-download-facts">
            {formatLabel(pack.format)}, {pack.quantization}, {sizeWords(pack.sizeBytes)}
          </div>
          <div className="hs-model-download-controls">
            <SettingsButton
              disabled={pending || installed || downloading}
              onClick={() => {
                setPending(true);
                void post('/local/model-packs/pull', { id: pack.id })
                  .then(onChanged)
                  .catch((error: Error) => onDownloadFailure(error.message))
                  .finally(() => setPending(false));
              }}
            >
              {pending
                ? 'Starting…'
                : installed
                  ? 'Installed'
                  : downloading
                    ? stateLabel(model)
                    : incomplete
                      ? model?.reason
                        ? 'Retry download'
                        : 'Resume download'
                      : 'Download'}
            </SettingsButton>
          </div>
          <span className="hs-model-download-facts">
            {downloading
              ? 'View download progress in My models.'
              : 'Includes the model and the files needed to generate speech.'}
          </span>
          {!installed && model?.reason && (
            <p className="hs-model-error" role="alert">
              {model.reason}
            </p>
          )}
        </div>
      </SettingsCard>
      <SettingsSection>Details</SettingsSection>
      <SettingsCard>
        <InfoRow title="Runtime" value={pack.engine} />
        <InfoRow title="Source" value="sherpa-onnx model releases" />
        <InfoRow
          title="Try the voice"
          sub="After downloading, open the model settings in My models and choose Try model."
          value={null}
        />
      </SettingsCard>
    </>
  );
}

export function ExplorePage({
  task: openedAt,
  languages: spokenAt,
  recommended: recommendedAt,
  repository,
  recommendations,
  models,
  plans,
  host,
  kindsOff,
  installedIds,
  pendingIds,
  onChanged,
  onDownloadFailure,
}: {
  /** The task the page opens at. */
  task: HubTask;
  languages: string[];
  recommended: RecommendedModel[];
  /** The Hugging Face repository the page opens at, and the file of it chosen first. */
  repository: { repo: string; file: string | null } | null;
  /** What Hearthscale's api recommends for this computer. */
  recommendations: ModelRecommendations | undefined;
  models: CatalogModel[];
  plans: InstallPlan[];
  host: Host;
  /** The kinds of model no runtime has a build for on this computer. */
  kindsOff: string[];
  installedIds: string[];
  pendingIds: string[];
  onChanged: () => void;
  onDownloadFailure: (message: string) => void;
}) {
  const [query, setQuery] = useState(repository?.repo ?? '');
  const [sort, setSort] = useState<Sorting>('recommended');
  const [spoken, setSpoken] = useState(spokenAt);
  const [spokenKnown, setSpokenKnown] = useState<string[]>([]);
  const [found, setFound] = useState<HubRepository[]>([]);
  const spokenKey = spoken.join(',');
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(repository?.repo ?? null);
  const [token, setToken] = useState('');
  const [tokenSaved, setTokenSaved] = useState(false);
  const [tokenRevision, setTokenRevision] = useState(0);
  const [task, setTask] = useState<HubTask | 'speech-packs'>(openedAt);
  const spokenNow = task === 'transcription' ? spoken : [];
  // What the app recommends holds for the languages it was asked about.
  const recommended =
    task === 'transcription' && spokenKey === spokenAt.join(',') ? recommendedAt : [];
  const ranked = kindsOf(task)
    .flatMap((kind) => recommendations?.ranked[kind] ?? [])
    .flatMap((id) => models.filter((model) => model.id === id));
  const canRecommend = recommended.length > 0 || ranked.length > 0;
  const sorting: Sorting = sort === 'recommended' && !canRecommend ? 'trending' : sort;
  // The api's rows stand alone where no app's tool orders a search and no words
  // are typed, and they say where a search goes when there are none.
  const showRanked = sorting === 'recommended' && recommended.length === 0 && !query.trim();
  const pickedRanked = showRanked ? ranked.find((model) => `rank:${model.id}` === pick) : undefined;
  const [showToken, setShowToken] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [packs, setPacks] = useState<ModelPack[]>([]);
  const [packFailure, setPackFailure] = useState<string | null>(null);
  const [packRetry, setPackRetry] = useState(0);
  useEffect(() => {
    if (task !== 'speech-packs') return;
    let live = true;
    setPackFailure(null);
    void get<{ packs: ModelPack[] }>('/local/model-packs')
      .then((value) => {
        if (live) setPacks(value.packs);
      })
      .catch((error: Error) => {
        if (live) setPackFailure(error.message);
      });
    return () => {
      live = false;
    };
  }, [task, packRetry]);
  const visiblePacks =
    task === 'speech-packs'
      ? packs.filter((pack) =>
          `${pack.name} ${pack.description}`.toLowerCase().includes(query.toLowerCase()),
        )
      : [];
  const pickedPack = visiblePacks.find((pack) => `pack:${pack.id}` === pick);

  useEffect(() => {
    let live = true;
    const text = query.trim();
    setSearching(false);
    setFailure(null);
    if (task === 'speech-packs') {
      setFound([]);
      setPick(null);
      return;
    }
    if (showRanked) {
      setFound([]);
      setPick((current) =>
        current?.startsWith('rank:') ? current : ranked[0] ? `rank:${ranked[0].id}` : null,
      );
      return;
    }
    const repo = repoOf(text);
    const timer = setTimeout(
      () => {
        if (repo) {
          setFound([]);
          setPick(repo);
          return;
        }
        setSearching(true);
        const language =
          task === 'transcription' && spoken.length > 0
            ? `&language=${encodeURIComponent(spoken.join(','))}`
            : '';
        const asked = sorting === 'recommended' ? 'downloads' : sorting;
        get<HubRepository[]>(
          `/local/discover?q=${encodeURIComponent(text)}&sort=${asked}&task=${task}${language}`,
        )
          .then((found) => {
            if (!live) return;
            const rows =
              sorting === 'recommended' ? recommendedFirst(found, recommended, spokenNow) : found;
            setFound(rows);
            setSpokenKnown((known) => [
              ...new Set([...known, ...rows.flatMap((row) => row.speech?.languages ?? [])]),
            ]);
            setPick((current) =>
              rows.some((row) => row.repo === current) ? current : (rows[0]?.repo ?? null),
            );
            setFailure(null);
          })
          .catch((error: Error) => {
            if (live) {
              setFound([]);
              setFailure(error.message);
            }
          })
          .finally(() => {
            if (live) setSearching(false);
          });
      },
      text || spokenNow.length > 0 ? 500 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, sorting, task, spokenKey, showRanked]);

  return (
    <>
      <SettingsBreadcrumbs
        icon={<ServerGlyph size={17} />}
        items={[
          { label: windowHost().remote ?? 'Server' },
          { label: 'Explore', ...(pick ? { onPick: () => setPick(null) } : {}) },
          ...(pick ? [{ label: pickedRanked?.label ?? pickedPack?.name ?? nameOf(pick) }] : []),
        ]}
      />
      <ModelBrowser
        list={
          <>
            <div className="hs-model-browser-search">
              <SettingsSearch
                value={query}
                placeholder="Search or paste a model link"
                onChange={setQuery}
              />
            </div>
            {failure && (
              <span role="alert" className="hs-model-browser-error">
                {failure}
              </span>
            )}
            {kindsOff.includes(task) && (
              <span role="status" className="hs-model-browser-error">
                {kindsOffWords([task])}
              </span>
            )}
            <div className="hs-model-browser-toolbar">
              <SettingsSelect
                label="Model task"
                value={task}
                options={[
                  { value: 'all', label: 'All models' },
                  { value: 'text', label: 'Language & vision' },
                  { value: 'embedding', label: 'Embeddings' },
                  { value: 'rerank', label: 'Reranking' },
                  { value: 'image', label: 'Image generation' },
                  { value: 'video', label: 'Video generation' },
                  { value: 'transcription', label: 'Transcription' },
                  { value: 'diarization', label: 'Speaker diarization' },
                  { value: 'separation', label: 'Source separation' },
                  { value: 'speech', label: 'Speech synthesis' },
                  { value: 'music', label: 'Music generation' },
                  { value: 'speech-packs', label: 'Speech packs' },
                  { value: 'adapter', label: 'LoRA adapters' },
                  { value: 'draft', label: 'Draft weights' },
                ]}
                onPick={setTask}
              />
              {task === 'transcription' && (
                <MultiSelect
                  label="Languages"
                  options={orderLanguages(spokenKnown, ownLanguages())}
                  labelOf={languageName}
                  picked={spoken}
                  onPick={setSpoken}
                  searchWords="Search languages"
                  countWord="languages"
                  align="left"
                  all="All languages"
                />
              )}
              {task !== 'speech-packs' && (
                <SettingsSelect
                  label="Sort models"
                  value={sorting}
                  options={
                    canRecommend
                      ? [{ value: 'recommended' as const, label: 'Recommended' }, ...SORTS]
                      : SORTS
                  }
                  onPick={setSort}
                  minWidth={spaces(42.5)}
                />
              )}
            </div>
            <div className="hs-model-browser-toolbar">
              <span className="hs-model-browser-count">
                {task === 'speech-packs'
                  ? 'Curated speech packs'
                  : showRanked
                    ? 'Recommended for this device'
                    : searching
                      ? 'Searching Hugging Face…'
                      : query.trim()
                        ? `${found.length} repositor${found.length === 1 ? 'y' : 'ies'}`
                        : 'Hugging Face'}
              </span>
            </div>
            {visiblePacks.map((pack) => (
              <ModelBrowserRow
                key={pack.id}
                selected={pick === `pack:${pack.id}`}
                onPick={() => setPick(`pack:${pack.id}`)}
                tile={
                  <ModelAvatar
                    identity={{ publisher: pack.id.split('/')[0]!, repository: null }}
                    size={40}
                  />
                }
                name={pack.name}
                summary={pack.description}
                facts={`Speech synthesis, ${sizeWords(pack.sizeBytes)}`}
                status={
                  <ModelCapabilities
                    capabilities={{
                      vision: false,
                      tools: false,
                      reasoning: false,
                      tasks: ['text-to-speech'],
                    }}
                  />
                }
              />
            ))}
            {task === 'speech-packs' && packFailure && (
              <div className="hs-model-browser-error">
                <span>{packFailure}</span>
                <SettingsButton label="Retry" onClick={() => setPackRetry((value) => value + 1)} />
              </div>
            )}
            {showRanked &&
              ranked.map((model) => (
                <ModelBrowserRow
                  key={model.id}
                  selected={pick === `rank:${model.id}`}
                  onPick={() => setPick(`rank:${model.id}`)}
                  tile={<ModelAvatar identity={model.identity} size={40} />}
                  name={model.label}
                  summary={roleLabel(model.role)}
                  facts={`${model.quantization}, ${sizeWords(model.sizeBytes)}`}
                  status={<ModelCapabilities capabilities={model.capabilities} />}
                />
              ))}
            {found.map((f) => (
              <HubRow
                key={f.repo}
                f={f}
                selected={pick === f.repo}
                onPick={() => setPick(f.repo)}
                languages={spokenNow}
                word={recommended.find(({ repo }) => repo === f.repo)?.word}
              />
            ))}
            {windowHost().remote === null && (
              <div className="hs-model-browser-token">
                <SettingsButton
                  label={tokenSaved ? 'Access token saved' : 'Hugging Face access token'}
                  onClick={() => setShowToken(true)}
                />
              </div>
            )}
          </>
        }
        detail={
          pickedRanked ? (
            <RecommendedDetail
              host={host}
              key={pickedRanked.id}
              model={pickedRanked}
              installed={installedIds.includes(pickedRanked.id)}
              onChanged={onChanged}
              onDownloadFailure={onDownloadFailure}
            />
          ) : pickedPack ? (
            <PackDetail
              key={pickedPack.id}
              pack={pickedPack}
              model={models.find((model) => model.id === pickedPack.id)}
              installed={installedIds.includes(pickedPack.id)}
              incomplete={pendingIds.includes(pickedPack.id)}
              onChanged={onChanged}
              onDownloadFailure={onDownloadFailure}
            />
          ) : pick && !pick.startsWith('pack:') && !pick.startsWith('rank:') ? (
            <HubDetail
              host={host}
              key={`${pick}:${tokenRevision}`}
              repo={pick}
              file={pick === repository?.repo ? repository.file : null}
              languages={spokenNow}
              f={found.find((row) => row.repo === pick)}
              models={models}
              plans={plans}
              installedIds={installedIds}
              pendingIds={pendingIds}
              onRepositoryPick={(repository) => {
                setFound((rows) =>
                  rows.some((row) => row.repo === repository.repo) ? rows : [...rows, repository],
                );
                setPick(repository.repo);
              }}
              onFailure={setFailure}
              onDownloadFailure={onDownloadFailure}
              onChanged={onChanged}
            />
          ) : (
            <span className="hs-model-browser-empty">
              {searching ? 'Finding models…' : 'Select a model to explore its details.'}
            </span>
          )
        }
      />
      {showToken && (
        <Modal
          title="Hugging Face access"
          onClose={() => {
            if (!savingToken) setShowToken(false);
          }}
        >
          <div className="hs-settings-textarea">
            <TextField
              label="Hugging Face token"
              type="password"
              aria-label="Hugging Face token"
              placeholder={
                tokenSaved
                  ? 'Token saved to the keychain'
                  : 'Hugging Face token, for gated repositories'
              }
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setTokenSaved(false);
              }}
            />
            <SettingsButton
              label={savingToken ? 'Saving…' : 'Save token'}
              disabled={savingToken || !token.trim()}
              onClick={() => {
                setSavingToken(true);
                void post('/local/hf-token', { token })
                  .then(() => {
                    setFailure(null);
                    setToken('');
                    setTokenSaved(true);
                    setTokenRevision((n) => n + 1);
                    setShowToken(false);
                  })
                  .catch((e: Error) => setFailure(e.message))
                  .finally(() => setSavingToken(false));
              }}
            />
            {failure && (
              <p className="hs-model-error" role="alert">
                {failure}
              </p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

function RelatedModels({
  repo,
  base,
  quantizations,
  onPick,
}: {
  repo: string;
  base: string | null;
  quantizations: HubRelations;
  onPick: (model: HubRepository) => void;
}) {
  const [relation, setRelation] = useState('quantized');
  const other = useHubRelations(repo, relation === 'quantized' ? null : relation);
  const { rows, next, busy, error, more, retry } = relation === 'quantized' ? quantizations : other;
  const [baseError, setBaseError] = useState<string | null>(null);
  return (
    <>
      <SettingsSection>Model tree</SettingsSection>
      <SettingsCard>
        {base && (
          <InfoRow
            title="Base model"
            value={
              <SettingsButton
                label={base}
                onClick={() =>
                  void get<HubListing>(`/local/discover/${base}`)
                    .then((result) => onPick(result.model))
                    .catch((e: Error) => setBaseError(e.message))
                }
              />
            }
          />
        )}
        <InfoRow
          title="Related models"
          sub="Relationships declared on Hugging Face. Open a repository to inspect its files and runtime requirements."
          value={
            <SettingsSelect
              label="Model relationship"
              value={relation}
              disabled={busy}
              onPick={setRelation}
              options={[
                { value: 'quantized', label: 'Quantizations' },
                { value: 'finetune', label: 'Finetunes' },
                { value: 'adapter', label: 'Adapters' },
                { value: 'merge', label: 'Merges' },
              ]}
            />
          }
        />
        {baseError && <InfoRow title={baseError} value={null} />}
        {rows.map((row) => (
          <InfoRow
            key={row.repo}
            title={row.repo}
            sub={`${compact(row.downloads)} downloads${row.pipeline ? `, ${row.pipeline}` : ''}`}
            value={<SettingsButton label="View downloads" onClick={() => onPick(row)} />}
          />
        ))}
        {!rows.length && (
          <InfoRow
            title={
              busy
                ? 'Reading the model tree…'
                : error
                  ? 'Model tree unavailable'
                  : 'No declared models in this category'
            }
            value={null}
          />
        )}
        {error && (
          <InfoRow title={error} value={<SettingsButton label="Retry" onClick={retry} />} />
        )}
        {next && (
          <InfoRow
            title={`${rows.length} repositories shown`}
            value={
              <SettingsButton
                label={busy ? 'Loading…' : 'Show more'}
                disabled={busy}
                onClick={() => void more()}
              />
            }
          />
        )}
      </SettingsCard>
    </>
  );
}
