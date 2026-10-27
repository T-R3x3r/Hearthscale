/**
 * Sound as the platform takes it: 16 kHz mono 16-bit PCM, captured from a
 * sound device in parts, with each part's loudness.
 */

/** The rate sound is recorded and sent at. */
export const RATE = 16_000;

/** Sound louder than this, in dBFS, holds a voice. */
export const VOICE_DBFS = -45;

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

/** The loudness of samples, in dBFS. */
export function loudness(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}

/** The capture worklet: it hands the sound on in parts of the length its
 *  options name, as it comes. */
const WORKLET = URL.createObjectURL(
  new Blob(
    [
      `class Capture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.size = options.processorOptions.size;
    this.part = new Float32Array(this.size);
    this.at = 0;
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

/** Captures a stream's sound at `RATE` and hands each part of `size`
 *  samples to `part`; answers how to stop. Stopping, or a capture that
 *  does not start, lets the stream's input go. */
export async function capture(
  stream: MediaStream,
  size: number,
  part: (samples: Float32Array) => void,
): Promise<() => void> {
  const context = new AudioContext({ sampleRate: RATE });
  try {
    await context.audioWorklet.addModule(WORKLET);
  } catch (e) {
    void context.close();
    release(stream);
    throw e;
  }
  const input = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'hs-capture', { processorOptions: { size } });
  node.port.onmessage = (event: MessageEvent<Float32Array>) => part(event.data);
  input.connect(node);
  node.connect(context.destination);
  return () => {
    node.port.onmessage = null;
    input.disconnect();
    node.disconnect();
    void context.close();
    release(stream);
  };
}
