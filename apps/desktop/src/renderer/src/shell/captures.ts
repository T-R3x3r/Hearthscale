/**
 * The captures the window page runs for the platform: the microphone, the
 * sound the computer plays, the camera and the pictures of a window, and
 * the lists of their devices. A capture states when its first sample or
 * picture was taken, on the computer's clock, and each part its time from
 * then: a sound part by the samples before it, which the audio graph
 * delivers without a gap, silence included, and a picture by when it was
 * taken. The sound the computer plays is the monitor
 * device of PulseAudio or PipeWire on Linux, and on Windows the system's
 * loopback, which the page opens through `getDisplayMedia` once the main
 * process holds its choice, as it holds a window's; the page lets go of
 * the screen's pictures that come with the loopback. A capture's parts go
 * to the platform; one the platform no longer takes ends.
 */
import { ClientError } from '@hearthscale/client';
import type { Ability, CaptureDevice, SensorRequest } from '@hearthscale/contract';
import {
  deviceOf,
  intervalOf,
  JPEG_QUALITY,
  partOf,
  sourceOf,
  type CaptureSource,
} from '../../../shared/capture.ts';
import { loudness, RATE, voiced } from '../../../shared/sound.ts';
import { client } from '../platform.ts';
import { capture, openInput, pcm16, readyCapture, release } from './sound.ts';

/** How PulseAudio and PipeWire name the device that carries the sound the
 *  computer plays. */
const MONITOR = /^Monitor of /;

/** The ids Chromium gives the system's default input and its input for calls
 *  beside the devices themselves, which the list names once. */
const INPUT_ALIASES = ['default', 'communications'];

/** The id of the output device Windows plays to by default, whose sound
 *  its loopback carries. */
const DEFAULT_OUTPUT = 'default';

const LINUX = window.hearthscale.platformName === 'linux';

/** The echo cancellation that takes out all sound the system plays, not
 *  only the page's own, as Chromium offers it; TypeScript's DOM types
 *  name only `true` and `false` for it. */
const ECHO_ALL = { echoCancellation: 'all' } as unknown as MediaTrackConstraints;

/** The sources the page captures; the main process captures the rest. */
const PAGE_SOURCES: readonly CaptureSource[] = [
  'capture.microphone',
  'capture.system-sound',
  'capture.camera',
  'capture.window',
];

/** The sources whose devices the page lists; the main process lists the
 *  screens, the windows and the programs. */
const PAGE_DEVICES: readonly CaptureSource[] = [
  'capture.microphone',
  'capture.system-sound',
  'capture.camera',
];

readyCapture();

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Whether the page runs a source's captures. */
export function capturesInPage(source: unknown): boolean {
  return PAGE_SOURCES.includes(source as CaptureSource);
}

/** Whether the page lists a source's devices. */
export function listsInPage(source: unknown): boolean {
  return PAGE_DEVICES.includes(source as CaptureSource);
}

/** Bytes in base64. */
function base64Of(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

/** One display media request at a time: the main process holds one
 *  choice for the next. */
let displaying: Promise<unknown> = Promise.resolve();

/** A stream of what `getDisplayMedia` gives for a choice the main
 *  process holds. */
function openDisplay(
  choice: { window: string } | { sound: true },
  constraints: DisplayMediaStreamOptions,
): Promise<MediaStream> {
  const opened = displaying.then(async () => {
    await window.hearthscale.sensors.expectDisplay(choice);
    return navigator.mediaDevices.getDisplayMedia(constraints);
  });
  displaying = opened.catch(() => {});
  return opened;
}

/** The device of the sound the computer plays, on Linux. */
async function monitorOf(device: string | undefined): Promise<string> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const monitors = devices.filter((d) => d.kind === 'audioinput' && MONITOR.test(d.label));
  const monitor = device === undefined ? monitors[0] : monitors.find((d) => d.deviceId === device);
  if (!monitor) {
    throw new Error(
      device === undefined
        ? 'No device carries the sound this computer plays.'
        : 'No device of the sound this computer plays has this id; devices lists them.',
    );
  }
  return monitor.deviceId;
}

/** A device id an app names, refused unless the source's own list holds
 *  it, so that no source opens another source's device. */
async function listedDevice(
  source: CaptureSource,
  device: string | undefined,
  words: string,
): Promise<string | undefined> {
  if (device === undefined) return undefined;
  if (!(await devicesOf(source)).some((d) => d.id === device)) throw new Error(words);
  return device;
}

/** The stream of a sound source. */
async function soundStream(source: CaptureSource, args: Record<string, unknown>) {
  const device = deviceOf(args);
  const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  if (source === 'capture.microphone') {
    if (args.echo !== undefined && typeof args.echo !== 'boolean') {
      throw new Error('"echo" is true or false');
    }
    const microphone = await listedDevice(
      source,
      device,
      'No microphone has this id; devices lists the microphones.',
    );
    return openInput({
      ...raw,
      ...(microphone !== undefined && { deviceId: { exact: microphone } }),
      ...(args.echo === true && ECHO_ALL),
    });
  }
  if (LINUX) return openInput({ ...raw, deviceId: { exact: await monitorOf(device) } });
  if (device !== undefined && device !== DEFAULT_OUTPUT) {
    throw new Error(`The sound this computer plays has one device, "${DEFAULT_OUTPUT}".`);
  }
  const stream = await openDisplay({ sound: true }, { video: true, audio: raw });
  for (const track of stream.getVideoTracks()) {
    track.stop();
    stream.removeTrack(track);
  }
  if (stream.getAudioTracks().length === 0) {
    throw new Error('The system gave no sound of this computer.');
  }
  return stream;
}

/** A capture the page runs: how to stop it, and when its first sample or
 *  picture was taken, in milliseconds since the Unix epoch. */
export interface OpenedCapture {
  stop: () => void | Promise<void>;
  startedAt: number;
}

/** Opens a sound source, sends its parts, and answers how to stop it: the
 *  stop answers once the last part has reached the platform. */
async function openSound(request: SensorRequest, source: CaptureSource): Promise<OpenedCapture> {
  const id = String(request.args.capture);
  const size = partOf(request.args.part);
  const stream = await soundStream(source, request.args);
  let seq = 0;
  let ended = false;
  let stopCapture: () => Promise<void> = () => Promise.resolve();
  let sending: Promise<unknown> = Promise.resolve();
  const end = async (reason?: string) => {
    if (ended) return;
    ended = true;
    await stopCapture();
    await sending;
    if (reason) void client.sensors.chunk(id, { kind: 'ended', reason }).catch(() => {});
  };
  const send = (part: Float32Array) => {
    const sent = client.sensors
      .chunk(id, {
        kind: 'audio',
        seq,
        at: (seq * size * 1000) / RATE,
        pcm: base64Of(new Uint8Array(pcm16(part).buffer)),
        level: loudness(part),
        voice: voiced(part),
      })
      .catch((e: unknown) => {
        if (e instanceof ClientError && e.status === 404) void end();
      });
    sending = Promise.all([sending, sent]);
    seq += 1;
  };
  stopCapture = await capture(stream, size, send);
  const startedAt = Date.now();
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => void end('The device stopped.'));
  }
  return { stop: () => end(), startedAt };
}

/** The captures of pictures that run in the page. */
let picturing = 0;

/** The stream of a picture source at its own full size. */
async function pictureStream(source: CaptureSource, device: string | undefined) {
  if (source === 'capture.window') {
    if (device === undefined) throw new Error('"device" names the window, as devices lists it.');
    return openDisplay({ window: device }, { video: true, audio: false });
  }
  const camera = await listedDevice(
    source,
    device,
    'No camera has this id; devices lists the cameras.',
  );
  const stream = await navigator.mediaDevices.getUserMedia({
    video: camera === undefined ? true : { deviceId: { exact: camera } },
  });
  const [track] = stream.getVideoTracks();
  const { width, height } = track?.getCapabilities() ?? {};
  if (track && width?.max && height?.max) {
    await track.applyConstraints({ width: width.max, height: height.max });
  }
  return stream;
}

/** The picture a playing video shows now, as JPEG in base64. */
async function pictureOf(video: HTMLVideoElement) {
  const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
  canvas.getContext('2d')!.drawImage(video, 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY / 100 });
  return {
    image: base64Of(new Uint8Array(await blob.arrayBuffer())),
    width: canvas.width,
    height: canvas.height,
  };
}

/** Opens a window or the camera, takes the first picture before it
 *  answers, so a capture that cannot run fails its start, then sends one
 *  each interval until it stops; answers how to stop it. */
async function openPictures(request: SensorRequest, source: CaptureSource): Promise<OpenedCapture> {
  const id = String(request.args.capture);
  const interval = intervalOf(request.args.interval);
  const stream = await pictureStream(source, deviceOf(request.args));
  const [track] = stream.getVideoTracks();
  if (!track) {
    release(stream);
    throw new Error('The system gave no pictures.');
  }
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  let next: Awaited<ReturnType<typeof pictureOf>>;
  let taken: number;
  try {
    await video.play();
    taken = Date.now();
    next = await pictureOf(video);
  } catch (e) {
    release(stream);
    throw e;
  }
  picturing += 1;
  if (picturing === 1) window.hearthscale.sensors.pictures(true);
  let stopped = false;
  let reason: string | null = null;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    video.srcObject = null;
    release(stream);
    picturing -= 1;
    if (picturing === 0) window.hearthscale.sensors.pictures(false);
  };
  track.addEventListener('ended', () => {
    reason ??= source === 'capture.window' ? 'The window closed.' : 'The device stopped.';
    stop();
  });
  const startedAt = taken;
  void (async () => {
    let seq = 0;
    while (!stopped) {
      const started = Date.now();
      try {
        await client.sensors.chunk(id, {
          kind: 'frame',
          seq,
          at: taken - startedAt,
          mediaType: 'image/jpeg',
          ...next,
        });
        seq += 1;
        await sleep(Math.max(0, interval - (Date.now() - started)));
        if (!stopped) {
          taken = Date.now();
          next = await pictureOf(video);
        }
      } catch (e) {
        if (!(e instanceof ClientError && e.status === 404)) {
          reason ??= e instanceof Error ? e.message : String(e);
        }
        break;
      }
    }
    stop();
    if (reason) void client.sensors.chunk(id, { kind: 'ended', reason }).catch(() => {});
  })();
  return { stop, startedAt };
}

/** Opens a capture of a source the page runs; answers how to stop it and
 *  when it began. */
export function openCapture(request: SensorRequest): Promise<OpenedCapture> {
  const source = sourceOf(request.args);
  return source === 'capture.camera' || source === 'capture.window'
    ? openPictures(request, source)
    : openSound(request, source);
}

/** The devices of a source the page runs. */
export async function devicesOf(source: unknown): Promise<CaptureDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const listed = (kind: MediaDeviceKind, pick: (d: MediaDeviceInfo) => boolean) =>
    devices
      .filter((d) => d.kind === kind && pick(d))
      .map((d) => ({ id: d.deviceId, name: d.label }));
  switch (source) {
    case 'capture.microphone':
      return listed(
        'audioinput',
        (d) => !MONITOR.test(d.label) && !INPUT_ALIASES.includes(d.deviceId),
      );
    case 'capture.camera':
      return listed('videoinput', () => true);
    case 'capture.system-sound':
      return LINUX
        ? listed('audioinput', (d) => MONITOR.test(d.label))
        : listed('audiooutput', (d) => d.deviceId === DEFAULT_OUTPUT);
    default:
      throw new Error(`The main process lists the devices of ${String(source)}.`);
  }
}

/** What the page finds of the sound devices and the cameras, over the
 *  main process's report. */
export async function refined(abilities: Ability[]): Promise<Ability[]> {
  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  const inputs = devices.filter((d) => d.kind === 'audioinput');
  const absent = (sensor: Ability['sensor'], reason: string): Ability => ({
    sensor,
    available: false,
    reason,
  });
  return abilities.map((one) => {
    if (!one.available) return one;
    if (one.sensor === 'capture.microphone' && !inputs.some((d) => !MONITOR.test(d.label))) {
      return absent(one.sensor, 'This computer has no microphone.');
    }
    if (
      one.sensor === 'capture.system-sound' &&
      LINUX &&
      !inputs.some((d) => MONITOR.test(d.label))
    ) {
      return absent(one.sensor, 'No device carries the sound this computer plays.');
    }
    if (one.sensor === 'capture.camera' && !devices.some((d) => d.kind === 'videoinput')) {
      return absent(one.sensor, 'This computer has no camera.');
    }
    return one;
  });
}
