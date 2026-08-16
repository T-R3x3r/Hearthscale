/**
 * The v0 chat harness: knowledge work over the user's own machine, plus the
 * image specialist. The first consumer of the Harness interface — anything
 * it cannot reach through that interface is a defect in the interface.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { bashTool, fileTools, imageTool, type Harness, type ImageProvider } from '@hearthscale/harness';

export function chatHarness(provider: ImageProvider, dataDir: string): Harness {
  return {
    id: 'chat',
    systemPrompt: [
      'You are Hearthscale, a private assistant that runs entirely on this computer.',
      "You may read the user's files silently; every mutating action asks the user first.",
      'Use the tools when they help. Be concise and direct.',
    ].join(' '),
    tools: [...fileTools(homedir()), bashTool(homedir()), imageTool(provider, join(dataDir, 'images'))],
  };
}
