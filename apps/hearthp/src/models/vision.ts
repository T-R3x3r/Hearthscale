/**
 * The described image: what a chat model reads in place of a picture it
 * cannot see, and what a vision card reads for a picture older than the
 * turns it still gets pixels for. The vision model runs here, in the
 * daemon, never inside the engine: the transcript records the words and
 * the model that wrote them, so a reply shaped by them can be judged.
 */
import type { Usage } from '@hearthscale/contract';
import { dataUrl, streamChat } from './openai.ts';
import type { VisionTarget } from './registry.ts';

/** The share of the usable window one message's images may take
 *  together, and the smallest description worth asking for. */
export const DESCRIPTION_SHARE = 0.25;
export const DESCRIPTION_MIN_TOKENS = 64;

const INSTRUCTIONS =
  'You describe pictures for another assistant that cannot see them. ' +
  'Report only what the picture holds: its layout, what it shows, and every ' +
  'readable line of text copied out exactly. Do not answer the request, do ' +
  'not advise, and do not state anything the picture does not show.';

/** The picture formats a vision model reads. Any other attachment, a
 *  BMP included, is a file the model opens with the read tool. */
export function isImage(mediaType: string): boolean {
  return ['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(mediaType);
}

/** One call on the vision model, capped at `maxTokens`: the picture and
 *  the one request to describe it. */
export async function describeImage(
  target: VisionTarget,
  image: { bytes: Uint8Array; mediaType: string },
  maxTokens: number,
  signal: AbortSignal,
): Promise<{ text: string; usage?: Usage }> {
  let text = '';
  let usage: Usage | undefined;
  for await (const delta of streamChat(
    target.endpoint,
    {
      model: target.model,
      sampling: { maxTokens },
      // A chat model that thinks would spend the description's tokens on
      // its reasoning.
      reasoning: 'none',
      messages: [
        { role: 'system', content: INSTRUCTIONS },
        {
          role: 'user',
          content: [
            {
              type: 'image',
              url: dataUrl(image),
            },
            { type: 'text', text: 'Describe the picture.' },
          ],
        },
      ],
    },
    signal,
    target.hold,
  )) {
    if ('done' in delta) {
      usage = delta.usage;
      break;
    }
    if (!delta.reasoning) text += delta.text;
  }
  const described = text.trim();
  if (!described) throw new Error('the vision model answered nothing');
  return { text: described, ...(usage && { usage }) };
}
