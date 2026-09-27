/**
 * The fence on Windows, through Hearthscale's own sandbox helper
 * (`apps/srt-win`). A run leases one account of the helper's pool of
 * eight for its life, and its folders are granted to that account alone
 * while it runs; with every account leased, the next run waits for one. An
 * app host runs as the helper's host account, held to its own folders by
 * Node's permission model. No fenced process can open another's, so each
 * keeps its own proxy credential; the firewall lets the accounts reach
 * nothing but the fence's proxy on loopback.
 *
 * The helper is copied into ProgramData before it runs, because the
 * sandbox accounts must read it and cannot read the user's profile.
 */
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { sandboxHelperPath } from '../boot/paths.ts';
import { isInsideAny } from '../tools/paths.ts';
import type { FenceFloor, PlatformSandbox, RunPolicy, WrapOptions } from './fence.ts';
import { findBash } from './runs.ts';

const execFileAsync = promisify(execFile);

/** The helper's pool, and the account app hosts share. */
const POOL = Array.from({ length: 8 }, (_, i) => `hs-sandbox-${i + 1}`);
const HOST_ACCOUNT = 'hs-sandbox-host';

/** What `srt-win status` answers. */
interface HelperStatus {
  accounts: { provisioned: boolean; host: boolean; pool: number };
  proxyPortRange: [number, number];
}

/** Where the sandbox accounts read the helper from. */
function helperHome(): string {
  return join(process.env.ProgramData ?? 'C:\\ProgramData', 'hearthscale', 'srt-win.exe');
}

const digest = async (path: string) =>
  createHash('sha256')
    .update(await readFile(path))
    .digest('hex');

/** Copies the helper of this build into ProgramData when the copy there
 *  differs; the path of the copy, or the reason there is none. */
async function placeHelper(): Promise<string> {
  const source = sandboxHelperPath();
  const target = helperHome();
  const built = await digest(source).catch(() => null);
  if (!built) throw new Error('the sandbox helper is not in this build of Hearthscale');
  const placed = await digest(target).catch(() => null);
  if (placed !== built) {
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
  }
  return target;
}

export class WindowsSandbox implements PlatformSandbox {
  readonly where = 'sandbox accounts of their own, file permissions and a network fence';
  private helper = '';
  private readonly leased = new Set<string>();
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly floor: FenceFloor) {}

  async open(): Promise<number[] | string> {
    this.helper = await placeHelper();
    const { stdout } = await execFileAsync(this.helper, ['status'], { windowsHide: true });
    const status = JSON.parse(stdout.trim().split('\n').at(-1)!) as HelperStatus;
    if (!status.accounts.provisioned) {
      return 'the Windows sandbox is not set up; run the administrator step in Settings';
    }
    const [low, high] = status.proxyPortRange;
    return Array.from({ length: high - low + 1 }, (_, i) => low + i);
  }

  /** Settles what a helper that ended without cleaning up left stamped. */
  async prepare(): Promise<string | null> {
    await execFileAsync(this.helper, ['acl', 'recover'], { windowsHide: true });
    return null;
  }

  /** A pool account for one run, waiting for one when all are leased. */
  private async lease(onWait?: (words: string) => void): Promise<string> {
    for (;;) {
      const free = POOL.find((name) => !this.leased.has(name));
      if (free) {
        this.leased.add(free);
        return free;
      }
      onWait?.('Waiting for a free sandbox account');
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
  }

  private giveBack(account: string): void {
    this.leased.delete(account);
    this.waiting.shift()?.();
  }

  /** The helper starts in the folder its own process starts in, so the
   *  working folder reaches it through the spawn. */
  async wrap(
    command: string,
    _cwd: string,
    policy: RunPolicy,
    proxy: { http: string; socks: string },
    options: WrapOptions,
  ) {
    const account = options.host ? HOST_ACCOUNT : await this.lease(options.onWait);
    // A folder of the run's own holds its home and its temp, so nothing
    // one run leaves in the account's profile reaches the next.
    const own = join(this.floor.tempDir, 'runs', randomBytes(8).toString('hex'));
    try {
      await mkdir(join(own, 'tmp'), { recursive: true });
    } catch (e) {
      if (!options.host) this.giveBack(account);
      throw e;
    }
    const write = [own, ...policy.write];
    const read = policy.read.filter((p) => !isInsideAny(p, write));
    const reach = [...write, ...read];
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? '',
      PATHEXT: process.env.PATHEXT ?? '',
      HOME: own,
      USERPROFILE: own,
      TEMP: join(own, 'tmp'),
      TMP: join(own, 'tmp'),
      HTTP_PROXY: proxy.http,
      HTTPS_PROXY: proxy.http,
      http_proxy: proxy.http,
      https_proxy: proxy.http,
      ALL_PROXY: proxy.socks,
      GIT_CONFIG_PARAMETERS: "'http.proxyAuthMethod=basic' 'safe.directory=*'",
    };
    const argv = [
      this.helper,
      'exec',
      '--account',
      account,
      ...(options.host ? [] : ['--lease']),
      ...read.flatMap((p) => ['--grant-read', p]),
      ...write.flatMap((p) => ['--grant-write', p]),
      ...this.floor.denyRead
        .filter((p) => isInsideAny(p, reach))
        .flatMap((p) => ['--deny-read', p]),
      ...[this.floor.dataRoot, this.floor.appsDir]
        .filter((p) => isInsideAny(p, write))
        .flatMap((p) => ['--deny-write', p]),
      ...Object.entries(env).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
      '--quiet',
      '--',
      findBash(),
      '-c',
      command,
    ];
    return {
      argv,
      env: process.env,
      lines: () => [],
      release: async () => {
        if (!options.host) this.giveBack(account);
        await rm(own, { recursive: true, force: true });
      },
    };
  }

  async close(): Promise<void> {}
}

/** The one elevated step: makes the sandbox accounts and the network
 *  fence behind a single administrator prompt. `cancelled` is a choice,
 *  not an error. */
export async function setupWindowsSandbox(): Promise<{ cancelled: boolean; status: string }> {
  if (process.platform !== 'win32') {
    throw new Error('the elevated setup step exists on Windows only');
  }
  const helper = await placeHelper();
  try {
    await execFileAsync(helper, ['install'], { windowsHide: true });
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    if (code === 10) return { cancelled: true, status: 'The administrator prompt was dismissed.' };
    throw new Error(
      `the sandbox set-up failed (exit ${String(code)}): ${(e as { stderr?: string }).stderr?.trim() ?? ''}`,
    );
  }
  const { stdout } = await execFileAsync(helper, ['status'], { windowsHide: true });
  const status = JSON.parse(stdout.trim().split('\n').at(-1)!) as HelperStatus;
  return {
    cancelled: false,
    status: status.accounts.provisioned
      ? 'The sandbox accounts and the network fence are installed.'
      : 'The set-up ran but the sandbox accounts are still missing.',
  };
}
