/**
 * What the chat asks of its host, and what its rows share while they draw.
 * The desktop fills the source from its client; an app that draws the
 * chat inside its own realm fills it from its bridge. A method a host
 * cannot offer is left out, and the control that needs it with it.
 */
import { createContext, useContext } from 'react';
import type {
  CapabilityEntry,
  DescriptionFailure,
  Entry,
  PlatformEvent,
  Session,
  SessionEvent,
} from '@hearthscale/contract';
import type { LightboxItem } from '../Lightbox.js';
import type { FileIconSource } from '../panel/fileIcons.js';
import type { ViewSource } from '../view/ViewFrame.js';
import type { ViewSlotHost } from '../view/ViewSlot.js';
import type { WordContext } from './tool-words.js';

/** Where a file kept as an asset draws from: an address, or one that takes
 *  a fetch to know. */
export type AssetUrl = (asset: string) => string | Promise<string>;

/** How a chat hosts a result's view: framed in its own document, or as a
 *  box a host outside the document draws the view over. */
export type ViewHost = { kind: 'frame'; source: ViewSource } | { kind: 'slot'; host: ViewSlotHost };

export interface ChatSource {
  entries(session: string, path: 'leaf' | 'all'): Promise<Entry[]>;
  /** Every event the host receives; the chat keeps the ones of its session. */
  events(listener: (event: PlatformEvent) => void): () => void;
  post(session: string, event: SessionEvent): Promise<unknown>;
  leaf(session: string, to: string | null, expectedLeaf: string | null): Promise<unknown>;
  assetUrl: AssetUrl;
  /** The vision model reads a picture of the session again. */
  describe(session: string, asset: string): Promise<void>;
  /** The capability catalogue the session's app sees: the words and marks
   *  of the tools its conversations call. */
  capabilities(): Promise<CapabilityEntry[]>;
  /** The helpers a conversation started. */
  children(session: string): Promise<Session[]>;
  /** A web address an answer links to. */
  openLink(url: string): void;
  /** How a result's view is hosted; absent, a result stays readable text. */
  views?: ViewHost;
  /** An app's own icon, when its manifest names one. */
  appIcon?(app: string): Promise<string | null>;
  /** A file's system icon, by its path or its name. */
  fileIcon?: FileIconSource;
  /** A model's display name, by its card. */
  modelLabel?(card: string): string | null;
  /** Copies the conversation up to an entry into a new one; answers its id. */
  fork?(session: string, entry: string): Promise<string>;
  /** Saves a file of the conversation where the person picks. */
  saveAsset?(asset: string, name: string): void;
  /** Opens a file of the conversation in the system's own app. */
  openAsset?(asset: string, name: string): void;
  /** Whether a file of this type may open in the system's own app. */
  canOpen?(mediaType: string): boolean;
  /** Shows what a turn changed, in the panel's Diff. */
  showChanges?(paths: string[]): void;
  /** How many lines each changed file gained and lost, for the files in a
   *  repository. */
  changeCounts?(paths: string[]): Promise<Record<string, { added: number; removed: number }>>;
}

/** What the chat keeps of one conversation across restarts: the groups the
 *  person opened, and where they read, or `end` while it followed the
 *  newest words. */
export interface ChatRecord {
  open: string[];
  scroll: number | 'end';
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
