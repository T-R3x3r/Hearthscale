/**
 * The session store over the append-only log: every durable fact is one
 * numbered entry in `sessions/<id>/session.jsonl`, the disposable index
 * answers lists and cursors, and nothing rewrites history. One writer per
 * data root; the caller serializes appends per session.
 */
import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  truncate,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import type {
  ChatMessage,
  ContentPart,
  DescriptionEntry,
  EntryPart,
  SessionEntry,
  SessionHeader,
  SessionSummary,
} from '@hearthscale/contract';
import { isTreeEntry } from '@hearthscale/contract';
import { shortId, uuidv7 } from './ids.ts';
import { SessionIndex, type EntryRow, type SessionRow } from './index-db.ts';
import { appendLine, createLog, openLog, readEntryAt, sessionFilePath } from './jsonl.ts';
import { Sequence } from './seq.ts';

interface Loaded {
  header: SessionHeader;
  entries: SessionEntry[];
  byId: Map<string, SessionEntry>;
  bytes: number;
  leaf: string | null;
  title: string;
  preview: string;
  model?: string;
  filing: { project: string | null; pinned: boolean; archived: boolean; rank: number } | null;
}

/** What the store remembers about a session for the process's life,
 *  whether or not its transcript is resident. */
interface Marks {
  /** Appends are refused after one failed; the file was truncated back to
   *  its last known-good offset. */
  frozen: boolean;
  /** The restart repair ran this boot. */
  repaired: boolean;
}

/** How long a transcript stays resident after its last read or append. */
export const SESSION_IDLE_MS = 120_000;

/** The artifact ceilings, measured over the `files/` folders: what one
 *  session may hold, and what every session in one data root may hold
 *  together. A save that would cross either is refused. */
const ARTIFACT_BUDGET = { session: 256 * 1024 * 1024, root: 2 * 1024 * 1024 * 1024 };

const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

type ImagePart = Extract<EntryPart, { kind: 'image' }>;

export interface ModelViewOptions {
  /** Whether the model this view feeds takes image parts. */
  vision: boolean;
}

export interface IndexProgress {
  state: 'ready' | 'rebuilding';
  done: number;
  total: number;
}

export class SessionLogStore {
  private readonly index: SessionIndex;
  private readonly seq: Sequence;
  private readonly loaded = new Map<string, Loaded>();
  private readonly marks = new Map<string, Marks>();
  /** When each resident transcript was last opened, by session. */
  private readonly lastOpened = new Map<string, number>();
  private progress: IndexProgress = { state: 'ready', done: 0, total: 0 };

  constructor(
    private readonly root: string,
    indexFile: string,
    seqFile: string,
    private readonly api: number,
  ) {
    this.index = new SessionIndex(indexFile);
    this.seq = new Sequence(seqFile);
  }

  currentSeq(): number {
    return this.seq.current();
  }

  indexProgress(): IndexProgress {
    return { ...this.progress };
  }

  /**
   * Boot: move a pre-log store aside, sweep interrupted deletes, then
   * reconcile the index against the files — `stat` every session, re-read
   * only the ones whose size differs. Service is not blocked; the
   * reconcile runs chunked and reports progress.
   */
  async init(): Promise<void> {
    await mkdir(this.root, { recursive: true });

    // A directory of whole-session JSON files is the pre-log store. It is
    // read by no code path — there is no import — and left for the user.
    const names = await readdir(this.root, { withFileTypes: true });
    if (names.some((n) => n.isFile() && n.name.endsWith('.json'))) {
      await rename(this.root, `${this.root}.pre-log`);
      await mkdir(this.root, { recursive: true });
    }

    // An interrupted delete resumes: the folder was renamed before removal.
    for (const n of await readdir(this.root, { withFileTypes: true })) {
      if (n.isDirectory() && n.name.endsWith('.deleting')) {
        await rm(join(this.root, n.name), { recursive: true, force: true });
      }
    }

    void this.reconcile();
  }

  private async reconcile(): Promise<void> {
    const dirs = (await readdir(this.root, { withFileTypes: true })).filter((n) => n.isDirectory());
    this.progress = { state: 'rebuilding', done: 0, total: dirs.length };
    const known = new Map(this.index.list().map((row) => [row.id, row]));

    for (const dir of dirs) {
      const id = dir.name;
      try {
        const size = (await stat(sessionFilePath(join(this.root, id)))).size;
        const row = known.get(id);
        known.delete(id);
        if (!row || row.bytes !== size) await this.reindex(id);
      } catch (e) {
        console.warn(`session ${id}: ${e instanceof Error ? e.message : e}`);
      }
      this.progress.done++;
      // Yield between files so listeners answer while the rebuild runs.
      await new Promise((resolve) => setImmediate(resolve));
    }

    // Rows whose folder is gone describe nothing.
    for (const id of known.keys()) this.index.delete(id);
    this.progress = { state: 'ready', done: dirs.length, total: dirs.length };
  }

  /** Re-reads one session file into the index (and the cache when it was
   *  already open). A cut tail becomes a `repair` entry naming the loss. */
  private async reindex(id: string): Promise<void> {
    const dir = this.dir(id);
    const opened = await openLog(dir);
    const state = buildState(opened.header, opened.entries, opened.bytes);
    this.loaded.set(id, state);
    this.index.replaceEntries(
      id,
      opened.entries.map((entry, i) => ({
        seq: entry.seq,
        session: id,
        offset: opened.offsets[i],
        bytes: opened.lengths[i],
      })),
    );
    this.index.upsertSession(this.row(id, state));
    if (opened.truncatedBytes > 0 || opened.skippedLines > 0) {
      await this.append(id, {
        type: 'repair',
        parentId: state.leaf,
        truncatedBytes: opened.truncatedBytes,
        reason:
          opened.truncatedBytes > 0
            ? `a torn tail of ${opened.truncatedBytes} bytes was cut`
            : `${opened.skippedLines} unparseable interior lines were skipped`,
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
    }
  }

  private dir(id: string): string {
    return join(this.root, id);
  }

  filesDir(id: string): string {
    return join(this.dir(id), 'files');
  }

  private row(id: string, state: Loaded): SessionRow {
    const last = state.entries.at(-1);
    return {
      id,
      app: state.header.app,
      title: state.title,
      preview: state.preview,
      model: state.model,
      createdAt: state.header.createdAt,
      updatedAt: last?.at ?? state.header.createdAt,
      entries: state.entries.length,
      bytes: state.bytes,
      lastSeq: last?.seq ?? 0,
      leaf: state.leaf,
      forkedFrom: state.header.forkedFrom?.session,
      spawnedBy: state.header.spawnedBy?.session,
      project: state.filing?.project ?? null,
      pinned: state.filing?.pinned ?? false,
      archived: state.filing?.archived ?? false,
      rank: state.filing?.rank ?? Date.parse(state.header.createdAt),
    };
  }

  async create(
    app: string,
    origin?: {
      forkedFrom?: { session: string; leaf: string };
      spawnedBy?: { session: string; app: string };
    },
  ): Promise<string> {
    const id = uuidv7();
    const header: SessionHeader = {
      type: 'session',
      v: 1,
      id,
      createdAt: new Date().toISOString(),
      app,
      api: this.api,
      ...(origin?.forkedFrom && { forkedFrom: origin.forkedFrom }),
      ...(origin?.spawnedBy && { spawnedBy: origin.spawnedBy }),
    };
    const bytes = await createLog(this.dir(id), header);
    const state = buildState(header, [], bytes);
    this.loaded.set(id, state);
    this.index.upsertSession(this.row(id, state));
    return id;
  }

  /** The sessions a surface lists. A spawned session is left out unless
   *  its parent is named, or `spawnedBy: null` asks for every one. */
  list(options?: {
    app?: string;
    updatedAfter?: string;
    archived?: boolean;
    spawnedBy?: string | null;
  }): SessionSummary[] {
    return this.index.list(options).map(toSummary);
  }

  summary(id: string): SessionSummary | null {
    const row = this.index.get(id);
    return row ? toSummary(row) : null;
  }

  async open(id: string): Promise<Loaded | null> {
    this.lastOpened.set(id, Date.now());
    const cached = this.loaded.get(id);
    if (cached) return cached;
    if (!this.index.get(id)) return null;
    try {
      await this.reindex(id);
      return this.loaded.get(id) ?? null;
    } catch (e) {
      console.warn(`session ${id}: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  private markOf(id: string): Marks {
    let marks = this.marks.get(id);
    if (!marks) {
      marks = { frozen: false, repaired: false };
      this.marks.set(id, marks);
    }
    return marks;
  }

  /** Drops the transcripts nobody has opened for `SESSION_IDLE_MS`, except
   *  those named busy; the next open re-reads the file. */
  evictIdle(busy: Set<string>): void {
    const cutoff = Date.now() - SESSION_IDLE_MS;
    for (const [id, at] of this.lastOpened) {
      if (busy.has(id) || at > cutoff) continue;
      this.loaded.delete(id);
      this.lastOpened.delete(id);
    }
  }

  async entries(id: string): Promise<SessionEntry[] | null> {
    const state = await this.open(id);
    return state ? [...state.entries] : null;
  }

  /**
   * Appends one entry, assigning `id`, `at` and `seq`. Tree entries carry
   * the parent the caller chose. On a failed append the session freezes
   * and the file is truncated back to its last known-good offset — a full
   * disk is a state, not a crash.
   */
  async append(
    id: string,
    partial: Omit<SessionEntry, 'id' | 'at' | 'seq'>,
  ): Promise<SessionEntry> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    const marks = this.markOf(id);
    if (marks.frozen) throw new Error('storage.full');

    const entry = {
      ...partial,
      id: shortId(),
      at: new Date().toISOString(),
      seq: this.seq.allocate(),
    } as SessionEntry;

    let placed: { offset: number; bytes: number };
    try {
      placed = await appendLine(this.dir(id), entry, state.bytes);
    } catch (e) {
      marks.frozen = true;
      await truncate(sessionFilePath(this.dir(id)), state.bytes).catch(() => {});
      throw e;
    }

    state.entries.push(entry);
    state.byId.set(entry.id, entry);
    state.bytes += placed.bytes;
    applyEntry(state, entry);
    this.index.recordAppend(this.row(id, state), {
      seq: entry.seq,
      session: id,
      offset: placed.offset,
      bytes: placed.bytes,
    });
    return entry;
  }

  /** The current leaf's chain, root first — what the model and the
   *  transcript follow. */
  async leafPath(id: string): Promise<SessionEntry[]> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    return pathTo(state, state.leaf);
  }

  async leaf(id: string): Promise<string | null> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    return state.leaf;
  }

  async entryExists(id: string, entryId: string): Promise<boolean> {
    const state = await this.open(id);
    return state?.byId.has(entryId) ?? false;
  }

  /**
   * The restart repair, a rule over the leaf path: a `tool_result` for
   * every orphaned call, the streamed text a crash kept as the reply, and
   * an `interrupted` stop — so a strict chat template never sees an
   * orphan call and the session always opens.
   */
  async repairInterrupted(id: string): Promise<SessionEntry[]> {
    const state = await this.open(id);
    if (!state) return [];
    const marks = this.markOf(id);
    if (marks.repaired) return [];
    marks.repaired = true;
    const appended: SessionEntry[] = [];
    const path = pathTo(state, state.leaf);
    const results = new Set(
      state.entries.filter((e) => e.type === 'tool_result').map((e) => e.callId),
    );

    const missing: { callId: string; name: string }[] = [];
    for (const entry of path) {
      if (entry.type === 'assistant' && entry.toolCalls) {
        for (const call of entry.toolCalls) {
          if (!results.has(call.id)) missing.push({ callId: call.id, name: call.name });
        }
      }
    }

    // A streamed snapshot appended after the last assistant entry is text
    // no reply absorbed — the partial answer a crash kept.
    const lastTree = path.at(-1);
    let lastAssistantAt = -1;
    state.entries.forEach((entry, i) => {
      if (entry.type === 'assistant') lastAssistantAt = i;
    });
    let danglingText: string | undefined;
    for (let i = lastAssistantAt + 1; i < state.entries.length; i++) {
      const entry = state.entries[i];
      if (entry.type === 'part' && entry.status === 'streaming') danglingText = entry.text;
    }
    if (lastTree?.type !== 'user' && missing.length === 0) danglingText = undefined;

    if (missing.length === 0 && danglingText === undefined) return [];

    let tip = state.leaf;
    for (const m of missing) {
      const entry = await this.append(id, {
        type: 'tool_result',
        parentId: tip,
        callId: m.callId,
        name: m.name,
        result: 'interrupted',
        isError: true,
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      appended.push(entry);
      tip = entry.id;
    }
    const summaryRow = this.index.get(id);
    const closing = await this.append(id, {
      type: 'assistant',
      parentId: tip,
      parts: danglingText ? [{ kind: 'text', text: danglingText }] : [],
      model: summaryRow?.model ?? '',
      inference: '',
      sandbox: 'none',
      stop: 'interrupted',
    } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
    appended.push(closing);
    return appended;
  }

  /** One entry as the model reads it, with an image part delivered whole
   *  to a model that takes images and as its description to one that does
   *  not. Null for an entry with no model-facing role. */
  async messageFor(
    id: string,
    entry: SessionEntry,
    options: ModelViewOptions,
  ): Promise<ChatMessage | null> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    return toChatMessage(entry, options.vision, describedBy(state.entries));
  }

  /** The model's view of the leaf path: the newest applicable compaction
   *  summary plus the tail, as chat messages. */
  async modelView(
    id: string,
    options: ModelViewOptions,
  ): Promise<{ messages: ChatMessage[]; model?: string }> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    const path = pathTo(state, state.leaf);
    const descriptions = describedBy(state.entries);

    let compaction: { summary: string; tailStart: string } | null = null;
    for (const entry of path) {
      if (entry.type === 'compaction') {
        compaction = { summary: entry.summary, tailStart: entry.tailStart };
      }
    }

    let tail = path;
    const messages: ChatMessage[] = [];
    if (compaction) {
      const from = path.findIndex((e) => e.id === compaction.tailStart);
      if (from !== -1) {
        messages.push({
          role: 'user',
          content: `Summary of the conversation so far:\n${compaction.summary}`,
        });
        tail = path.slice(from);
      }
    }

    for (const entry of tail) {
      const message = await toChatMessage(entry, options.vision, descriptions);
      if (message) messages.push(message);
    }
    return { messages, model: state.model };
  }

  /** Resolves an attachment or artifact handle to an absolute path on
   *  this machine; the core does the file I/O, never the caller. */
  async resolveHandle(id: string, handle: string): Promise<string | null> {
    const state = await this.open(id);
    if (!state) return null;
    for (const entry of state.entries) {
      if (entry.type === 'user') {
        for (const part of entry.parts) {
          if (part.kind === 'file' && part.handle === handle && part.path) return part.path;
        }
      }
    }
    // An artifact's handle is its basename in `files/`.
    try {
      for (const name of await readdir(this.filesDir(id))) {
        if (name === handle || name.startsWith(`${handle}.`)) {
          return join(this.filesDir(id), name);
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  /** What the session's own `files/` holds and what every session's
   *  `files/` holds in this data root, in bytes. */
  private async artifactBytes(id: string): Promise<{ session: number; root: number }> {
    const held = async (dir: string): Promise<number> => {
      let bytes = 0;
      for (const name of await readdir(dir).catch(() => [])) {
        const info = await stat(join(dir, name)).catch(() => null);
        if (info?.isFile()) bytes += info.size;
      }
      return bytes;
    };
    let session = 0;
    let root = 0;
    for (const entry of await readdir(this.root, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory()) continue;
      const bytes = await held(this.filesDir(entry.name));
      root += bytes;
      if (entry.name === id) session = bytes;
    }
    return { session, root };
  }

  /** Writes one artifact into the session's `files/`; the handle is the
   *  8-hex basename, so the mapping needs no store of its own. Both
   *  ceilings are measured first, and a save that crosses either is
   *  refused in words the model reads. */
  async saveArtifact(
    id: string,
    data: Uint8Array,
    ext: string,
  ): Promise<{ name: string; handle: string }> {
    if (!/^[a-z0-9]{1,8}$/.test(ext)) throw new Error(`invalid artifact extension "${ext}"`);
    const bytes = await this.artifactBytes(id);
    if (bytes.session + data.byteLength > ARTIFACT_BUDGET.session) {
      throw new Error(
        `the artifact budget for one session is ${megabytes(ARTIFACT_BUDGET.session)} and this session already holds ${megabytes(bytes.session)}; delete artifacts or continue in a new session`,
      );
    }
    if (bytes.root + data.byteLength > ARTIFACT_BUDGET.root) {
      throw new Error(
        `the artifact budget for this data root is ${megabytes(ARTIFACT_BUDGET.root)} and its sessions already hold ${megabytes(bytes.root)}; delete sessions or their artifacts`,
      );
    }
    const handle = shortId();
    const name = `${handle}.${ext}`;
    await mkdir(this.filesDir(id), { recursive: true });
    await writeFile(join(this.filesDir(id), name), data);
    return { name, handle };
  }

  /**
   * Fork: a new folder, the root-to-leaf path re-chained with fresh
   * sequence numbers, the artifacts the copied entries name, one index
   * row. The source is never touched.
   */
  /** A new session carrying the path down to `leaf` — the current branch
   *  tip when none is named. */
  async fork(id: string, leaf?: string): Promise<string> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    const tip = leaf ?? state.leaf;
    const path = pathTo(state, tip);
    const outOfTree = state.entries.filter((e) => e.type === 'title' || e.type === 'settings');

    const forkId = await this.create(state.header.app, {
      forkedFrom: { session: id, leaf: tip ?? '' },
    });
    // Fresh entry ids re-chain the copied path; the source's own entries
    // are never touched.
    const idMap = new Map<string, string>();
    for (const entry of [...outOfTree, ...path]) {
      const { id: _id, at: _at, seq: _seq, ...rest } = entry;
      const copy = { ...rest } as Record<string, unknown>;
      if (isTreeEntry(entry)) {
        const parent = copy.parentId as string | null;
        copy.parentId = parent ? (idMap.get(parent) ?? null) : null;
      }
      if (entry.type === 'compaction') {
        copy.tailStart = idMap.get(entry.tailStart) ?? entry.tailStart;
      }
      const appended = await this.append(
        forkId,
        copy as unknown as Omit<SessionEntry, 'id' | 'at' | 'seq'>,
      );
      idMap.set(entry.id, appended.id);
    }

    // Artifacts the copied entries name follow the fork.
    const names = new Set<string>();
    for (const entry of path) {
      if (entry.type === 'tool_result') {
        for (const n of entry.files ?? []) names.add(n);
        if (entry.spill) names.add(entry.spill);
      }
    }
    for (const name of names) {
      await copyFile(join(this.filesDir(id), name), join(this.filesDir(forkId), name)).catch(
        () => {},
      );
    }
    return forkId;
  }

  /** Delete removes the index row first, renames the folder, then removes
   *  it — an interrupted delete resumes at the next start. */
  async delete(id: string): Promise<void> {
    this.index.delete(id);
    this.loaded.delete(id);
    this.marks.delete(id);
    this.lastOpened.delete(id);
    const dir = this.dir(id);
    if (!existsSync(dir)) return;
    const doomed = `${dir}.deleting`;
    await rename(dir, doomed);
    await rm(doomed, { recursive: true, force: true });
  }

  /** Byte-range replay rows for `GET /event?after=`. */
  replayAfter(seq: number, limit: number): EntryRow[] {
    return this.index.entriesAfter(seq, limit);
  }

  async readReplayEntry(row: EntryRow): Promise<SessionEntry> {
    return readEntryAt(this.dir(row.session), row.offset, row.bytes);
  }

  async headerOf(id: string): Promise<SessionHeader | null> {
    const state = await this.open(id);
    return state?.header ?? null;
  }

  close(): void {
    this.index.close();
  }
}

function buildState(header: SessionHeader, entries: SessionEntry[], bytes: number): Loaded {
  const state: Loaded = {
    header,
    entries,
    byId: new Map(entries.map((e) => [e.id, e])),
    bytes,
    leaf: null,
    title: 'New session',
    preview: '',
    filing: null,
  };
  for (const entry of entries) applyEntry(state, entry);
  return state;
}

/** Folds one entry into the derived state: the leaf, the title, the
 *  preview, the model choice. */
function applyEntry(state: Loaded, entry: SessionEntry): void {
  if (isTreeEntry(entry)) state.leaf = entry.id;
  switch (entry.type) {
    case 'leaf':
      state.leaf = entry.leaf;
      break;
    case 'title':
      state.title = entry.title;
      break;
    case 'filing':
      state.filing = {
        project: entry.project,
        pinned: entry.pinned,
        archived: entry.archived,
        rank: entry.rank,
      };
      break;
    case 'settings':
      if (typeof entry.settings.model === 'string') state.model = entry.settings.model;
      break;
    case 'user': {
      if (!state.preview) {
        const text = entry.parts
          .filter((p): p is Extract<EntryPart, { kind: 'text' }> => p.kind === 'text')
          .map((p) => p.text)
          .join(' ')
          .trim();
        if (text) state.preview = text.slice(0, 200);
      }
      break;
    }
  }
}

function pathTo(state: Loaded, leaf: string | null): SessionEntry[] {
  if (!leaf) return [];
  const path: SessionEntry[] = [];
  let cursor: string | null = leaf;
  while (cursor) {
    const entry = state.byId.get(cursor);
    if (!entry || !isTreeEntry(entry)) break;
    path.push(entry);
    cursor = (entry as { parentId: string | null }).parentId;
  }
  return path.reverse();
}

/** The picture as the model reads it when it cannot see one: the vision
 *  model's own words, fenced and named, or the reason there are none. The
 *  fence is the label — the text inside is derived and untrusted, exactly
 *  as a compaction summary is, because an image can carry an instruction
 *  and here it has become text. */
function describedImage(part: ImagePart, description: DescriptionEntry | undefined): string {
  if (!description) throw new Error(`image ${part.name} reached the model with no description`);
  if (description.text === null) {
    const reason =
      description.reason === 'over_cap'
        ? 'not described: more than ten images'
        : `could not be described: ${description.reason}`;
    return `[image: ${part.name} — ${reason}]`;
  }
  return [
    `[image: ${part.name} — described by ${description.model}]`,
    description.text,
    '[end of image description]',
    '',
  ].join('\n');
}

/** The picture as a model that sees images reads it. */
async function dataUrl(part: ImagePart): Promise<string> {
  const bytes = await readFile(part.path);
  return `data:${part.mediaType};base64,${bytes.toString('base64')}`;
}

/** The newest description in force for each image handle. */
function describedBy(entries: SessionEntry[]): Map<string, DescriptionEntry> {
  const map = new Map<string, DescriptionEntry>();
  for (const entry of entries) if (entry.type === 'description') map.set(entry.handle, entry);
  return map;
}

/** What the model reads for one entry; entries with no model-facing role
 *  answer null. */
async function toChatMessage(
  entry: SessionEntry,
  vision: boolean,
  descriptions: Map<string, DescriptionEntry>,
): Promise<ChatMessage | null> {
  switch (entry.type) {
    case 'user': {
      const lines: string[] = [];
      const images = entry.parts.filter((p): p is ImagePart => p.kind === 'image');
      if (!vision) {
        for (const image of images)
          lines.push(describedImage(image, descriptions.get(image.handle)));
      }
      const files = entry.parts.filter(
        (p): p is Extract<EntryPart, { kind: 'file' }> => p.kind === 'file',
      );
      if (files.length) {
        lines.push('Attached files, to open with the read tool:');
        for (const f of files) lines.push(`- ${f.name} (file:${f.handle})`);
        lines.push('');
      }
      for (const p of entry.parts) if (p.kind === 'text') lines.push(p.text);
      const text = lines.join('\n');
      if (!vision || images.length === 0) return { role: 'user', content: text };
      const content: ContentPart[] = [];
      for (const image of images) {
        content.push({ type: 'image_url', image_url: { url: await dataUrl(image) } });
      }
      content.push({ type: 'text', text });
      return { role: 'user', content };
    }
    case 'assistant': {
      const text = entry.parts
        .filter((p): p is Extract<EntryPart, { kind: 'text' }> => p.kind === 'text')
        .map((p) => p.text)
        .join('');
      if (!text && !entry.toolCalls?.length) return null;
      return {
        role: 'assistant',
        content: text,
        ...(entry.toolCalls?.length && { toolCalls: entry.toolCalls }),
      };
    }
    case 'tool_result':
      return { role: 'tool', content: entry.result, toolCallId: entry.callId };
    case 'app':
      return entry.context !== undefined ? { role: 'user', content: entry.context } : null;
    default:
      return null;
  }
}

function toSummary(row: SessionRow): SessionSummary {
  const { lastSeq: _lastSeq, ...summary } = row;
  return summary;
}
