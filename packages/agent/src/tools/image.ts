/**
 * The image specialist as a tool: the router shape in v0, where the chat
 * model's tool call IS the specialist dispatch (the contract carries
 * specialist calls as tool-call output). Generation is local and writes
 * only into the platform's own data — a silent read-class action.
 */
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { imageMarker } from '@hearthscale/contract';
import type { ImageProvider, Tool } from '../types.ts';

export function imageTool(provider: ImageProvider, imagesDir: string): Tool {
  return {
    definition: {
      name: 'create_image',
      description:
        'Generates an image from a text description, on this computer. Use it whenever the user asks for a picture, drawing, or image.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'What the image shows, described visually.' },
        },
        required: ['prompt'],
      },
    },
    mutating: false,
    outbound: false,
    async execute(args, signal) {
      const { prompt } = args as { prompt: string };
      const response = await provider.generateImage({ prompt }, signal);
      const image = response.data[0];
      if (!image) throw new Error('the image model returned no image');
      const id = randomUUID();
      await writeFile(join(imagesDir, `${id}.png`), Buffer.from(image.b64Json, 'base64'));
      return imageMarker(id);
    },
  };
}
