import { useEffect, useState, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import {
  ModelBrowser,
  ModelBrowserRow,
  ModelHeader,
  ModelTile,
  ModelStat,
  TextField,
  Tip,
  BrainGlyph,
  BrandMark,
  brandOfModel,
  brandOfPublisher,
  EyeGlyph,
  GoGlyph,
  HammerGlyph,
  InfoRow,
  SettingsButton,
  SettingsSearch,
  SettingsSection,
  SettingsSelect,
  type Brand,
} from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { get, getText, post } from '../daemon.ts';
import { ModelMark } from '../ModelMark.tsx';
import { StateDot } from '../StateDot.tsx';
import { gb, stateLabel, tokens, type Found, type Listing } from '../types.ts';

async function request(path: string, body: unknown): Promise<void> {
  const response = await post(path, body);
  if (!response.ok) throw new Error(`The request failed (${response.status}).`);
}

type Sort = 'trending' | 'downloads' | 'likes' | 'updated';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'trending', label: 'Trending' },
  { value: 'downloads', label: 'Most downloaded' },
  { value: 'likes', label: 'Most liked' },
  { value: 'updated', label: 'Recently updated' },
];

type Pick = { kind: 'hub'; repo: string } | { kind: 'catalogue'; id: string };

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

function brandOf(f: Found): Brand | null {
  const baseOwner = f.baseModel?.split('/')[0];
  return (
    (baseOwner ? brandOfPublisher(baseOwner) : null) ??
    brandOfPublisher(f.author) ??
    brandOfModel(f.repo.split('/')[1] ?? f.repo)
  );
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

function summaryOf(markdown: string): string | null {
  let fenced = false;
  for (const block of markdown.split(/\n\s*\n/)) {
    const lines = block.trim().split('\n');
    const fences = lines.filter((line) => line.startsWith('```')).length;
    if (fenced || fences > 0) {
      fenced = (fenced && fences % 2 === 0) || (!fenced && fences % 2 === 1);
      continue;
    }
    const first = lines[0] ?? '';
    if (/^[#>|<![*+\-=~\s]|^\d+\./.test(first)) continue;
    const text = block
      .replace(/<[^>]+>/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!/^[A-Za-z]/.test(text) || text.split(' ').length < 8 || !/[.!?]/.test(text)) continue;
    return text;
  }
  return null;
}

function Tile({ brand, author, size }: { brand: Brand | null; author: string; size: number }) {
  const [source, setSource] = useState<'organizations' | 'users' | 'none'>('organizations');
  useEffect(() => setSource('organizations'), [author]);
  return (
    <ModelTile size={size}>
      {brand ? (
        <BrandMark brand={brand} size={Math.round(size * 0.58)} />
      ) : source === 'none' ? (
        author.slice(0, 1)
      ) : (
        <img
          key={source}
          src={`https://huggingface.co/api/${source}/${author}/avatar?redirect=true`}
          alt=""
          width={size}
          height={size}
          onError={() => setSource(source === 'organizations' ? 'users' : 'none')}
        />
      )}
    </ModelTile>
  );
}

function Capabilities({ f, size = 13 }: { f: Found; size?: number }) {
  const mark = (title: string, glyph: ReactNode) => (
    <span className="hs-tipwrap hs-model-capability" aria-label={title}>
      {glyph}
      <Tip title={title} />
    </span>
  );
  return (
    <span className="hs-model-capabilities">
      {f.vision && mark('Sees images', <EyeGlyph size={size} />)}
      {f.tools && mark('Calls tools', <HammerGlyph size={size} />)}
      {f.reasoning && mark('Reasons before answering', <BrainGlyph size={size} />)}
    </span>
  );
}

function HubRow({ f, selected, onPick }: { f: Found; selected: boolean; onPick: () => void }) {
  const [summary, setSummary] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void getText(`/local/discover/${f.repo}/readme`)
      .then(summaryOf)
      .then((text) => {
        if (live) setSummary(text);
      })
      .catch(() => {
        if (live) setSummary(null);
      });
    return () => {
      live = false;
    };
  }, [f.repo]);
  const facts = [
    f.author,
    ...(f.params ? [shortParams(f.params)] : []),
    ...(f.updatedAt ? [ago(f.updatedAt)] : []),
  ].join(' \u00b7 ');
  return (
    <ModelBrowserRow
      selected={selected}
      onPick={onPick}
      tile={<Tile brand={brandOf(f)} author={f.author} size={40} />}
      name={nameOf(f.repo)}
      status={<Capabilities f={f} />}
      summary={summary}
      facts={facts}
    />
  );
}

function HubDetail({
  repo,
  f,
  onFailure,
  onChanged,
}: {
  repo: string;
  f: Found | undefined;
  onFailure: (message: string) => void;
  onChanged: () => void;
}) {
  const [listing, setListing] = useState<Listing | null | 'unreadable'>(null);
  const [card, setCard] = useState<string | null>(null);
  const [cardFailure, setCardFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setListing(null);
    setCard(null);
    setCardFailure(false);
    let live = true;
    get<Listing>(`/local/discover/${repo}`)
      .then((l) => live && setListing(l))
      .catch(() => live && setListing('unreadable'));
    getText(`/local/discover/${repo}/readme`)
      .then((text) => live && setCard(text))
      .catch(() => {
        if (live) {
          setCardFailure(true);
          setCard(null);
        }
      });
    return () => {
      live = false;
    };
  }, [repo, retry]);

  const page = `https://huggingface.co/${repo}`;
  const resolve = (url: string, key: string) => {
    if (url.startsWith('#')) return url;
    try {
      const resolved = new URL(url, `${page}/${key === 'src' ? 'resolve' : 'blob'}/main/`);
      return resolved.protocol === 'https:' ? resolved.href : '';
    } catch {
      return '';
    }
  };
  const details = f
    ? [
        ...(f.params ? [`${shortParams(f.params)} parameters`] : []),
        ...(f.architecture ? [f.architecture] : []),
        ...(f.contextLength ? [`${tokens(f.contextLength)} tokens of context`] : []),
        ...(f.pipeline ? [f.pipeline] : []),
        ...(f.baseModel ? [`from ${f.baseModel}`] : []),
      ]
    : [];

  return (
    <>
      <ModelHeader
        tile={
          <Tile
            brand={f ? brandOf(f) : brandOfModel(repo)}
            author={repo.split('/')[0]!}
            size={56}
          />
        }
        name={nameOf(repo)}
        sub={repo}
        action={
          <SettingsButton
            label="Open on Hugging Face"
            icon={<GoGlyph size={13} />}
            onClick={() =>
              void request('/local/open', { url: page }).catch((e: Error) => onFailure(e.message))
            }
          />
        }
      />
      {f && (
        <div className="hs-model-stats">
          <ModelStat>{compact(f.downloads)} downloads</ModelStat>
          <ModelStat>{compact(f.likes)} likes</ModelStat>
          {f.updatedAt && <ModelStat>Updated {ago(f.updatedAt)}</ModelStat>}
          {f.gated && <ModelStat>Gated · needs your token</ModelStat>}
        </div>
      )}

      <SettingsSection>Download options</SettingsSection>
      {listing === null && <InfoRow title="Reading the repository…" value={null} />}
      {listing === 'unreadable' && (
        <InfoRow
          title="This repository could not be read."
          sub="Check the address and your access token."
          value={<SettingsButton label="Retry" onClick={() => setRetry((n) => n + 1)} />}
        />
      )}
      {listing && listing !== 'unreadable' && listing.candidates.length === 0 && (
        <InfoRow
          title="No file in this repository runs on this machine."
          sub={`It publishes ${listing.files} file${listing.files === 1 ? '' : 's'}, and none of them names an engine this machine has.`}
          value={null}
        />
      )}
      {listing &&
        listing !== 'unreadable' &&
        listing.candidates.map((c) => (
          <InfoRow
            key={c.path}
            title={c.quantization || c.engine}
            sub={[
              c.path,
              gb(c.sizeBytes),
              ...(c.projector ? ['weights and projector'] : []),
              ...(c.verifiable ? [] : ['publishes no checksum, so its bytes are never written']),
            ].join(' · ')}
            value={
              c.verifiable ? (
                <SettingsButton
                  label={`Download ${gb(c.sizeBytes)}`}
                  strong
                  onClick={() =>
                    void request('/local/models/pull', {
                      hf: { repo: listing.repo, file: c.path },
                    })
                      .then(onChanged)
                      .catch((e: Error) => onFailure(e.message))
                  }
                />
              ) : null
            }
          />
        ))}

      {f && (details.length > 0 || f.vision || f.tools || f.reasoning) && (
        <>
          <SettingsSection>Details</SettingsSection>
          <InfoRow
            title={
              <span className="hs-model-browser-line">
                What the header states
                <Capabilities f={f} size={14} />
              </span>
            }
            {...(details.length > 0 && { sub: details.join(' · ') })}
            value={null}
          />
        </>
      )}

      <SettingsSection>Model card</SettingsSection>
      {cardFailure && (
        <InfoRow
          title="The model card could not be read."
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
                      void request('/local/open', { url: href }).catch((e: Error) =>
                        onFailure(e.message),
                      );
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

function CatalogueDetail({
  m,
  onChanged,
  onFailure,
}: {
  m: CatalogModel;
  onChanged: () => void;
  onFailure: (message: string) => void;
}) {
  const facts = [
    m.quantization || m.format,
    gb(m.sizeBytes),
    ...(m.maxContextLength ? [`${tokens(m.maxContextLength)} tokens of context`] : []),
    ...(m.capabilities.tools ? ['calls tools'] : []),
    ...(m.capabilities.vision ? ['sees images'] : []),
  ].join(' · ');
  return (
    <>
      <ModelHeader
        tile={
          <ModelTile size={56}>
            <ModelMark model={m} size={32} />
          </ModelTile>
        }
        name={m.name}
        sub={m.id}
      />
      <SettingsSection first>On this device</SettingsSection>
      <InfoRow
        title={
          <span className="hs-model-browser-line">
            <StateDot state={m.state} />
            {stateLabel(m)}
          </span>
        }
        sub={facts}
        value={
          m.state === 'absent' || m.state === 'failed' ? (
            <SettingsButton
              label={`Download ${gb(m.sizeBytes)}`}
              strong
              onClick={() =>
                void request('/local/models/pull', { catalogue: m.id })
                  .then(onChanged)
                  .catch((e: Error) => onFailure(e.message))
              }
            />
          ) : null
        }
      />
    </>
  );
}

export function ExplorePage({
  models,
  onChanged,
}: {
  models: CatalogModel[];
  onChanged: () => void;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('trending');
  const [found, setFound] = useState<Found[]>([]);
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [token, setToken] = useState('');
  const [tokenSaved, setTokenSaved] = useState(false);
  const [tokenRevision, setTokenRevision] = useState(0);

  useEffect(() => {
    let live = true;
    const text = query.trim();
    setSearching(false);
    setFailure(null);
    const repo = repoOf(text);
    const timer = setTimeout(
      () => {
        if (repo) {
          setFound([]);
          setPick({ kind: 'hub', repo });
          return;
        }
        setSearching(true);
        get<Found[]>(`/local/discover?q=${encodeURIComponent(text)}&sort=${sort}`)
          .then((rows) => {
            if (!live) return;
            setFound(rows);
            setFailure(null);
          })
          .catch(() => {
            if (live) {
              setFound([]);
              setFailure('Hugging Face did not answer that search.');
            }
          })
          .finally(() => {
            if (live) setSearching(false);
          });
      },
      text ? 500 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, sort]);

  const curated = models.filter((m) => m.curated);
  const picked: ReactNode = (() => {
    if (!pick) return null;
    if (pick.kind === 'catalogue') {
      const m = models.find((row) => row.id === pick.id);
      return m ? <CatalogueDetail m={m} onChanged={onChanged} onFailure={setFailure} /> : null;
    }
    return (
      <HubDetail
        key={`${pick.repo}:${tokenRevision}`}
        repo={pick.repo}
        f={found.find((row) => row.repo === pick.repo)}
        onFailure={setFailure}
        onChanged={onChanged}
      />
    );
  })();

  return (
    <ModelBrowser
      list={
        <>
          <div className="hs-model-browser-search">
            <SettingsSearch
              value={query}
              placeholder="Search Hugging Face, or paste a repository link"
              onChange={setQuery}
            />
          </div>
          {failure && (
            <span role="alert" className="hs-model-browser-error">
              {failure}
            </span>
          )}
          {!query.trim() && curated.length > 0 && (
            <>
              <span className="hs-model-browser-heading">Chosen for this machine</span>
              {curated.map((m) => {
                const selected = pick?.kind === 'catalogue' && pick.id === m.id;
                return (
                  <ModelBrowserRow
                    key={m.id}
                    selected={selected}
                    onPick={() => setPick({ kind: 'catalogue', id: m.id })}
                    tile={
                      <ModelTile size={32}>
                        <ModelMark model={m} size={18} />
                      </ModelTile>
                    }
                    name={m.name}
                    status={<StateDot state={m.state} />}
                    facts={`${m.quantization || m.format} \u00b7 ${gb(m.sizeBytes)} \u00b7 ${stateLabel(m)}`}
                  />
                );
              })}
            </>
          )}
          <div className="hs-model-browser-toolbar">
            <span className="hs-model-browser-count">
              {searching
                ? 'Searching Hugging Face…'
                : query.trim()
                  ? `${found.length} repositor${found.length === 1 ? 'y' : 'ies'}`
                  : 'Hugging Face'}
            </span>
            <SettingsSelect value={sort} options={SORTS} onPick={setSort} minWidth={170} />
          </div>
          {found.map((f) => (
            <HubRow
              key={f.repo}
              f={f}
              selected={pick?.kind === 'hub' && pick.repo === f.repo}
              onPick={() => setPick({ kind: 'hub', repo: f.repo })}
            />
          ))}
          <div className="hs-model-browser-token">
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
              label="Save"
              onClick={() =>
                void request('/local/hf-token', { token })
                  .then(() => {
                    setFailure(null);
                    setToken('');
                    setTokenSaved(true);
                    setTokenRevision((n) => n + 1);
                  })
                  .catch((e: Error) => setFailure(e.message))
              }
            />
          </div>
        </>
      }
      detail={
        picked ?? (
          <span className="hs-model-browser-empty">
            Pick a model to see its files and its card.
          </span>
        )
      }
    />
  );
}
