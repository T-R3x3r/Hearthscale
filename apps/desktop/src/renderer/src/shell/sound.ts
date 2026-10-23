/**
 * Sound as the platform takes it: 16 kHz mono 16-bit PCM, as parts for a
 * sensor and as a WAV file for a whole recording.
 */

/** The rate sound is recorded and sent at. */
export const RATE = 16_000;

/** Samples as 16-bit PCM. */
export function pcm16(samples: Float32Array): Int16Array<ArrayBuffer> {
  const pcm = new Int16Array(samples.length);
  for (const [i, s] of samples.entries()) pcm[i] = Math.round(Math.max(-1, Math.min(1, s)) * 32767);
  return pcm;
}

/** Samples at `RATE` as a mono 16-bit PCM WAV file. */
export function wavOf(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const pcm = pcm16(samples);
  const wav = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  const word = (at: number, text: string) => {
    for (const [i, c] of [...text].entries()) view.setUint8(at + i, c.charCodeAt(0));
  };
  word(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
  word(8, 'WAVE');
  word(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  wav.set(new Uint8Array(pcm.buffer), 44);
  return wav;
}
