/**
 * The described image: what a chat model that takes no image parts reads
 * in place of one. The vision model runs here, in the platform, and never
 * inside the engine — the transcript and the per-turn disclosure are the
 * platform's, and an engine that silently rewrote a request would hide the
 * substitution from the log.
 *
 * Descriptions are made serially: the vision model shares the device with
 * the chat model, and ten calls at once would take the engine's gate ten
 * times.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DescriptionFailure, EntryPart } from '@hearthscale/contract';
import type { InferenceProvider } from '@hearthscale/agent';
import { InferenceError } from './inference.ts';

type ImagePart = Extract<EntryPart, { kind: 'image' }>;

/** How many images in one message are described. */
const IMAGE_CAP = 10;

/** The ceiling on one description. */
const DESCRIPTION_TOKENS = 512;

const INSTRUCTIONS =
  'You describe pictures for another assistant that cannot see them. ' +
  'Report only what the picture holds: its layout, what it shows, and every ' +
  'readable line of text copied out exactly. Do not answer the request, do ' +
  'not advise, and do not state anything the picture does not show.';

/** The picture formats an attachment becomes an image part for, and the
 *  media type each travels under. It is the set the engine's own decoder
 *  reads, so a picture that becomes a part can always be looked at; an
 *  attachment of any other kind is a file the model opens with the read
 *  tool. */
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
};

/** The media type this path's pictures travel under, or null for a path
 *  that is not one. */
export function imageMediaType(path: string): string | null {
  const name = path.split(/[\\/]/).pop() ?? path;
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  return IMAGE_TYPES[name.slice(dot + 1).toLowerCase()] ?? null;
}

/** One description, as the log records it. */
export interface Description {
  handle: string;
  model: string | null;
  text: string | null;
  reason?: DescriptionFailure;
}

export interface VisionOptions {
  dataRoot: string;
  /** The vision model and the provider it runs on, or null where this
   *  machine has none. */
  model: { provider: string; model: string } | null;
  client(providerId: string): InferenceProvider;
}

export interface DescribeRequest {
  /** Every image the message carries, in the order they were attached:
   *  the ten-image cap counts all of them, whatever is asked for. */
  images: ImagePart[];
  /** The handles to answer for. */
  wanted: Set<string>;
  /** The message the images arrived with. It steers the description, so
   *  it is part of what the cache remembers. */
  contextText: string;
  /** False on the reprocess action, which asks the model again. */
  useCache: boolean;
}

/** Describes one message's images, serially. Every wanted image answers
 *  with a record — a description or the reason there is none — so nothing
 *  reaches the model undeclared. */
export async function describeImages(
  request: DescribeRequest,
  options: VisionOptions,
  signal: AbortSignal,
): Promise<Description[]> {
  const { images, wanted, contextText, useCache } = request;
  const out: Description[] = [];
  const contextHash = sha256(Buffer.from(contextText, 'utf8'));
  for (const [index, image] of images.entries()) {
    if (!wanted.has(image.handle)) continue;
    if (index >= IMAGE_CAP) {
      out.push({ handle: image.handle, model: null, text: null, reason: 'over_cap' });
      continue;
    }
    if (!options.model) {
      out.push({
        handle: image.handle,
        model: null,
        text: null,
        reason: 'vision_model_absent',
      });
      continue;
    }
    const { model } = options.model;
    let bytes: Buffer;
    try {
      bytes = await readFile(image.path);
    } catch {
      out.push({ handle: image.handle, model, text: null, reason: 'engine_failed' });
      continue;
    }
    const key = cacheKey(sha256(bytes), contextHash, model);
    const cached = useCache ? await readCache(options.dataRoot, key) : null;
    if (cached !== null) {
      out.push({ handle: image.handle, model, text: cached });
      continue;
    }
    try {
      const text = await describe(bytes, image.mediaType, contextText, options, signal);
      await writeCache(options.dataRoot, key, text);
      out.push({ handle: image.handle, model, text });
    } catch (e) {
      out.push({ handle: image.handle, model, text: null, reason: failureOf(e) });
    }
  }
  return out;
}

/** One call on the vision model, capped at `DESCRIPTION_TOKENS`. */
async function describe(
  bytes: Buffer,
  mediaType: string,
  contextText: string,
  options: VisionOptions,
  signal: AbortSignal,
): Promise<string> {
  const target = options.model;
  if (!target) throw new Error('no vision model');
  const ask = contextText
    ? `The message this picture arrived with:\n${contextText}\n\nDescribe the picture.`
    : 'Describe the picture.';
  let text = '';
  for await (const chunk of options.client(target.provider).complete(
    {
      model: target.model,
      maxTokens: DESCRIPTION_TOKENS,
      messages: [
        { role: 'system', content: INSTRUCTIONS },
        {
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: { url: `data:${mediaType};base64,${bytes.toString('base64')}` },
            },
            { type: 'text', text: ask },
          ],
        },
      ],
    },
    signal,
  )) {
    if (chunk.delta.content) text += chunk.delta.content;
  }
  const described = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!described) throw new Error('the vision model answered nothing');
  return described;
}

/** An idle stream is the deadline; everything else the call raised is the
 *  engine failing. */
function failureOf(error: unknown): DescriptionFailure {
  return error instanceof InferenceError && error.code === 'upstream_unavailable'
    ? 'timed_out'
    : 'engine_failed';
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The key is the picture, the words it came with and the model that
 *  reads it; the file is named by that key's own digest, because the key
 *  itself is longer than a name a file system takes. */
function cacheKey(imageHash: string, contextHash: string, model: string): string {
  return sha256(Buffer.from(imageHash + contextHash + model, 'utf8'));
}

function cacheDir(dataRoot: string): string {
  return join(dataRoot, 'vision-cache');
}

async function readCache(dataRoot: string, key: string): Promise<string | null> {
  try {
    return await readFile(join(cacheDir(dataRoot), `${key}.txt`), 'utf8');
  } catch {
    return null;
  }
}

async function writeCache(dataRoot: string, key: string, text: string): Promise<void> {
  const dir = cacheDir(dataRoot);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${key}.txt`), text, 'utf8');
}
