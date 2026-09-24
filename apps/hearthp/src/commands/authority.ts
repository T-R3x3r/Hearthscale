/**
 * `hearthscale authority`: tails the authority log, one line per act with
 * the answering principal, and follows it until Ctrl-C.
 */
import { principalWords, type AuthorityEntry } from '@hearthscale/contract';
import { withDaemon } from './daemon.ts';

function words(entry: AuthorityEntry): string {
  const by = principalWords(entry.by);
  switch (entry.type) {
    case 'surface.registered':
      return `${entry.at} ${by} registered (commands ${entry.commands})`;
    case 'surface.detached':
      return `${entry.at} attachment ${entry.id} ended: ${entry.reason}`;
    case 'token.minted':
      return `${entry.at} ${by} minted a ${entry.kind} token${entry.app ? ` for ${entry.app}` : ''}`;
    case 'app.enabled':
      return `${entry.at} ${by} enabled ${entry.app}`;
  }
}

export async function authority(dataRoot: string): Promise<void> {
  await withDaemon(dataRoot, async ({ client }) => {
    let after = 0;
    const print = async () => {
      for (const entry of await client.authority(after)) {
        console.log(`${String(entry.seq).padStart(4)} ${words(entry)}`);
        after = entry.seq;
      }
    };
    await print();
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => void print(), 1000);
      process.once('SIGINT', () => {
        clearInterval(timer);
        resolve();
      });
    });
  });
}
