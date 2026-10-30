/**
 * Recordings longer than a transcription model hears at once. Whisper for
 * sherpa-onnx hears at most 30 s, so the Server cuts a longer recording
 * into parts of at most 29 s and joins their texts. Speech with pauses is
 * cut in them, and a stretch with no voice is left out. A story that never
 * says two words in a row twice is cut in its pauses under a steady hum
 * as well; with those pauses taken out it has none, so
 * each part starts inside the one before it. Either way each segment
 * starts where the one before it ends, and no word comes twice where two
 * parts meet. Where the memory free now cannot hold a job, the broker's
 * refusal in words is the outcome checked.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { refusedForMemory, startServer, type Cache, type Server } from '../../lib/server.ts';
import { joined, readWav, samplesOf, wav } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

/** What the speech of the recording with pauses says, again and again. */
const SAID = 'The lighthouse keeper lit the lamp at nine, and the ships came home.';
/** What each recording says last, once. */
const LAST = 'At midnight the last boat reached the harbour, and the keeper went to sleep.';
/** What the story says before `LAST`: sentences that never say two words
 *  in a row twice, so a word twice where two parts meet is never in the
 *  speech. */
const STORY = [
  'Morning fog rolled over the quiet valley before any farmer woke.',
  'A small red tractor coughed twice, then started climbing toward distant fields.',
  "Children carried warm bread from Martha's bakery along a muddy lane.",
  'Somewhere beyond those hills, an old train whistled through its tunnel.',
  'Grandfather repaired broken clocks inside his narrow workshop near our river.',
  'Every Thursday he walked downtown, buying newspapers, coffee beans and lemons.',
  'Our neighbour painted her fence bright yellow during one hot August.',
  'Seven geese crossed above us, honking loudly while heading south.',
  'Later that evening, thunder shook windows across half of town.',
  'Nobody expected snow in April, yet flakes covered every rooftop.',
  'My sister practised violin scales until her fingers ached badly.',
  'A curious fox watched quietly from tall grass behind our barn.',
  'Fishermen mended nets beside wooden boats painted green and white.',
  'Uncle Peter told stories about sailing past icebergs near Greenland.',
  'Sunlight finally broke through heavy clouds shortly after lunch.',
  'Bees hummed among lavender bushes growing wild beside stone walls.',
  'Tourists photographed castle ruins standing high upon that cliff.',
  'Rain drummed steadily on tin roofs throughout Sunday afternoon.',
  'Mother baked apple pie, filling every room with cinnamon smells.',
  'Two cyclists raced downhill, laughing as cold wind stung their faces.',
  'Library shelves held thousands of dusty books nobody borrowed anymore.',
  'Lanterns glowed softly along harbour docks when darkness arrived.',
  'Owls called from pine trees while stars appeared overhead.',
];
/** The words of a text as two texts are compared on: their letters and
 *  digits, in lower case. */
const wordsOf = (text: string) =>
  text
    .split(/\s+/)
    .map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);

/** The words of the story, `STORY` and then `LAST`. */
const TOLD = wordsOf([...STORY, LAST].join(' '));
/** The words of `LAST` a small transcription model hears as spoken. */
const LAST_WORDS = ['midnight', 'boat', 'sleep'];
/** The longest part the Server cuts, in seconds. */
const PART_SECONDS = 29;
/** The silence after each sentence of the recording with pauses, in
 *  seconds. */
const GAP_SECONDS = 1;
/** The stretch with no voice in the recording with pauses, in seconds. */
const SILENCE_SECONDS = 70;
/** How far a cut may lie from a pause the recording was made with: the
 *  quiet the voice itself leaves at the start and the end of a sentence. */
const EDGE_SECONDS = 0.5;
/** The loudness above which 20 ms of sound holds a voice, in dBFS. */
const VOICE_DBFS = -45;
/** The frames of 20 ms a pause the Server cuts in spans: 200 ms. */
const PAUSE_FRAMES = 10;
/** The frames of 20 ms with no voice the story leaves where it pauses, at
 *  the least: 100 ms. */
const STORY_PAUSE_FRAMES = 5;
/** How far from a pause of the story a cut under the hum may lie: the
 *  soft end of a word, which the hum covers. */
const TAIL_SECONDS = 0.2;

interface Segment {
  start: number;
  end: number;
  text: string;
}

type Completed = Extract<RenderState, { state: 'completed' }>;

let server: Server;
let cache: Cache;
let said: Int16Array;
let last: Int16Array;
let story: Int16Array;
let rate: number;

before(async () => {
  ({ server, cache } = await startServer({ models: ['speech', 'short-transcription'] }));
  const speak = async (text: string) => {
    const id = await server.submit({
      kind: 'speech',
      model: cache.models.speech,
      input: { text },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    assert.equal(state.state, 'completed', JSON.stringify(state));
    return (await server.take(id, 0)).bytes;
  };
  const spoken = await speak(SAID);
  rate = readWav(spoken).rate;
  said = samplesOf(spoken);
  last = samplesOf(await speak(LAST));
  story = samplesOf(await speak([...STORY, LAST].join(' ')));
});

after(async () => {
  await server?.stop();
});

/** `said` as often as fills about `seconds`, each time followed by `gap`
 *  seconds of silence. */
const repeated = (seconds: number, gap: number) =>
  Array<Int16Array>(Math.ceil(seconds / (said.length / rate + gap))).fill(said);

/** Transcribes a recording on the short transcription model and answers
 *  its segments and its transcript, or nothing where the broker refused
 *  it for this computer's memory. */
async function transcribe(
  t: { diagnostic(message: string): void },
  recording: Buffer,
): Promise<{ segments: Segment[]; transcript: string } | undefined> {
  const id = await server.submit({
    kind: 'transcription',
    model: cache.models['short-transcription'],
    input: { audio: await server.upload('audio/wav', recording) },
    priority: 'interactive',
  });
  const state = await server.ended(id);
  if (refusedForMemory(t, state)) return undefined;
  assert.equal(state.state, 'completed', JSON.stringify(state));
  const { segments } = (state as Completed).data as { segments: Segment[] };
  return { segments, transcript: (await server.take(id, 0)).bytes.toString('utf8') };
}

/** How many of the words a text holds, whatever their case. */
const heard = (text: string, words: string[]) =>
  words.filter((word) => text.toLowerCase().includes(word)).length;

/** Whether each 20 ms of a recording holds no voice, as the Server
 *  measures it. */
function quietOf(samples: Int16Array): boolean[] {
  const frame = rate / 50;
  const quiet: boolean[] = [];
  for (let at = 0; at < samples.length; at += frame) {
    const part = samples.subarray(at, at + frame);
    const sum = part.reduce((total, sample) => total + sample * sample, 0);
    const rms = Math.sqrt(sum / part.length) / 32768;
    quiet.push(rms === 0 || 20 * Math.log10(rms) <= VOICE_DBFS);
  }
  return quiet;
}

/** The runs of frames that are all quiet or all not, as `[from, to)`. */
function runsOf(quiet: boolean[]): { quiet: boolean; from: number; to: number }[] {
  const runs: { quiet: boolean; from: number; to: number }[] = [];
  for (const [at, still] of quiet.entries()) {
    if (runs.at(-1)?.quiet === still) runs.at(-1)!.to = at + 1;
    else runs.push({ quiet: still, from: at, to: at + 1 });
  }
  return runs;
}

/** The stretches of a recording with no voice for `frames` of 20 ms or
 *  more, in seconds. */
const pausesOf = (samples: Int16Array, frames: number) =>
  runsOf(quietOf(samples))
    .filter((run) => run.quiet && run.to - run.from >= frames)
    .map((run) => ({ from: run.from / 50, to: run.to / 50 }));

/** A recording with a steady hum at -40 dBFS under it, louder than a
 *  voice's threshold. */
const hummed = (samples: Int16Array) => {
  const hum = 0.01 * Math.SQRT2 * 32767;
  return samples.map((sample, i) =>
    Math.max(
      -32768,
      Math.min(32767, sample + Math.round(hum * Math.sin((2 * Math.PI * 120 * i) / rate))),
    ),
  );
};

/** A recording with every quiet run of 60 ms or more taken out, so no
 *  200 ms of it is a pause. */
const withoutPauses = (samples: Int16Array) => {
  const frame = rate / 50;
  const kept = runsOf(quietOf(samples))
    .filter((run) => !run.quiet || run.to - run.from < 3)
    .map((run) => samples.subarray(run.from * frame, run.to * frame));
  return joined(kept, rate, 0);
};

/** Checks that a story's segments meet and run to its end, each part at
 *  most 29 s, and that no word the story says once comes on both sides of
 *  a place two parts meet: among the last four words of the earlier text
 *  and the first eight of the later one, the most the second two parts
 *  share makes. Answers the times two parts meet. */
function seamsOf(segments: Segment[], seconds: number): number[] {
  const counts = new Map<string, number>();
  for (const word of TOLD) counts.set(word, (counts.get(word) ?? 0) + 1);
  assert.ok(
    segments.length >= Math.ceil(seconds / PART_SECONDS),
    `the recording is heard in parts: ${JSON.stringify(segments)}`,
  );
  assert.equal(segments[0]!.start, 0);
  assert.ok(Math.abs(segments.at(-1)!.end - seconds) < 0.01, JSON.stringify(segments.at(-1)));
  const meets: number[] = [];
  for (const [index, segment] of segments.entries()) {
    assert.ok(segment.end - segment.start <= PART_SECONDS + 0.01, JSON.stringify(segment));
    const earlier = segments[index - 1];
    if (!earlier) continue;
    assert.ok(
      Math.abs(segment.start - earlier.end) < 1e-6,
      `a segment starts where the one before it ends: ${JSON.stringify([earlier, segment])}`,
    );
    meets.push(earlier.end);
    const head = wordsOf(segment.text).slice(0, 8);
    const twice = wordsOf(earlier.text)
      .slice(-4)
      .filter((word) => counts.get(word) === 1 && head.includes(word));
    assert.deepEqual(
      twice,
      [],
      `words the story says once come twice where parts ${index - 1} and ${index} meet: ${JSON.stringify([earlier.text, segment.text])}`,
    );
  }
  return meets;
}

test('speech with pauses is heard in parts of at most 29 s cut in its pauses, and a stretch with no voice is left out', async (t) => {
  const sounds = [...repeated(60, GAP_SECONDS), new Int16Array(SILENCE_SECONDS * rate)];
  const silence = sounds.length - 1;
  sounds.push(...repeated(30, GAP_SECONDS), last);
  const recording = wav(joined(sounds, rate, GAP_SECONDS), rate);
  const { seconds } = readWav(recording);
  // The quiet stretches the recording was made with: each gap, the
  // silence with the gaps on either side of it as one.
  const quiet: { from: number; to: number }[] = [];
  let at = 0;
  for (const [index, sound] of sounds.entries()) {
    at += sound.length / rate + GAP_SECONDS;
    if (index === silence) quiet.at(-1)!.to = at;
    else quiet.push({ from: at - GAP_SECONDS, to: at });
  }
  const still = quiet.find((q) => q.to - q.from > SILENCE_SECONDS)!;
  const inPause = (time: number) =>
    quiet.some((q) => time >= q.from - EDGE_SECONDS && time <= q.to + EDGE_SECONDS);

  const result = await transcribe(t, recording);
  if (!result) return;
  const { segments, transcript } = result;
  assert.ok(segments.length >= 3, `the recording is heard in parts: ${JSON.stringify(segments)}`);
  assert.equal(segments[0]!.start, 0);
  assert.ok(
    segments.at(-1)!.end >= seconds - GAP_SECONDS - EDGE_SECONDS,
    `the parts reach the last sentence: ${JSON.stringify(segments.at(-1))}`,
  );
  let skipped = 0;
  for (const [index, segment] of segments.entries()) {
    assert.ok(segment.end - segment.start <= PART_SECONDS + 0.01, JSON.stringify(segment));
    assert.ok(
      segment.start < still.from || segment.end > still.to,
      `a part with no voice is left out: ${JSON.stringify(segment)}`,
    );
    const earlier = segments[index - 1];
    if (!earlier) continue;
    assert.ok(inPause(earlier.end), `part ${index - 1} ends in a pause: ${earlier.end} s`);
    assert.ok(segment.start >= earlier.end, `parts cut in a pause do not overlap: ${index}`);
    if (segment.start > earlier.end) {
      skipped++;
      assert.ok(
        earlier.end >= still.from - EDGE_SECONDS && segment.start <= still.to + EDGE_SECONDS,
        `the stretch left out lies in the silence: ${earlier.end} s to ${segment.start} s`,
      );
    }
  }
  assert.equal(skipped, 1, 'one stretch of the silence is left out');
  assert.ok(
    heard(segments.at(-1)!.text, LAST_WORDS) >= 2,
    `the last part holds the last words: ${JSON.stringify(segments.at(-1))}`,
  );
  assert.ok(heard(transcript, LAST_WORDS) >= 2, 'the transcript ends with the last words');
});

test('the story says no two words in a row twice', () => {
  const pairs = TOLD.slice(1).map((word, at) => `${TOLD[at]} ${word}`);
  assert.equal(new Set(pairs).size, pairs.length);
  assert.ok(
    TOLD.every((word, at) => word !== TOLD[at + 1]),
    'no word twice in a row',
  );
});

test('speech under a steady hum is cut in its pauses, and no word comes twice where parts meet', async (t) => {
  const pauses = pausesOf(story, STORY_PAUSE_FRAMES);
  const recording = wav(hummed(story), rate);
  const result = await transcribe(t, recording);
  if (!result) return;
  const { segments, transcript } = result;
  for (const meet of seamsOf(segments, readWav(recording).seconds)) {
    assert.ok(
      pauses.some((p) => meet >= p.from - TAIL_SECONDS && meet <= p.to + TAIL_SECONDS),
      `the parts meet at ${meet} s, in a pause of the story: ${JSON.stringify(pauses)}`,
    );
  }
  assert.ok(heard(transcript, LAST_WORDS) >= 2, 'the transcript ends with the last words');
});

test('speech with no pause to cut in is heard in parts that each start inside the one before, and no word comes twice where parts meet', async (t) => {
  const continuous = withoutPauses(story);
  assert.deepEqual(pausesOf(continuous, PAUSE_FRAMES), [], 'the recording holds no pause');
  const recording = wav(continuous, rate);
  const result = await transcribe(t, recording);
  if (!result) return;
  const { segments, transcript } = result;
  seamsOf(segments, readWav(recording).seconds);
  assert.ok(heard(transcript, LAST_WORDS) >= 2, 'the transcript ends with the last words');
});
