/**
 * The client's native helper (`apps/helper`), which holds the system's
 * hooks that this process's event loop cannot: held hotkeys, programs
 * that start, end and come to the front, a device another program uses,
 * and devices connected and removed. This process starts it and talks to
 * it over its standard streams, one JSON object per line: a `watch`
 * request names everything it hears, in place of the last request's, and
 * is answered with the watches it refused and why; each event fires one
 * watch with the data of its trigger's kind. The first line names the
 * protocol, and a helper of another protocol is refused. A helper that
 * ends is started again after a wait that grows while it keeps ending,
 * and hears the last request again. `src/protocol.rs` of the helper
 * mirrors these shapes by hand.
 */
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type {
  DeviceFilter,
  DeviceFire,
  HotkeyFire,
  InUseDevice,
  InUseFire,
  ProgramEvent,
  ProgramFire,
} from '@hearthscale/contract';

/** The protocol this client speaks. */
const PROTOCOL = 1;

/** How long a started helper has to name its protocol. */
const HELLO_MS = 10_000;

/** The first wait before a helper that ended starts again, and the
 *  longest. */
const RESTART_MS = 1000;
const RESTART_MAX_MS = 60_000;

/** How long a helper runs before its end starts the shortest wait again. */
const STEADY_MS = 60_000;

/** What one trigger asks the helper to hear, named by `watch`. */
export type HelperWatch =
  | { kind: 'hotkey'; watch: string; keys: string }
  | { kind: 'program'; watch: string; events: ProgramEvent[]; programs?: string[] }
  | { kind: 'device-in-use'; watch: string; devices: InUseDevice[] }
  | { kind: 'device'; watch: string; filters: DeviceFilter[] };

/** The data a watch fires with, of its trigger's kind. */
export type HelperFire = HotkeyFire | ProgramFire | InUseFire | DeviceFire;

/** Why a watch is refused, by its name. */
export type Refused = Record<string, string>;

type HelperLine =
  | { event: 'hello'; protocol: number }
  | { event: 'fired'; watch: string; data: HelperFire }
  | { id: number; refused: Refused }
  | { id: number | null; error: string };

function refuseAll(watches: HelperWatch[], reason: string): Refused {
  return Object.fromEntries(watches.map((w) => [w.watch, reason]));
}

export class Helper {
  private child: ChildProcessByStdio<Writable, Readable, null> | null = null;
  /** Why no helper serves requests now; null while one does. */
  private down: string | null = null;
  /** Settles once the helper started last names its protocol or ends. */
  private started: Promise<void> = Promise.resolve();
  private watches: HelperWatch[] = [];
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { watches: HelperWatch[]; answer: (refused: Refused) => void }
  >();
  private wait = RESTART_MS;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    /** The helper's program. */
    private readonly program: string,
    /** Hearthscale's own programs and the folders that hold only them,
     *  whose windows and processes the helper leaves out. */
    private readonly own: string[],
    private readonly heard: {
      /** A watch fired, with the data of its trigger's kind. */
      fired(watch: string, data: HelperFire): void;
      /** The helper ended, and with it every key it held. */
      ended(): void;
      /** The refused watches changed without a request: the helper ended,
       *  or one started again and answered the last request. */
      changed(refused: Refused): void;
    },
  ) {
    this.start(false);
  }

  /** Hears the watches in place of the last ones; answers the refused. */
  async watch(watches: HelperWatch[]): Promise<Refused> {
    this.watches = watches;
    await this.started;
    if (this.down !== null) return refuseAll(watches, this.down);
    return this.request(watches);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.child?.kill();
  }

  private request(watches: HelperWatch[]): Promise<Refused> {
    const child = this.child;
    if (!child) return Promise.resolve(refuseAll(watches, 'The helper is not running.'));
    const id = this.nextId++;
    return new Promise((answer) => {
      this.pending.set(id, { watches, answer });
      child.stdin.write(`${JSON.stringify({ id, request: 'watch', own: this.own, watches })}\n`);
    });
  }

  private start(again: boolean): void {
    this.timer = null;
    const since = Date.now();
    this.down = 'The helper is starting.';
    let named = () => {};
    this.started = new Promise((resolve) => (named = resolve));
    /** Why the helper must not start again, once that is known. */
    let fatal: string | null = null;
    const child = spawn(this.program, [], {
      stdio: ['pipe', 'pipe', 'inherit'],
      windowsHide: true,
    });
    this.child = child;
    const hello = setTimeout(() => {
      console.error('helper: it named no protocol in time; ending it');
      child.kill();
    }, HELLO_MS);
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', (text) => {
      let line: HelperLine;
      try {
        line = JSON.parse(text) as HelperLine;
      } catch {
        console.error(`helper: a line that is not JSON: ${text}`);
        return;
      }
      if ('event' in line) {
        if (line.event === 'fired') {
          this.heard.fired(line.watch, line.data);
          return;
        }
        clearTimeout(hello);
        if (line.protocol !== PROTOCOL) {
          fatal = `The helper speaks protocol ${line.protocol}; this client speaks protocol ${PROTOCOL}.`;
          child.kill();
          return;
        }
        this.down = null;
        named();
        if (again && this.watches.length > 0) {
          void this.request(this.watches).then((refused) => this.heard.changed(refused));
        }
        return;
      }
      const asked = line.id === null ? undefined : this.pending.get(line.id);
      if (line.id !== null) this.pending.delete(line.id);
      if ('error' in line) console.error(`helper: ${line.error}`);
      asked?.answer('refused' in line ? line.refused : refuseAll(asked.watches, line.error));
    });
    let ended = false;
    const end = (why: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(hello);
      if (this.child === child) this.child = null;
      const reason = fatal ?? why;
      this.down = reason;
      named();
      for (const { watches, answer } of this.pending.values()) answer(refuseAll(watches, reason));
      this.pending.clear();
      if (this.stopped) return;
      console.error(`helper: ${reason}`);
      this.heard.ended();
      if (this.watches.length > 0) this.heard.changed(refuseAll(this.watches, reason));
      if (fatal !== null) return;
      if (Date.now() - since > STEADY_MS) this.wait = RESTART_MS;
      const wait = this.wait;
      this.wait = Math.min(wait * 2, RESTART_MAX_MS);
      this.timer = setTimeout(() => this.start(true), wait);
    };
    child.once('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') fatal = `The helper is missing: ${this.program}`;
      end(`The helper could not start, and starts again: ${e.message}`);
    });
    child.once('exit', (code, signal) =>
      end(`The helper ended (${code ?? signal}), and starts again.`),
    );
  }
}
