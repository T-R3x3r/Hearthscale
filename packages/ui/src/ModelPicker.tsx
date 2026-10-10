/**
 * The models an app runs, in the inner window's header: one trigger per
 * model kind for an app that uses one or two kinds; from three kinds on,
 * the first kind keeps its own trigger and the rest share one. A trigger
 * shows the model's publisher mark and its name. A press opens the
 * picker: the providers on a rail, a search above long lists, and a row
 * per model with where it runs; the first row is the platform's own
 * choice, Automatic, with the model it picks. A model this computer's
 * Server has not downloaded is downloaded from its row.
 */
import { useMemo, useState } from 'react';
import type { ModelCard, ModelKind, ProviderSummary } from '@hearthscale/contract';
import { ModelAvatar } from './ModelAvatar.js';
import { ModelMemory } from './ModelFit.js';
import { ProviderMark } from './ProviderMark.js';
import { percentWords } from './chat/tool-words.js';
import {
  AppsGlyph,
  CheckGlyph,
  ChevronDownGlyph,
  DownloadGlyph,
  LaptopGlyph,
} from './shell-icons.js';
import { MenuSurface, Tip, type MenuAnchor } from './ShellMenu.js';
import { TextInput } from './TextInput.js';

export interface ModelPickerKind {
  kind: ModelKind;
  /** The card in use and whether the platform chose it, or why none can
   *  run. */
  current: { card: ModelCard; automatic: boolean } | { card: null; reason: string };
  /** The card Automatic picks; null when none fits. */
  automatic: ModelCard | null;
  /** The cards a choice may name. */
  cards: ModelCard[];
}

export interface ModelPickerProps {
  kinds: ModelPickerKind[];
  providers: ProviderSummary[];
  /** Words a trigger with no model shows instead of "No model", such as
   *  the Server starting. */
  waiting?: string;
  /** The share of each card's files on this computer while it downloads,
   *  by card id. */
  downloads?: Record<string, number>;
  /** A card chosen for a kind, or null for Automatic. */
  onPick: (kind: ModelKind, card: string | null) => void;
  /** Starts the download of a card this computer's Server has not
   *  downloaded. */
  onDownload?: (card: string) => void;
}

/** What every page calls each kind of model, and the utility role. */
export const MODEL_KIND_WORDS: Record<ModelKind | 'utility', string> = {
  chat: 'Chat model',
  utility: 'Utility model',
  embedding: 'Embedding model',
  image: 'Image model',
  music: 'Music model',
  speech: 'Speech model',
  transcription: 'Transcription model',
};

/** Longer lists open with a search field above them. */
const SEARCH_ABOVE = 12;

/** Where a card runs, or why it cannot; a download in words, with the
 *  share on this computer where it is known. */
export function whereWords(
  card: ModelCard,
  provider: ProviderSummary | undefined,
  share?: number,
): string {
  if (card.state === 'absent') return 'Not downloaded';
  if (card.state === 'downloading')
    return share === undefined ? 'Downloading' : `Downloading, ${percentWords(share)}`;
  if (card.state === 'unavailable') return card.reason ?? provider?.message ?? 'Unavailable';
  if (provider?.remote) return `On ${provider.remote.name}`;
  if (card.location === 'local')
    return provider?.kind === 'hearthd' ? 'This computer' : `This computer, ${provider?.label}`;
  if (card.location === 'lan') return `On the network, ${provider?.label}`;
  return `In the cloud, ${provider?.label}`;
}

function CardMark({ card, size }: { card: ModelCard | null; size: number }) {
  return card?.identity ? (
    <ModelAvatar identity={card.identity} size={size} />
  ) : (
    <LaptopGlyph size={size} className="hs-provider-mark" />
  );
}

/** Whether a card is one this computer's own Server can download. */
function downloadable(card: ModelCard, provider: ProviderSummary | undefined): boolean {
  return card.state === 'absent' && provider?.kind === 'hearthd' && !provider.remote;
}

function Picker({
  entry,
  providers,
  downloads,
  onPick,
  onDownload,
}: {
  entry: ModelPickerKind;
  providers: ProviderSummary[];
  downloads: Record<string, number>;
  onPick: (card: string | null) => void;
  onDownload: ((card: string) => void) | undefined;
}) {
  const [rail, setRail] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);
  const shown = entry.cards.filter(
    (c) =>
      (rail === null || c.provider === rail) &&
      (!query.trim() || c.label.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const onRail = providers.filter((p) => entry.cards.some((c) => c.provider === p.id));
  const chosen = entry.current.card && !entry.current.automatic ? entry.current.card.id : null;
  const row = (card: ModelCard) => {
    const ready = card.state === 'ready';
    const provider = byId.get(card.provider);
    const download = onDownload && downloadable(card, provider) ? onDownload : undefined;
    return (
      <button
        key={card.id}
        type="button"
        role="menuitemradio"
        aria-checked={card.id === chosen}
        aria-disabled={!ready && !download}
        className="hs-picker-row"
        data-state={card.state}
        {...(download && { 'data-download': 'true' })}
        {...(card.reason && { title: card.reason })}
        onClick={() => (ready ? onPick(card.id) : download?.(card.id))}
      >
        <CardMark card={card} size={20} />
        <span className="hs-picker-row-text">
          <span className="hs-picker-row-name">{card.label}</span>
          <span className="hs-picker-row-sub">
            {whereWords(card, provider, downloads[card.id])}
          </span>
        </span>
        {card.memory && <ModelMemory plan={card.memory} />}
        {download && (
          <span className="hs-picker-row-action">
            <DownloadGlyph size={12} />
            Download
          </span>
        )}
        {card.id === chosen && <CheckGlyph size={13} />}
      </button>
    );
  };
  return (
    <div className="hs-picker">
      <div className="hs-picker-rail">
        <button
          type="button"
          className="hs-picker-rail-item hs-tipwrap"
          data-active={rail === null ? 'true' : undefined}
          onClick={() => setRail(null)}
        >
          <AppsGlyph size={16} />
          <Tip
            title="Every provider"
            style={{ left: 'calc(var(--space) * 10)', top: 'var(--space)' }}
          />
        </button>
        {onRail.map((p) => (
          <button
            key={p.id}
            type="button"
            className="hs-picker-rail-item hs-tipwrap"
            data-active={rail === p.id ? 'true' : undefined}
            onClick={() => setRail(p.id)}
          >
            <ProviderMark provider={p} size={16} />
            <Tip title={p.label} style={{ left: 'calc(var(--space) * 10)', top: 'var(--space)' }} />
          </button>
        ))}
      </div>
      <div className="hs-picker-main">
        {entry.cards.length > SEARCH_ABOVE && (
          <div className="hs-picker-search">
            <TextInput
              placeholder="Search models"
              value={query}
              autoFocus
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        <div className="hs-picker-list hs-scroll">
          {rail === null && !query.trim() && (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={chosen === null}
              className="hs-picker-row"
              data-state={entry.automatic ? 'ready' : 'absent'}
              onClick={() => onPick(null)}
            >
              <CardMark card={entry.automatic} size={20} />
              <span className="hs-picker-row-text">
                <span className="hs-picker-row-name">
                  {entry.automatic ? `Automatic (${entry.automatic.label})` : 'Automatic'}
                </span>
                <span className="hs-picker-row-sub">
                  {entry.automatic
                    ? 'Hearthscale picks the model that fits'
                    : entry.current.card === null
                      ? entry.current.reason
                      : 'No model fits'}
                </span>
              </span>
              {chosen === null && <CheckGlyph size={13} />}
            </button>
          )}
          {rail === null
            ? onRail.map((p) => {
                const rows = shown.filter((c) => c.provider === p.id);
                return rows.length ? (
                  <div key={p.id} className="hs-picker-section">
                    <span className="hs-picker-heading">{p.label}</span>
                    {rows.map(row)}
                  </div>
                ) : null;
              })
            : shown.map(row)}
          {shown.length === 0 && query.trim() && (
            <span className="hs-picker-empty">No model matches.</span>
          )}
        </div>
      </div>
    </div>
  );
}

function Trigger({
  entry,
  provider,
  waiting,
  open,
  onPress,
}: {
  entry: ModelPickerKind;
  /** The provider of the model it shows. */
  provider: ProviderSummary | undefined;
  waiting: string | undefined;
  open: boolean;
  onPress: (element: HTMLElement) => void;
}) {
  const { current } = entry;
  const name = current.card
    ? current.automatic
      ? `Automatic (${current.card.label})`
      : current.card.label
    : (waiting ?? 'No model');
  return (
    <button
      type="button"
      className={`hs-model-trigger hs-hovbox hs-tipwrap${open ? ' hs-boxsel' : ''}`}
      onClick={(e) => onPress(e.currentTarget)}
    >
      <CardMark card={current.card} size={16} />
      <span className="hs-model-trigger-name">{name}</span>
      <ChevronDownGlyph size={11} className="hs-model-trigger-chevron" />
      {!open && (
        <Tip
          style={{ top: 'calc(var(--space) * 8)', right: 0 }}
          title={MODEL_KIND_WORDS[entry.kind]}
          sub={current.card ? whereWords(current.card, provider) : current.reason}
        />
      )}
    </button>
  );
}

/** @category Models */
export function ModelPicker({
  kinds,
  providers,
  waiting,
  downloads = {},
  onPick,
  onDownload,
}: ModelPickerProps) {
  const [open, setOpen] = useState<{ kind: ModelKind; anchor: MenuAnchor } | null>(null);
  const [more, setMore] = useState<MenuAnchor | null>(null);
  const own = kinds.slice(0, kinds.length > 2 ? 1 : 2);
  const shared = kinds.slice(own.length);
  const entry = open ? kinds.find((k) => k.kind === open.kind) : undefined;
  const press = (kind: ModelKind, element: HTMLElement) =>
    setOpen(open?.kind === kind ? null : { kind, anchor: { key: kind, element } });
  return (
    <span className="hs-model-picker">
      {own.map((k) => (
        <Trigger
          key={k.kind}
          entry={k}
          provider={providers.find((p) => p.id === k.current.card?.provider)}
          waiting={waiting}
          open={open?.kind === k.kind}
          onPress={(element) => press(k.kind, element)}
        />
      ))}
      {shared.length > 0 && (
        <button
          type="button"
          className={`hs-model-trigger hs-hovbox${more || (open && shared.some((k) => k.kind === open.kind)) ? ' hs-boxsel' : ''}`}
          onClick={(e) => setMore(more ? null : { key: 'more', element: e.currentTarget })}
        >
          <span className="hs-model-trigger-name">{shared.length} more models</span>
          <ChevronDownGlyph size={11} className="hs-model-trigger-chevron" />
        </button>
      )}
      {more && (
        <MenuSurface anchor={more} align="right" keyboard onDismiss={() => setMore(null)}>
          {shared.map((k) => (
            <button
              key={k.kind}
              type="button"
              role="menuitem"
              className="hs-picker-row"
              data-state="ready"
              onClick={() => {
                const element = more.element;
                setMore(null);
                setOpen({ kind: k.kind, anchor: { key: k.kind, element } });
              }}
            >
              <CardMark card={k.current.card} size={20} />
              <span className="hs-picker-row-text">
                <span className="hs-picker-row-name">{MODEL_KIND_WORDS[k.kind]}</span>
                <span className="hs-picker-row-sub">
                  {k.current.card ? k.current.card.label : 'No model'}
                </span>
              </span>
            </button>
          ))}
        </MenuSurface>
      )}
      {open && entry && (
        <MenuSurface
          anchor={open.anchor}
          align="right"
          keyboard
          minWidth={360}
          maxWidth={360}
          onDismiss={() => setOpen(null)}
        >
          <Picker
            entry={entry}
            providers={providers}
            downloads={downloads}
            onPick={(card) => {
              setOpen(null);
              onPick(entry.kind, card);
            }}
            onDownload={onDownload}
          />
        </MenuSurface>
      )}
    </span>
  );
}
