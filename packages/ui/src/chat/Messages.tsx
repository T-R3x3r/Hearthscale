/**
 * The person's prompts and the model's answers. A prompt shows its
 * pictures as tiles that open over the window, its other files as rows
 * with their system icons, and folds a long text; under it, on hover,
 * Copy, Edit, Regenerate and the branch pager. An answer's actions, on
 * the final answer of a settled turn, are Copy and Fork from here.
 */
import { memo, useState, type MouseEvent, type ReactNode } from 'react';
import { useCopy } from '../copy.js';
import type { DescriptionFailure, Entry, UserPart } from '@hearthscale/contract';
import type { LightboxItem } from '../Lightbox.js';
import { ChatIcon } from '../chat-icons.js';
import { SystemIcon } from '../fileIcons.js';
import { useFloatingTips } from '../ShellMenu.js';
import {
  SkillGlyph,
  TerminalLinesGlyph,
  FolderGlyph,
  ChevronLeftGlyph,
  ChevronRightGlyph,
  CopyGlyph,
  DocGlyph,
  DoneGlyph,
  DownloadGlyph,
  EditGlyph,
  ExternalGlyph,
  ForkGlyph,
  RestartGlyph,
} from '../shell-icons.js';
import { Markdown, type MarkdownLinks } from './markdown.js';
import { useAssetUrl } from './Media.js';
import { chipText, MentionLabel, skillTitle } from './editor.js';
import { useChat, type Described } from './source.js';
import { baseName } from './tool-words.js';

type UserMessage = Extract<Entry, { type: 'user.message' }>;

const FOLD_CHARS = 600;
const FOLD_LINES = 8;

/** The formats of a moment, made once: each message of a transcript that
 *  draws formats its moment again. */
const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const FULL = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** A moment as the transcript shows it on hover: the time today, the day
 *  and time before. */
function momentOf(at: string): { short: string; full: string } {
  const when = new Date(at);
  const today = new Date().toDateString() === when.toDateString();
  const time = TIME.format(when);
  return {
    short: today ? time : `${DAY.format(when)}, ${time}`,
    full: FULL.format(when),
  };
}

function Moment({ at }: { at: string }) {
  const moment = momentOf(at);
  const tips = useFloatingTips();
  const { hover, tip } = tips('moment', moment.full);
  return (
    <span className="hs-chat-time" {...hover}>
      {moment.short}
      {tip}
    </span>
  );
}

/** One action under a message. */
function Action({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  const tips = useFloatingTips();
  const { hover, tip } = tips('action', label);
  return (
    <button
      type="button"
      className="hs-chat-action hs-hovink hs-inkdim"
      aria-label={label}
      onClick={onClick}
      {...hover}
    >
      {children}
      {tip}
    </button>
  );
}

/** Copy, and a moment of thanks when the words landed. */
function CopyAction({ text }: { text: string }) {
  const { copied, copy } = useCopy();
  return (
    <span className="hs-copy">
      <Action label="Copy" onClick={(e) => copy(text, e.currentTarget)}>
        {copied ? <DoneGlyph /> : <CopyGlyph />}
      </Action>
      {copied && <span className="hs-copy-tip">Copied</span>}
    </span>
  );
}

/** Why a picture was not read, in words. */
function gapWords(reason: DescriptionFailure | undefined): string {
  switch (reason) {
    case 'over_budget':
      return 'Not read: it did not fit the model’s window';
    case 'vision_model_absent':
      return 'Not read: this device has no picture model';
    default:
      return 'Not read: the picture model failed';
  }
}

/** A picture the person sent, as a tile. */
function PictureTile({ asset, name, onOpen }: { asset: string; name: string; onOpen: () => void }) {
  const { source } = useChat();
  const src = useAssetUrl(source.assetUrl, asset);
  const [broken, setBroken] = useState(false);
  return (
    <button type="button" className="hs-user-tile" aria-label={`Show ${name}`} onClick={onOpen}>
      {broken ? (
        <span className="hs-user-tile-name">{name}</span>
      ) : (
        src && <img src={src} alt="" onError={() => setBroken(true)} />
      )}
    </button>
  );
}

/** What a model read in a picture, under its tile. */
function PictureCaption({ described }: { described: Described }) {
  const [open, setOpen] = useState(false);
  if (described.text === undefined)
    return <span className="hs-user-caption">{gapWords(described.reason)}</span>;
  const model = described.label ?? 'the picture model';
  return (
    <span className="hs-user-caption">
      <button
        type="button"
        className="hs-user-caption-toggle"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Read by {model}
        <span className="hs-work-chevron" data-open={open ? 'true' : 'false'}>
          <ChevronRightGlyph size={10} />
        </span>
      </button>
      {open && <span className="hs-user-caption-text">{described.text}</span>}
    </span>
  );
}

/** What a model read in a picture, in full under the picture over the
 *  window, and the way to have it read again. It follows the conversation,
 *  so a new reading replaces the old one where it shows. */
function DescriptionNote({ asset }: { asset: string }) {
  const { source, session, described } = useChat();
  const [busy, setBusy] = useState(false);
  const read = described.get(asset);
  if (!read) return null;
  return (
    <>
      {read.text ?? gapWords(read.reason)}
      <button
        type="button"
        className="hs-lightbox-reread"
        disabled={busy || !session}
        onClick={() => {
          if (!session) return;
          setBusy(true);
          void source.describe(session, asset).finally(() => setBusy(false));
        }}
      >
        {busy ? 'Reading the picture again…' : 'Read the picture again'}
      </button>
    </>
  );
}

/** The blocks a prompt carries before the person's words: terminal lines,
 *  as the composer wrote them. */
const BLOCK = /<terminal_selection shell="([^"]*)">\n([\s\S]*?)\n<\/terminal_selection>/g;

/** A prompt's text parted into the blocks it carries and the person's own
 *  words. */
export function promptPieces(text: string): { blocks: string[]; words: string } {
  return { blocks: text.match(BLOCK) ?? [], words: text.replace(BLOCK, '').trim() };
}

type Piece = { text: string } | { chip: ReactNode; key: string };

type Token = { text: string; part: Extract<UserPart, { kind: 'file' | 'skill' | 'mention' }> };

/** A prompt's text as the bubble draws it: its blocks as chips, and the
 *  files, skills and app items it names as inline chips. A chip that shortens what
 *  it names shows the whole of it in one of `tips`. */
function piecesOf(
  text: string,
  parts: UserPart[],
  tips: ReturnType<typeof useFloatingTips>,
): { blocks: Piece[]; body: Piece[] } {
  const blocks: Piece[] = [];
  const rest = text
    .replace(BLOCK, (_all, shell: string, lines: string) => {
      const n = lines.split('\n').length;
      const key = `terminal:${blocks.length}`;
      const { hover, tip } = tips(key, lines);
      blocks.push({
        key,
        chip: (
          <span className="hs-shelf-chip" data-kind="terminal" {...hover}>
            <TerminalLinesGlyph size={12} />
            {shell}, {n === 1 ? '1 line' : `${n} lines`}
            {tip}
          </span>
        ),
      });
      return '';
    })
    .trim();
  const tokens: Token[] = parts.flatMap((p): Token[] =>
    p.kind === 'file'
      ? [{ text: chipText({ kind: 'file', root: p.root, path: p.path, dir: false }), part: p }]
      : p.kind === 'skill'
        ? [{ text: chipText({ kind: 'skill', name: p.name }), part: p }]
        : p.kind === 'mention'
          ? [{ text: chipText(p), part: p }]
          : [],
  );
  const body: Piece[] = [];
  let at = 0;
  while (at < rest.length) {
    let next: { index: number; token: Token } | null = null;
    for (const token of tokens) {
      const index = rest.indexOf(token.text, at);
      if (index >= 0 && (!next || index < next.index)) next = { index, token };
    }
    if (!next) {
      body.push({ text: rest.slice(at) });
      break;
    }
    if (next.index > at) body.push({ text: rest.slice(at, next.index) });
    const part = next.token.part;
    const key = `${next.index}`;
    const { hover, tip } = tips(key, part.kind === 'file' ? part.path : undefined);
    body.push({
      key,
      chip:
        part.kind === 'skill' ? (
          <span className="hs-inline-chip" data-kind="skill">
            <span className="hs-inline-chip-mark">
              <SkillGlyph size={12} />
            </span>
            {skillTitle(part.name)}
          </span>
        ) : part.kind === 'file' ? (
          <span className="hs-inline-chip" data-kind="file" {...hover}>
            <span className="hs-inline-chip-mark">
              <FileMark path={part.path} />
            </span>
            {baseName(part.path)}
            {tip}
          </span>
        ) : part.kind === 'mention' ? (
          <span className="hs-inline-chip" data-kind="mention">
            <MentionLabel app={part.app} item={part.item} />
          </span>
        ) : null,
    });
    at = next.index + next.token.text.length;
  }
  return { blocks, body };
}

function FileMark({ path }: { path: string }) {
  const { source } = useChat();
  return (
    <SystemIcon
      path={path}
      size={13}
      source={source.fileIcon}
      fallback={<FolderGlyph size={12} />}
    />
  );
}

/** A message sent while the turn runs, until the turn reads it. */
export const QueuedRow = memo(function QueuedRow({ text }: { text: string }) {
  return (
    <div className="hs-turn hs-user-turn" data-queued="true">
      <div className="hs-user-bubble">
        <span className="hs-user-text">{text}</span>
      </div>
      <span className="hs-user-queued">Waits for the next step of the turn</span>
    </div>
  );
});

interface UserRowProps {
  at: string;
  entry: UserMessage | null;
  /** A prompt not yet logged carries its parts here. */
  parts?: UserPart[];
  text: string;
  /** No branch actions while a turn runs, or before the prompt is logged. */
  locked: boolean;
  editing: string | null;
  onEditChange: (text: string) => void;
  onEditSubmit: () => void;
  onEditCancel: () => void;
  onEdit: () => void;
  onRegenerate: () => void;
  pager: { index: number; count: number; onStep: (delta: -1 | 1) => void } | null;
}

export function UserRow(props: UserRowProps) {
  const { source, session, described, showPictures } = useChat();
  const [full, setFull] = useState(false);
  const parts = props.entry?.parts ?? props.parts ?? [];
  const tips = useFloatingTips();
  const { blocks, body } = piecesOf(props.text, parts, tips);
  const pictures = parts.flatMap((p) =>
    p.kind === 'asset' && p.mediaType.startsWith('image/') ? [p] : [],
  );
  const files = parts.flatMap((p) =>
    p.kind === 'asset' && !p.mediaType.startsWith('image/') ? [p] : [],
  );
  // A file sent by its path that the text does not name inline.
  const sent = parts.flatMap((p) =>
    p.kind === 'file' &&
    !props.text.includes(chipText({ kind: 'file', root: p.root, path: p.path, dir: false }))
      ? [p]
      : [],
  );
  const long = props.text.length > FOLD_CHARS || props.text.split('\n').length > FOLD_LINES;
  const openPictures = async (start: number) => {
    const items: LightboxItem[] = await Promise.all(
      pictures.map(async (p) => {
        return {
          src: await source.assetUrl(p.asset),
          name: p.name,
          ...(source.saveAsset && { onSave: () => source.saveAsset?.(p.asset, p.name) }),
          ...(source.canOpen?.(p.name, p.mediaType) && {
            onOpen: (at: HTMLElement) => source.openAsset?.(p.asset, p.name, p.mediaType, at),
          }),
          ...(described.has(p.asset) && { note: <DescriptionNote asset={p.asset} /> }),
        };
      }),
    );
    showPictures(items, start);
  };
  return (
    <div className="hs-turn hs-user-turn">
      {props.editing !== null ? (
        <textarea
          className="hs-ta hs-user-edit"
          autoFocus
          value={props.editing}
          onChange={(e) => props.onEditChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              props.onEditCancel();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              props.onEditSubmit();
            }
          }}
          rows={Math.min(12, Math.max(1, props.editing.split('\n').length))}
        />
      ) : (
        <div className="hs-user-bubble">
          {pictures.length > 0 && (
            <div className="hs-user-tiles">
              {pictures.map((p, i) => (
                <div key={p.asset} className="hs-user-tile-cell">
                  <PictureTile asset={p.asset} name={p.name} onOpen={() => void openPictures(i)} />
                  {described.get(p.asset) && <PictureCaption described={described.get(p.asset)!} />}
                </div>
              ))}
            </div>
          )}
          {files.map((f) => {
            const { hover, tip } = tips(`asset:${f.asset}`, f.name);
            return (
              <div key={f.asset} className="hs-user-file">
                <SystemIcon
                  path={f.name}
                  size={16}
                  source={source.fileIcon}
                  fallback={<DocGlyph size={14} />}
                />
                <span className="hs-user-file-name hs-cut" {...hover}>
                  {f.name}
                  {tip}
                </span>
                {source.canOpen?.(f.name, f.mediaType) && (
                  <Action
                    label="Open"
                    onClick={(e) =>
                      source.openAsset?.(f.asset, f.name, f.mediaType, e.currentTarget)
                    }
                  >
                    <ExternalGlyph size={13} />
                  </Action>
                )}
                {source.saveAsset && (
                  <Action label="Save" onClick={() => source.saveAsset?.(f.asset, f.name)}>
                    <DownloadGlyph size={13} />
                  </Action>
                )}
              </div>
            );
          })}
          {sent.map((f) => {
            const { hover, tip } = tips(`file:${f.root}:${f.path}`, f.path);
            return (
              <div key={`${f.root}:${f.path}`} className="hs-user-file">
                <SystemIcon
                  path={f.path}
                  size={16}
                  source={source.fileIcon}
                  fallback={<DocGlyph size={14} />}
                />
                <span className="hs-user-file-name hs-cut" {...hover}>
                  {baseName(f.path)}
                  {tip}
                </span>
                {session && source.canOpenFile?.(f.path) && (
                  <Action
                    label="Open"
                    onClick={(e) => source.openFile?.(session, f.root, f.path, e.currentTarget)}
                  >
                    <ExternalGlyph size={13} />
                  </Action>
                )}
              </div>
            );
          })}
          {blocks.length > 0 && (
            <span className="hs-user-blocks">
              {blocks.map((b) => ('chip' in b ? <span key={b.key}>{b.chip}</span> : null))}
            </span>
          )}
          {body.length > 0 && (
            <span className="hs-user-text" data-folded={long && !full ? 'true' : undefined}>
              {body.map(
                (piece, i) =>
                  ('chip' in piece ? (
                    <span key={piece.key}>{piece.chip}</span>
                  ) : (
                    piece.text || null
                  )) ?? i,
              )}
            </span>
          )}
          {long && (
            <button type="button" className="hs-user-more" onClick={() => setFull((f) => !f)}>
              {full ? 'Show less' : 'Show full message'}
            </button>
          )}
        </div>
      )}
      <div className="hs-abar hs-user-actions">
        {props.pager && (
          <span className="hs-chat-pager">
            <button
              type="button"
              className="hs-chat-action"
              aria-label="Previous branch"
              disabled={props.pager.index === 0}
              onClick={() => props.pager!.onStep(-1)}
            >
              <ChevronLeftGlyph size={12} />
            </button>
            {props.pager.index + 1} / {props.pager.count}
            <button
              type="button"
              className="hs-chat-action"
              aria-label="Next branch"
              disabled={props.pager.index === props.pager.count - 1}
              onClick={() => props.pager!.onStep(1)}
            >
              <ChevronRightGlyph size={12} />
            </button>
          </span>
        )}
        {props.text && <CopyAction text={props.text} />}
        {!props.locked && props.editing === null && (
          <Action label="Edit" onClick={props.onEdit}>
            <EditGlyph size={13} />
          </Action>
        )}
        {!props.locked && props.editing === null && (
          <Action label="Regenerate" onClick={props.onRegenerate}>
            <RestartGlyph size={13} />
          </Action>
        )}
        {props.entry && <Moment at={props.at} />}
      </div>
    </div>
  );
}

/** Copy, Fork from here and the moment, under a settled turn's final
 *  answer or under the calls that followed it. */
export function AnswerActions({ answer, text, at }: { answer: string; text: string; at: string }) {
  const { source, session, openSession } = useChat();
  return (
    <div className="hs-abar hs-assistant-actions">
      <CopyAction text={text} />
      {source.fork && session && openSession && (
        <Action
          label="Fork from here"
          onClick={() => void source.fork?.(session, answer).then(openSession, () => undefined)}
        >
          <ForkGlyph size={13} />
        </Action>
      )}
      <Moment at={at} />
    </div>
  );
}

export const AssistantRow = memo(function AssistantRow({
  id,
  at,
  text,
  reasoning,
  meta,
  links,
  streaming,
}: {
  id: string;
  at: string;
  text: string;
  /** The words came as the model's reasoning: they show as a thought. */
  reasoning: boolean;
  meta: boolean;
  links: MarkdownLinks;
  /** How the words show while they are still arriving; null once the
   *  answer is whole. */
  streaming: 'tokens' | 'blocks' | null;
}) {
  return (
    <div className="hs-turn hs-assistant-turn" data-turn={id}>
      {reasoning ? (
        <div className="hs-thought">
          <span className="hs-work-line">
            <span className="hs-work-mark">
              <ChatIcon name="brain" />
            </span>
            <span className="hs-work-label">Thought</span>
          </span>
          <div className="hs-reasoning hs-scroll">
            <Markdown links={links} {...(streaming && { streaming })}>
              {text}
            </Markdown>
          </div>
        </div>
      ) : (
        <Markdown links={links} {...(streaming && { streaming })}>
          {text}
        </Markdown>
      )}
      {meta && <AnswerActions answer={id} text={text} at={at} />}
    </div>
  );
});
