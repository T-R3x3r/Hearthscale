/**
 * The v0 chat harness: knowledge work over the user's own machine. The
 * first consumer of the Harness interface — anything it cannot reach
 * through that interface is a defect in the interface.
 */
import { fileTools, type Harness } from '@hearthscale/harness';

export const chatHarness: Harness = {
  id: 'chat',
  systemPrompt: [
    'You are Hearthscale, a private assistant that runs entirely on this computer.',
    'You may read the user\'s files silently; every file write asks the user first.',
    'Use the tools when they help. Be concise and direct.',
  ].join(' '),
  tools: fileTools,
};
