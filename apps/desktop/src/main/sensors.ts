/**
 * This computer's sensors and actions as the main process serves them for
 * the platform: the computer's report, the pictures of each screen, the
 * sound of one program through the native helper, the lists of screens,
 * windows and programs, what other programs show, typing into them, the
 * apps' notes over them, the game controllers through the helper and the
 * state of the computer. The microphone, the camera, the sound the
 * computer plays and the pictures of a window are the window page's,
 * which can open them; for the last two the page names its choice here
 * first, and the session's display media handler gives the page that
 * choice alone. A picture, a part of sound or a change the platform no
 * longer takes ends what sent it, and typing and pressed keys stop at the
 * stop of all sensors, at the platform's cancel of its request and once
 * another window is in front. No capture and no key reaches a window of
 * Hearthscale's own, where the person answers the apps' requests: text
 * reaches a field there with no key event, so it presses nothing, and the
 * text around the cursor there is read only in a view of the app that asks.
 */
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { basename } from 'node:path';
import {
  clipboard,
  desktopCapturer,
  nativeTheme,
  net,
  powerMonitor,
  screen,
  webContents,
  type DesktopCapturerSource,
  type DisplayMediaRequestHandlerHandlerRequest,
  type Streams,
  type WebContents,
} from 'electron';
import { ClientError, type Client } from '@hearthscale/client';
import type {
  Ability,
  CaptureDevice,
  CaptureStarted,
  ComputerReport,
  ControllerChange,
  DesktopContext,
  Sensor,
  SensorRequest,
  SystemState,
} from '@hearthscale/contract';
import { deviceOf, intervalOf, JPEG_QUALITY, sourceOf } from '../shared/capture.ts';
import { loudness, PART, RATE, voiced } from '../shared/sound.ts';
import type { Helper } from './helper.ts';
import type { Overlays } from './overlays.ts';
import { viewAppOf } from './view-network.ts';
import type { ViewWindows } from './view-windows.ts';
import {
  KEY_NAMES,
  MODIFIER_NAMES,
  type Combination,
  type Desktop,
  type Platform,
  type Sense,
} from './platform/platform.ts';

/** How often a watch reads the desktop again. */
const WATCH_MS = 500;
/** How often a watch reads the state of the computer again. */
const SYSTEM_WATCH_MS = 1000;
/** The most characters of a selection or the clipboard a reading carries. */
const TEXT_MOST = 32_768;
/** A text as one line, for a field where a line break runs the line, as in a
 *  terminal, and where no other control character acts. */
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*|\t/g, ' ').replace(/\p{Cc}/gu, '');
/** How the field with the focus in a frame takes text: \`lines\`, \`line\` for
 *  one line alone, as in a terminal, or null outside a field. */
const FOCUS_TAKES = `(() => {
  const focus = document.activeElement;
  if (!focus) return null;
  if (focus.closest('.xterm')) return 'line';
  if (focus.isContentEditable) return 'lines';
  if (focus.disabled || focus.readOnly) return null;
  if (focus.tagName === 'TEXTAREA') return 'lines';
  return focus.tagName === 'INPUT' && /^(text|search|url|email|tel|number)?$/.test(focus.type)
    ? 'line'
    : null;
})()`;
const FOCUS_AROUND = `(() => {
  const most = 1024;
  const focus = document.activeElement;
  if (!focus || focus.closest('.xterm')) return null;
  if (focus.type === 'password') return { before: '', selected: '', after: '', password: true };
  if (focus.tagName === 'TEXTAREA' || focus.tagName === 'INPUT') {
    const { value, selectionStart: start, selectionEnd: end } = focus;
    if (start === null) return null;
    return {
      before: value.slice(Math.max(0, start - most), start),
      selected: value.slice(start, end).slice(0, most),
      after: value.slice(end, end + most),
    };
  }
  if (!focus.isContentEditable) return null;
  const selection = getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const part = (from, to) => {
    const between = document.createRange();
    between.setStart(from[0], from[1]);
    between.setEnd(to[0], to[1]);
    return between.toString();
  };
  return {
    before: part([focus, 0], [range.startContainer, range.startOffset]).slice(-most),
    selected: range.toString().slice(0, most),
    after: part([range.endContainer, range.endOffset], [focus, focus.childNodes.length]).slice(0, most),
  };
})()`;
/** Tells this process's names of the window in front from another
 *  process's names, which may be the same numbers. */
const PROCESS = randomUUID();

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function ability(sensor: Sensor, reason: string | null): Ability {
  return reason ? { sensor, available: false, reason } : { sensor, available: true };
}

const clip = (text: string) => (text.length > TEXT_MOST ? text.slice(0, TEXT_MOST) : text);

function textOf(args: Record<string, unknown>): string {
  if (typeof args.text !== 'string') throw new Error('"text" is a string');
  return args.text;
}

/** One combination as `ctrl+shift+a` names it. */
function combinationOf(words: string): Combination {
  const parts = words.toLowerCase().split('+');
  const key = parts.pop() ?? '';
  const modifiers = parts.map((part) => {
    const modifier = MODIFIER_NAMES.find((m) => m === part);
    if (!modifier) throw new Error(`"${part}" is not ctrl, shift, alt or meta`);
    return modifier;
  });
  const named = (KEY_NAMES as readonly string[]).includes(key);
  if (!named && [...key].length !== 1) throw new Error(`"${key}" names no key`);
  return { modifiers, key };
}

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

function regionOf(value: unknown): Region | null {
  if (value === undefined) return null;
  const { x, y, width, height } = (typeof value === 'object' && value !== null ? value : {}) as {
    [field: string]: unknown;
  };
  const whole = [x, y, width, height].every((n) => typeof n === 'number' && Number.isInteger(n));
  if (!whole || (width as number) <= 0 || (height as number) <= 0) {
    throw new Error('"region" is x, y, width and height in whole pixels');
  }
  return { x: x as number, y: y as number, width: width as number, height: height as number };
}

/** 16-bit little-endian PCM in base64 as samples. */
function samplesOf(pcm: string): Float32Array {
  const bytes = Buffer.from(pcm, 'base64');
  const samples = new Float32Array(bytes.length >> 1);
  for (let at = 0; at < samples.length; at += 1) samples[at] = bytes.readInt16LE(at * 2) / 32768;
  return samples;
}

/** The native id of a window by the id of its capture source,
 *  `window:<id>:0`; null for another source. */
function nativeWindow(source: string): number | null {
  const id = /^window:(\d+):/.exec(source)?.[1];
  return id === undefined ? null : Number(id);
}

/** What the window page tells of the sensors: whether the person stopped
 *  them all, and each app and what it uses now, in words. */
export interface SensorsShown {
  stopped: boolean;
  uses: string[];
}

/** What the window page captures next through the display media
 *  handler: a window's pictures, or the sound the computer plays. */
export type DisplayChoice = { window: string } | { sound: true };

export class ComputerSensors {
  private readonly desktop: Desktop;
  private readonly frames = new Map<string, { stop: boolean }>();
  /** The captures of a program's sound, each with the count of its
   *  parts. */
  private readonly programs = new Map<string, { seq: number }>();
  /** The typing and the keys that run, by the platform's request. */
  private readonly acting = new Map<string, AbortController>();
  private watching: ReturnType<typeof setInterval> | null = null;
  private systemWatching: ReturnType<typeof setInterval> | null = null;
  /** The controllers' changes on their way to the platform, in order, and
   *  whether the first of them is being sent. */
  private readonly controllerChanges: ControllerChange[] = [];
  private sendingChange = false;
  /** What the page's next display media request gets. */
  private display: Streams | null = null;

  constructor(
    private readonly platform: Platform,
    private readonly client: () => Client | null,
    private readonly overlays: Overlays,
    private readonly viewWindows: ViewWindows,
    private readonly helper: Helper,
    /** The shell's own page, which alone captures through the display
     *  media handler. */
    private readonly shell: WebContents,
  ) {
    this.desktop = platform.desktop(helper);
    helper.hearControllers((change) => this.controllerChanged(change));
    helper.hearMediaKeys((key) => {
      void this.client()
        ?.sensors.mediaKey({ key })
        .catch((e: unknown) => {
          if (e instanceof ClientError && e.status === 404) this.unwatchSystem();
        });
    });
    helper.hearSound({
      sound: (capture, pcm) => this.programSound(capture, pcm),
      ended: (capture, reason) => {
        if (!this.programs.delete(capture)) return;
        void this.client()
          ?.sensors.chunk(capture, { kind: 'ended', reason })
          .catch(() => {});
      },
    });
  }

  /** What this computer can serve; the window page tells the microphone,
   *  the camera and the sound the computer plays by the devices it finds,
   *  and adds the region it reads. */
  report(): Omit<ComputerReport, 'region'> {
    const reason = (sense: Sense) => this.platform.senseReason(sense);
    const desktop = this.desktop;
    const unread = [desktop.frontReason, desktop.selectionReason].filter((r) => r !== null);
    const untold = [
      this.platform.systemEventReason('lock'),
      this.platform.systemEventReason('power'),
      reason('media-keys'),
    ].filter((r) => r !== null);
    return {
      name: hostname(),
      abilities: [
        ability('capture.microphone', reason('microphone')),
        ability('capture.system-sound', reason('system-sound')),
        ability('capture.program-sound', reason('program-sound')),
        ability('capture.screen', reason('screen')),
        ability('capture.window', reason('window')),
        ability('capture.camera', reason('camera')),
        // The clipboard and the pointer are read everywhere; the reason
        // names what is not.
        {
          sensor: 'desktop.context',
          available: true,
          ...(unread.length > 0 && { reason: unread.join(' ') }),
        },
        // A view of the app that asks is read everywhere; the reason names
        // what is not.
        {
          sensor: 'desktop.around',
          available: true,
          ...(desktop.aroundReason !== null && { reason: desktop.aroundReason }),
        },
        ability('desktop.actions', desktop.typingReason),
        ability('desktop.overlay', reason('overlay')),
        ability('input.controller', reason('controller')),
        // The idle time, the network, the displays and the scheme are
        // read everywhere; the reason names what is not, the media keys
        // among it.
        {
          sensor: 'system.state',
          available: true,
          ...(untold.length > 0 && { reason: untold.join(' ') }),
        },
      ],
    };
  }

  /** One request of the platform, answered with its value. */
  async perform(request: SensorRequest): Promise<unknown> {
    const { args } = request;
    switch (request.op) {
      case 'capture.devices':
        return this.devices(sourceOf(args));
      case 'capture.start': {
        const capture = String(args.capture);
        if (sourceOf(args) === 'capture.program-sound') return this.startProgram(capture, args);
        return this.startFrames(capture, args);
      }
      case 'capture.stop': {
        const capture = String(args.capture);
        const run = this.frames.get(capture);
        if (run) run.stop = true;
        if (this.programs.delete(capture)) await this.helper.stopSound(capture);
        return null;
      }
      case 'context.read':
        return this.context();
      case 'controllers.list':
        return this.helper.controllers();
      case 'system.read':
        return this.systemState();
      case 'watch':
      case 'unwatch': {
        const on = request.op === 'watch';
        switch (args.sensor) {
          case 'desktop.context':
            if (on) this.watch();
            else this.unwatch();
            return null;
          case 'input.controller':
            await this.helper.watchControllers(on);
            return null;
          case 'system.state':
            if (on) this.watchSystem();
            else this.unwatchSystem();
            return null;
          default:
            throw new Error(`${String(args.sensor)} is not watched here.`);
        }
      }
      case 'rumble':
        await this.helper.rumble(
          String(args.controller),
          Number(args.strong),
          Number(args.weak),
          Number(args.ms),
        );
        return null;
      case 'type': {
        const text = textOf(args);
        const front = this.target(args);
        if (this.ownInFront()) {
          await this.insertInOwn(text, front);
          return null;
        }
        const typing = new AbortController();
        this.acting.set(request.id, typing);
        try {
          await this.desktop.type(text, front, typing.signal);
        } finally {
          this.acting.delete(request.id);
        }
        return null;
      }
      case 'paste': {
        const text = textOf(args);
        const front = this.target(args);
        if (this.ownInFront()) await this.insertInOwn(text, front);
        else await this.desktop.paste(text, front);
        return null;
      }
      case 'front': {
        const window = this.target(args);
        if (window !== null) return `${PROCESS}:${window}`;
        if (this.desktop.frontReason !== null) return null;
        throw new Error('No window is in front to type into.');
      }
      case 'around': {
        if (!this.ownInFront()) return this.desktop.around();
        const frame = webContents.getFocusedWebContents()?.focusedFrame;
        if (!frame || viewAppOf(frame.url) !== request.app) return null;
        return (await frame.executeJavaScript(FOCUS_AROUND)) ?? null;
      }
      case 'cancel':
        this.acting
          .get(String(args.request))
          ?.abort(new Error('The platform stopped waiting for the action.'));
        return null;
      case 'copy':
        clipboard.writeText(textOf(args));
        return null;
      case 'overlay.show':
        this.overlays.show(request.app, args);
        return null;
      case 'overlay.hide':
        this.overlays.hide(request.app);
        return null;
      case 'keys': {
        const combinations = (args.keys as string[]).map(combinationOf);
        if (this.ownInFront()) {
          throw new Error('A Hearthscale window is in front, and no app presses keys in it.');
        }
        const front = this.target(args);
        const pressing = new AbortController();
        this.acting.set(request.id, pressing);
        try {
          for (const combination of combinations) {
            pressing.signal.throwIfAborted();
            if (this.desktop.frontId() !== front || this.ownInFront()) {
              throw new Error('The window in front changed, so the keys stopped.');
            }
            await this.desktop.press(combination, front);
          }
        } finally {
          this.acting.delete(request.id);
        }
        return null;
      }
    }
  }

  /** Ends every capture, watch and typing this process runs, hides every
   *  note and closes every view over other programs. */
  stopAll(): void {
    for (const run of this.frames.values()) run.stop = true;
    for (const capture of this.programs.keys()) void this.helper.stopSound(capture);
    this.programs.clear();
    for (const running of this.acting.values()) {
      running.abort(new Error('The person stopped all sensors and actions.'));
    }
    this.unwatch();
    this.unwatchSystem();
    void this.helper.watchControllers(false).catch(() => {});
    void this.helper.stopRumbles().catch(() => {});
    this.controllerChanges.length = 0;
    this.overlays.hideAll();
    this.viewWindows.closeOverlays('the person stopped all sensors and actions');
  }

  /** Puts text in the focused field of a Hearthscale window with no key
   *  event, so it presses no button of a request and sends nothing: the
   *  client's own windows take it straight, and the Server app's through
   *  the paste keys, which act only on a field. */
  private async insertInOwn(text: string, front: string | null): Promise<void> {
    if (this.desktop.frontProcess()?.pid !== process.pid) {
      await this.desktop.paste(text, front);
      return;
    }
    const focused = webContents.getFocusedWebContents();
    const takes = await focused?.focusedFrame?.executeJavaScript(FOCUS_TAKES);
    if (!focused || !takes) {
      throw new Error('No text field has the focus in Hearthscale.');
    }
    focused.insertText(takes === 'line' ? oneLine(text) : text);
  }

  /** The window an action goes to: the window in front; an action held to
   *  the window in front at its start, `front`, is refused once another
   *  window is in front. */
  private target(args: Record<string, unknown>): string | null {
    const window = this.desktop.frontId();
    const named = args.front !== undefined && args.front !== null;
    if (named && (window === null || args.front !== `${PROCESS}:${window}`)) {
      throw new Error('The window in front changed, so nothing was typed.');
    }
    return window;
  }

  /** Whether the window in front is the client's own, as its windows and
   *  notes are, or the Server app's. */
  private ownInFront(): boolean {
    return this.isOwn(this.desktop.frontProcess());
  }

  /** Whether a process is the client's own, which shows its windows and
   *  notes, or the Server app's. */
  private isOwn(shown: { pid: number; path: string | null } | null): boolean {
    if (shown === null) return false;
    if (shown.pid === process.pid) return true;
    return shown.path !== null && basename(shown.path) === basename(this.platform.serverProgram);
  }

  /** The process of a window by its capture source, where the system
   *  names it and it is not Hearthscale's own; null for every other
   *  window, which is neither listed nor captured. */
  private otherWindow(source: string): { pid: number; path: string | null } | null {
    const native = nativeWindow(source);
    const shown = native === null ? null : this.desktop.windowProcess(native);
    return shown === null || this.isOwn(shown) ? null : shown;
  }

  /** The window page's next display media request gets the choice: a
   *  window of another program, or the sound the computer plays with the
   *  pictures of a screen, which the page lets go. A Linux desktop may give no
   *  screen without a picker, so there the pictures are the page's own. */
  async expectDisplay(choice: DisplayChoice): Promise<void> {
    if ('sound' in choice) {
      this.display = {
        video:
          this.platform.os === 'linux' ? this.shell.mainFrame : await this.screenSource(undefined),
        audio: 'loopback',
      };
      return;
    }
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 0, height: 0 },
    });
    const source = sources.find((s) => s.id === choice.window);
    if (!source) throw new Error('No window has this id now; devices lists the windows.');
    if (this.otherWindow(source.id) === null) {
      throw new Error(
        'This window belongs to Hearthscale, or the program that owns it cannot be identified, so it is not captured.',
      );
    }
    this.display = { video: source };
  }

  /** What the session's display media handler gives a request: the
   *  choice the shell's own page named last, once; null, a refusal, for
   *  every other request. */
  displayFor(request: DisplayMediaRequestHandlerHandlerRequest): Streams | null {
    const display = this.display;
    this.display = null;
    const frame = request.frame;
    const shell =
      frame !== null && frame.parent === null && webContents.fromFrame(frame) === this.shell;
    return shell ? display : null;
  }

  /** The devices of a source the main process serves. */
  private async devices(source: Sensor): Promise<CaptureDevice[]> {
    switch (source) {
      case 'capture.screen': {
        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: 0, height: 0 },
        });
        return screen.getAllDisplays().flatMap((display) => {
          const shown = sources.find((s) => s.display_id === String(display.id));
          return shown ? [{ id: String(display.id), name: display.label || shown.name }] : [];
        });
      }
      case 'capture.window': {
        const sources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: 0, height: 0 },
        });
        return sources.flatMap((source) => {
          const shown = this.otherWindow(source.id);
          if (shown === null) return [];
          const program = shown.path ? basename(shown.path) : null;
          return [{ id: source.id, name: source.name, ...(program && { program }) }];
        });
      }
      case 'capture.program-sound':
        return (await this.helper.programs()).map((p) => ({
          id: String(p.process),
          name: p.program,
        }));
      default:
        throw new Error(`The window page lists the devices of ${source}.`);
    }
  }

  /** The capture source of a screen by its display's id, or of the
   *  primary screen. */
  private async screenSource(device: string | undefined): Promise<DesktopCapturerSource> {
    const display =
      device === undefined
        ? screen.getPrimaryDisplay()
        : screen.getAllDisplays().find((d) => String(d.id) === device);
    if (!display) throw new Error('No screen has this id; devices lists the screens.');
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 0, height: 0 },
    });
    const source = sources.find((s) => s.display_id === String(display.id));
    if (!source) throw new Error('The screen could not be captured.');
    return source;
  }

  /** A picture of a screen, the primary one unless `device` names its
   *  display, cut to a region when one is named. */
  private async frame(device: string | undefined, region: Region | null) {
    const display =
      device === undefined
        ? screen.getPrimaryDisplay()
        : screen.getAllDisplays().find((d) => String(d.id) === device);
    if (!display) throw new Error('No screen has this id; devices lists the screens.');
    const size = {
      width: Math.round(display.size.width * display.scaleFactor),
      height: Math.round(display.size.height * display.scaleFactor),
    };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const source =
      sources.find((s) => s.display_id === String(display.id)) ??
      (device === undefined ? sources[0] : undefined);
    if (!source || source.thumbnail.isEmpty()) throw new Error('the screen could not be captured');
    const image = region ? source.thumbnail.crop(region) : source.thumbnail;
    const { width, height } = image.getSize();
    return { image: image.toJPEG(JPEG_QUALITY).toString('base64'), width, height };
  }

  /** Starts capturing the sound of the program `device` names by its
   *  process; answers once the helper captures it, with when its first
   *  sample was taken. */
  private async startProgram(
    capture: string,
    args: Record<string, unknown>,
  ): Promise<CaptureStarted> {
    const device = deviceOf(args);
    if (device === undefined || !/^\d+$/.test(device)) {
      throw new Error('"device" names a program by its process, as devices lists it.');
    }
    this.programs.set(capture, { seq: 0 });
    try {
      return { startedAt: await this.helper.startSound(capture, Number(device)) };
    } catch (e) {
      this.programs.delete(capture);
      throw e;
    }
  }

  /** Sends a part of a program's sound, with its loudness and its time,
   *  which the samples before it on the helper's timeline give; a capture
   *  the platform no longer takes stops. */
  private programSound(capture: string, pcm: string): void {
    const run = this.programs.get(capture);
    const client = this.client();
    if (!run || !client) return;
    const samples = samplesOf(pcm);
    const seq = run.seq;
    run.seq += 1;
    void client.sensors
      .chunk(capture, {
        kind: 'audio',
        seq,
        at: (seq * PART * 1000) / RATE,
        pcm,
        level: loudness(samples),
        voice: voiced(samples),
      })
      .catch((e: unknown) => {
        if (e instanceof ClientError && e.status === 404 && this.programs.delete(capture)) {
          void this.helper.stopSound(capture);
        }
      });
  }

  /** Takes the first picture before it answers, so a capture that cannot
   *  run fails its start, then sends one each interval until it stops;
   *  answers when the first was taken, and each states its time from
   *  then. */
  private async startFrames(
    capture: string,
    args: Record<string, unknown>,
  ): Promise<CaptureStarted> {
    const interval = intervalOf(args.interval);
    const region = regionOf(args.region);
    const device = deviceOf(args);
    const startedAt = Date.now();
    let taken = startedAt;
    let next = await this.frame(device, region);
    const run = { stop: false };
    this.frames.set(capture, run);
    void (async () => {
      let seq = 0;
      while (!run.stop) {
        const started = Date.now();
        try {
          const client = this.client();
          if (!client) break;
          await client.sensors.chunk(capture, {
            kind: 'frame',
            seq,
            at: taken - startedAt,
            mediaType: 'image/jpeg',
            ...next,
          });
          seq += 1;
          await sleep(Math.max(0, interval - (Date.now() - started)));
          if (!run.stop) {
            taken = Date.now();
            next = await this.frame(device, region);
          }
        } catch (e) {
          if (!(e instanceof ClientError && e.status === 404)) {
            const reason = e instanceof Error ? e.message : String(e);
            await this.client()
              ?.sensors.chunk(capture, { kind: 'ended', reason })
              .catch(() => {});
          }
          break;
        }
      }
      this.frames.delete(capture);
    })();
    return { startedAt };
  }

  private async context(): Promise<DesktopContext> {
    const desktop = this.desktop;
    const front = desktop.frontReason === null ? desktop.front() : {};
    const texts = await desktop.texts();
    const selection = clip(texts.selection);
    const text = clip(texts.clipboard);
    const pointer = screen.getCursorScreenPoint();
    return {
      ...front,
      ...(selection && { selection }),
      ...(text && { clipboard: text }),
      pointer: { x: pointer.x, y: pointer.y },
    };
  }

  /** Sends each change of the desktop until no app watches it. */
  private watch() {
    if (this.watching) return;
    let last = '';
    let reading = false;
    this.watching = setInterval(() => {
      if (reading) return;
      reading = true;
      this.context()
        .then(
          (now) => {
            const json = JSON.stringify(now);
            if (json === last) return;
            last = json;
            void this.client()
              ?.sensors.context(now)
              .catch((e: unknown) => {
                if (e instanceof ClientError && e.status === 404) this.unwatch();
              });
          },
          (e: unknown) => console.error('sensors: the desktop could not be read', e),
        )
        .finally(() => {
          reading = false;
        });
    }, WATCH_MS);
  }

  private unwatch() {
    if (this.watching) clearInterval(this.watching);
    this.watching = null;
  }

  /** The state of the computer: the lock and the power source where the
   *  system tells them, and the battery where it has one. */
  private async systemState(): Promise<SystemState> {
    const told = (event: 'lock' | 'power') => this.platform.systemEventReason(event) === null;
    const battery = await this.platform.battery();
    return {
      idleSeconds: powerMonitor.getSystemIdleTime(),
      ...(told('lock') && { locked: powerMonitor.getSystemIdleState(1) === 'locked' }),
      ...(told('power') && { power: powerMonitor.isOnBatteryPower() ? 'battery' : 'ac' }),
      ...(battery !== null && { battery }),
      online: net.isOnline(),
      displays: screen.getAllDisplays().map((display) => ({
        width: display.size.width,
        height: display.size.height,
        scale: display.scaleFactor,
      })),
      theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
    };
  }

  /** Sends each change of the state of the computer until no app watches
   *  it, and each media key that goes down where the helper hears them;
   *  the idle time alone, which grows each second, is no change. */
  private watchSystem() {
    if (this.systemWatching) return;
    if (this.platform.senseReason('media-keys') === null) {
      void this.helper
        .watchMediaKeys(true)
        .catch((e: unknown) => console.error('sensors: the media keys are not heard', e));
    }
    let last = '';
    this.systemWatching = setInterval(() => {
      void this.systemState().then((now) => {
        const { idleSeconds: _idle, ...changing } = now;
        const json = JSON.stringify(changing);
        if (json === last || !this.systemWatching) return;
        last = json;
        void this.client()
          ?.sensors.system(now)
          .catch((e: unknown) => {
            if (e instanceof ClientError && e.status === 404) this.unwatchSystem();
          });
      });
    }, SYSTEM_WATCH_MS);
  }

  private unwatchSystem() {
    if (this.systemWatching) {
      clearInterval(this.systemWatching);
      if (this.platform.senseReason('media-keys') === null) {
        void this.helper.watchMediaKeys(false).catch(() => {});
      }
    }
    this.systemWatching = null;
  }

  /** Sends a controller's change after the ones before it; a movement
   *  that waits takes the place of the one of that controller waiting
   *  before it. */
  private controllerChanged(change: ControllerChange): void {
    const waiting = this.controllerChanges.at(-1);
    const unsent = this.controllerChanges.length > (this.sendingChange ? 1 : 0);
    if (
      unsent &&
      waiting?.event === 'input' &&
      change.event === 'input' &&
      waiting.controller.id === change.controller.id
    ) {
      this.controllerChanges[this.controllerChanges.length - 1] = change;
    } else {
      this.controllerChanges.push(change);
    }
    void this.sendChanges();
  }

  private async sendChanges(): Promise<void> {
    if (this.sendingChange) return;
    this.sendingChange = true;
    try {
      for (let next = this.controllerChanges[0]; next; next = this.controllerChanges[0]) {
        const client = this.client();
        if (!client) break;
        try {
          await client.sensors.controllers(next);
        } catch (e) {
          if (e instanceof ClientError && e.status === 404) {
            this.controllerChanges.length = 0;
            void this.helper.watchControllers(false).catch(() => {});
            break;
          }
        }
        // The stop of all sensors may have emptied the list meanwhile.
        if (this.controllerChanges[0] === next) this.controllerChanges.shift();
      }
    } finally {
      this.sendingChange = false;
    }
  }
}
