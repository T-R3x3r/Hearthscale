/**
 * `hearthscale authority`: prints the authority log, one line per act with
 * the answering principal, then follows the event stream, which keeps the
 * attachment alive, until Ctrl-C.
 */
import { principalWords, type AskKind, type AuthorityEntry } from '@hearthscale/contract';
import { withDaemon } from './daemon.ts';

/** A card of each kind, in words. */
function cardWords(kind: AskKind): string {
  switch (kind) {
    case 'tool':
      return 'a tool card';
    case 'root':
      return 'a folder or file card';
    case 'connector.tools':
      return 'a connector tools card';
    case 'connector.login':
      return 'a connector sign-in card';
    case 'app.login':
      return 'an app sign-in card';
    case 'terminal':
      return 'a terminal card';
    case 'app.dev':
      return 'a developer link card';
    case 'sandbox.violation':
      return 'a sandbox card';
    default:
      return `a card of ${kind.slice('app:'.length)}`;
  }
}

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
    case 'app.disabled':
      return `${entry.at} ${by} disabled ${entry.app}`;
    case 'app.revoked':
      return `${entry.at} ${by} revoked every grant of ${entry.app}`;
    case 'app.removed':
      return `${entry.at} ${by} removed ${entry.app}`;
    case 'app.dev-linked':
      return `${entry.at} ${by} dev-linked ${entry.app} from ${entry.path}`;
    case 'grant.added':
      return `${entry.at} ${by} granted ${principalWords(entry.grant.principal)} ${entry.grant.right} on ${entry.grant.subject}${entry.grant.session ? ' for one session' : ''}`;
    case 'grant.revoked':
      return `${entry.at} ${by} revoked ${principalWords(entry.grant.principal)} ${entry.grant.right} on ${entry.grant.subject}`;
    case 'level.set':
      return `${entry.at} ${by} set the level ${entry.app ? `of ${entry.app} ` : ''}to ${entry.label}`;
    case 'ask.answered':
      return `${entry.at} ${by} answered ${cardWords(entry.kind)}: ${entry.allow ? entry.option : 'no'}`;
    case 'terminal.line':
      return `${entry.at} ${entry.app} typed into terminal ${entry.terminal}${entry.allowed ? '' : ' (refused)'}: ${entry.line}`;
    case 'root.attached':
      return `${entry.at} ${by} attached ${entry.path} to session ${entry.session}`;
    case 'memory.switched':
      return `${entry.at} ${by} switched memory ${entry.enabled ? 'on' : 'off'}`;
    case 'memory.userWide':
      return `${entry.at} ${by} ${entry.on ? 'gave' : 'took'} the user-wide memory ${entry.on ? 'to' : 'from'} ${entry.app}`;
    case 'connector.installed':
      return `${entry.at} ${by} installed the connector ${entry.connector}`;
    case 'connector.removed':
      return `${entry.at} ${by} removed the connector ${entry.connector}`;
    case 'plugin.attached':
      return `${entry.at} ${by} attached the headless app ${entry.plugin} to ${entry.app}`;
    case 'plugin.detached':
      return `${entry.at} ${by} detached the headless app ${entry.plugin} from ${entry.app}`;
    case 'connector.attached':
      return `${entry.at} ${by} attached ${entry.connector} to ${entry.app}`;
    case 'connector.detached':
      return `${entry.at} ${by} detached ${entry.connector} from ${entry.app}`;
    case 'connector.tools':
      return `${entry.at} ${by} gave ${entry.app} the ${entry.connector} tools: ${entry.accepted.join(', ')}`;
    case 'connector.tool-off':
      return `${entry.at} ${by} switched off ${entry.connector} ${entry.tool}`;
    case 'connector.login':
      return `${entry.at} ${by} signed ${entry.connector} in at ${entry.issuer}`;
    case 'connector.logout':
      return `${entry.at} ${by} signed ${entry.connector} out`;
    case 'app.login':
      return `${entry.at} ${by} signed ${entry.app} in at ${entry.issuer}`;
    case 'app.logout':
      return `${entry.at} ${by} signed ${entry.app} out of ${entry.issuer}`;
    case 'account.linked':
      return `${entry.at} linked to ${entry.api} as ${entry.label} (endpoint ${entry.endpointId})`;
    case 'account.unlinked':
      return `${entry.at} unlinked from ${entry.api}`;
  }
}

export async function authority(dataRoot: string): Promise<void> {
  await withDaemon(dataRoot, async ({ client }) => {
    let after = 0;
    /** Prints every act after the last one printed, a page at a time,
     *  until a page comes back empty. */
    const print = async () => {
      for (;;) {
        const page = await client.authority(after);
        if (page.length === 0) return;
        for (const entry of page) {
          console.log(`${String(entry.seq).padStart(4)} ${words(entry)}`);
          after = entry.seq;
        }
      }
    };
    await print();
    const stop = new AbortController();
    process.once('SIGINT', () => stop.abort());
    try {
      for await (const event of client.events((await client.hello()).seq, stop.signal)) {
        if (event.type === 'authority.appended' || event.type === 'resync') await print();
      }
    } catch (e) {
      if (!stop.signal.aborted) throw e;
    }
  });
}
