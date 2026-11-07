/**
 * The models an app runs, in the inner window's header: one trigger per
 * model kind for an app that uses one or two kinds; from three kinds on,
 * the first kind keeps its own trigger and the rest share one. A trigger
 * shows the model's publisher mark and its name. A press opens the
 * picker: a search above long lists, and one list of the models that fit,
 * the ready ones first, each with where it runs and the memory it takes;
 * the model in use is checked. A model this computer's Server has not
 * downloaded is downloaded from its row, and one a paired Server has not
 * is asked of that Server, which installs it once the person there
 * approves. A caller may add a word to a row and suggest models no Server holds
 * yet, which then come first with the model in use. Below the list, a row gives a
 * kind back to the default model where it can go back, and the last row opens the
 * Server window's Explore page at the task that lists models of the kind, where
 * one does.
 */
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  discoverTask,
  type CardState,
  type DiscoverTask,
  type ModelCard,
  type ModelKind,
  type ProviderSummary,
} from '@hearthscale/contract';
import { ModelAvatar } from './ModelAvatar.js';
import { ModelMemory } from './ModelFit.js';
import { OverlayScroll } from './OverlayScroll.js';
import { percentWords } from './chat/tool-words.js';
import { CheckGlyph, ChevronDownGlyph, DownloadGlyph, LaptopGlyph } from './shell-icons.js';
import { SettingsSearch } from './settings.js';
import { MDivider, MItem, MenuSurface, useFloatingTips, type MenuAnchor } from './ShellMenu.js';

export interface ModelPickerKind {
  kind: ModelKind;
  /** The card in use, or why none can run. */
  current: { card: ModelCard } | { card: null; reason: string };
  /** The cards a choice may name. */
  cards: ModelCard[];
  /** What a ready card's row says in place of where it runs. */
  describe?: (card: ModelCard) => string;
  /** A word beside a card's name, such as what it was picked for. */
  word?: (card: ModelCard) => string | undefined;
  /** Models below the list that no Server holds yet. A menu with them is wider
   *  and taller, and shows its search field however short the list is. */
  suggestions?: ModelSuggestion[];
  onOpen?: () => void;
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
  /** The cards a paired Server was asked for, whose install waits for the
   *  person there. */
  asked?: string[];
  /** A card chosen for a kind. */
  onPick: (kind: ModelKind, card: string) => void;
  /** Gives a kind back to the default model; the picker offers it only
   *  where this is set. */
  onDefault?: (kind: ModelKind) => void;
  /** Starts the download of a card this computer's Server has not
   *  downloaded, or asks a paired Server for a card it has not. */
  onDownload?: (card: string) => void;
  /** Opens this computer's Server window at its Explore page, at a task;
   *  the picker offers it for a kind that `discoverTask` gives a task. */
  onExplore?: (task: DiscoverTask) => void;
}

/** What every page calls a kind of model, or the utility role: its word
 *  with a capital and spaces for its dashes, then "model". */
export function modelKindWords(kind: ModelKind): string {
  const words = kind.replaceAll('-', ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} model`;
}

export interface ModelSuggestionPlace {
  id: string;
  name: string;
  here: boolean;
}

/** A model the picker suggests that no Server holds yet. @category Models */
export interface ModelSuggestion {
  key: string;
  name: string;
  mark: ReactNode;
  word?: string | undefined;
  sub: string;
  /** Where it can go: a press takes the only one, or shows them to choose from. */
  places: ModelSuggestionPlace[];
  onTake: (place: string) => void;
}

/** Longer lists open with a search field above them. */
const SEARCH_ABOVE = 12;

const PICKER_WIDTH = 320;
const SUGGESTING_WIDTH = 440;

/** The picker's order: the models a press picks first, then those a
 *  press downloads or that cannot run. */
const STATE_ORDER: Record<CardState, number> = {
  ready: 0,
  downloading: 1,
  absent: 2,
  unavailable: 3,
};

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

function RowText({ name, word, sub }: { name: string; word?: string | undefined; sub: string }) {
  return (
    <span className="hs-picker-row-text">
      <span className="hs-picker-row-name">
        {name}
        {word && <span className="hs-picker-row-word">{word}</span>}
      </span>
      <span className="hs-picker-row-sub">{sub}</span>
    </span>
  );
}

function CardMark({ card, size }: { card: ModelCard | null; size: number }) {
  return card?.identity ? (
    <ModelAvatar identity={card.identity} server={card.provider} size={size} />
  ) : (
    <LaptopGlyph size={size} className="hs-provider-mark" />
  );
}

/** Whether a card is one this computer's own Server can download. */
function downloadable(card: ModelCard, provider: ProviderSummary | undefined): boolean {
  return card.state === 'absent' && provider?.kind === 'hearthd' && !provider.remote;
}

/** The name of the paired Server a card can be asked of, or null for a
 *  card no Server is asked for. */
function pairedServer(card: ModelCard, provider: ProviderSummary | undefined): string | null {
  return card.state === 'absent' && provider?.kind === 'hearthd' && provider.remote
    ? provider.label
    : null;
}

function Picker({
  entry,
  providers,
  downloads,
  asked,
  onPick,
  onDownload,
  onClose,
}: {
  entry: ModelPickerKind;
  providers: ProviderSummary[];
  downloads: Record<string, number>;
  asked: string[];
  onPick: (card: string) => void;
  onDownload: ((card: string) => void) | undefined;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [choosing, setChoosing] = useState<string | null>(null);
  const tips = useFloatingTips();
  const byId = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);
  const current = entry.current.card;
  const chosen = current?.id ?? null;
  const cards =
    current && !entry.cards.some((c) => c.id === current.id)
      ? [current, ...entry.cards]
      : entry.cards;
  const needle = query.trim().toLowerCase();
  const shown = cards
    .filter((c) => !needle || c.label.toLowerCase().includes(needle))
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
  const empty = needle
    ? 'No model matches.'
    : entry.current.card === null
      ? entry.current.reason
      : null;
  // The model in use and those the data picks come first, with the suggestions
  // beside them, for they are what a menu with suggestions is opened for.
  const leads = (card: ModelCard) =>
    !entry.suggestions || card.id === chosen || !!entry.word?.(card);
  const lead = shown.filter(leads);
  const rest = shown.filter((card) => !leads(card));
  const suggestion = (one: ModelSuggestion) => {
    const only = one.places.length === 1 ? one.places[0] : undefined;
    return (
      <Fragment key={one.key}>
        <button
          type="button"
          role="menuitem"
          className="hs-picker-row"
          data-state="absent"
          data-download="true"
          onClick={() => {
            if (!only) {
              setChoosing((held) => (held === one.key ? null : one.key));
              return;
            }
            onClose();
            one.onTake(only.id);
          }}
        >
          {one.mark}
          <RowText name={one.name} word={one.word} sub={one.sub} />
          <span className="hs-picker-row-action">
            <DownloadGlyph size={12} />
            {only && !only.here ? `Ask ${only.name}` : 'Download'}
          </span>
          <span className="hs-picker-row-check" />
        </button>
        {choosing === one.key &&
          one.places.map((place) => (
            <MItem
              key={place.id}
              label={place.here ? 'This computer' : `Ask ${place.name}`}
              onClick={() => {
                onClose();
                one.onTake(place.id);
              }}
            />
          ))}
      </Fragment>
    );
  };
  const row = (card: ModelCard) => {
    const ready = card.state === 'ready';
    const provider = byId.get(card.provider);
    const server = pairedServer(card, provider);
    const waiting = server !== null && asked.includes(card.id);
    const ask = waiting ? null : server;
    const download =
      onDownload && (downloadable(card, provider) || ask !== null) ? onDownload : undefined;
    const { hover, tip } = tips(card.id, card.reason);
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
        {...hover}
        onClick={() => (ready ? onPick(card.id) : download?.(card.id))}
      >
        <CardMark card={card} size={20} />
        <RowText
          name={card.label}
          word={entry.word?.(card)}
          sub={
            waiting
              ? `Waiting for ${server}`
              : ready && entry.describe
                ? [provider?.remote && `On ${provider.remote.name}`, entry.describe(card)]
                    .filter(Boolean)
                    .join(', ')
                : [
                    whereWords(card, provider, downloads[card.id]),
                    card.limitingLicense && `${card.limitingLicense} limits commercial use`,
                  ]
                    .filter(Boolean)
                    .join(', ')
          }
        />
        {card.memory && <ModelMemory plan={card.memory} short />}
        {download && (
          <span className="hs-picker-row-action">
            <DownloadGlyph size={12} />
            {ask !== null ? `Ask ${ask}` : 'Download'}
          </span>
        )}
        <span className="hs-picker-row-check">
          {card.id === chosen && <CheckGlyph size={13} />}
        </span>
        {tip}
      </button>
    );
  };
  return (
    <div className="hs-picker" {...(entry.suggestions && { 'data-tall': 'true' })}>
      {(entry.suggestions || cards.length > SEARCH_ABOVE) && (
        <div className="hs-picker-search">
          <SettingsSearch value={query} placeholder="Search models" onChange={setQuery} autoFocus />
        </div>
      )}
      <OverlayScroll className="hs-picker-list hs-scroll">
        {lead.map(row)}
        {shown.length === 0 && empty && <span className="hs-picker-empty">{empty}</span>}
        {entry.suggestions
          ?.filter((one) => !needle || one.name.toLowerCase().includes(needle))
          .map(suggestion)}
        {rest.map(row)}
      </OverlayScroll>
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
  const name = current.card ? current.card.label : (waiting ?? 'No model');
  const { hover, tip } = useFloatingTips()('model', open ? undefined : modelKindWords(entry.kind), {
    sub: current.card ? whereWords(current.card, provider) : current.reason,
  });
  return (
    <button
      type="button"
      className={`hs-model-trigger hs-hovbox${open ? ' hs-boxsel' : ''}`}
      onClick={(e) => onPress(e.currentTarget)}
      {...hover}
    >
      <CardMark card={current.card} size={16} />
      <span className="hs-model-trigger-name hs-cut">{name}</span>
      <ChevronDownGlyph size={11} className="hs-model-trigger-chevron" />
      {tip}
    </button>
  );
}

/** @category Models */
export function ModelPicker({
  kinds,
  providers,
  waiting,
  downloads = {},
  asked = [],
  onPick,
  onDefault,
  onDownload,
  onExplore,
}: ModelPickerProps) {
  const [open, setOpen] = useState<{ kind: ModelKind; anchor: MenuAnchor } | null>(null);
  const [more, setMore] = useState<MenuAnchor | null>(null);
  const own = kinds.slice(0, kinds.length > 2 ? 1 : 2);
  const shared = kinds.slice(own.length);
  const entry = open ? kinds.find((k) => k.kind === open.kind) : undefined;
  const task = onExplore && entry ? discoverTask(entry.kind) : null;
  const press = (kind: ModelKind, element: HTMLElement) => {
    if (open?.kind !== kind) kinds.find((k) => k.kind === kind)?.onOpen?.();
    setOpen(open?.kind === kind ? null : { kind, anchor: { key: kind, element } });
  };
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
          <span className="hs-model-trigger-name hs-cut">{shared.length} more models</span>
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
                <span className="hs-picker-row-name">{modelKindWords(k.kind)}</span>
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
          minWidth={entry.suggestions ? SUGGESTING_WIDTH : PICKER_WIDTH}
          maxWidth={entry.suggestions ? SUGGESTING_WIDTH : PICKER_WIDTH}
          onDismiss={() => setOpen(null)}
        >
          <Picker
            entry={entry}
            providers={providers}
            downloads={downloads}
            asked={asked}
            onPick={(card) => {
              setOpen(null);
              onPick(entry.kind, card);
            }}
            onDownload={onDownload}
            onClose={() => setOpen(null)}
          />
          {(onDefault || task) && <MDivider />}
          {onDefault && (
            <MItem
              label="Use the default model"
              onClick={() => {
                setOpen(null);
                onDefault(entry.kind);
              }}
            />
          )}
          {onExplore && task && (
            <MItem
              label="Get more models"
              onClick={() => {
                setOpen(null);
                onExplore(task);
              }}
            />
          )}
        </MenuSurface>
      )}
    </span>
  );
}
