/**
 * Dictation into the composer: the microphone records until the person
 * presses again, and the whole recording goes to the transcription model
 * of the conversation's app. Nothing of it is kept.
 */
import type { Dictation } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { RATE, wavOf } from './sound.ts';

const notOpened = (e: unknown) =>
  new Error(`The microphone did not open: ${e instanceof Error ? e.message : String(e)}`);

export async function dictate(app: string): Promise<Dictation> {
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { channelCount: 1 } })
    .catch((e: unknown) => {
      throw notOpened(e);
    });
  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  try {
    const context = new AudioContext({ sampleRate: RATE });
    const input = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const parts: Float32Array[] = [];
    processor.onaudioprocess = (event) => parts.push(event.inputBuffer.getChannelData(0).slice());
    input.connect(processor);
    processor.connect(context.destination);
    const close = () => {
      processor.disconnect();
      input.disconnect();
      stopTracks();
      void context.close();
    };
    return {
      stop: async () => {
        close();
        const samples = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
        let at = 0;
        for (const part of parts) {
          samples.set(part, at);
          at += part.length;
        }
        if (samples.length === 0) return '';
        return (await client.models.transcribe(app, wavOf(samples))).text;
      },
      cancel: close,
    };
  } catch (e) {
    stopTracks();
    throw notOpened(e);
  }
}
