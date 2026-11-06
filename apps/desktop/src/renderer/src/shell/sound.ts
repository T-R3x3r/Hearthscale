/**
 * Sound inputs of the window page, captured at `RATE` in parts.
 */
import { RATE } from '../../../shared/sound.ts';

/** Opens a sound input in mono: the microphone, or the device the
 *  constraints name. */
export function openInput(constraints: MediaTrackConstraints = {}): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ audio: { ...constraints, channelCount: 1 } });
}

/** Lets a sound input go. */
export function release(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

/** Samples as 16-bit PCM. */
export function pcm16(samples: Float32Array): Int16Array<ArrayBuffer> {
  const pcm = new Int16Array(samples.length);
  for (const [i, s] of samples.entries()) pcm[i] = Math.round(Math.max(-1, Math.min(1, s)) * 32767);
  return pcm;
}

/** How long a stop waits for the worklet's unfinished part. */
const LAST_PART_MS = 200;

/** The capture worklet: it hands the sound on in parts of the length its
 *  options name, as it comes, and a message asks it for the unfinished
 *  part, which comes as `last`. */
const WORKLET = URL.createObjectURL(
  new Blob(
    [
      `class Capture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.size = options.processorOptions.size;
    this.part = new Float32Array(this.size);
    this.at = 0;
    this.port.onmessage = () => {
      this.port.postMessage({ last: this.part.slice(0, this.at) });
      this.at = 0;
    };
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    let from = 0;
    while (channel && from < channel.length) {
      const taken = Math.min(this.size - this.at, channel.length - from);
      this.part.set(channel.subarray(from, from + taken), this.at);
      this.at += taken;
      from += taken;
      if (this.at === this.size) {
        this.port.postMessage(this.part, [this.part.buffer]);
        this.part = new Float32Array(this.size);
        this.at = 0;
      }
    }
    return true;
  }
}
registerProcessor('hs-capture', Capture);
`,
    ],
    { type: 'text/javascript' },
  ),
);

/** The audio engine of every capture. It is ready before the first one, for
 *  sound that comes while it starts is lost, plays nothing, so no output device
 *  has to wake, and runs only while a capture does. */
let engine: Promise<AudioContext> | null = null;
let capturing = 0;

function audioEngine(): Promise<AudioContext> {
  engine ??= (async () => {
    const silent: AudioContextOptions & { sinkId: { type: 'none' } } = {
      sampleRate: RATE,
      sinkId: { type: 'none' },
    };
    const context = new AudioContext(silent);
    await context.audioWorklet.addModule(WORKLET);
    await context.suspend();
    return context;
  })().catch((e: unknown) => {
    engine = null;
    throw e;
  });
  return engine;
}

/** Readies the audio engine ahead of the first capture. */
export function readyCapture(): void {
  void audioEngine().catch(() => {});
}

/** Captures a stream's sound at `RATE` and hands each part of `size`
 *  samples to `part`; answers how to stop, which hands on the unfinished
 *  part first. Stopping, or a capture that does not start, lets the
 *  stream's input go. */
export async function capture(
  stream: MediaStream,
  size: number,
  part: (samples: Float32Array) => void,
): Promise<() => Promise<void>> {
  capturing += 1;
  let context: AudioContext;
  try {
    context = await audioEngine();
    await context.resume();
  } catch (e) {
    capturing -= 1;
    release(stream);
    throw e;
  }
  const input = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'hs-capture', { processorOptions: { size } });
  let lastPart = () => {};
  node.port.onmessage = (event: MessageEvent<Float32Array | { last: Float32Array }>) => {
    if (event.data instanceof Float32Array) {
      part(event.data);
      return;
    }
    if (event.data.last.length > 0) part(event.data.last);
    lastPart();
  };
  input.connect(node);
  node.connect(context.destination);
  return async () => {
    await new Promise<void>((done) => {
      lastPart = done;
      node.port.postMessage('stop');
      setTimeout(done, LAST_PART_MS);
    });
    node.port.onmessage = null;
    input.disconnect();
    node.disconnect();
    capturing -= 1;
    if (capturing === 0) void context.suspend();
    release(stream);
  };
}
