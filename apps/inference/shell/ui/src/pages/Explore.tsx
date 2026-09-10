/**
 * Explore: the Hugging Face library, read as the user browses it. The left
 * column lists the curated models this machine is offered and then what
 * the hub names — a query's matches, or with no query the whole GGUF set
 * in the chosen order — each with its maker's mark, a line of its card
 * and its facts. The right column is the one repository picked: its
 * files with the bytes each pull would write, what its header states,
 * and its card, whose HTML is drawn sanitised. A pasted repository URL
 * opens that repository directly. A
 * file that publishes no checksum says so instead of offering a download,
 * because its bytes would never be written anyway. Every read answers a
 * keystroke or a click; nothing polls the hub.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import {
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

type Sort = 'trending' | 'downloads' | 'likes' | 'updated';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'trending', label: 'Trending' },
  { value: 'downloads', label: 'Most downloaded' },
  { value: 'likes', label: 'Most liked' },
  { value: 'updated', label: 'Recently updated' },
];

/** What the right column shows: a hub repository or a curated model. */
type Pick = { kind: 'hub'; repo: string } | { kind: 'catalogue'; id: string };

/** The repository a pasted URL or an `owner/name` names, or nothing. */
function repoOf(text: string): string | null {
  const trimmed = text.trim().replace(/^https?:\/\/huggingface\.co\//, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length < 2 || !/^[\w.-]+$/.test(parts[0]!) || !/^[\w.-]+$/.test(parts[1]!)) {
    return null;
  }
  return `${parts[0]}/${parts[1]}`;
}

/** A repository's name as a person says it: the part after the owner,
 *  without the format suffix quantisers append. */
function nameOf(repo: string): string {
  return (repo.split('/')[1] ?? repo).replace(/[-_.]?gguf$/i, '').replace(/[-_]+/g, ' ');
}

/** The maker a hub row states: the base model's owner, then the row's own
 *  owner, then the model's name. */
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

/** The first paragraph of prose in a card: what the maker says the model
 *  is, without the headings, badges, pictures, tables, lists and code
 *  that come before it. */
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

/** The cards read so far, by repository: a summary line, or null where
 *  the card has no prose to take one from. */
const summaries = new Map<string, Promise<string | null>>();

function summaryFor(repo: string): Promise<string | null> {
  let pending = summaries.get(repo);
  if (!pending) {
    pending = getText(`/local/discover/${repo}/readme`)
      .then(summaryOf)
      .catch(() => null);
    summaries.set(repo, pending);
  }
  return pending;
}

/** The maker's mark on a plate, or the hub's picture of the publisher
 *  where no maker is known: an organisation's, then a user's, then the
 *  publisher's initial. */
function Tile({ brand, author, size }: { brand: Brand | null; author: string; size: number }) {
  const [source, setSource] = useState<'organizations' | 'users' | 'none'>('organizations');
  useEffect(() => setSource('organizations'), [author]);
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: size,
        height: size,
        borderRadius: 'var(--r-row)',
        background: 'var(--hov)',
        boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
        color: 'var(--mut)',
        fontSize: Math.round(size * 0.45),
        fontWeight: 'var(--fw-strong)',
        textTransform: 'uppercase',
        overflow: 'hidden',
        flex: 'none',
      }}
    >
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
          style={{ display: 'block', objectFit: 'cover' }}
          onError={() => setSource(source === 'organizations' ? 'users' : 'none')}
        />
      )}
    </span>
  );
}

/** What a repository's weights can do, as marks. */
function Capabilities({ f, size = 13 }: { f: Found; size?: number }) {
  const mark = (title: string, glyph: ReactNode) => (
    <span title={title} style={{ display: 'grid', placeItems: 'center', color: 'var(--dim)' }}>
      {glyph}
    </span>
  );
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
      {f.vision && mark('Sees images', <EyeGlyph size={size} />)}
      {f.tools && mark('Calls tools', <HammerGlyph size={size} />)}
      {f.reasoning && mark('Reasons before answering', <BrainGlyph size={size} />)}
    </span>
  );
}

/** One hub repository in the list. */
function HubRow({ f, selected, onPick }: { f: Found; selected: boolean; onPick: () => void }) {
  const [summary, setSummary] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void summaryFor(f.repo).then((text) => {
      if (live) setSummary(text);
    });
    return () => {
      live = false;
    };
  }, [f.repo]);
  const facts = [
    f.author,
    ...(f.params ? [shortParams(f.params)] : []),
    ...(f.updatedAt ? [ago(f.updatedAt)] : []),
  ].join(' · ');
  return (
    <div
      className={selected ? 'hs-boxact' : 'hs-hovbox'}
      onClick={onPick}
      style={{
        display: 'flex',
        gap: 12,
        padding: '10px 12px',
        margin: '0 6px',
        borderRadius: 'var(--r-row)',
        cursor: selected ? undefined : 'pointer',
        userSelect: 'none',
      }}
    >
      <Tile brand={brandOf(f)} author={f.author} size={40} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 'var(--fs-md)',
              fontWeight: 'var(--fw-semi)',
              color: 'var(--text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {nameOf(f.repo)}
          </span>
          <Capabilities f={f} />
        </span>
        <span
          style={{
            fontSize: 'var(--fs-sm)',
            color: 'var(--mut)',
            lineHeight: 1.4,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            minHeight: summary === undefined ? '1.4em' : undefined,
          }}
        >
          {summary ?? f.repo}
        </span>
        <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--dim)', whiteSpace: 'nowrap' }}>
          {facts}
        </span>
      </span>
    </div>
  );
}

/** A number with what it counts, in the picked repository's header. */
function Stat({ children }: { children: ReactNode }) {
  return (
    <span
      className="hs-chip"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        fontSize: 'var(--fs-sm)',
        color: 'var(--mut)',
        border: 'var(--bw) solid var(--cardb)',
      }}
    >
      {children}
    </span>
  );
}

/** The picked repository's own header: its tile, name and address. */
function Header({
  tile,
  name,
  sub,
  action,
}: {
  tile: ReactNode;
  name: string;
  sub: string;
  action?: ReactNode;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 18 }}>
      {tile}
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span
          style={{
            fontSize: 'var(--fs-title)',
            fontWeight: 'var(--fw-strong)',
            color: 'var(--text)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {name}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-mono)',
            color: 'var(--mut)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {sub}
        </span>
      </span>
      {action}
    </div>
  );
}

/** A hub repository, picked: what a pull of it would write, what its
 *  header states, and its card. */
function HubDetail({
  f,
  onFailure,
  onChanged,
}: {
  f: Found;
  onFailure: (message: string) => void;
  onChanged: () => void;
}) {
  const [listing, setListing] = useState<Listing | null | 'unreadable'>(null);
  const [card, setCard] = useState<string | null>(null);
  useEffect(() => {
    setListing(null);
    setCard(null);
    let live = true;
    get<Listing>(`/local/discover/${f.repo}`)
      .then((l) => live && setListing(l))
      .catch(() => live && setListing('unreadable'));
    getText(`/local/discover/${f.repo}/readme`)
      .then((text) => live && setCard(text))
      .catch(() => live && setCard(''));
    return () => {
      live = false;
    };
  }, [f.repo]);

  const page = `https://huggingface.co/${f.repo}`;
  const resolve = (url: string) =>
    /^(https?:|#|mailto:)/.test(url) ? url : new URL(url, `${page}/resolve/main/`).href;
  const details = [
    ...(f.params ? [`${shortParams(f.params)} parameters`] : []),
    ...(f.architecture ? [f.architecture] : []),
    ...(f.contextLength ? [`${tokens(f.contextLength)} tokens of context`] : []),
    ...(f.pipeline ? [f.pipeline] : []),
    ...(f.baseModel ? [`from ${f.baseModel}`] : []),
  ];

  return (
    <>
      <Header
        tile={<Tile brand={brandOf(f)} author={f.author} size={56} />}
        name={nameOf(f.repo)}
        sub={f.repo}
        action={
          <SettingsButton
            label="Open on Hugging Face"
            icon={<GoGlyph size={13} />}
            onClick={() => void post('/local/open', { url: page })}
          />
        }
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
        <Stat>{compact(f.downloads)} downloads</Stat>
        <Stat>{compact(f.likes)} likes</Stat>
        {f.updatedAt && <Stat>Updated {ago(f.updatedAt)}</Stat>}
        {f.gated && <Stat>Gated · needs your token</Stat>}
      </div>

      <SettingsSection>Download options</SettingsSection>
      {listing === null && <InfoRow title="Reading the repository…" value={null} />}
      {listing === 'unreadable' && (
        <InfoRow
          title="This repository could not be read."
          sub="A gated repository needs a token; a private one is never listed."
          value={null}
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
                    void post('/local/models/pull', {
                      hf: { repo: listing.repo, file: c.path },
                    }).then(async (r) => {
                      if (!r.ok) {
                        const body = await r.json().catch(() => null);
                        onFailure(String(body?.error?.message ?? r.status));
                        return;
                      }
                      onChanged();
                    })
                  }
                />
              ) : null
            }
          />
        ))}

      {(details.length > 0 || f.vision || f.tools || f.reasoning) && (
        <>
          <SettingsSection>Details</SettingsSection>
          <InfoRow
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
      {card === null && <InfoRow title="Reading the card…" value={null} />}
      {card === '' && <InfoRow title="This repository publishes no card." value={null} />}
      {card && (
        <div
          className="hs-md hs-setrow"
          style={{ padding: '4px 18px', fontSize: 'var(--fs-row)', overflowWrap: 'anywhere' }}
        >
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
                    if (href?.startsWith('https://')) void post('/local/open', { url: href });
                  }}
                >
                  {children}
                </a>
              ),
              img: ({ src, alt }) => (
                <img src={src} alt={alt ?? ''} style={{ maxWidth: '100%', height: 'auto' }} />
              ),
            }}
          >
            {card}
          </Markdown>
        </div>
      )}
    </>
  );
}

/** A curated model, picked: what it is and where it stands on this device. */
function CatalogueDetail({ m, onChanged }: { m: CatalogModel; onChanged: () => void }) {
  const facts = [
    m.quantization || m.format,
    gb(m.sizeBytes),
    ...(m.maxContextLength ? [`${tokens(m.maxContextLength)} tokens of context`] : []),
    ...(m.capabilities.tools ? ['calls tools'] : []),
    ...(m.capabilities.vision ? ['sees images'] : []),
  ].join(' · ');
  return (
    <>
      <Header
        tile={
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 56,
              height: 56,
              borderRadius: 'var(--r-row)',
              background: 'var(--hov)',
              boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
              flex: 'none',
            }}
          >
            <ModelMark model={m} size={32} />
          </span>
        }
        name={m.name}
        sub={m.id}
      />
      <SettingsSection first>On this device</SettingsSection>
      <InfoRow
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
              onClick={() => void post('/local/models/pull', { catalogue: m.id }).then(onChanged)}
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

  // The listing follows the typing and the chosen order; a repository
  // reference opens that repository rather than searching for its name.
  useEffect(() => {
    const text = query.trim();
    const repo = repoOf(text);
    const timer = setTimeout(
      () => {
        if (repo) {
          setPick({ kind: 'hub', repo });
          return;
        }
        setSearching(true);
        get<Found[]>(`/local/discover?q=${encodeURIComponent(text)}&sort=${sort}`)
          .then((rows) => {
            setFound(rows);
            setFailure(null);
          })
          .catch(() => setFailure('Hugging Face did not answer that search.'))
          .finally(() => setSearching(false));
      },
      text ? 500 : 0,
    );
    return () => clearTimeout(timer);
  }, [query, sort]);

  const curated = models.filter((m) => m.curated);
  const picked: ReactNode = (() => {
    if (!pick) return null;
    if (pick.kind === 'catalogue') {
      const m = models.find((row) => row.id === pick.id);
      return m ? <CatalogueDetail m={m} onChanged={onChanged} /> : null;
    }
    // A pasted address names a repository the listing may not hold; its
    // row is then the address alone until the repository has been read.
    const f: Found = found.find((row) => row.repo === pick.repo) ?? {
      repo: pick.repo,
      author: pick.repo.split('/')[0] ?? '',
      baseModel: null,
      downloads: 0,
      likes: 0,
      gated: false,
      updatedAt: null,
      pipeline: null,
      architecture: null,
      params: null,
      contextLength: null,
      vision: false,
      tools: false,
      reasoning: false,
    };
    return <HubDetail f={f} onFailure={setFailure} onChanged={onChanged} />;
  })();

  const column = (children: ReactNode, style: CSSProperties) => (
    <div
      className="hs-scroll"
      style={{
        minHeight: 0,
        overflow: 'hidden auto',
        display: 'flex',
        flexDirection: 'column',
        ...style,
      }}
    >
      {children}
    </div>
  );

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      {column(
        <>
          <div style={{ padding: '10px 12px 6px', flex: 'none' }}>
            <SettingsSearch
              value={query}
              placeholder="Search Hugging Face, or paste a repository link"
              onChange={setQuery}
            />
          </div>
          {failure && (
            <span
              style={{ padding: '4px 18px 8px', fontSize: 'var(--fs-sm)', color: 'var(--bad)' }}
            >
              {failure}
            </span>
          )}
          {!query.trim() && curated.length > 0 && (
            <>
              <span
                style={{ padding: '8px 18px 4px', fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}
              >
                Chosen for this machine
              </span>
              {curated.map((m) => {
                const selected = pick?.kind === 'catalogue' && pick.id === m.id;
                return (
                  <div
                    key={m.id}
                    className={selected ? 'hs-boxact' : 'hs-hovbox'}
                    onClick={() => setPick({ kind: 'catalogue', id: m.id })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '8px 12px',
                      margin: '0 6px',
                      borderRadius: 'var(--r-row)',
                      cursor: selected ? undefined : 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    <span
                      style={{
                        display: 'grid',
                        placeItems: 'center',
                        width: 32,
                        height: 32,
                        borderRadius: 'var(--r-row)',
                        background: 'var(--hov)',
                        boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
                        flex: 'none',
                      }}
                    >
                      <ModelMark model={m} size={18} />
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 'var(--fs-md)',
                          fontWeight: 'var(--fw-semi)',
                          color: 'var(--text)',
                        }}
                      >
                        {m.name}
                      </span>
                      <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--dim)' }}>
                        {m.quantization || m.format} · {gb(m.sizeBytes)} · {stateLabel(m)}
                      </span>
                    </span>
                    <StateDot state={m.state} />
                  </div>
                );
              })}
            </>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px 4px 18px',
              flex: 'none',
            }}
          >
            <span style={{ flex: 1, fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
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
          <span style={{ flex: 1 }} />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '14px 12px 12px 18px',
              borderTop: 'var(--bw) solid var(--line)',
              flex: 'none',
            }}
          >
            <input
              className="hs-in"
              type="password"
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
              style={{
                flex: 1,
                minWidth: 0,
                height: 30,
                padding: '0 10px',
                borderRadius: 'var(--r-row)',
                border: 'var(--bw) solid var(--cardb)',
                background: 'var(--hov)',
                color: 'var(--text)',
                fontSize: 'var(--fs-body)',
                outline: 'none',
              }}
            />
            <SettingsButton
              label="Save"
              onClick={() =>
                void post('/local/hf-token', { token }).then((r) => {
                  if (!r.ok) return setFailure('The token could not be stored.');
                  setToken('');
                  setTokenSaved(true);
                })
              }
            />
          </div>
        </>,
        { width: 400, flex: 'none', borderRight: 'var(--bw) solid var(--line)' },
      )}
      {column(
        picked ?? (
          <span style={{ margin: 'auto', fontSize: 'var(--fs-md)', color: 'var(--mut)' }}>
            Pick a model to see its files and its card.
          </span>
        ),
        { flex: 1, minWidth: 0, padding: '22px 32px 36px' },
      )}
    </div>
  );
}
