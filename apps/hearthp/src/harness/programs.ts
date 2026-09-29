/**
 * Programs: the JavaScript an agent runs through `exec`, one cell per
 * program, in QuickJS compiled to WebAssembly on a worker thread. A cell
 * reaches nothing but what it is given: the tools its agent may call,
 * each call made through the dispatcher under the `exec` call that
 * started the cell, and `text`, `picture`, `store` and `load`. Calls that
 * neither change anything nor reach out run together; the others run in
 * the order the code made them.
 *
 * A cell outlives its turn. A call it makes while no turn of its session
 * runs waits for the next turn and runs under it. It stops at its end, at
 * a stop, at its limits, and when its session is deleted, its app is
 * disabled or removed, or the daemon stops; after a crash the next boot
 * records it lost. A cell has 256 MB of heap, ten minutes, 200 calls and
 * 1 MB of output, and four run in a session at once.
 */
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { CellOutcome, Content, Entry, PrincipalRef } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import type { AssetStore } from '../session/assets.ts';
import type { EventBus } from '../session/bus.ts';
import { shortId } from '../session/store/ids.ts';
import type { Draft, SessionStore } from '../session/store/store.ts';
import type { CoreTool, ToolRun } from '../tools/types.ts';
import { atomicWrite } from '../tools/write.ts';
import type { Dispatcher, Invocation } from './dispatch.ts';

const HEAP_BYTES = 256 * 1024 * 1024;
const WALL_MS = 10 * 60_000;
const MAX_CALLS = 200;
const MAX_OUTPUT = 1024 * 1024;
const PER_SESSION = 4;
const STORE_BYTES = 1024 * 1024;
/** How much of a program's output its end record keeps. */
const TAIL_CHARS = 2_000;
/** How often a waiting answer looks at the cell's clock. */
const TICK_MS = 250;

const CORE: PrincipalRef = { kind: 'core' };

/** The tools a program never calls: itself, its collection, the question
 *  to the person, the typed end and the bridge, whose tools a program
 *  calls by name. */
export const NOT_FROM_PROGRAMS = new Set([
  'exec',
  'exec_wait',
  'ask',
  'finish',
  'tool_search',
  'tool_call',
]);

type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'asset'; asset: string; mediaType: string; name?: string };

interface Cell {
  id: number;
  session: string;
  authoritySession: string;
  app: string;
  /** The `exec` call that started the cell. */
  callId: string;
  turn: string;
  worker: Worker;
  stop: Int32Array;
  /** Ends every call the cell has in flight. */
  controller: AbortController;
  tools: Map<string, CoreTool>;
  pieces: Piece[];
  size: number;
  /** How many pieces an answer has carried. */
  read: number;
  since: number;
  outcome: CellOutcome | null;
  error?: string;
  calls: number;
  /** The ids of the calls the cell has in flight, and how many of them
   *  wait on a card now. */
  inFlight: Set<string>;
  cards: number;
  /** The calls in flight, and the latest call that changes something or
   *  reaches out, which later calls wait for. */
  running: Set<Promise<unknown>>;
  lastWriter: Promise<unknown>;
  wall: NodeJS.Timeout;
  wake: Set<() => void>;
  /** Whether the cell ran past an answer and its start is recorded. */
  yielded: boolean;
}

interface ProgramsOptions {
  dispatcher: Dispatcher;
  store: SessionStore;
  bus: EventBus;
  assets: AssetStore;
  /** The worker script each cell runs in. */
  workerPath: string;
  /** Where each session's `store` values are kept. */
  storeDir: string;
  log: LocalLog;
}

const textOf = (content: Content[]) =>
  content
    .flatMap((c) => (c.kind === 'text' ? [c.text] : c.kind === 'resource_link' ? [c.uri] : []))
    .join('\n');

/** Seconds, as an answer writes them. */
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export class Programs {
  private readonly bySession = new Map<string, Map<number, Cell>>();
  /** The highest cell id each session used. */
  private readonly counters = new Map<string, number>();
  /** Which cell each open card belongs to. */
  private readonly cardCells = new Map<string, Cell>();

  constructor(private readonly options: ProgramsOptions) {
    options.bus.subscribe((event) => {
      if (event.type !== 'entry') return;
      const entry = event.entry;
      if (entry.type === 'ask.opened' && entry.ask.callId) {
        const cell = this.cellOfCall(entry.session, entry.ask.callId);
        if (!cell) return;
        cell.cards += 1;
        this.cardCells.set(entry.ask.id, cell);
      } else if (entry.type === 'ask.closed') {
        const cell = this.cardCells.get(entry.ask);
        if (!cell) return;
        this.cardCells.delete(entry.ask);
        cell.cards -= 1;
      }
    });
  }

  private cellOfCall(session: string, callId: string): Cell | null {
    for (const cell of this.bySession.get(session)?.values() ?? []) {
      if (cell.inFlight.has(callId)) return cell;
    }
    return null;
  }

  /** The cells of a session that run now. */
  running(session: string): number {
    return [...(this.bySession.get(session)?.values() ?? [])].filter((c) => !c.outcome).length;
  }

  /** Reads the highest cell id a session's log holds, once. */
  private async counted(session: string): Promise<void> {
    if (this.counters.has(session)) return;
    let last = 0;
    for (const entry of (await this.options.store.entries(session)) ?? []) {
      if (entry.type === 'cell.started' || entry.type === 'cell.ended') {
        last = Math.max(last, entry.cell);
      }
    }
    if (!this.counters.has(session)) this.counters.set(session, last);
  }

  private async append(session: string, draft: Draft): Promise<void> {
    const entry = await this.options.store.append(session, draft, {
      by: CORE,
      origin: 'agent',
      fsync: true,
    });
    this.options.bus.emit({ type: 'entry', entry });
    this.options.bus.emit({ type: 'session.changed', session });
  }

  /** Starts a program for one `exec` call; refuses in words when the
   *  session runs as many as it may. */
  async start(run: ToolRun, code: string, tools: CoreTool[], names: string[]): Promise<Cell> {
    const session = run.context.session;
    const turn = run.context.turn;
    if (!session || !turn) throw new Error('a program runs inside a conversation');
    await this.counted(session);
    // From the count to the cell's registration nothing waits, so programs
    // started together cannot pass the limit.
    if (this.running(session) >= PER_SESSION) {
      throw new Error(
        `refused: ${PER_SESSION} programs already run in this conversation; collect one with exec_wait, or stop one`,
      );
    }
    const id = this.counters.get(session)! + 1;
    this.counters.set(session, id);
    const stop = new Int32Array(new SharedArrayBuffer(4));
    const worker = new Worker(this.options.workerPath, {
      // The worker's own deadline trails the platform's, whose words a
      // program that ran out of time ends with.
      workerData: { code, tools: names, heapBytes: HEAP_BYTES, wallMs: WALL_MS + 5_000, stop },
    });
    const cell: Cell = {
      id,
      session,
      authoritySession: run.context.authoritySession!,
      app: run.app,
      callId: run.context.call,
      turn,
      worker,
      stop,
      controller: new AbortController(),
      tools: new Map(tools.map((t) => [t.definition.name, t])),
      pieces: [],
      size: 0,
      read: 0,
      since: Date.now(),
      outcome: null,
      calls: 0,
      inFlight: new Set(),
      cards: 0,
      running: new Set(),
      lastWriter: Promise.resolve(),
      wall: setTimeout(
        () =>
          void this.end(
            cell,
            'failed',
            'the program ran for ten minutes, the most one program runs',
          ),
        WALL_MS,
      ),
      wake: new Set(),
      yielded: false,
    };
    const cells = this.bySession.get(session) ?? new Map<number, Cell>();
    cells.set(id, cell);
    this.bySession.set(session, cells);
    worker.on('message', (message: WorkerMessage) => void this.heard(cell, message));
    worker.on('error', (e) => void this.end(cell, 'failed', e.message));
    worker.on('exit', () => void this.end(cell, 'failed', 'the program ended without an answer'));
    return cell;
  }

  private post(cell: Cell, message: { id: number; value?: unknown; error?: string }): void {
    if (!cell.outcome) cell.worker.postMessage(message);
  }

  private async heard(cell: Cell, message: WorkerMessage): Promise<void> {
    if (cell.outcome) return;
    switch (message.kind) {
      case 'text':
        this.add(cell, { kind: 'text', text: message.text });
        return;
      case 'picture': {
        const held = this.options.assets.get(message.asset);
        if (
          !held ||
          !this.options.assets.held(message.asset, { kind: 'session', id: cell.session })
        ) {
          this.add(cell, {
            kind: 'text',
            text: `[${message.asset} is not a picture of this conversation]`,
          });
          return;
        }
        const reference = held.references.find(
          (r) => r.owner.kind === 'session' && r.owner.id === cell.session,
        );
        this.add(cell, {
          kind: 'asset',
          asset: held.id,
          mediaType: held.mediaType,
          ...(reference?.name && { name: reference.name }),
        });
        return;
      }
      case 'store':
        try {
          await this.keep(cell.session, message.key, message.value);
          this.post(cell, { id: message.id, value: null });
        } catch (e) {
          this.post(cell, { id: message.id, error: e instanceof Error ? e.message : String(e) });
        }
        return;
      case 'load':
        this.post(cell, {
          id: message.id,
          value: (await this.stored(cell.session))[message.key] ?? null,
        });
        return;
      case 'call':
        try {
          this.post(cell, {
            id: message.id,
            value: await this.call(cell, message.name, message.input),
          });
        } catch (e) {
          this.post(cell, { id: message.id, error: e instanceof Error ? e.message : String(e) });
        }
        return;
      case 'end':
        await this.end(cell, message.outcome, message.error);
        return;
    }
  }

  private add(cell: Cell, piece: Piece): void {
    const size = piece.kind === 'text' ? piece.text.length + 1 : 64;
    if (cell.size + size > MAX_OUTPUT) {
      void this.end(cell, 'failed', 'the program wrote more than 1 MB of output');
      return;
    }
    cell.size += size;
    cell.pieces.push(piece);
    this.options.bus.emit({
      type: 'run.output',
      session: cell.session,
      callId: cell.callId,
      output: this.tail(cell),
    });
  }

  /** The end of a program's text output. */
  private tail(cell: Cell): string {
    const text = cell.pieces.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join('\n');
    return text.length > TAIL_CHARS ? text.slice(-TAIL_CHARS) : text;
  }

  /** One tool call of a cell, through the dispatcher under its `exec`
   *  call, in the turn of its session that runs now or runs next. */
  private async call(cell: Cell, name: string, input: unknown): Promise<Record<string, unknown>> {
    if (cell.calls >= MAX_CALLS) {
      throw new Error(`refused: a program makes ${MAX_CALLS} calls at most`);
    }
    cell.calls += 1;
    if (NOT_FROM_PROGRAMS.has(name)) {
      throw new Error(
        `refused: a program cannot call ${name}; it calls a tool by its own name, as tools["<name>"]`,
      );
    }
    const args =
      input && typeof input === 'object' && !Array.isArray(input)
        ? (input as Record<string, unknown>)
        : {};
    const { dispatcher } = this.options;
    const own = cell.tools.get(name);
    const invocationIn = (turn: string): Invocation => ({
      id: shortId(),
      under: cell.callId,
      app: cell.app,
      caller: cell.app,
      chain: [{ kind: 'app', id: cell.app }],
      depth: 1,
      origin: 'agent',
      session: { id: cell.session, turn, authoritySession: cell.authoritySession },
      signal: cell.controller.signal,
    });
    const found = own ?? dispatcher.resolve({ ...invocationIn(cell.turn), session: null }, name);
    const writer = typeof found === 'string' || found.mutating || found.outbound;
    const before = writer ? Promise.all([...cell.running]) : cell.lastWriter;
    const work = before.then(async () => {
      const scope = await dispatcher.turnOf(cell.session, cell.controller.signal);
      const invocation = invocationIn(scope.turn);
      cell.inFlight.add(invocation.id);
      try {
        return own
          ? await dispatcher.call(invocation, own, args, JSON.stringify(args))
          : await dispatcher.callNamed(invocation, name, args);
      } finally {
        cell.inFlight.delete(invocation.id);
      }
    });
    const settled = work.catch(() => {});
    cell.running.add(settled);
    void settled.finally(() => cell.running.delete(settled));
    if (writer) cell.lastWriter = settled;
    const result = await work;
    if (result.isError) throw new Error(textOf(result.content) || `${name} failed`);
    // The text is what the model reads of the result: its structured
    // object written out when no text carries it. The typed result's own
    // fields stand beside text, structured and assets, which keep their
    // meaning.
    const text = textOf(result.content);
    return {
      ...result.structured,
      text: text || (result.structured ? JSON.stringify(result.structured) : ''),
      ...(result.structured && { structured: result.structured }),
      assets: result.content.flatMap((c) =>
        c.kind === 'asset'
          ? [{ id: c.asset, mediaType: c.mediaType, ...(c.name && { name: c.name }) }]
          : [],
      ),
    };
  }

  private storePath(session: string): string {
    return join(this.options.storeDir, `${session}.json`);
  }

  private async stored(session: string): Promise<Record<string, unknown>> {
    try {
      return JSON.parse(await readFile(this.storePath(session), 'utf8')) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  private async keep(session: string, key: string, value: unknown): Promise<void> {
    const values = { ...(await this.stored(session)), [key]: value };
    const text = JSON.stringify(values);
    if (text.length > STORE_BYTES) {
      throw new Error("refused: a conversation's stored values hold 1 MB at most");
    }
    await mkdir(this.options.storeDir, { recursive: true });
    await atomicWrite(this.storePath(session), text);
  }

  /** Ends a cell once: its calls are cancelled, its worker stops, and its
   *  end is recorded with the tail of its output. A record that cannot be
   *  written, such as on a full disk, is logged; the cell ends all the
   *  same. */
  private async end(cell: Cell, outcome: CellOutcome, error?: string): Promise<void> {
    if (cell.outcome) return;
    const stopped = Atomics.load(cell.stop, 0) === 1;
    cell.outcome = stopped && outcome === 'failed' ? 'stopped' : outcome;
    if (error && !(stopped && cell.error)) cell.error = error;
    clearTimeout(cell.wall);
    cell.controller.abort();
    void cell.worker.terminate();
    try {
      await this.append(cell.session, {
        type: 'cell.ended',
        cell: cell.id,
        callId: cell.callId,
        outcome: cell.outcome,
        ...(cell.error && { error: cell.error }),
        output: this.tail(cell),
      });
    } catch (e) {
      await this.options.log.write(
        'program',
        'error',
        `${cell.session}: the end of program ${cell.id} was not recorded: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    for (const wake of cell.wake) wake();
  }

  /** Stops a cell with the words its answer gives. */
  async stop(cell: Cell, why: string): Promise<void> {
    if (cell.outcome) return;
    Atomics.store(cell.stop, 0, 1);
    cell.error = why;
    await this.end(cell, 'stopped', why);
  }

  /** A cell of a session, while the daemon holds it. */
  cellOf(session: string, id: number): Cell | null {
    return this.bySession.get(session)?.get(id) ?? null;
  }

  /** Waits for a cell's end, at most `yieldMs` of time during which no
   *  card of its calls is open, and answers what it wrote since the last
   *  answer. A cell that runs on past its first answer is recorded as
   *  started. */
  async answer(
    cell: Cell,
    yieldMs: number,
    maxOutput: number,
    signal: AbortSignal,
  ): Promise<Content[]> {
    let waited = 0;
    let last = Date.now();
    while (!cell.outcome && waited < yieldMs && !signal.aborted) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, TICK_MS);
        function done() {
          clearTimeout(timer);
          cell.wake.delete(done);
          resolve();
        }
        cell.wake.add(done);
      });
      const now = Date.now();
      if (cell.cards === 0) waited += now - last;
      last = now;
    }
    if (!cell.outcome && !cell.yielded) {
      cell.yielded = true;
      await this.append(cell.session, {
        type: 'cell.started',
        cell: cell.id,
        callId: cell.callId,
        turn: cell.turn,
      });
    }
    const pieces = cell.pieces.slice(cell.read);
    cell.read = cell.pieces.length;
    const took = seconds(Date.now() - cell.since);
    const head =
      cell.outcome === null
        ? `Program running as cell ${cell.id}, ${took} so far; collect it with exec_wait.`
        : cell.outcome === 'finished'
          ? `Program finished in ${took}.${cell.pieces.length === 0 ? ' It wrote nothing.' : ''}`
          : cell.outcome === 'stopped'
            ? `Program stopped after ${took}: ${cell.error ?? 'stopped'}.`
            : `Program failed after ${took}: ${cell.error ?? 'it failed'}.`;
    const text = clip(
      pieces.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join('\n'),
      maxOutput,
    );
    return [
      { kind: 'text', text: text ? `${head}\n${text}` : head },
      ...pieces.flatMap((p): Content[] => (p.kind === 'asset' ? [p] : [])),
    ];
  }

  /** How a cell the daemon no longer holds ended, from its session's log. */
  async ended(session: string, id: number): Promise<string | null> {
    const entries: Entry[] = (await this.options.store.entries(session)) ?? [];
    const end = [...entries]
      .reverse()
      .find(
        (e): e is Extract<Entry, { type: 'cell.ended' }> =>
          e.type === 'cell.ended' && e.cell === id,
      );
    if (!end) return null;
    const how =
      end.outcome === 'finished'
        ? 'finished'
        : end.outcome === 'lost'
          ? 'was lost when Hearthscale stopped'
          : `${end.outcome}${end.error ? `: ${end.error}` : ''}`;
    return `Program ${id} ${how}. Its last output:\n${end.output}`;
  }

  /** Stops every cell of a session; answers how many ran. */
  async stopSession(session: string, why: string): Promise<number> {
    const cells = [...(this.bySession.get(session)?.values() ?? [])].filter((c) => !c.outcome);
    await Promise.all(cells.map((c) => this.stop(c, why)));
    return cells.length;
  }

  /** A deleted session's cells stop and its stored values go. */
  async forget(session: string): Promise<void> {
    await this.stopSession(session, 'the conversation was deleted');
    this.bySession.delete(session);
    this.counters.delete(session);
    await rm(this.storePath(session), { force: true });
  }

  async stopApp(app: string, why: string): Promise<void> {
    const cells = [...this.bySession.values()].flatMap((m) =>
      [...m.values()].filter((c) => c.app === app && !c.outcome),
    );
    await Promise.all(cells.map((c) => this.stop(c, why)));
  }

  async stopAll(): Promise<void> {
    const cells = [...this.bySession.values()].flatMap((m) =>
      [...m.values()].filter((c) => !c.outcome),
    );
    await Promise.all(cells.map((c) => this.stop(c, 'Hearthscale stopped')));
  }

  /** Records every cell the log shows running as lost: the daemon that ran
   *  it ended without stopping it. Nothing runs it again. */
  async recover(): Promise<void> {
    for (const summary of this.options.store.list()) {
      for (const { cell, callId } of summary.cells) {
        await this.append(summary.id, {
          type: 'cell.ended',
          cell,
          callId,
          outcome: 'lost',
          output: '',
        });
      }
    }
  }
}

/** A text cut to `max` characters: its head and its tail, with a line that
 *  says how much was left out. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const half = Math.floor(max / 2);
  return `${text.slice(0, half)}\n[${text.length - max} characters left out]\n${text.slice(-half)}`;
}

type WorkerMessage =
  | { kind: 'text'; text: string }
  | { kind: 'picture'; asset: string }
  | { kind: 'store'; id: number; key: string; value: unknown }
  | { kind: 'load'; id: number; key: string }
  | { kind: 'call'; id: number; name: string; input: unknown }
  | { kind: 'end'; outcome: 'finished' | 'failed'; error?: string };
