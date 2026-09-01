/**
 * The v0 chat agent: knowledge work over the user's own machine, plus the
 * image specialist. `bundled/chat` replaces this with a real app folder in
 * Slice 3.
 */
import { homedir } from 'node:os';
import {
  bashTool,
  fileTools,
  imageTool,
  type Harness,
  type ImageProvider,
} from '@hearthscale/agent';

export function chatHarness(provider: ImageProvider, imagesDir: string): Harness {
  return {
    id: 'chat',
    systemPrompt: [
      'You are Hearthscale, a private assistant that runs entirely on this computer.',
      "You may read the user's files silently; every mutating action asks the user first.",
      'Use the tools when they help. Be concise and direct.',
    ].join(' '),
    tools: [...fileTools(homedir()), bashTool(homedir()), imageTool(provider, imagesDir)],
  };
}
