/**
 * The fence on Windows, through Hearthscale's own sandbox helper
 * (`apps/srt-win`). Every fenced process runs as the helper's one
 * sandbox account. The folders a process is given are granted to that
 * account and kept for their owner, so the next process of the same
 * owner starts at once: Windows writes a folder's grant into every file
 * below it, which takes seconds for a project and is paid once per
 * folder. For the same reason commands are not given the home folder.
 * Forgetting an owner takes its folders back wherever no other owner
 * keeps them. No fenced process can open another's, so each keeps its
 * own proxy credential; the firewall lets the account reach nothing but
 * the fence's proxy on loopback.
 *
 * The helper is placed in ProgramData before it runs, because the
 * sandbox account must read it and cannot read the user's profile.
 */
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import {
  link,
  mkdir,
  open,
  readdir,
  readFile,
  rm,
  writeFile,
  type FileHandle,
} from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { sandboxHelperPath } from '../boot/paths.ts';
import { isInsideAny } from '../tools/paths.ts';
import type { FenceFloor, PlatformSandbox, RunPolicy, WrapOptions } from './fence.ts';
import { findBash } from './runs.ts';

const execFileAsync = promisify(execFile);

/** How long giving the folders may take before the process says so. */
const SLOW_KEEP_MS = 2_000;

/** What `srt-win status` answers. */
interface HelperStatus {
  provisioned: boolean;
  proxyPortRange: [number, number];
}

/** One owner's folders as the helper keeps them, under a name that
 *  stays the same for every process of that owner and kind. */
interface Holder {
  name: string;
  read: string[];
  write: string[];
  create: string[];
  denyRead: string[];
  denyWrite: string[];
}

/** Where the sandbox account reads the helpers from. */
function helperDir(): string {
  return join(process.env.ProgramData ?? 'C:\\ProgramData', 'hearthscale');
}

/** The start of a placed helper's file name; the rest is its digest. */
const PLACED = 'srt-win-';

/** The open of a clearing: for reading, shared with no other handle, and
 *  the file removed when the handle closes (libuv's `UV_FS_O_EXLOCK` and
 *  `UV_FS_O_TEMPORARY`, which Node does not name). It fails while another
 *  handle is open on the file or a process runs it. */
const CLEARING = constants.O_RDONLY | 0x1000_0000 | 0x40;

/** This build's helper where the sandbox account reads it, and a handle
 *  held open on it for as long as the fence lives. Node shares every file
 *  it opens for writing and removal, so the hold keeps the file from a
 *  clearing alone: a clearing asks for the file with no other handle. */
interface Placed {
  path: string;
  held: FileHandle;
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest();

/** Opens a file to hold when its bytes have the digest. */
async function hold(path: string, digest: Buffer): Promise<FileHandle | null> {
  const file = await open(path, 'r').catch(() => null);
  if (!file) return null;
  const same = await file.readFile().then(
    (bytes) => sha256(bytes).equals(digest),
    () => false,
  );
  if (same) return file;
  await file.close();
  return null;
}

/** Writes the helper's bytes beside its place and links them in under
 *  its name. A link never replaces a file, so a copy that another fence
 *  of the same build placed at the same moment stays, and is held. From
 *  its creation to its hold the new file always has a handle open, so no
 *  other fence's clearing removes it in between. */
async function writeInto(path: string, bytes: Buffer, digest: Buffer): Promise<FileHandle> {
  await mkdir(helperDir(), { recursive: true });
  const part = `${path.slice(0, -'.exe'.length)}.${randomBytes(4).toString('hex')}.part`;
  const written = await open(part, 'wx');
  try {
    await written.writeFile(bytes);
    await written.sync();
    const linked = await link(part, path).then(
      () => null,
      (e: NodeJS.ErrnoException) => e,
    );
    const held = await hold(path, digest);
    if (held) return held;
    throw linked && linked.code !== 'EEXIST'
      ? linked
      : new Error(`${path}: the placed helper differs from this build's`);
  } finally {
    await written.close();
    await rm(part, { force: true });
  }
}

/** Removes the placed helpers of other builds, and the copies a stopped
 *  placement left, that nothing holds or runs. */
async function clearOthers(own: string): Promise<void> {
  const names = await readdir(helperDir()).catch(() => []);
  for (const name of names) {
    const path = join(helperDir(), name);
    if (path === own || !name.startsWith(PLACED) || !/\.(exe|part)$/.test(name)) continue;
    await open(path, CLEARING).then(
      (file) => file.close(),
      () => undefined,
    );
  }
}

/** Places the helper of this build in ProgramData, under a name that
 *  carries its digest, and holds it: a copy with the same bytes already
 *  there is kept, so a helper that still runs a command is never written
 *  over; the placed helpers of other builds that nothing holds are
 *  removed. Answers the placed helper, or the reason there is none. */
async function placeHelper(): Promise<Placed> {
  const bytes = await readFile(sandboxHelperPath()).catch(() => null);
  if (!bytes) throw new Error('the sandbox helper is not in this build of Hearthscale');
  const digest = sha256(bytes);
  const path = join(helperDir(), `${PLACED}${digest.subarray(0, 8).toString('hex')}.exe`);
  const held = (await hold(path, digest)) ?? (await writeInto(path, bytes, digest));
  await clearOthers(path);
  return { path, held };
}

/** Runs the helper with `input` on its standard input. */
function helperWith(helper: string, args: string[], input: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile(helper, args, { windowsHide: true }, (error, _stdout, stderr) => {
      if (!error) resolve();
      else
        reject(
          new Error(
            `the sandbox helper could not ${args[0]} (exit ${String(error.code)}): ${stderr.trim()}`,
          ),
        );
    });
    child.stdin?.end(input);
  });
}

export class WindowsSandbox implements PlatformSandbox {
  readonly where = 'a sandbox account, file permissions and a network fence';
  readonly keeps =
    'each one keeps the hosts it started with, and reaches the folders given to any of them until their app or conversation is removed';
  readonly reachesHome = false;
  private helper = '';
  private held: FileHandle | null = null;

  constructor(private readonly floor: FenceFloor) {}

  async open(): Promise<number[] | string> {
    const placed = await placeHelper();
    this.helper = placed.path;
    this.held = placed.held;
    const { stdout } = await execFileAsync(this.helper, ['status'], { windowsHide: true });
    const status = JSON.parse(stdout.trim().split('\n').at(-1)!) as HelperStatus;
    if (!status.provisioned) {
      return 'the Windows sandbox is not set up; run the administrator step in Settings';
    }
    const [low, high] = status.proxyPortRange;
    return Array.from({ length: high - low + 1 }, (_, i) => low + i);
  }

  async prepare(): Promise<string | null> {
    return null;
  }

  /** The holders one process's folders are kept under: one per owner,
   *  named by the owner and the process's label, each with the floor's
   *  denies inside what it reaches. The data root is denied as a whole
   *  rather than by its entries: a file the platform saves by a rename is
   *  a new file that inherits its folder's deny and would lose one of its
   *  own, and the folders a process is given inside the root carry grants
   *  of their own, which come first. */
  private holders(policy: RunPolicy, label: string): Holder[] {
    const denied = [
      ...this.floor.denyRead.filter((p) => !isInsideAny(p, [this.floor.dataRoot])),
      this.floor.dataRoot,
    ];
    const byOwner = new Map<
      string,
      { write: Set<string>; read: Set<string>; create: Set<string> }
    >();
    for (const f of policy.folders) {
      const held = byOwner.get(f.owner) ?? {
        write: new Set(),
        read: new Set(),
        create: new Set(),
      };
      for (const p of f.write) held.write.add(p);
      for (const p of f.read) held.read.add(p);
      for (const p of f.create ?? []) held.create.add(p);
      byOwner.set(f.owner, held);
    }
    return [...byOwner].map(([owner, held]) => {
      const write = [...held.write];
      const read = [...held.read].filter((p) => !isInsideAny(p, write));
      const create = [...held.create].filter((p) => !isInsideAny(p, write));
      const reach = [...write, ...read];
      return {
        name: `${owner} ${label}`,
        read,
        write,
        create,
        denyRead: denied.filter((p) => isInsideAny(p, reach)),
        denyWrite: isInsideAny(this.floor.dataRoot, write) ? [this.floor.dataRoot] : [],
      };
    });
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
    const slow = setTimeout(
      () => options.onWait?.('Preparing a folder for the sandbox; each folder is prepared once'),
      SLOW_KEEP_MS,
    );
    try {
      await this.ready(options.label, policy);
    } finally {
      clearTimeout(slow);
    }
    // A folder of the run's own, inside the kept temp folder, holds its
    // home and its temp, so nothing one run leaves in the account's
    // profile reaches the next.
    const own = join(this.floor.tempDir, 'runs', randomBytes(8).toString('hex'));
    await mkdir(join(own, 'tmp'), { recursive: true });
    // Schannel checks a certificate's revocation over a connection of its
    // own, which ignores the proxy and meets the firewall: curl, which
    // reads its home's .curlrc, checks it where it can, and git speaks TLS
    // through OpenSSL, which does not check it.
    await writeFile(join(own, '.curlrc'), 'ssl-revoke-best-effort\n');
    const env: Record<string, string> = {
      ...options.env,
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
      all_proxy: proxy.socks,
      GIT_CONFIG_PARAMETERS:
        "'http.proxyAuthMethod=basic' 'http.sslBackend=openssl' 'safe.directory=*'",
    };
    const argv = [
      this.helper,
      'exec',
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
      release: () => rm(own, { recursive: true, force: true }),
    };
  }

  async ready(label: string, policy: RunPolicy): Promise<void> {
    await helperWith(
      this.helper,
      ['keep'],
      JSON.stringify({ holders: this.holders(policy, label) }),
    );
  }

  async forget(owner: string): Promise<void> {
    await execFileAsync(this.helper, ['forget', '--prefix', `${owner} `, '--prefix', `${owner}/`], {
      windowsHide: true,
    });
  }

  async close(): Promise<void> {
    await this.held?.close();
    this.held = null;
  }
}

/** The one elevated step: makes the sandbox account and the network
 *  fence behind a single administrator prompt. `cancelled` is a choice,
 *  not an error. */
export async function setupWindowsSandbox(): Promise<{ cancelled: boolean; status: string }> {
  if (process.platform !== 'win32') {
    throw new Error('the elevated setup step exists on Windows only');
  }
  const { path: helper, held } = await placeHelper();
  try {
    try {
      await execFileAsync(helper, ['install'], { windowsHide: true });
    } catch (e) {
      const code = (e as { code?: unknown }).code;
      if (code === 10)
        return { cancelled: true, status: 'The administrator prompt was dismissed.' };
      throw new Error(
        `the sandbox set-up failed (exit ${String(code)}): ${(e as { stderr?: string }).stderr?.trim() ?? ''}`,
      );
    }
    const { stdout } = await execFileAsync(helper, ['status'], { windowsHide: true });
    const status = JSON.parse(stdout.trim().split('\n').at(-1)!) as HelperStatus;
    return {
      cancelled: false,
      status: status.provisioned
        ? 'The sandbox account and the network fence are installed.'
        : 'The set-up ran but the sandbox account is still missing.',
    };
  } finally {
    await held.close();
  }
}
