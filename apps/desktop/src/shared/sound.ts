/**
 * Sound as the platform takes it: 16 kHz mono 16-bit PCM in parts of
 * about half a second, each with its loudness and whether it holds a
 * voice.
 */

/** The rate sound is recorded and sent at. */
export const RATE = 16_000;

/** The samples of one part of a capture, about half a second. */
export const PART = 8_000;

/** Sound louder than this, in dBFS, holds a voice. */
export const VOICE_DBFS = -45;

/** A stretch of 20 ms louder than `VOICE_DBFS` counts as a voice. */
const VOICE_STRETCH = 320;

/** The loudness of samples, in dBFS. */
export function loudness(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}

/** Whether samples hold a voice. */
export function voiced(samples: Float32Array): boolean {
  for (let at = 0; at < samples.length; at += VOICE_STRETCH) {
    if (loudness(samples.subarray(at, at + VOICE_STRETCH)) > VOICE_DBFS) return true;
  }
  return false;
}
