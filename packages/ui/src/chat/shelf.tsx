/**
 * The composer's shelf: what rides the next message besides its words.
 * Pictures show as tiles that open over the window, other files as rows
 * with their system icons, and terminal lines, the folders the
 * conversation reaches, the place of the file index its search keeps to
 * and what the window's views add to the model's context as chips in
 * their own soft colours. What was chosen
 * before a conversation exists is held by the host until the first send
 * makes it part of the conversation.
 */
import type { ContextChip, MountMode, UserPart } from '@hearthscale/contract';
import { AppIcon } from '../AppIcon.js';
import { SystemIcon } from '../fileIcons.js';
import { useFloatingTips } from '../ShellMenu.js';
import {
  CloseGlyph,
  DocGlyph,
  FileSearchGlyph,
  FolderGlyph,
  TerminalLinesGlyph,
} from '../shell-icons.js';
import { useAppIcon } from './ActivityRows.js';
import { useAssetUrl } from './Media.js';
import { useChat } from './source.js';
import { baseName, sizeWords } from './tool-words.js';

/** A place of the device's file index: a folder by its absolute path, or
 *  the device, which has none. */
export interface SearchPlace {
  id: string;
  name: string;
  path?: string;
}

/** A file of the next message that is part of the conversation. */
export type AttachedPart = Extract<UserPart, { kind: 'asset' | 'file' }>;

export type ShelfItem =
  /** A picture or a sound kept as an asset, or a file by a root the
   *  conversation reaches. */
  | { kind: 'part'; part: AttachedPart; name: string; size?: number }
  /** A file chosen before the conversation exists, held by the host under
   *  `ref`; a held item that does not last is gone after a restart. */
  | {
      kind: 'held';
      ref: string;
      name: string;
      mediaType: string | null;
      size?: number;
      /** A picture's address, for its tile. */
      picture?: string;
      lasting: boolean;
    }
  /** A folder chosen before the conversation exists, with its access. */
  | { kind: 'folder'; path: string; mode: 'read' | 'read-write' }
  | { kind: 'selection'; id: string; shell: string; text: string };

/** The mark of a view's context chip: its app's own icon, as the `@`
 *  chips show it. */
function ContextMark({ app }: { app: string }) {
  return <AppIcon src={useAppIcon(app)} size={12} />;
}

export function shelfKey(item: ShelfItem): string {
  switch (item.kind) {
    case 'part':
      return item.part.kind === 'asset'
        ? `asset:${item.part.asset}`
        : `file:${item.part.root}:${item.part.path}`;
    case 'held':
      return `held:${item.ref}`;
    case 'folder':
      return `folder:${item.path}`;
    case 'selection':
      return `selection:${item.id}`;
  }
}

/** The block a terminal selection rides the prompt as. */
export function selectionBlock(item: Extract<ShelfItem, { kind: 'selection' }>): string {
  return [`<terminal_selection shell="${item.shell}">`, item.text, '</terminal_selection>'].join(
    '\n',
  );
}

const lines = (text: string) => text.split('\n').length;

/** The slice keeps a long block from laying out in full. */
function chipLabel(chip: ContextChip): string {
  const { block } = chip;
  return (
    chip.title ??
    (block.type === 'text' && typeof block.text === 'string'
      ? block.text.replace(/\s+/g, ' ').trim().slice(0, 120)
      : block.type === 'image'
        ? 'Picture'
        : block.type === 'audio'
          ? 'Sound'
          : block.type === 'resource_link' && typeof block.name === 'string'
            ? block.name
            : block.type === 'structured'
              ? 'Data'
              : 'Content')
  );
}

/** What a chip of a view's context holds, for its tip: its app, and its
 *  words where it has some. */
function chipTip(chip: ContextChip, app: string): string {
  const { block } = chip;
  const text = block.type === 'text' && typeof block.text === 'string' ? block.text : null;
  return text ? `${app}: ${text.slice(0, 600)}` : app;
}

const isPicture = (item: ShelfItem) =>
  (item.kind === 'part' &&
    item.part.kind === 'asset' &&
    item.part.mediaType.startsWith('image/')) ||
  (item.kind === 'held' && item.mediaType?.startsWith('image/') === true);

function Remove({ onRemove, name }: { onRemove: () => void; name: string }) {
  return (
    <button
      type="button"
      className="hs-shelf-remove"
      aria-label={`Remove ${name}`}
      onClick={onRemove}
    >
      <CloseGlyph size={10} />
    </button>
  );
}

function Tile({ src, name, onRemove }: { src: string | null; name: string; onRemove: () => void }) {
  const { showPictures } = useChat();
  return (
    <span className="hs-shelf-tile">
      <button
        type="button"
        className="hs-shelf-tile-open"
        aria-label={`Show ${name}`}
        onClick={() => src && showPictures([{ src, name }], 0)}
      >
        {src && <img src={src} alt="" />}
      </button>
      <Remove onRemove={onRemove} name={name} />
    </span>
  );
}

function AssetTile({
  asset,
  name,
  onRemove,
}: {
  asset: string;
  name: string;
  onRemove: () => void;
}) {
  const { source } = useChat();
  return <Tile src={useAssetUrl(source.assetUrl, asset)} name={name} onRemove={onRemove} />;
}

function PictureTile({ item, onRemove }: { item: ShelfItem; onRemove: () => void }) {
  if (item.kind === 'part' && item.part.kind === 'asset') {
    return <AssetTile asset={item.part.asset} name={item.name} onRemove={onRemove} />;
  }
  return item.kind === 'held' ? (
    <Tile src={item.picture ?? null} name={item.name} onRemove={onRemove} />
  ) : null;
}

export function Shelf({
  items,
  folders,
  context,
  place,
  refused,
  onRemove,
  onRemoveContext,
  onRemovePlace,
}: {
  items: ShelfItem[];
  /** The folders and files the conversation reaches beyond its own. */
  folders: { handle: string; path: string; kind: 'folder' | 'file'; mode: MountMode }[];
  /** What the window's views add to the model's context. */
  context: ContextChip[];
  /** The place the conversation's search keeps to. */
  place: SearchPlace | null;
  /** What the composer could not do, in words: a file it could not
   *  attach, a level change the platform refused. */
  refused: string[];
  onRemove: (item: ShelfItem) => void;
  onRemoveContext: (chip: string) => void;
  onRemovePlace: () => void;
}) {
  const { source } = useChat();
  const tips = useFloatingTips();
  const pictures = items.filter(isPicture);
  const files = items.filter((i) => (i.kind === 'part' || i.kind === 'held') && !isPicture(i));
  const chips = items.filter((i) => i.kind === 'folder' || i.kind === 'selection');
  // A file granted for an attachment on the shelf shows as that card alone,
  // and the folder read for the search place as the place's chip.
  const reach = folders.filter(
    (root) =>
      !(root.kind === 'folder' && root.mode === 'read' && root.path === place?.path) &&
      !files.some(
        (f) => f.kind === 'part' && f.part.kind === 'file' && f.part.root === root.handle,
      ),
  );
  if (!items.length && !reach.length && !context.length && !place && !refused.length) return null;
  const placeTip =
    place && tips(`place:${place.id}`, place.path ?? 'Every fixed drive of this device');
  return (
    <div className="hs-composer-shelf">
      {pictures.length > 0 && (
        <div className="hs-shelf-tiles">
          {pictures.map((item) => (
            <PictureTile key={shelfKey(item)} item={item} onRemove={() => onRemove(item)} />
          ))}
        </div>
      )}
      {files.map((item) => {
        if (item.kind !== 'part' && item.kind !== 'held') return null;
        const path = item.kind === 'part' && item.part.kind === 'file' ? item.part.path : item.name;
        const key = shelfKey(item);
        const { hover, tip } = tips(key, path);
        return (
          <div key={key} className="hs-shelf-file" {...hover}>
            <SystemIcon
              path={item.name}
              size={16}
              source={source.fileIcon}
              fallback={<DocGlyph size={14} />}
            />
            <span className="hs-shelf-file-name hs-cut">{item.name}</span>
            {item.size !== undefined && (
              <span className="hs-shelf-file-size">{sizeWords(item.size)}</span>
            )}
            <Remove onRemove={() => onRemove(item)} name={item.name} />
            {tip}
          </div>
        );
      })}
      {(chips.length > 0 || reach.length > 0 || context.length > 0 || place) && (
        <div className="hs-shelf-chips">
          {place && placeTip && (
            <span
              className="hs-shelf-chip"
              data-kind="place"
              data-place={place.id}
              {...placeTip.hover}
            >
              <FileSearchGlyph size={12} />
              <span className="hs-shelf-chip-text hs-cut">Search in: {place.name}</span>
              <Remove onRemove={onRemovePlace} name={`Search in: ${place.name}`} />
              {placeTip.tip}
            </span>
          )}
          {reach.map((root) => {
            const { hover, tip } = tips(`reach:${root.handle}`, root.path);
            return (
              <span key={root.handle} className="hs-shelf-chip" data-kind="folder" {...hover}>
                {root.kind === 'folder' ? <FolderGlyph size={12} /> : <DocGlyph size={12} />}
                <span className="hs-shelf-chip-text hs-cut">{baseName(root.path)}</span>
                {tip}
              </span>
            );
          })}
          {chips.map((item) => {
            const key = shelfKey(item);
            if (item.kind === 'folder') {
              const { hover, tip } = tips(key, item.path);
              return (
                <span key={key} className="hs-shelf-chip" data-kind="folder" {...hover}>
                  <FolderGlyph size={12} />
                  <span className="hs-shelf-chip-text hs-cut">{baseName(item.path)}</span>
                  {item.mode === 'read' && <span className="hs-shelf-chip-note">read only</span>}
                  <Remove onRemove={() => onRemove(item)} name={baseName(item.path)} />
                  {tip}
                </span>
              );
            }
            if (item.kind !== 'selection') return null;
            const n = lines(item.text);
            const { hover, tip } = tips(key, item.text);
            return (
              <span key={key} className="hs-shelf-chip" data-kind="terminal" {...hover}>
                <TerminalLinesGlyph size={12} />
                {item.shell}, {n === 1 ? '1 line' : `${n} lines`}
                <Remove onRemove={() => onRemove(item)} name={`the lines from ${item.shell}`} />
                {tip}
              </span>
            );
          })}
          {context.map((chip) => {
            const label = chipLabel(chip);
            const { hover, tip } = tips(
              `context:${chip.id}`,
              chipTip(chip, source.appName(chip.app) ?? chip.app),
            );
            return (
              <span
                key={chip.id}
                className="hs-shelf-chip"
                data-kind="context"
                data-chip={chip.id}
                {...hover}
              >
                <ContextMark app={chip.app} />
                <span className="hs-shelf-chip-text hs-cut">{label}</span>
                <Remove onRemove={() => onRemoveContext(chip.id)} name={label} />
                {tip}
              </span>
            );
          })}
        </div>
      )}
      {refused.map((words) => (
        <span key={words} className="hs-shelf-refused" role="alert">
          {words}
        </span>
      ))}
    </div>
  );
}
