/**
 * Lists the chat cards the platform finds on the person's Server, with the
 * id `run.ts --model` takes.
 */
import { withScratchDaemon } from './lib/header.ts';
import { serverChatCards, serverHost } from './lib/server.ts';

const host = await serverHost();
console.log(`Server ${host.version}`);
const cards = await withScratchDaemon(serverChatCards);
for (const c of cards) {
  const facts = [
    c.state,
    c.location,
    c.contextTokens === undefined ? '' : `${c.contextTokens} tokens`,
    c.tools ? 'tools' : '',
    c.vision ? 'vision' : '',
    c.reasoning ? 'reasoning' : '',
  ].filter(Boolean);
  console.log(`${c.id}\n  ${c.label} (${facts.join(', ')})`);
}
