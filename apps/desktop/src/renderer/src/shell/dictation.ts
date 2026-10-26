/**
 * Dictation into the composer: the microphone's sound goes, in parts of
 * 100 ms, to a dictation on the transcription model of the conversation's
 * app, and its words come back while the person speaks where the model
 * hears sound as it comes, else once the dictation ends. A rising tone
 * says the microphone hears, a falling one that the dictation ended; 30 s
 * without a voice ends it. Nothing of the sound is kept.
 */
import type { Dictation, DictationListener } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { capture, loudness, pcm16, RATE } from './sound.ts';

/** 100 ms of sound at `RATE`. */
const PART = RATE / 10;
/** A part louder than this holds a voice. */
const VOICE_DBFS = -45;
/** The silence that ends a dictation. */
const SILENCE_MS = 30_000;

const notOpened = (e: unknown) =>
  new Error(`The microphone did not open: ${e instanceof Error ? e.message : String(e)}`);

let speaker: AudioContext | null = null;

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

export async function dictate(app: string, listener: DictationListener): Promise<Dictation> {
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { channelCount: 1 } })
    .catch((e: unknown) => {
      throw notOpened(e);
    });
  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  const { id } = await client.dictations.open({ app }).catch((e: unknown) => {
    stopTracks();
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
      } else if (event.type === 'error') failure = event.message;
      else return;
      listener.heard(words());
    }
  })().catch((e: unknown) => {
    if (!reading.signal.aborted) failure ??= e instanceof Error ? e.message : String(e);
  });
  let sending = Promise.resolve();
  let lastVoice = Date.now();
  let first = true;
  let stopCapture: () => void;
  try {
    stopCapture = await capture(stream, PART, (samples) => {
      if (first) {
        first = false;
        tone(true);
      }
      if (loudness(samples) > VOICE_DBFS) lastVoice = Date.now();
      const pcm = new Uint8Array(pcm16(samples).buffer);
      sending = sending
        .then(() => client.dictations.audio(id, pcm))
        .catch((e: unknown) => {
          failure ??= e instanceof Error ? e.message : String(e);
        });
    });
  } catch (e) {
    stopTracks();
    reading.abort();
    void client.dictations.close(id).catch(() => {});
    throw notOpened(e);
  }
  const silence = setInterval(() => {
    if (Date.now() - lastVoice > SILENCE_MS) listener.silent();
  }, 1000);
  const release = () => {
    clearInterval(silence);
    stopCapture();
    stopTracks();
  };
  return {
    stop: async () => {
      release();
      tone(false);
      try {
        await sending;
        await client.dictations.end(id);
        await heard;
      } finally {
        reading.abort();
        void client.dictations.close(id).catch(() => {});
      }
      if (failure) throw new Error(failure);
      return settled.filter(Boolean).join(' ');
    },
    cancel: () => {
      release();
      reading.abort();
      void client.dictations.close(id).catch(() => {});
    },
  };
}
