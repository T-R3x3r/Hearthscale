/**
 * Processes: the commands `bash` starts. A command that runs past its
 * call's yield gets a number and runs on in the background; it belongs to
 * its session and lives past its call and its turn, in the fence it was
 * started in, until it ends, the timeout the agent gave ends it, or it is
 * stopped: by `bash_wait`, by its row, when its session is deleted, its app
 * is disabled or removed, or the daemon stops. After a crash the next boot
 * ends every process the log shows running, matched by its operating-
 * system id and start time, and records it lost; nothing starts again.
 * Eight commands run in a session at once.
 *
 * What a command leaves running when it exits ends with it: its process
 * tree, its process group, and on Windows the Git Bash group it names in
 * a file beside its capture.
 *
 * A command keeps the first and the last 512 KB of its output; the whole
 * capture goes to a file, which becomes an asset of the session when an
 * answer could not show all of it. Text written to its input shows in its
 * output where it was written.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Entry, PrincipalRef } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import type { Violations } from '../env/fence.ts';
import { clipTail, killBashGroup, killTree } from '../env/runs.ts';
import { startTimeOf } from '../env/started.ts';
import type { EventBus } from '../session/bus.ts';
import type { Draft, SessionStore } from '../session/store/store.ts';
import type { ToolRun } from '../tools/types.ts';

const PER_SESSION = 8;
const KEEP_BYTES = 512 * 1024;
const STDERR_BYTES = 64 * 1024;
/** How much of the output a row shows while the command runs. */
const ROW_BYTES = 16 * 1024;
/** How much of the output an end record keeps. */
const TAIL_CHARS = 2_000;
const SNAPSHOT_MS = 250;
/** How often a waiting answer looks at the command. */
const TICK_MS = 250;
/** How long output may still arrive after the command exited. */
const EXIT_GRACE_MS = 2_000;

const CORE: PrincipalRef = { kind: 'core' };

/** How a command ended. */
interface ProcessEnd {
  /** The exit code, or null for a command that was stopped. */
  code: number | null;
  /** Why the command was stopped, in words. */
  stopped: string | null;
  /** The end of what it wrote on its standard error. */
  stderr: string;
  /** Whether it exited while a process it started still held its output. */
  leftBehind: boolean;
}

export interface ProcessSpec {
  argv: string[];
  env: NodeJS.ProcessEnv;
  command: string;
  /** Ends the command after this long. */
  timeoutMs?: number;
  /** Frees what the run held, once the command has ended. */
  release(): Promise<void>;
  /** What a fence kept the command from, read from its standard error. */
  violations?(stderr: string): Violations;
}

export interface Proc {
  /** The number the session knows it by, once it runs in the background. */
  id: number | null;
  session: string;
  app: string;
  /** The `bash` call that started it. */
  callId: string;
  turn: string;
  spec: ProcessSpec;
  since: number;
  end: ProcessEnd | null;
  done: Promise<ProcessEnd>;
  /** Whether an answer left some of the output out. */
  cut: boolean;
  /** Whether the whole capture was kept as an asset. */
  kept: boolean;
  /** Whether an answer reported the end. */
  reported: boolean;
}

interface Running extends Proc {
  child: ChildProcessWithoutNullStreams;
  head: Buffer;
  tail: Buffer[];
  tailBytes: number;
  total: number;
  /** How many bytes of the output an answer has carried. */
  read: number;
  stderrChunks: Buffer[];
  stderrBytes: number;
  file: WriteStream;
  path: string;
  stopWhy: string | null;
  adopting: Promise<void> | null;
  wake: Set<() => void>;
  settle(end: ProcessEnd): void;
  timer?: NodeJS.Timeout;
  snapshot?: NodeJS.Timeout | undefined;
}

/** What an answer found: the output since the last one, and the end once
 *  the command has ended. */
export interface Got {
  text: string;
  end: ProcessEnd | null;
}

interface ProcessesOptions {
  store: SessionStore;
  bus: EventBus;
  /** Where the captures are written while their commands run. */
  dir: string;
  log: LocalLog;
}

const sizeWords = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export class Processes {
  /** Every command that runs, by session. */
  private readonly live = new Map<string, Set<Running>>();
  /** The commands of each session whose spec is being built. */
  private readonly reserved = new Map<string, number>();
  /** The commands that run in the background or did, by session and
   *  number, while the daemon holds them. */
  private readonly numbered = new Map<string, Map<number, Running>>();
  private readonly counters = new Map<string, number>();

  constructor(private readonly options: ProcessesOptions) {}

  private async append(session: string, draft: Draft): Promise<void> {
    const entry = await this.options.store.append(session, draft, {
      by: CORE,
      origin: 'agent',
      fsync: true,
    });
    this.options.bus.emit({ type: 'entry', entry });
    this.options.bus.emit({ type: 'session.changed', session });
  }

  private async nextId(session: string): Promise<number> {
    let last = this.counters.get(session);
    if (last === undefined) {
      last = 0;
      for (const entry of (await this.options.store.entries(session)) ?? []) {
        if (entry.type === 'process.started') last = Math.max(last, entry.process);
      }
    }
    this.counters.set(session, last + 1);
    return last + 1;
  }

  /** Starts a command for one `bash` call; refuses in words when the
   *  session runs as many as it may. The command's slot is taken before
   *  `build` makes its spec, which may wait while the sandbox is given
   *  its folders. */
  async start(run: ToolRun, build: () => Promise<ProcessSpec>): Promise<Proc> {
    const session = run.context.session;
    const turn = run.context.turn;
    if (!session || !turn) throw new Error('a command runs inside a conversation');
    const dir = join(this.options.dir, session);
    await mkdir(dir, { recursive: true });
    // From the count to the reservation nothing waits, and from the
    // spec to the registration neither, so commands started together
    // cannot pass the limit.
    const live = this.live.get(session) ?? new Set<Running>();
    const reserved = this.reserved.get(session) ?? 0;
    if (live.size + reserved >= PER_SESSION) {
      throw new Error(
        `refused: ${PER_SESSION} commands already run in this conversation; stop one with bash_wait`,
      );
    }
    this.reserved.set(session, reserved + 1);
    let spec: ProcessSpec;
    try {
      spec = await build();
    } finally {
      this.reserved.set(session, (this.reserved.get(session) ?? 1) - 1);
    }
    const path = join(dir, `${run.context.call}.log`);
    const child = spawn(spec.argv[0]!, spec.argv.slice(1), {
      cwd: run.cwd,
      env: spec.env,
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    let settle!: (end: ProcessEnd) => void;
    const done = new Promise<ProcessEnd>((resolve) => (settle = resolve));
    const proc: Running = {
      id: null,
      session,
      app: run.app,
      callId: run.context.call,
      turn,
      spec,
      since: Date.now(),
      end: null,
      done,
      cut: false,
      kept: false,
      reported: false,
      child,
      head: Buffer.alloc(0),
      tail: [],
      tailBytes: 0,
      total: 0,
      read: 0,
      stderrChunks: [],
      stderrBytes: 0,
      file: createWriteStream(path),
      path,
      stopWhy: null,
      adopting: null,
      wake: new Set(),
      settle,
    };
    live.add(proc);
    this.live.set(session, live);
    child.stdout.on('data', (chunk: Buffer) => this.collect(proc, chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      proc.stderrChunks.push(chunk);
      proc.stderrBytes += chunk.length;
      while (proc.stderrBytes > STDERR_BYTES && proc.stderrChunks.length > 1) {
        proc.stderrBytes -= proc.stderrChunks.shift()!.length;
      }
      this.collect(proc, chunk);
    });
    child.stdin.on('error', () => {});
    child.on('error', (e) => {
      proc.stopWhy ??= `it could not start: ${e.message}`;
      void this.finish(proc, null);
    });
    child.on('close', (code) => void this.finish(proc, code));
    // A process it left behind may hold the output open after the command
    // itself exited; its end counts once what it wrote has arrived.
    child.on('exit', (code) => {
      setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        void this.finish(proc, code, true);
      }, EXIT_GRACE_MS).unref();
    });
    if (spec.timeoutMs !== undefined) {
      const seconds = Math.round(spec.timeoutMs / 1000);
      proc.timer = setTimeout(
        () => void this.stop(proc, `its timeout of ${seconds} s ended it`),
        spec.timeoutMs,
      );
    }
    return proc;
  }

  private collect(proc: Running, chunk: Buffer): void {
    proc.file.write(chunk);
    proc.total += chunk.length;
    let rest = chunk;
    if (proc.head.length < KEEP_BYTES) {
      const room = KEEP_BYTES - proc.head.length;
      proc.head = Buffer.concat([proc.head, chunk.subarray(0, room)]);
      rest = chunk.subarray(room);
    }
    if (rest.length > 0) {
      proc.tail.push(rest);
      proc.tailBytes += rest.length;
      while (proc.tailBytes > KEEP_BYTES) {
        const first = proc.tail[0]!;
        const over = proc.tailBytes - KEEP_BYTES;
        if (first.length <= over) {
          proc.tail.shift();
          proc.tailBytes -= first.length;
        } else {
          proc.tail[0] = first.subarray(over);
          proc.tailBytes -= over;
        }
      }
    }
    proc.snapshot ??= setTimeout(() => {
      proc.snapshot = undefined;
      this.show(proc);
    }, SNAPSHOT_MS);
  }

  /** The end of the output, as a row shows it. */
  private lastOutput(proc: Running, bytes: number): string {
    const kept = proc.tailBytes > 0 ? Buffer.concat(proc.tail) : proc.head;
    return clipTail(kept.subarray(-bytes).toString('utf8'), bytes).text;
  }

  private show(proc: Running): void {
    this.options.bus.emit({
      type: 'run.output',
      session: proc.session,
      callId: proc.callId,
      output: this.lastOutput(proc, ROW_BYTES),
    });
  }

  /** Ends a command's record once: its end, its fence released, and its
   *  end recorded when it ran in the background. A record that cannot be
   *  written, such as on a full disk, is logged; the command ends all the
   *  same. */
  private async finish(proc: Running, code: number | null, leftBehind = false): Promise<void> {
    if (proc.end) return;
    const end: ProcessEnd = {
      code: proc.stopWhy ? null : code,
      stopped: proc.stopWhy ?? (code === null ? 'it was ended from outside' : null),
      stderr: Buffer.concat(proc.stderrChunks).toString('utf8'),
      leftBehind,
    };
    proc.end = end;
    proc.child.stdin.destroy();
    void this.endTree(proc);
    if (proc.timer) clearTimeout(proc.timer);
    if (proc.snapshot) clearTimeout(proc.snapshot);
    proc.snapshot = undefined;
    this.show(proc);
    await new Promise<void>((resolve) => proc.file.end(resolve));
    await proc.spec.release().catch(() => {});
    this.live.get(proc.session)?.delete(proc);
    if (proc.adopting) {
      try {
        await proc.adopting;
        await this.append(proc.session, {
          type: 'process.ended',
          process: proc.id!,
          callId: proc.callId,
          outcome: end.code === null ? 'stopped' : 'exited',
          ...(end.code !== null && { code: end.code }),
          ...(end.stopped && { reason: end.stopped }),
          output: this.lastOutput(proc, TAIL_CHARS).slice(-TAIL_CHARS),
        });
      } catch (e) {
        await this.options.log.write(
          'command',
          'error',
          `${proc.session}: the end of a background command was not recorded: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    proc.settle(end);
    for (const wake of proc.wake) wake();
  }

  /** Numbers a command that runs past its yield and records its start. */
  private adopt(proc: Running): Promise<void> {
    proc.adopting ??= (async () => {
      const id = await this.nextId(proc.session);
      proc.id = id;
      const numbered = this.numbered.get(proc.session) ?? new Map<number, Running>();
      numbered.set(id, proc);
      this.numbered.set(proc.session, numbered);
      await this.append(proc.session, {
        type: 'process.started',
        process: id,
        callId: proc.callId,
        turn: proc.turn,
        command: proc.spec.command,
        pid: proc.child.pid ?? 0,
        startedAt: (proc.child.pid && (await startTimeOf(proc.child.pid))) || '',
      });
    })();
    return proc.adopting;
  }

  /** The output since the last answer: the part of the first 512 KB not
   *  read yet, a line for what was not kept, and the kept end; clipped to
   *  `maxBytes` by its middle. */
  private since(proc: Running, maxBytes: number): string {
    const tailStart = proc.total - proc.tailBytes;
    const from = Math.max(proc.read, proc.head.length);
    const parts: string[] = [];
    if (proc.read < proc.head.length) parts.push(proc.head.subarray(proc.read).toString('utf8'));
    if (from < tailStart) {
      parts.push(`[${sizeWords(tailStart - from)} of output left out here]`);
      proc.cut = true;
    }
    parts.push(
      Buffer.concat(proc.tail)
        .subarray(Math.max(0, from - tailStart))
        .toString('utf8'),
    );
    proc.read = proc.total;
    const text = parts.filter(Boolean).join('\n').replace(/\r\n/g, '\n').replace(/\n$/, '');
    if (Buffer.byteLength(text) <= maxBytes) return text;
    proc.cut = true;
    const half = Math.floor(maxBytes / 2);
    const bytes = Buffer.from(text);
    return `${bytes.subarray(0, half).toString('utf8')}\n[${sizeWords(bytes.length - maxBytes)} of output left out here]\n${bytes.subarray(-half).toString('utf8')}`;
  }

  /** Waits for a command's end, at most `yieldMs`, and answers its output
   *  since the last answer. A command still running then runs on in the
   *  background under its number; one whose call was stopped before that
   *  is stopped with it. */
  async answer(proc: Proc, yieldMs: number, signal: AbortSignal, maxBytes: number): Promise<Got> {
    const held = proc as Running;
    const until = Date.now() + yieldMs;
    while (!held.end && Date.now() < until && !signal.aborted) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, TICK_MS);
        function done() {
          clearTimeout(timer);
          held.wake.delete(done);
          resolve();
        }
        held.wake.add(done);
      });
    }
    if (!held.end && held.id === null) {
      if (signal.aborted) await this.stop(held, 'the command was stopped');
      else await this.adopt(held);
    }
    return { text: this.since(held, maxBytes), end: held.end };
  }

  /** The whole output of a command that has ended. */
  capture(proc: Proc): Promise<Buffer> {
    return readFile((proc as Running).path);
  }

  /** Lets go of a command whose end an answer reported: its kept output
   *  and its files go, and a later question reads its end from the log. */
  async close(proc: Proc): Promise<void> {
    const held = proc as Running;
    if (held.id !== null) this.numbered.get(held.session)?.delete(held.id);
    held.head = Buffer.alloc(0);
    held.tail = [];
    await rm(held.path, { force: true });
    await rm(this.groupFile(held.session, held.callId), { force: true });
  }

  /** Writes text to a running command's input; it shows in its output. */
  write(proc: Proc, text: string): void {
    const held = proc as Running;
    if (held.end) throw new Error('the command has ended');
    held.child.stdin.write(text);
    this.collect(held, Buffer.from(text));
  }

  /** Stops a command and every process under it, with the words its
   *  answer gives. */
  async stop(proc: Proc, why: string): Promise<void> {
    const held = proc as Running;
    if (held.end) return;
    held.stopWhy ??= why;
    await this.endTree(held);
    await held.done;
  }

  /** The file a command on Windows names its Git Bash process group in. */
  groupFile(session: string, callId: string): string {
    return join(this.options.dir, session, `${callId}.group`);
  }

  /** Ends a command's processes, those it left running included. */
  private async endTree(proc: Running): Promise<void> {
    if (proc.child.pid) killTree(proc.child.pid);
    if (process.platform === 'win32') {
      await killBashGroup(this.groupFile(proc.session, proc.callId));
    }
  }

  /** A command of a session by its number, while the daemon holds it. */
  procOf(session: string, id: number): Proc | null {
    return this.numbered.get(session)?.get(id) ?? null;
  }

  /** How a command the daemon no longer holds ended, from the log. */
  async ended(session: string, id: number): Promise<string | null> {
    const entries: Entry[] = (await this.options.store.entries(session)) ?? [];
    const end = [...entries]
      .reverse()
      .find(
        (e): e is Extract<Entry, { type: 'process.ended' }> =>
          e.type === 'process.ended' && e.process === id,
      );
    if (!end) return null;
    const how =
      end.outcome === 'exited'
        ? `exited with code ${end.code}`
        : end.outcome === 'lost'
          ? 'was lost when Hearthscale stopped'
          : `was stopped${end.reason ? `: ${end.reason}` : ''}`;
    return `Process ${id} ${how}. Its last output:\n${end.output}`;
  }

  private all(): Running[] {
    return [...this.live.values()].flatMap((set) => [...set]);
  }

  /** A deleted session's commands stop and their captures go. */
  async forget(session: string): Promise<void> {
    await Promise.all(
      [...(this.live.get(session) ?? [])].map((p) => this.stop(p, 'the conversation was deleted')),
    );
    this.live.delete(session);
    this.numbered.delete(session);
    this.counters.delete(session);
    await rm(join(this.options.dir, session), { recursive: true, force: true });
  }

  async stopApp(app: string, why: string): Promise<void> {
    await Promise.all(
      this.all()
        .filter((p) => p.app === app)
        .map((p) => this.stop(p, why)),
    );
  }

  async stopAll(): Promise<void> {
    await Promise.all(this.all().map((p) => this.stop(p, 'Hearthscale stopped')));
  }

  /** Ends every command the log shows running, when the process under its
   *  id is still the one that started, and records it lost; the captures
   *  of the daemon before go. */
  async recover(): Promise<void> {
    for (const summary of this.options.store.list()) {
      if (summary.processes.length === 0) continue;
      const entries = (await this.options.store.entries(summary.id)) ?? [];
      for (const { process: id, callId } of summary.processes) {
        const started = entries.find(
          (e): e is Extract<Entry, { type: 'process.started' }> =>
            e.type === 'process.started' && e.process === id,
        );
        if (started?.pid && started.startedAt) {
          if ((await startTimeOf(started.pid)) === started.startedAt) killTree(started.pid);
        }
        if (process.platform === 'win32') await killBashGroup(this.groupFile(summary.id, callId));
        await this.append(summary.id, {
          type: 'process.ended',
          process: id,
          callId,
          outcome: 'lost',
          output: '',
        });
      }
    }
    await rm(this.options.dir, { recursive: true, force: true });
  }
}
