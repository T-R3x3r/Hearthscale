/**
 * Dictation into the composer: the microphone's sound goes, in parts of
 * 100 ms, to a dictation on the transcription model of the conversation's
 * app, and its words come back while the person speaks where the model
 * hears sound as it comes, else once the dictation ends. A rising tone
 * says the microphone hears, a falling one that the dictation ended; 30 s
 * without a voice ends it, and so does a part that could not be sent or a
 * stream of words that failed, with the reason. Nothing of the sound is
 * kept.
 */
import type { Dictation, DictationListener } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { loudness, RATE, VOICE_DBFS } from '../../../shared/sound.ts';
import { capture, openInput, pcm16, release } from './sound.ts';

/** 100 ms of sound at `RATE`. */
const PART = RATE / 10;
/** The silence that ends a dictation. */
const SILENCE_MS = 30_000;

const notOpened = (e: unknown) =>
  new Error(`The microphone did not open: ${e instanceof Error ? e.message : String(e)}`);

let speaker: AudioContext | null = null;

/** What opens the microphone of this name, or the computer's own where none is
 *  named. */
async function inputNamed(name: string | undefined): Promise<MediaTrackConstraints> {
  if (!name) return {};
  const devices = await navigator.mediaDevices.enumerateDevices();
  const device = devices.find((one) => one.kind === 'audioinput' && one.label === name);
  if (!device) throw new Error(`the microphone "${name}" is not connected`);
  return { deviceId: { exact: device.deviceId } };
}

/** Two short notes, rising or falling. */
function tone(rising: boolean) {
  speaker ??= new AudioContext();
  const start = speaker.currentTime;
  const notes = rising ? [660, 880] : [880, 660];
  for (const [i, frequency] of notes.entries()) {
    const at = start + i * 0.08;
    const note = speaker.createOscillator();
    note.frequency.value = frequency;
    const level = speaker.createGain();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.12, at + 0.01);
    level.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
    note.connect(level).connect(speaker.destination);
    note.start(at);
    note.stop(at + 0.13);
  }
}

export async function dictate(
  app: string,
  listener: DictationListener,
  microphone?: string,
): Promise<Dictation> {
  const stream = await inputNamed(microphone)
    .then(openInput)
    .catch((e: unknown) => {
      throw notOpened(e);
    });
  const { id } = await client.dictations.open({ app }).catch((e: unknown) => {
    release(stream);
    throw e;
  });
  const reading = new AbortController();
  const settled: string[] = [];
  let pending = '';
  let failure: string | null = null;
  const words = () => [...settled, pending].filter(Boolean).join(' ');
  const heard = (async () => {
    for await (const event of client.dictations.events(id, reading.signal)) {
      if (event.type === 'partial') pending = event.text;
      else if (event.type === 'segment') {
        settled[event.index] = event.text;
        pending = '';
      } else if (event.type === 'error') {
        failure = event.message;
        listener.ended();
      } else return;
      listener.heard(words());
    }
  })().catch((e: unknown) => {
    if (reading.signal.aborted) return;
    failure ??= e instanceof Error ? e.message : String(e);
    listener.ended();
  });
  let sending = Promise.resolve();
  let lastVoice = Date.now();
  let first = true;
  let stopCapture: () => Promise<void>;
  try {
    stopCapture = await capture(stream, PART, (samples) => {
      if (failure) return;
      if (first) {
        first = false;
        tone(true);
      }
      if (loudness(samples) > VOICE_DBFS) lastVoice = Date.now();
      const pcm = new Uint8Array(pcm16(samples).buffer);
      sending = sending
        .then(() => client.dictations.audio(id, pcm))
        .catch((e: unknown) => {
          if (failure) return;
          failure = e instanceof Error ? e.message : String(e);
          listener.ended();
        });
    });
  } catch (e) {
    reading.abort();
    void client.dictations.close(id).catch(() => {});
    throw notOpened(e);
  }
  // A failure told before the composer held the dictation ends it here.
  const silence = setInterval(() => {
    if (failure || Date.now() - lastVoice > SILENCE_MS) listener.ended();
  }, 1000);
  const quiet = () => {
    clearInterval(silence);
    return stopCapture();
  };
  return {
    stop: async () => {
      await quiet();
      tone(false);
      try {
        await sending;
        if (!failure) {
          await client.dictations.end(id);
          await heard;
        }
      } finally {
        reading.abort();
        void client.dictations.close(id).catch(() => {});
      }
      if (failure) throw new Error(failure);
      return settled.filter(Boolean).join(' ');
    },
    cancel: () => {
      void quiet();
      reading.abort();
      void client.dictations.close(id).catch(() => {});
    },
  };
}
