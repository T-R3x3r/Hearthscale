/**
 * `hearthscale connector login <id>`: the surface's half of a connector
 * sign-in on a computer with no window. This process owns the loopback
 * listener and opens the browser; the daemon owns discovery, the
 * verifier and the redemption. A server that offers the device grant
 * prints the code to type instead, and the daemon finishes on its own.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { withDaemon } from './daemon.ts';

const CALLBACK_WAIT_MS = 10 * 60_000;

/** Hands an https address to the desktop's browser, with no shell that
 *  could read a character of the address as its own. The address is also
 *  printed, so a shell with no desktop can be followed by hand. */
function openInBrowser(url: string): void {
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

export async function connectorLogin(dataRoot: string, id: string): Promise<void> {
  await withDaemon(dataRoot, async ({ client }) => {
    const listener = createServer();
    const port = await new Promise<number>((resolvePort) => {
      listener.listen(0, '127.0.0.1', () => {
        resolvePort((listener.address() as { port: number }).port);
      });
    });
    try {
      const started = await client.connectors.login(id, `http://127.0.0.1:${port}/callback`);
      if (started.kind === 'device') {
        console.log(`open ${started.verificationUri} and enter the code ${started.userCode}`);
        console.log('the daemon finishes the sign-in when the server confirms the code');
        return;
      }
      console.log(`sign in at ${started.authorizationUrl}`);
      openInBrowser(started.authorizationUrl);
      const callback = await new Promise<{
        code?: string;
        state?: string;
        iss?: string;
        error?: string;
      } | null>((resolveCallback) => {
        const deadline = setTimeout(() => resolveCallback(null), CALLBACK_WAIT_MS);
        listener.on('request', (req, res) => {
          const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
          if (url.pathname !== '/callback') {
            res.statusCode = 404;
            res.end();
            return;
          }
          const param = (name: string) =>
            url.searchParams.has(name) ? { [name]: url.searchParams.get(name)! } : {};
          res.end(
            url.searchParams.has('error')
              ? 'The sign-in did not finish. You can return to Hearthscale.'
              : 'Signed in. You can return to Hearthscale.',
          );
          clearTimeout(deadline);
          resolveCallback({
            ...param('code'),
            ...param('state'),
            ...param('iss'),
            ...param('error'),
          });
        });
      });
      if (!callback) throw new Error('the browser never came back');
      await client.connectors.finishLogin(started.loginId, callback);
      console.log(`${id} is signed in`);
    } finally {
      listener.close();
    }
  });
}
