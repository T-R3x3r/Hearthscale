/**
 * This computer's sensors and actions as the main process serves them for
 * the platform: the computer's report, the pictures of the screen, what
 * other programs show, typing into them, and the apps' notes over them.
 * The microphone and the sound the computer plays are the window page's,
 * which can open them. A picture or a change the platform no longer takes
 * ends what sent it, and typing stops at the stop of all sensors, at the
 * platform's cancel of its request and once another window is in front.
 * No action reaches a window of Hearthscale's own, where the person
 * answers the apps' requests.
 */
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { basename } from 'node:path';
import { clipboard, desktopCapturer, screen } from 'electron';
import { ClientError, type Client } from '@hearthscale/client';
import type {
  Ability,
  ComputerReport,
  DesktopContext,
  Sensor,
  SensorRequest,
} from '@hearthscale/contract';
import { TIMER_MOST_MS, type Overlays } from './overlays.ts';
import {
  KEY_NAMES,
  MODIFIER_NAMES,
  type Combination,
  type Platform,
  type Sense,
} from './platform/platform.ts';

/** How often a watch reads the desktop again. */
const WATCH_MS = 500;
/** The pause between two pictures of the screen unless the app names
 *  one, and the shortest it may name. */
const FRAME_MS = 1000;
const FRAME_LEAST_MS = 250;
const JPEG_QUALITY = 80;
/** The most characters of a selection or the clipboard a reading carries. */
const TEXT_MOST = 32_768;
/** How long a paste leaves the text on the clipboard before it puts back
 *  what the clipboard held. */
const PASTE_SETTLE_MS = 250;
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

/** The pause between two pictures an app names, no shorter than the
 *  shortest it may name. */
function intervalOf(value: unknown): number {
  if (value === undefined) return FRAME_MS;
  if (typeof value !== 'number' || !(value <= TIMER_MOST_MS)) {
    throw new Error(`"interval" is a number of milliseconds, at most ${TIMER_MOST_MS}`);
  }
  return Math.max(FRAME_LEAST_MS, value);
}

/** What the window page tells of the sensors: whether the person stopped
 *  them all, and each app and what it uses now, in words. */
export interface SensorsShown {
  stopped: boolean;
  uses: string[];
}

export class ComputerSensors {
  private readonly frames = new Map<string, { stop: boolean }>();
  /** The typing that runs, by the platform's request. */
  private readonly typing = new Map<string, AbortController>();
  private watching: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly platform: Platform,
    private readonly client: () => Client | null,
    private readonly overlays: Overlays,
  ) {}

  /** What this computer can serve; the window page tells the microphone
   *  and the sound the computer plays by the devices it finds, and adds
   *  the region it reads. */
  report(): Omit<ComputerReport, 'region'> {
    const reason = (sense: Sense) => this.platform.senseReason(sense);
    const desktop = this.platform.desktop();
    const unread = [desktop.frontReason, desktop.selectionReason].filter((r) => r !== null);
    return {
      name: hostname(),
      abilities: [
        ability('capture.microphone', reason('microphone')),
        ability('capture.system-sound', reason('system-sound')),
        ability('capture.screen', reason('screen')),
        // The clipboard and the pointer are read everywhere; the reason
        // names what is not.
        {
          sensor: 'desktop.context',
          available: true,
          ...(unread.length > 0 && { reason: unread.join(' ') }),
        },
        ability('desktop.actions', desktop.typingReason),
        ability('desktop.overlay', reason('overlay')),
      ],
    };
  }

  /** One request of the platform, answered with its value. */
  async perform(request: SensorRequest): Promise<unknown> {
    const { args } = request;
    switch (request.op) {
      case 'capture.start':
        return this.startFrames(String(args.capture), args);
      case 'capture.stop': {
        const run = this.frames.get(String(args.capture));
        if (run) run.stop = true;
        return null;
      }
      case 'context.read':
        return this.context();
      case 'context.watch':
        this.watch();
        return null;
      case 'context.unwatch':
        this.unwatch();
        return null;
      case 'type': {
        const text = textOf(args);
        const front = this.target(args);
        const typing = new AbortController();
        this.typing.set(request.id, typing);
        try {
          await this.platform.desktop().type(text, front, typing.signal);
        } finally {
          this.typing.delete(request.id);
        }
        return null;
      }
      case 'paste': {
        const text = textOf(args);
        this.target(args);
        await this.paste(text);
        return null;
      }
      case 'front': {
        const window = this.target(args);
        if (window === null) throw new Error('No window is in front to type into.');
        return `${PROCESS}:${window}`;
      }
      case 'cancel':
        this.typing
          .get(String(args.request))
          ?.abort(new Error('The platform stopped waiting for the typing.'));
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
        const front = this.target(args);
        for (const combination of combinations) {
          if (this.platform.desktop().frontId() !== front) {
            throw new Error('The window in front changed, so the keys stopped.');
          }
          await this.platform.desktop().press(combination);
        }
        return null;
      }
    }
  }

  /** Ends every capture, watch and typing this process runs, and hides
   *  every note. */
  stopAll(): void {
    for (const run of this.frames.values()) run.stop = true;
    for (const typing of this.typing.values()) {
      typing.abort(new Error('The person stopped all sensors and actions.'));
    }
    this.unwatch();
    this.overlays.hideAll();
  }

  /** The window an action goes to: the window in front, refused when it
   *  is one of Hearthscale's own; an action held to the window in front at
   *  its start, `front`, is refused once another window is in front. */
  private target(args: Record<string, unknown>): string | null {
    if (this.ownInFront()) {
      throw new Error('A Hearthscale window is in front, and no app acts on it.');
    }
    const window = this.platform.desktop().frontId();
    if (args.front !== undefined && (window === null || args.front !== `${PROCESS}:${window}`)) {
      throw new Error('The window in front changed after the handoff started.');
    }
    return window;
  }

  /** Whether the window in front is the client's own, as its windows and
   *  notes are, or the Server app's. */
  private ownInFront(): boolean {
    const front = this.platform.desktop().frontProcess();
    if (front === null) return false;
    if (front.pid === process.pid) return true;
    return front.path !== null && basename(front.path) === basename(this.platform.serverProgram);
  }

  /** A picture of the primary screen, cut to a region when one is named. */
  private async frame(region: Region | null) {
    const display = screen.getPrimaryDisplay();
    const size = {
      width: Math.round(display.size.width * display.scaleFactor),
      height: Math.round(display.size.height * display.scaleFactor),
    };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) throw new Error('the screen could not be captured');
    const image = region ? source.thumbnail.crop(region) : source.thumbnail;
    const { width, height } = image.getSize();
    return { image: image.toJPEG(JPEG_QUALITY).toString('base64'), width, height };
  }

  /** Takes the first picture before it answers, so a capture that cannot
   *  run fails its start, then sends one each interval until it stops. */
  private async startFrames(capture: string, args: Record<string, unknown>): Promise<null> {
    const interval = intervalOf(args.interval);
    const region = regionOf(args.region);
    let next = await this.frame(region);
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
            mediaType: 'image/jpeg',
            ...next,
          });
          seq += 1;
          await sleep(Math.max(0, interval - (Date.now() - started)));
          if (!run.stop) next = await this.frame(region);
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
    return null;
  }

  private context(): DesktopContext {
    const desktop = this.platform.desktop();
    const front = desktop.frontReason === null ? desktop.front() : {};
    const selection = clip(this.platform.selection());
    const text = clip(clipboard.readText());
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
    this.watching = setInterval(() => {
      let now: DesktopContext;
      try {
        now = this.context();
      } catch (e) {
        console.error('sensors: the desktop could not be read', e);
        return;
      }
      const json = JSON.stringify(now);
      if (json === last) return;
      last = json;
      void this.client()
        ?.sensors.context(now)
        .catch((e: unknown) => {
          if (e instanceof ClientError && e.status === 404) this.unwatch();
        });
    }, WATCH_MS);
  }

  private unwatch() {
    if (this.watching) clearInterval(this.watching);
    this.watching = null;
  }

  /** Pastes through the clipboard, and puts back the text, HTML, rich text
   *  and picture it held. */
  private async paste(text: string) {
    const desktop = this.platform.desktop();
    if (desktop.typingReason) throw new Error(desktop.typingReason);
    const held = {
      text: clipboard.readText(),
      html: clipboard.readHTML(),
      rtf: clipboard.readRTF(),
      image: clipboard.readImage(),
    };
    clipboard.writeText(text);
    try {
      await desktop.press({
        modifiers: [this.platform.commandKey],
        key: 'v',
      });
      await sleep(PASTE_SETTLE_MS);
    } finally {
      clipboard.clear();
      clipboard.write({
        ...(held.text && { text: held.text }),
        ...(held.html && { html: held.html }),
        ...(held.rtf && { rtf: held.rtf }),
        ...(!held.image.isEmpty() && { image: held.image }),
      });
    }
  }
}
