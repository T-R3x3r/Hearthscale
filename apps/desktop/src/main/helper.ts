/**
 * The client's native helper (`apps/helper`), which holds the system's
 * hooks that this process's event loop cannot: held hotkeys, programs
 * that start, end and come to the front, a device another program uses,
 * devices connected and removed, and the sound of one program. This
 * process starts it and talks to it over its standard streams, one JSON
 * object per line. It also reads the game controllers, also while another
 * program has the focus, sends each change of them while they are
 * watched, and rumbles them; and while the media keys are watched it
 * reports play/pause, next track, previous track and stop going down. The first line names the protocol, and a helper of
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
  Controller,
  ControllerChange,
  DeviceFilter,
  MediaKey,
  DeviceFire,
  HotkeyFire,
  InUseDevice,
  InUseFire,
  ProgramEvent,
  ProgramFire,
} from '@hearthscale/contract';

/** The protocol this client speaks. */
const PROTOCOL = 9;

/** What the selections of a Wayland desktop hold, as the helper reads them. */
export interface HeldSelections {
  clipboard: { text?: string; html?: string; rtf?: string; png?: string };
  primary: string | null;
}

/** The text alone of each selection of a Wayland desktop. */
export interface HeldTexts {
  clipboard: string | null;
  primary: string | null;
}

/** The text around the cursor of a field; a password field gives none of it,
 *  and says so. */
export interface TextAround {
  before: string;
  selected: string;
  after: string;
  password?: true;
}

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
  | { refused: Refused }
  | { programs: SoundProgram[] }
  | { controllers: Controller[] }
  | { devices: { vendorId: string; productId: string }[] }
  | { ok: true }
  | { ok: true; startedAt: number }
  | { around: TextAround | null }
  | { selections: HeldSelections | null }
  | { texts: HeldTexts | null }
  | { error: string };

type HelperLine =
  | { event: 'hello'; protocol: number }
  | { event: 'fired'; watch: string; data: HelperFire }
  | { event: 'sound'; capture: string; pcm: string }
  | { event: 'sound-ended'; capture: string; reason: string }
  | { event: 'controller'; change: ControllerChange }
  | { event: 'media-key'; key: MediaKey }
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
  /** Whether the controllers' changes are watched, which a helper that
   *  starts again hears again. */
  private controllersWatched = false;
  private controllerEars: ((change: ControllerChange) => void) | null = null;
  /** Whether the media keys are watched, which a helper that starts again
   *  hears again. */
  private mediaWatched = false;
  private mediaEars: ((key: MediaKey) => void) | null = null;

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

  /** Hears each change of a controller while they are watched. */
  hearControllers(ears: (change: ControllerChange) => void): void {
    this.controllerEars = ears;
  }

  /** The vendor's and the product's ids of every keyboard and mouse
   *  present, four lowercase hex digits each. */
  async inputDevices(): Promise<{ vendorId: string; productId: string }[]> {
    const answer = await this.ask({ request: 'input-devices' });
    if ('error' in answer) throw new Error(answer.error);
    if (!('devices' in answer)) throw new Error('The helper did not list the devices.');
    return answer.devices;
  }

  /** The game controllers connected now, each with its state. */
  async controllers(): Promise<Controller[]> {
    const answer = await this.ask({ request: 'controllers' });
    if ('error' in answer) throw new Error(answer.error);
    if (!('controllers' in answer)) throw new Error('The helper did not list the controllers.');
    return answer.controllers;
  }

  /** Sends each change of a controller from now on, or no more. */
  async watchControllers(on: boolean): Promise<void> {
    this.controllersWatched = on;
    const answer = await this.ask({ request: 'controllers-watch', on });
    if ('error' in answer) throw new Error(answer.error);
  }

  /** Stops every rumble that runs. */
  async stopRumbles(): Promise<void> {
    await this.ask({ request: 'rumble-stop' });
  }

  /** Hears each media key that goes down while they are watched. */
  hearMediaKeys(ears: (key: MediaKey) => void): void {
    this.mediaEars = ears;
  }

  /** Reports the media keys from now on, or no more. */
  async watchMediaKeys(on: boolean): Promise<void> {
    this.mediaWatched = on;
    const answer = await this.ask({ request: 'media-keys', on });
    if ('error' in answer) throw new Error(answer.error);
  }

  /** Runs a controller's motors, each from 0 to 1, for `ms` milliseconds. */
  async rumble(controller: string, strong: number, weak: number, ms: number): Promise<void> {
    const answer = await this.ask({ request: 'rumble', controller, strong, weak, ms });
    if ('error' in answer) throw new Error(answer.error);
  }

  async typeText(text: string, front: number, signal: AbortSignal): Promise<void> {
    const stop = () => void this.ask({ request: 'type-stop' });
    signal.addEventListener('abort', stop, { once: true });
    try {
      const answer = await this.ask({ request: 'type', text, front });
      if ('error' in answer) throw new Error(answer.error);
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }

  async press(modifiers: string[], key: string, front: number): Promise<void> {
    const answer = await this.ask({ request: 'press', modifiers, key, front });
    if ('error' in answer) throw new Error(answer.error);
  }

  async around(): Promise<TextAround | null> {
    const answer = await this.ask({ request: 'around' });
    if ('error' in answer) throw new Error(answer.error);
    return 'around' in answer ? answer.around : null;
  }

  /** What the selections hold, where the desktop lets a program with no focus read
   *  them; null elsewhere. */
  async selections(): Promise<HeldSelections | null> {
    const answer = await this.ask({ request: 'selections' });
    if ('error' in answer) throw new Error(answer.error);
    return 'selections' in answer ? answer.selections : null;
  }

  /** The text alone of each selection, as `selections` reads them. */
  async texts(): Promise<HeldTexts | null> {
    const answer = await this.ask({ request: 'texts' });
    if ('error' in answer) throw new Error(answer.error);
    return 'texts' in answer ? answer.texts : null;
  }

  /** Pastes text into the window `front`, by its handle, and puts back
   *  what the clipboard held once the program has read it. */
  async paste(text: string, front: number): Promise<void> {
    const answer = await this.ask({ request: 'paste', text, front });
    if ('error' in answer) throw new Error(answer.error);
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
  /** Starts capturing a program's sound; answers when the capture's
   *  first sample was taken, in milliseconds since the Unix epoch. */
  async startSound(capture: string, process: number): Promise<number> {
    const answer = await this.ask({ request: 'sound-start', capture, process });
    if ('error' in answer) throw new Error(answer.error);
    if (!('startedAt' in answer) || typeof answer.startedAt !== 'number') {
      throw new Error('The helper stated no start of the capture.');
    }
    this.sounds.add(capture);
    return answer.startedAt;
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
        case 'controller':
          if (this.controllersWatched) this.controllerEars?.(line.change);
          return;
        case 'media-key':
          if (this.mediaWatched) this.mediaEars?.(line.key);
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
      if (again && this.mediaWatched) {
        void this.watchMediaKeys(true).catch((e: unknown) =>
          console.error('helper: the media keys are not watched again', e),
        );
      }
      if (again && this.controllersWatched) {
        void this.watchControllers(true).catch((e: unknown) =>
          console.error('helper: the controllers are not watched again', e),
        );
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
