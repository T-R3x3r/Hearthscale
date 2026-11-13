/**
 * A scratch platform daemon for one trial: the platform's build serving a
 * fresh data root, reaching the person's own Server on its loopback port,
 * and reached the way the desktop client reaches it (the bootstrap token
 * from the OS keychain, a registered attachment, the typed client).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { endTree, platformProgram, repo, requireFrom } from './repo.ts';
import { connect, register, type Client } from '../../../packages/client/src/index.ts';
import type { Entry, Session } from '../../../packages/contract/src/index.ts';

/** The OS keychain, through the binding the desktop client uses. */
export const keyring = requireFrom('apps/desktop')('@napi-rs/keyring') as {
  Entry: new (
    service: string,
    account: string,
  ) => { getPassword(): string | null; deletePassword(): boolean };
  findCredentials(service: string): { account: string; password: string }[];
};

/** A loopback port nothing listens on: the catalogue and the account
 *  service a scratch daemon would otherwise reach on the network. */
export const CLOSED_URL = 'http://127.0.0.1:9';

const LISTENING = /hearthp listening on 127\.0\.0\.1:(\d+)/;
const DATA_ROOT = /data root (.+)$/m;

const platformService = (dataRoot: string) => `hearthscale-platform (${dataRoot})`;
const appsService = (dataRoot: string) => `hearthscale-apps (${dataRoot})`;

function forgetSecrets(dataRoot: string): void {
  for (const service of [platformService(dataRoot), appsService(dataRoot)]) {
    for (const { account } of keyring.findCredentials(service)) {
      try {
        new keyring.Entry(service, account).deletePassword();
      } catch {
        // Already gone.
      }
    }
  }
}

export interface Daemon {
  url: string;
  dataRoot: string;
  client: Client;
  /** Everything the daemon printed. */
  output: string[];
  process: ChildProcess;
  /** Every conversation of the daemon, helpers included, with its log. */
  logs(): Promise<{ session: Session; entries: Entry[] }[]>;
  /** Shuts the daemon down and removes its keychain entries; the caller
   *  removes the folder it named. */
  stop(): Promise<void>;
}

/** The variables the platform reads the person's home folder and the
 *  temporary folder from, set to `home` and `temp`; the fence makes each
 *  command's own folder in the temporary one. On Linux the Server's folder
 *  lies under the home by default, so `XDG_DATA_HOME` keeps naming the
 *  real one. */
function scratchVariables(home: string, temp: string): Record<string, string> {
  return {
    USERPROFILE: home,
    HOME: home,
    TEMP: temp,
    TMP: temp,
    ...(process.platform === 'linux' && {
      XDG_DATA_HOME: process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'),
    }),
  };
}

/** Starts the daemon on `<base>/platform`, with `<base>/home` as the
 *  person's home folder and `<base>/temp` as the temporary folder. The
 *  bench's attachment runs no page commands with `commands` false, so a
 *  desktop client that reads a conversation runs them. */
export async function startDaemon(base: string, commands: boolean): Promise<Daemon> {
  const dataRoot = join(base, 'platform');
  const home = join(base, 'home');
  const temp = join(base, 'temp');
  await mkdir(home, { recursive: true });
  await mkdir(temp, { recursive: true });
  const child = spawn(
    platformProgram(),
    ['serve', '--data-root', dataRoot, '--port', '0', '--dev'],
    {
      cwd: repo,
      env: {
        ...process.env,
        ...scratchVariables(home, temp),
        HEARTHSCALE_MARKET_URL: `${CLOSED_URL}/api/market`,
        HEARTHSCALE_API: CLOSED_URL,
        HEARTHSCALE_DATA_ROOT: dataRoot,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  const output: string[] = [];
  const started = new Promise<{ port: number; root: string }>((resolve, reject) => {
    let seen = '';
    const deadline = setTimeout(
      () => reject(new Error(`the daemon did not listen in 60 s:\n${output.join('')}`)),
      60_000,
    );
    child.stdout!.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      output.push(text);
      seen += text;
      const port = LISTENING.exec(seen);
      const root = DATA_ROOT.exec(seen);
      if (port && root) {
        clearTimeout(deadline);
        resolve({ port: Number(port[1]), root: root[1]!.trim() });
      }
    });
    child.stderr!.on('data', (chunk: Buffer) => output.push(chunk.toString('utf8')));
    child.once('exit', (code) => {
      clearTimeout(deadline);
      reject(new Error(`the daemon exited with ${code} before it listened:\n${output.join('')}`));
    });
  });
  const { root, url, token } = await (async () => {
    const { port, root } = await started;
    const url = `http://127.0.0.1:${port}`;
    const bootstrap = new keyring.Entry(platformService(root), 'bootstrap').getPassword();
    if (!bootstrap) throw new Error(`no bootstrap token for ${root} in the keychain`);
    const { token } = await register(url, bootstrap, { commands });
    return { root, url, token };
  })().catch(async (e: unknown) => {
    await endTree(child);
    forgetSecrets(dataRoot);
    throw e;
  });
  const client = connect({ url, token });

  // The daemon ends an attachment that holds no event stream.
  const held = new AbortController();
  const holding = (async () => {
    try {
      for await (const event of client.events((await client.hello()).seq, held.signal)) {
        void event;
      }
    } catch {
      // Aborted at stop.
    }
  })();

  // `spawnedBy` absent lists the top-level conversations, and empty the helpers.
  const list = async (query: string) => {
    const res = await fetch(`${url}/sessions${query}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok)
      throw new Error(`GET /sessions${query} answered ${res.status}: ${await res.text()}`);
    return (await res.json()) as Session[];
  };
  const logs = async () => {
    const sessions = [...(await list('')), ...(await list('?spawnedBy='))];
    return Promise.all(
      sessions.map(async (session) => ({
        session,
        entries: await client.sessions.entries(session.id),
      })),
    );
  };

  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      await client.shutdown().catch(() => {});
      const timer = setTimeout(() => void endTree(child), 30_000);
      await exited;
      clearTimeout(timer);
    }
    held.abort();
    await holding;
    forgetSecrets(root);
  };

  return { url, dataRoot: root, client, output, process: child, logs, stop };
}
