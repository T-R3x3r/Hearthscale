/**
 * `generate`: one job of a non-chat kind on the card the calling app
 * runs that kind on, waited for, with every output as an asset the chat
 * renders. Generation writes only into the session's own assets, so it
 * is a silent read-class action.
 */
import { MODEL_KINDS, type JobInput, type JobKind } from '@hearthscale/contract';
import type { Jobs } from '../models/jobs.ts';
import type { ModelRegistry } from '../models/registry.ts';
import { text, type CoreTool } from './types.ts';

const KINDS = MODEL_KINDS.filter((k): k is JobKind => k !== 'chat');

/** The input schema of each kind, so a grammar-bound model and a refusal
 *  both give the right shape. */
const INPUTS: Record<JobKind, Record<string, unknown>> = {
  image: {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'What the picture shows' },
      size: { type: 'string', description: 'Width by height in pixels, such as "512x512"' },
    },
    required: ['prompt'],
  },
  music: {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'The style, mood and instruments' },
      seconds: { type: 'number', description: 'The length, from 1 to 300 (default 30)' },
      lyrics: {
        type: 'string',
        description:
          'The words to sing, each section tag such as [verse] or [chorus] on its own line; a model that needs lyrics says so',
      },
    },
    required: ['prompt'],
  },
  speech: {
    type: 'object',
    properties: {
      text: {
        type: 'string',
        description:
          'The very words to speak: they are read aloud exactly as given, never described',
      },
      voice: { type: 'string' },
    },
    required: ['text'],
  },
  transcription: {
    type: 'object',
    properties: {
      audio: { type: 'string', description: 'The asset id of the recording' },
      language: { type: 'string' },
    },
    required: ['audio'],
  },
  embedding: {
    type: 'object',
    properties: { texts: { type: 'array', items: { type: 'string' } } },
    required: ['texts'],
  },
};

/** The fields each kind's input takes, checked before the job runs. */
function inputOf(kind: JobKind, raw: Record<string, unknown>): JobInput {
  const str = (name: string, required = true): string => {
    const value = raw[name];
    if (value === undefined || value === null || value === '') {
      if (required) throw new Error(`"${name}" is required for ${kind}`);
      return '';
    }
    if (typeof value !== 'string') throw new Error(`"${name}" must be a string`);
    return value;
  };
  switch (kind) {
    case 'image': {
      const size = str('size', false);
      return { prompt: str('prompt'), ...(size && { size }) };
    }
    case 'music': {
      const seconds = Number(raw.seconds ?? 30);
      if (!Number.isFinite(seconds) || seconds < 1 || seconds > 300)
        throw new Error('"seconds" is a number from 1 to 300');
      const lyrics = str('lyrics', false);
      return { prompt: str('prompt'), seconds, ...(lyrics && { lyrics }) };
    }
    case 'speech': {
      const voice = str('voice', false);
      return { text: str('text'), ...(voice && { voice }) };
    }
    case 'transcription': {
      const language = str('language', false);
      return { audio: str('audio'), ...(language && { language }) };
    }
    case 'embedding': {
      const texts = raw.texts;
      if (!Array.isArray(texts) || texts.some((t) => typeof t !== 'string') || texts.length === 0)
        throw new Error('"texts" is a list of strings');
      return { texts: texts as string[] };
    }
  }
}

export function generateTool(jobs: Jobs, models: ModelRegistry): CoreTool {
  return {
    title: 'Generate media',
    definition: {
      name: 'generate',
      description:
        'Generates an image, music, speech, a transcription or embeddings on this computer with the model set for that kind. The result is kept as a file the person sees in the chat.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...KINDS], description: 'What to generate.' },
          input: {
            description: 'The input of the kind, in the shape the kind names',
            oneOf: KINDS.map((kind) => ({ title: kind, ...INPUTS[kind] })),
          },
        },
        required: ['kind', 'input'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const kind = args.kind;
      if (typeof kind !== 'string' || !KINDS.includes(kind as JobKind))
        throw new Error(`"kind" is one of ${KINDS.join(', ')}`);
      const raw = args.input;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw new Error('"input" is an object');
      const input = inputOf(kind as JobKind, raw as Record<string, unknown>);
      // The card is resolved on the call, never at registration: a
      // provider that answers later starts serving without a restart.
      const card = models.cardFor(run.app, kind as JobKind);
      if (typeof card === 'string') throw new Error(card);
      const job = jobs.submit(kind as JobKind, input, card, {
        app: run.app,
        ...(run.context.session && { session: run.context.session }),
        ...(run.context.call && { callId: run.context.call }),
      });
      const cancel = () => jobs.cancel(job.id);
      run.signal.addEventListener('abort', cancel, { once: true });
      let ended;
      try {
        ended = await jobs.wait(job.id);
      } finally {
        run.signal.removeEventListener('abort', cancel);
      }
      if (ended.status !== 'completed') {
        throw new Error(ended.error ?? `the ${kind} job was ${ended.status}`);
      }
      const assets = (ended.result ?? []).map((id) => ({ id, ...jobs.assetOf(id) }));
      const names = assets.map((a) => a.name ?? a.id);
      const one = names.length === 1;
      return [
        ...text(
          `Made ${names.join(', ')} with ${card.label}. ${one ? 'It is' : 'They are'} shown to the person; refer to ${one ? 'it' : 'them'} by name, never as a link. Do not generate ${one ? 'it' : 'them'} again unless the person asks for another.`,
        ),
        ...assets.map((asset) => ({
          kind: 'asset' as const,
          asset: asset.id,
          mediaType: asset.mediaType ?? 'application/octet-stream',
          ...(asset.name && { name: asset.name }),
        })),
      ];
    },
  };
}
