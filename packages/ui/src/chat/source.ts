/**
 * What the chat asks of its host, and what its rows share while they draw.
 * The desktop fills the source from its client. A method a host cannot
 * offer is left out, and the control that needs it with it.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type {
  ComposerTarget,
  DescriptionFailure,
  Entry,
  FoundFiles,
  HarnessView,
  MentionGroup,
  PlatformEvent,
  ReplyDraft,
  Session,
  SessionEvent,
  SessionRoot,
  SkillRow,
} from '@hearthscale/contract';
import type { LightboxItem } from '../Lightbox.js';
import type { FileIconSource } from '../fileIcons.js';
import type { ViewTarget } from '../view/ViewFrame.js';
import type { MarkdownLinks } from './markdown.js';
import type { AttachedPart, ShelfItem } from './shelf.js';
import type { WordContext } from './tool-words.js';

/** Where a file kept as an asset draws from: an address, or one that takes
 *  a fetch to know. */
export type AssetUrl = (asset: string) => string | Promise<string>;

/** A file a turn changed: how many lines it gained and lost, where the
 *  working tree of its repository holds the change, and where a press on
 *  it opens, in words; a file that opens nowhere has no `opens`. */
export interface ChangedFile {
  counts?: { added: number; removed: number };
  opens?: string;
}

/** A dictation under way: `stop` ends the recording and answers all the
 *  words the transcription model heard in it once the last are in;
 *  `cancel` drops it. */
export interface Dictation {
  stop(): Promise<string>;
  cancel(): void;
}

/** What a dictation tells the composer while it runs. */
export interface DictationListener {
  /** The words heard so far, while the person speaks, where the model
   *  hears the sound as it comes. */
  heard(words: string): void;
  /** The dictation ends by itself: the person has been silent for long,
   *  or its sound could not be sent. */
  ended(): void;
}

export interface ChatSource {
  entries(session: string, path: 'leaf' | 'all'): Promise<Entry[]>;
  /** The words of the reply the session's turn is writing, as far as the
   *  platform kept them; null while no reply is being written. */
  reply(session: string): Promise<ReplyDraft | null>;
  /** Every event the host receives; the chat keeps the ones of its session. */
  events(listener: (event: PlatformEvent) => void): () => void;
  post(session: string, event: SessionEvent): Promise<unknown>;
  /** Stops one running program of the session. */
  stopCell(session: string, cell: number): Promise<void>;
  /** Stops one command of the session that runs in the background. */
  stopProcess(session: string, process: number): Promise<void>;
  leaf(session: string, to: string | null, expectedLeaf: string | null): Promise<unknown>;
  assetUrl: AssetUrl;
  /** A file kept as an asset, as bytes of this document: a picture drawn
   *  from them leaves a canvas readable, so it can be copied. */
  assetBlob(asset: string): Promise<Blob>;
  /** The vision model reads a picture of the session again. */
  describe(session: string, asset: string): Promise<void>;
  /** The helpers a conversation started. */
  children(session: string): Promise<Session[]>;
  /** A web address or a `hearthscale:` link an answer links to. */
  openLink(url: string): void;
  /** The place the host draws a result's view in, under the result;
   *  absent, a result stays readable text. */
  views?(target: ViewTarget): ReactNode;
  /** An app's own icon, when its manifest names one. */
  appIcon?(app: string): Promise<string | null>;
  /** The name the person knows an installed app by; null for an app this
   *  surface does not know. */
  appName(app: string): string | null;
  /** A file's system icon, by its path or its name. */
  fileIcon?: FileIconSource;
  /** A model's display name, by its card. */
  modelLabel?(card: string): string | null;
  /** Copies the conversation up to an entry into a new one; answers its id. */
  fork?(session: string, entry: string): Promise<string>;
  /** Saves a file of the conversation where the person picks. */
  saveAsset?(asset: string, name: string): void;
  /** Opens a file of the conversation where its kind opens: the person's
   *  default for the kind, else its one place, else the place the person
   *  picks, an app whose view opens the kind or the system's own app; `at`
   *  is the press that opened it. */
  openAsset?(asset: string, name: string, mediaType: string, at: HTMLElement): void;
  /** Whether a file of this name and type opens in an app's view or in the
   *  system's own app. */
  canOpen?(name: string, mediaType: string): boolean;
  /** Opens a file the person sent by its path, on a root of the
   *  conversation: in the view of an app that opens its kind, or in the
   *  system's own app; `at` is the press that opened it. */
  openFile?(session: string, root: string, path: string, at: HTMLElement): void;
  /** Whether a file of this name opens in an app's view or in the
   *  system's own app. */
  canOpenFile?(path: string): boolean;
  /** What the card of a turn's changed files shows of each file, by its
   *  path. */
  changedFiles?(paths: string[]): Promise<Record<string, ChangedFile>>;
  /** Opens a file a turn changed, where its `ChangedFile.opens` says;
   *  `at` is the press that opened it. */
  openChanged?(session: string, path: string, at: HTMLElement): void;
  /** Where a press on a file a turn's calls link to opens, in words; null
   *  where it opens nowhere here. */
  citedOpens?(path: string): string | null;
  /** Opens a file a turn's calls link to where `citedOpens` says, at its
   *  page where the link names one; `at` is the press that opened it. */
  openCited?(session: string, path: string, page: number | null, at: HTMLElement): void;
  /** The skills the conversation's agent carries, for `/`. */
  skills(target: ComposerTarget): Promise<SkillRow[]>;
  /** The files and folders `@` finds. */
  findFiles(target: ComposerTarget, query: string, folders: string[]): Promise<FoundFiles>;
  /** The items `@` finds in the apps that offer a search, one group per
   *  app. */
  mentions?(query: string): Promise<MentionGroup[]>;
  /** Starts loading the model the target's next turn runs on, for the
   *  message the person writes and the shelf it carries. The composer
   *  calls it as the person writes, and as the shelf of a message with
   *  words changes; the host asks again only when that turn's needs
   *  change or the load may have ended. A load that cannot start is not
   *  shown here: the turn loads the model and reports why it cannot. */
  warm(target: ComposerTarget, shelf: ShelfItem[]): void;
  /** The prompt as the next turn sends it, for the context ring. */
  harness?(session: string): Promise<HarnessView>;
  /** Folds the history now, keeping what the person names; answers what
   *  happened, in words. */
  compact?(session: string, focus: string): Promise<string>;
  /** The roots of a conversation, whose attached folders and files the
   *  composer shows. */
  roots?(session: string): Promise<SessionRoot[]>;
  /** Files the person chooses in the host's picker: attached to the
   *  conversation, or held for it before it exists; each file that cannot
   *  be attached comes back in words. */
  pickFiles?(session: string | null): Promise<{ items: ShelfItem[]; refused: string[] }>;
  /** Files dropped on the chat or pasted into it, by the same rule. */
  takeFiles?(
    session: string | null,
    files: File[],
  ): Promise<{ items: ShelfItem[]; refused: string[] }>;
  /** Attaches a file held before the conversation existed. */
  attachHeld?(session: string, ref: string): Promise<AttachedPart>;
  /** The host's folder picker. */
  pickFolder?(): Promise<string | null>;
  /** Opens the microphone for dictation into the composer; rejects with
   *  the reason in words, which the composer shows as it is, when no
   *  transcription model serves the conversation's app or the microphone
   *  does not open. */
  dictate?(listener: DictationListener): Promise<Dictation>;
  attachFolder?(session: string, path: string, mode: 'read' | 'read-write'): Promise<void>;
  /** The connectors attached to the conversation's app, each on or off
   *  for it. */
  connectors?(): Promise<{ id: string; name: string; on: boolean }[]>;
  setConnector?(id: string, on: boolean): Promise<void>;
  /** Opens the page where connectors are managed. */
  manageConnectors?(): void;
}

/** Where a reader stopped: a row of the transcript, by its key, and how
 *  far into it the top of the view stood. */
export interface ChatPlace {
  row: string;
  offset: number;
}

/** What the chat keeps of one conversation across restarts: the groups the
 *  person opened, and where they read, or `end` while it followed the
 *  newest words. */
export interface ChatRecord {
  open: string[];
  scroll: ChatPlace | 'end';
}

/** Where the host keeps those records. */
export interface ChatRecords {
  read(session: string): ChatRecord | null;
  write(session: string, record: ChatRecord): void;
}

/** What a model read in a picture of the conversation, or why it read
 *  nothing. */
export interface Described {
  /** The name the model that read it shows under. */
  label?: string;
  text?: string;
  reason?: DescriptionFailure;
}

/** What every row of the transcript shares. */
export interface ChatRuntime {
  source: ChatSource;
  session: string | null;
  words: WordContext;
  open: ReadonlySet<string>;
  /** What models read in the conversation's pictures, by asset. */
  described: ReadonlyMap<string, Described>;
  /** Opens or closes a group, keeping the row that was pressed in place. */
  toggle(id: string, row: HTMLElement | null): void;
  /** Opens a conversation, such as a helper or a fork. */
  openSession?(id: string): void;
  /** Shows pictures over the window. */
  showPictures(items: LightboxItem[], start: number): void;
}

export const ChatRuntimeContext = createContext<ChatRuntime | null>(null);

export function useChat(): ChatRuntime {
  const runtime = useContext(ChatRuntimeContext);
  if (!runtime) throw new Error('a transcript row draws inside a chat');
  return runtime;
}

/** The links of words outside an answer, such as a thought or a summary:
 *  a web address opens through the host, and a file name stays words. */
export function useWebLinks(): MarkdownLinks {
  const { source } = useChat();
  return useMemo(() => ({ open: (href) => source.openLink(href), file: () => null }), [source]);
}
