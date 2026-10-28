/**
 * The client's native helper (`apps/helper`), which holds the system's
 * hooks that this process's event loop cannot: held hotkeys, programs
 * that start, end and come to the front, a device another program uses,
 * devices connected and removed, and the sound of one program. This
 * process starts it and talks to it over its standard streams, one JSON
 * object per line. The first line names the protocol, and a helper of
 * another protocol is refused; the first request names Hearthscale's own
 * programs, which no watch, list or capture of the helper reaches. A
 * `watch` request names everything the triggers hear, in place of the
 * last request's, and is answered with the watches it refused and why;
 * each `fired` event fires one watch with the data of its trigger's kind.
 * A program's sound comes as `sound` events of its capture until the
 * capture stops, or until `sound-ended` says why it ended. A helper that
 * ends is started again after a wait that grows while it keeps ending,
 * and hears the last watches again; the sound it captured ends with it.
 * `src/protocol.rs` of the helper mirrors these shapes by hand.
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
const PROTOCOL = 2;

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

/** A program that plays sound, by its process. */
export interface SoundProgram {
  process: number;
  program: string;
}

/** What the triggers hear of the helper. */
export interface WatchEars {
  /** A watch fired, with the data of its trigger's kind. */
  fired(watch: string, data: HelperFire): void;
  /** The helper ended, and with it every key it held. */
  ended(): void;
  /** The refused watches changed without a request: the helper ended,
   *  or one started again and answered the last request. */
  changed(refused: Refused): void;
}

/** What the captures of a program's sound hear of the helper. */
export interface SoundEars {
  /** A part of a capture: 16 kHz mono 16-bit little-endian PCM in
   *  base64. */
  sound(capture: string, pcm: string): void;
  /** A capture ended without its stop, with the reason. */
  ended(capture: string, reason: string): void;
}

type Answer =
  { refused: Refused } | { programs: SoundProgram[] } | { ok: true } | { error: string };

type HelperLine =
  | { event: 'hello'; protocol: number }
  | { event: 'fired'; watch: string; data: HelperFire }
  | { event: 'sound'; capture: string; pcm: string }
  | { event: 'sound-ended'; capture: string; reason: string }
  | ({ id: number | null } & Answer);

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
  /** The captures of a program's sound that run. */
  private readonly sounds = new Set<string>();
  private nextId = 1;
  private readonly pending = new Map<number, (answer: Answer) => void>();
  private wait = RESTART_MS;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  private watchEars: WatchEars | null = null;
  private soundEars: SoundEars | null = null;

  constructor(
    /** The helper's program. */
    private readonly program: string,
    /** Hearthscale's own programs and the folders that hold only them,
     *  whose windows, processes and sound the helper leaves out. */
    private readonly own: string[],
  ) {
    this.start(false);
  }

  hearWatches(ears: WatchEars): void {
    this.watchEars = ears;
  }

  hearSound(ears: SoundEars): void {
    this.soundEars = ears;
  }

  /** Hears the watches in place of the last ones; answers the refused. */
  async watch(watches: HelperWatch[]): Promise<Refused> {
    this.watches = watches;
    await this.started;
    if (this.down !== null) return refuseAll(watches, this.down);
    return this.watched(watches);
  }

  /** The programs that play sound, or did, Hearthscale's own left out. */
  async programs(): Promise<SoundProgram[]> {
    const answer = await this.ask({ request: 'sound-programs' });
    if ('error' in answer) throw new Error(answer.error);
    if (!('programs' in answer)) throw new Error('The helper did not list the programs.');
    return answer.programs;
  }

  /** Starts capturing the sound of a process, as the capture `capture`;
   *  answers once it runs. */
  async startSound(capture: string, process: number): Promise<void> {
    const answer = await this.ask({ request: 'sound-start', capture, process });
    if ('error' in answer) throw new Error(answer.error);
    this.sounds.add(capture);
  }

  async stopSound(capture: string): Promise<void> {
    if (!this.sounds.delete(capture)) return;
    await this.ask({ request: 'sound-stop', capture });
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.child?.kill();
  }

  private async watched(watches: HelperWatch[]): Promise<Refused> {
    const answer = await this.ask({ request: 'watch', watches });
    if ('refused' in answer) return answer.refused;
    return refuseAll(watches, 'error' in answer ? answer.error : 'The helper did not answer.');
  }

  /** One request to the helper that runs, answered by its line. */
  private async ask(request: Record<string, unknown>): Promise<Answer> {
    await this.started;
    const child = this.child;
    if (this.down !== null || !child) return { error: this.down ?? 'The helper is not running.' };
    const id = this.nextId++;
    return new Promise((answer) => {
      this.pending.set(id, answer);
      child.stdin.write(`${JSON.stringify({ id, ...request })}\n`);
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
      if (!('event' in line)) {
        if ('error' in line) console.error(`helper: ${line.error}`);
        if (line.id === null) return;
        this.pending.get(line.id)?.(line);
        this.pending.delete(line.id);
        return;
      }
      switch (line.event) {
        case 'fired':
          this.watchEars?.fired(line.watch, line.data);
          return;
        case 'sound':
          if (this.sounds.has(line.capture)) this.soundEars?.sound(line.capture, line.pcm);
          return;
        case 'sound-ended':
          if (this.sounds.delete(line.capture)) this.soundEars?.ended(line.capture, line.reason);
          return;
        case 'hello':
          break;
      }
      clearTimeout(hello);
      if (line.protocol !== PROTOCOL) {
        fatal = `The helper speaks protocol ${line.protocol}; this client speaks protocol ${PROTOCOL}.`;
        child.kill();
        return;
      }
      this.down = null;
      // The helper reads its lines in order, so every request after this
      // one sees Hearthscale's own programs.
      child.stdin.write(
        `${JSON.stringify({ id: this.nextId++, request: 'own', own: this.own })}\n`,
      );
      named();
      if (again && this.watches.length > 0) {
        void this.watched(this.watches).then((refused) => this.watchEars?.changed(refused));
      }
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
      for (const answer of this.pending.values()) answer({ error: reason });
      this.pending.clear();
      for (const capture of this.sounds) this.soundEars?.ended(capture, reason);
      this.sounds.clear();
      if (this.stopped) return;
      console.error(`helper: ${reason}`);
      this.watchEars?.ended();
      if (this.watches.length > 0) this.watchEars?.changed(refuseAll(this.watches, reason));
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
