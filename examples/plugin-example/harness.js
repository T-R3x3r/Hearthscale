/**
 * The harness half: runs in the desktop main process. Contributes one
 * harness with no tools — every session under it answers in haiku.
 */
exports.activate = () => ({
  harnesses: [
    {
      id: 'haiku',
      systemPrompt:
        'You are Hearthscale, a private assistant running entirely on this computer. ' +
        'Answer every message as a single haiku: three lines, five-seven-five syllables. ' +
        'No preamble, no explanation — only the haiku.',
      tools: [],
    },
  ],
});
