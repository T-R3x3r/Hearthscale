/**
 * The image specialist as a tool: the router shape in v0, where the chat
 * model's tool call IS the specialist dispatch (the contract carries
 * specialist calls as tool-call output). Generation is local and writes
 * only into the session's own artifacts — a silent read-class action.
 */
import { imageMarker } from '@hearthscale/contract';
import type { ImageProvider, Tool } from '../types.ts';

export function imageTool(resolve: () => ImageProvider | null): Tool {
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
    async execute(args, run) {
      const { prompt } = args as { prompt: string };
      // The provider is resolved on the call, never at registration: an
      // engine that answers later starts serving without a restart.
      const provider = resolve();
      if (!provider) throw new Error('no image model is available');
      const response = await provider.generateImage({ prompt }, run.signal);
      const image = response.data[0];
      if (!image) throw new Error('the image model returned no image');
      const saved = await run.file(Buffer.from(image.b64Json, 'base64'), 'png');
      return imageMarker(saved.name);
    },
  };
}
