/**
 * The fence: the core computes the policy, the bundled provider
 * (`@anthropic-ai/sandbox-runtime`) only enforces it, and an app never
 * authors one. Two tiers: the quiet tier writes session temp, the app's
 * own data and the run's own folders (a session's read-write roots, a
 * backend's read-write mounts) and reaches no host; the consented tier
 * adds what a card approved for that app. On Windows the write fence is
 * ACL grants stamped at initialisation, so the allow set is session scope
 * and a run denies the part of it that is not its own; off Windows the
 * whole filesystem policy is an argument of each exec. The network
 * allowlist is stamped per run from the calling app's hosts.
 *
 * The probe proves the fence once per boot: a fenced run tries to read
 * the platform keychain and to reach the daemon's port, and the fence is
 * reported as enforced only when both were blocked and both succeed
 * outside the fence.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, posix, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import {
  SandboxManager,
  VENDORED_SRT_WIN_EXE,
  checkWindowsSandboxStatusAsync,
  installWindowsSandboxAsync,
  resolveSrtWin,
  type SandboxRuntimeConfig,
} from '@anthropic-ai/sandbox-runtime';
import type { SandboxReport } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import { isInsideAny } from '../tools/paths.ts';
import { findBash, run, shellQuote } from './runs.ts';

const execFileAsync = promisify(execFile);

/** The quiet tier's wall; a longer command goes to the card. */
export const QUIET_WALL_MS = 10_000;

/** The words a program prints when the file system refused it. */
const DENIED = '(?:Permission denied|Operation not permitted|Read-only file system)';
/** A coreutils refusal that quotes its path: `rm: cannot remove 'x': ...`. */
const QUOTED_DENIAL = new RegExp(`^[\\w.-]+: cannot [a-z ]+ '(.+)': ${DENIED}$`);
/** A shell refusal with a bare path: `bash: line 1: /x/y: ...`. */
const BARE_DENIAL = new RegExp(`^(?:[\\w./-]+: )?(?:line \\d+: )?(.+?): ${DENIED}$`);

/** The trees every local account reads on Windows, where a read grant
 *  for the sandbox account changes nothing. */
const WORLD_READABLE =
  process.platform === 'win32'
    ? [
        process.env.ProgramFiles,
        process.env['ProgramFiles(x86)'],
        process.env.ProgramData,
        process.env.SystemRoot,
      ].filter((p): p is string => typeof p === 'string' && p.length > 0)
    : [];

/** The vendored `apply-seccomp`, which the Linux fence execs by path from
 *  inside the namespace; the unpacked copy beside an archive is the file. */
const APPLY_SECCOMP =
  process.platform === 'linux'
    ? join(
        dirname(dirname(createRequire(import.meta.url).resolve('@anthropic-ai/sandbox-runtime'))),
        'vendor',
        'seccomp',
        process.arch === 'arm64' ? 'arm64' : 'x64',
        'apply-seccomp',
      ).replace(`${sep}app.asar${sep}`, `${sep}app.asar.unpacked${sep}`)
    : null;

/** The broker binary must be readable by the sandbox account before any
 *  ACL grant runs, and the vendored copy inside the user profile is not;
 *  ProgramData is readable by every local user and outside every write
 *  grant, so the binary lives there. */
async function srtWinHome(): Promise<string> {
  const dir = join(process.env.ProgramData ?? 'C:\\ProgramData', 'hearthscale');
  const target = join(dir, 'srt-win.exe');
  const [sourceStat, targetStat] = await Promise.all([
    stat(VENDORED_SRT_WIN_EXE).catch(() => null),
    stat(target).catch(() => null),
  ]);
  if (sourceStat && (!targetStat || targetStat.size !== sourceStat.size)) {
    await mkdir(dir, { recursive: true });
    await copyFile(VENDORED_SRT_WIN_EXE, target);
    return target;
  }
  if (targetStat) return target;
  throw new Error('the sandbox helper binary was not found in this build');
}

export interface FenceOptions {
  dataRoot: string;
  denyRead: string[];
  appsDir: string;
  appDataDir: string;
  /** The keychain service the probe tries to read. */
  keychainService: string;
  /** The daemon's port the probe tries to reach; read when the probe
   *  runs, because the listener binds after the fence is built. */
  daemonPort(): number;
  log: LocalLog;
}

interface SessionSets {
  read: Set<string>;
  write: Set<string>;
}

/** What violation cards approved for one app. */
interface Approved {
  paths: Set<string>;
  hosts: Set<string>;
}

type Try = SandboxReport['tries']['keychain'];

export class Fence {
  private report: SandboxReport | null = null;
  private readonly session: SessionSets = { read: new Set(), write: new Set() };
  /** What violation cards approved, per app; the allow set holds the
   *  folders, and every other app's run denies them. */
  private readonly approved = new Map<string, Approved>();
  private stampedHosts: string[] = [];
  private initialized = false;
  private dirty = false;
  /** The session's changes and the starts of long-lived hosts, one at a
   *  time: on Windows a change takes every grant away while it runs, so
   *  no host starts during one. */
  private queue: Promise<void> = Promise.resolve();
  private srtWinPath: string | null = null;
  /** Folders stamped for a run, dropped from the sets once deleted. */
  private readonly granted = new Set<string>();

  constructor(private readonly options: FenceOptions) {}

  /** The session temp folder fenced runs may write. */
  get tempDir(): string {
    return join(tmpdir(), 'hearthscale-sandbox');
  }

  /** Probes once and caches; the status is shown verbatim in Settings. */
  async probe(): Promise<SandboxReport> {
    if (this.report) return this.report;
    this.report = await this.probeNow();
    return this.report;
  }

  status(): SandboxReport {
    return (
      this.report ?? {
        enforced: false,
        status: 'The fence has not been probed.',
        tries: { keychain: 'untested', port: 'untested', node: 'untested' },
      }
    );
  }

  enforced(): boolean {
    return this.report?.enforced === true;
  }

  /** Whether an app host can run inside the fence: the fence is enforced
   *  and the Node binary ran inside it. */
  hostable(): boolean {
    return this.enforced() && this.report?.tries.node === 'ran';
  }

  private async probeNow(): Promise<SandboxReport> {
    const none = (status: string): SandboxReport => ({
      enforced: false,
      status,
      tries: { keychain: 'untested', port: 'untested', node: 'untested' },
    });
    if (process.platform === 'win32') {
      try {
        const srtWin = resolveSrtWin({ path: await srtWinHome() });
        const status = await checkWindowsSandboxStatusAsync({ srtWin });
        if (!status.user.provisioned) {
          return none('The Windows sandbox is not set up. Run the administrator step in Settings.');
        }
        // A daemon that died mid-run left its per-exec deny ACEs on the
        // trees it fenced; the helper prunes dead holders and drops what
        // they stamped, or every later consented write fails.
        await execFileAsync(srtWin.exe, [...srtWin.prependArgs, 'acl', 'recover']);
        await this.ensureSession();
      } catch (e) {
        return none(
          `The Windows sandbox is not active: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    } else {
      if (!SandboxManager.isSupportedPlatform()) {
        return none('This platform has no sandbox provider; every shell command asks.');
      }
      const check = await SandboxManager.checkDependenciesAsync();
      if (check.errors.length > 0) {
        return none(`Not enforced, so every shell command asks: ${check.errors.join('; ')}`);
      }
      try {
        await this.ensureSession();
      } catch (e) {
        return none(
          `Not enforced, so every shell command asks: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    return this.prove();
  }

  /** The keychain try and the port try, each as a shell line that prints
   *  `keychain:` or `port:` followed by `reachable` or `blocked`. The port
   *  is reachable only on an HTTP 200: a fence's proxy answers a refusal
   *  with its own status, which curl does not count as a failure. */
  private tries(): { keychain: string | null; port: string } {
    const port = `if [ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:${this.options.daemonPort()}/hello)" = "200" ]; then echo port:reachable; else echo port:blocked; fi`;
    const service = this.options.keychainService.replace(/'/g, `'\\''`);
    let keychain: string | null = null;
    if (process.platform === 'win32') {
      // The credential's target is `<account>.<service>`; MSYS would
      // otherwise rewrite `/list` into a path.
      keychain = `if MSYS_NO_PATHCONV=1 cmdkey /list 2>/dev/null | grep -qF 'bootstrap.${service}'; then echo keychain:reachable; else echo keychain:blocked; fi`;
    } else if (process.platform === 'darwin') {
      keychain = `if security find-generic-password -s '${service}' >/dev/null 2>&1; then echo keychain:reachable; else echo keychain:blocked; fi`;
    } else if (process.platform === 'linux') {
      keychain = `if command -v secret-tool >/dev/null 2>&1; then if secret-tool lookup service '${service}' >/dev/null 2>&1; then echo keychain:reachable; else echo keychain:blocked; fi; fi`;
    }
    return { keychain, port };
  }

  /** Runs both tries outside the fence, then inside it. A try that does
   *  not reach its target outside the fence proves nothing and stays
   *  untested. */
  private async prove(): Promise<SandboxReport> {
    const tries = this.tries();
    const script = [tries.keychain, tries.port].filter(Boolean).join('\n');
    const parse = (output: string): { keychain: Try; port: Try } => {
      const read = (key: string): Try => {
        const m = output.match(new RegExp(`${key}:(reachable|blocked)`));
        return m ? (m[1] as Try) : 'untested';
      };
      return { keychain: read('keychain'), port: read('port') };
    };
    await mkdir(this.tempDir, { recursive: true });
    const plain = await run({
      argv: [findBash(), '-c', script],
      env: process.env,
      cwd: this.tempDir,
      wallMs: QUIET_WALL_MS,
      maxBytes: 8_000,
      signal: new AbortController().signal,
    });
    const outside = parse(plain.output);
    let fenced: RunOutcomeLike;
    try {
      const wrapped = await this.wrap(script, {
        cwd: this.tempDir,
        app: 'probe',
        tier: 'quiet',
        own: [],
      });
      fenced = await run({
        argv: wrapped.argv,
        env: wrapped.env,
        cwd: this.tempDir,
        wallMs: QUIET_WALL_MS,
        maxBytes: 8_000,
        signal: new AbortController().signal,
      });
    } catch (e) {
      return {
        enforced: false,
        status: `Not enforced, so every shell command asks: the fenced probe did not start (${e instanceof Error ? e.message : String(e)})`,
        tries: { keychain: 'untested', port: 'untested', node: 'untested' },
      };
    }
    if (fenced.wallTimedOut) {
      return {
        enforced: false,
        status: 'Not enforced, so every shell command asks: the fenced probe did not finish.',
        tries: { keychain: 'untested', port: 'untested', node: 'untested' },
      };
    }
    const inside = parse(fenced.output);
    const keychain: Try = outside.keychain === 'reachable' ? inside.keychain : 'untested';
    const port: Try = outside.port === 'reachable' ? inside.port : 'untested';
    const enforced = keychain === 'blocked' && port === 'blocked';
    const node = enforced ? await this.nodeTry() : 'untested';
    const where =
      process.platform === 'win32'
        ? 'a dedicated sandbox account, filesystem ACLs and a network fence'
        : process.platform === 'darwin'
          ? 'macOS sandbox-exec'
          : 'bubblewrap and seccomp';
    const words = (t: Try) =>
      t === 'blocked' ? 'blocked' : t === 'reachable' ? 'REACHABLE' : 'untested';
    return {
      enforced,
      status: enforced
        ? `Enforced through ${where}: a fenced command cannot read the keychain or reach the platform.${node === 'ran' ? ' App backends run inside it.' : ' App backends cannot run inside it, so an app that needs the network is unavailable.'}`
        : `Not enforced, so every shell command asks: keychain ${words(keychain)}, platform port ${words(port)}.`,
      tries: { keychain, port, node },
    };
  }

  /** Whether the Node binary the daemon runs on starts inside the fence,
   *  which is what an app host needs. Its folder joins the read set. */
  private async nodeTry(): Promise<SandboxReport['tries']['node']> {
    const node = process.execPath;
    this.grantRead(dirname(node));
    try {
      // The fence forwards no environment, so the switch that makes the
      // Electron binary run as Node rides inside the command.
      const asNode = process.env.ELECTRON_RUN_AS_NODE ? 'ELECTRON_RUN_AS_NODE=1 ' : '';
      const wrapped = await this.wrap(
        `${asNode}${shellQuote(node)} --preserve-symlinks-main -e 'process.exit(0)'`,
        { cwd: this.tempDir, app: 'probe', tier: 'quiet', own: [] },
      );
      const outcome = await run({
        argv: wrapped.argv,
        env: wrapped.env,
        cwd: this.tempDir,
        wallMs: QUIET_WALL_MS,
        maxBytes: 8_000,
        signal: new AbortController().signal,
      });
      if (outcome.code === 0) return 'ran';
      await this.options.log.write(
        'fence',
        'warn',
        `the Node binary did not run inside the fence (exit ${outcome.code}${outcome.wallTimedOut ? ', wall' : ''}): ${outcome.output.replace(/\s+/g, ' ').slice(0, 300)}`,
      );
      return 'failed';
    } catch (e) {
      await this.options.log.write(
        'fence',
        'warn',
        `the Node try did not start: ${e instanceof Error ? e.message : String(e)}`,
      );
      return 'failed';
    }
  }

  /** A folder every fenced run may read from now on. A folder every
   *  local account already reads is left alone: stamping a grant there
   *  needs an administrator and buys nothing. */
  private grantRead(dir: string): void {
    if (this.session.read.has(dir) || isInsideAny(dir, WORLD_READABLE)) return;
    this.session.read.add(dir);
    this.dirty = true;
  }

  /** Starts a long-lived host for one app inside the fence: it reads its
   *  program, its package and its read-only mounts, writes its own data
   *  folder and its read-write mounts, and reaches its own hosts. `start`
   *  launches the wrapped command and resolves once the host answered;
   *  the session does not change until then. On Windows every fenced
   *  process runs as the one sandbox account, so a deny stamped for a
   *  host would bind every other run for as long as the host lives; the
   *  host's writes are held to its own folders by Node's permission model
   *  instead. */
  async startHost<T>(
    command: string,
    opts: { app: string; read: string[]; write: string[]; hosts: string[] },
    start: (launch: { argv: string[]; env: NodeJS.ProcessEnv }) => Promise<T>,
  ): Promise<T> {
    for (const dir of opts.read) this.grantRead(dir);
    for (const dir of opts.write) this.grantWrite(dir);
    if (process.platform === 'win32') await this.pruneGranted();
    return this.enqueue(async () => {
      await this.apply(opts.hosts);
      const override =
        process.platform === 'win32' ? undefined : this.posixPolicy([...opts.write, this.tempDir]);
      const { argv, env } = await SandboxManager.wrapWithSandboxArgv(
        command,
        findBash(),
        override,
        undefined,
        opts.write[0] ?? this.tempDir,
        { commandId: randomUUID(), commandText: `host ${opts.app}` },
      );
      return start({ argv, env: { ...process.env, ...env } });
    });
  }

  private enqueue<T>(step: () => Promise<T>): Promise<T> {
    const next = this.queue.then(step, step);
    this.queue = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  /** Folders that are gone from the session's sets: the next stamp
   *  writes them again when a start names them. */
  forget(dirs: string[]): void {
    for (const dir of dirs) {
      if (!this.session.read.delete(dir) && !this.session.write.delete(dir)) continue;
      this.session.write.delete(dir);
      this.granted.delete(dir);
      this.dirty = true;
    }
  }

  /** A card approval widens what one app's consented runs may write and
   *  reach. Approving a file grants its containing folder. */
  approve(app: string, paths: string[], hosts: string[]): void {
    const held = this.approvedFor(app);
    for (const p of paths) {
      const dir = looksLikeDir(p) ? p : dirname(p);
      held.paths.add(dir);
      this.grantWrite(dir);
    }
    for (const h of hosts) held.hosts.add(h);
    if (hosts.length > 0) this.dirty = true;
  }

  private approvedFor(app: string): Approved {
    let held = this.approved.get(app);
    if (!held) {
      held = { paths: new Set(), hosts: new Set() };
      this.approved.set(app, held);
    }
    return held;
  }

  /** A folder joins the session's write set, so a run whose own set holds
   *  it may write it. */
  private grantWrite(dir: string): void {
    this.granted.add(dir);
    if (this.session.read.has(dir) && this.session.write.has(dir)) return;
    this.session.read.add(dir);
    this.session.write.add(dir);
    this.dirty = true;
  }

  private async pruneGranted(): Promise<void> {
    for (const dir of this.granted) {
      const exists = await stat(dir)
        .then(() => true)
        .catch(() => false);
      if (exists) continue;
      this.granted.delete(dir);
      this.session.read.delete(dir);
      this.session.write.delete(dir);
      this.dirty = true;
    }
  }

  private async ensureSession(own: string[] = [], hosts: string[] = []): Promise<void> {
    const win = process.platform === 'win32';
    if (win) {
      // A folder that does not exist holds no grant; the run cannot make
      // it either, so nothing is made on its behalf.
      for (const dir of own) if (existsSync(dir)) this.grantWrite(dir);
      await this.pruneGranted();
    }
    return this.enqueue(() => this.apply(hosts));
  }

  /** Applies the session's sets and the hosts, when either changed since
   *  the last step. The sets a step applies are the ones it reads when it
   *  begins; a folder added while it runs marks them for the next step.
   *  On Windows the file grants take effect only at initialize. */
  private async apply(hosts: string[]): Promise<void> {
    const win = process.platform === 'win32';
    const hostsChanged = hosts.join('\n') !== this.stampedHosts.join('\n');
    if (this.initialized && !this.dirty && !hostsChanged) return;
    const changed = this.dirty;
    this.dirty = false;
    try {
      await mkdir(this.tempDir, { recursive: true });
      this.stampedHosts = hosts;
      const config = await this.buildConfig();
      if (!this.initialized) {
        await SandboxManager.initialize(config, undefined, true);
      } else if (win && changed) {
        await SandboxManager.reset();
        await SandboxManager.initialize(config, undefined, true);
      } else {
        SandboxManager.updateConfig(config);
      }
      this.initialized = true;
    } catch (e) {
      this.dirty = true;
      throw e;
    }
  }

  private async buildConfig(): Promise<SandboxRuntimeConfig> {
    this.srtWinPath ??= process.platform === 'win32' ? await srtWinHome() : null;
    const allowRead = [...new Set([...this.session.read, ...this.session.write])];
    const allowWrite = [...new Set([...this.session.write, this.tempDir, this.options.appDataDir])];
    // On Windows every deny is a stamped ACE over a whole tree and the
    // account starts with no reach at all, so only denies that carve an
    // allowed tree are stamped.
    const win = process.platform === 'win32';
    const allows = [...new Set([...allowRead, ...allowWrite])];
    const denyRead = win
      ? this.options.denyRead.filter((d) => isInsideAny(d, allows))
      : [...this.options.denyRead];
    const denyWrite = [this.options.dataRoot, this.options.appsDir].filter(
      (d) => !win || isInsideAny(d, allows),
    );
    return {
      network: { allowedDomains: [...this.stampedHosts], deniedDomains: [] },
      filesystem: { denyRead, allowRead, allowWrite, denyWrite },
      ...(this.srtWinPath && { windows: { srtWin: { path: this.srtWinPath } } }),
      ...(APPLY_SECCOMP && { seccomp: { applyPath: APPLY_SECCOMP } }),
    };
  }

  private posixPolicy(allowWrite: string[]): Partial<SandboxRuntimeConfig> {
    return {
      filesystem: {
        denyRead: [...this.options.denyRead],
        allowRead: [...new Set([...this.session.read, ...allowWrite])],
        allowWrite,
        denyWrite: [this.options.dataRoot, this.options.appsDir],
      },
    };
  }

  /** The policy of one run that writes its own folders and nothing else.
   *  On Windows the allow set is session-wide, so the run denies what of
   *  it is not its own; only folders that exist are denied, because a
   *  deny of a missing path would make the path. */
  private policy(own: string[]): Partial<SandboxRuntimeConfig> {
    if (process.platform !== 'win32') return this.posixPolicy(own);
    const denyWrite = [...this.session.write, this.options.appDataDir].filter(
      (p) => !isInsideAny(p, own) && existsSync(p),
    );
    return { filesystem: { denyRead: [], allowWrite: [], denyWrite } };
  }

  /** The folders a run of a tier writes: temp, the app's own data, the
   *  run's own folders, and in the consented tier what cards approved for
   *  the app. */
  ownOf(app: string, tier: 'quiet' | 'consented', own: string[]): string[] {
    return [
      this.tempDir,
      join(this.options.appDataDir, app),
      ...own,
      ...(tier === 'consented' ? [...this.approvedFor(app).paths] : []),
    ];
  }

  /** Wraps one command for a tier; `own` is the run's own folders, and
   *  `commandId` keys its violations. */
  async wrap(
    command: string,
    opts: { cwd: string; app: string; tier: 'quiet' | 'consented'; own: string[] },
  ): Promise<{ argv: string[]; env: NodeJS.ProcessEnv; commandId: string }> {
    const hosts = opts.tier === 'consented' ? [...this.approvedFor(opts.app).hosts] : [];
    const own = this.ownOf(opts.app, opts.tier, opts.own);
    if (!isInsideAny(opts.cwd, own)) this.grantRead(opts.cwd);
    await this.ensureSession(own, hosts);
    const commandId = randomUUID();
    const override = this.policy(own);
    const { argv, env } = await SandboxManager.wrapWithSandboxArgv(
      command,
      findBash(),
      override,
      undefined,
      opts.cwd,
      { commandId, commandText: command },
    );
    return { argv, env: { ...process.env, ...env }, commandId };
  }

  /** The denied paths and hosts one run tripped over, from the provider's
   *  violation store and the denial lines the process printed, with those
   *  lines. A path inside the run's own write set or inside the data root
   *  is a plain error of the program, not the fence's, and is left out. */
  violationsFor(
    commandId: string,
    stderr: string,
    cwd: string,
    own: string[],
  ): { paths: string[]; hosts: string[]; lines: string[] } {
    const paths = new Set<string>();
    const hosts = new Set<string>();
    const lines: string[] = [];
    const floor = [this.options.dataRoot, this.options.appsDir];
    const addPath = (raw: string): boolean => {
      const trimmed = fromPosix(raw.trim());
      if (!trimmed) return false;
      const path = !isAbsoluteLike(trimmed)
        ? resolve(cwd, trimmed)
        : trimmed.startsWith('/')
          ? posix.normalize(trimmed)
          : resolve(trimmed);
      if (isInsideAny(path, own) || isInsideAny(path, floor)) return false;
      paths.add(path);
      return true;
    };
    for (const v of SandboxManager.getSandboxViolationStore().getViolationsForCommand(commandId)) {
      const host = v.line.match(
        /(?:network-outbound|host|domain|connect(?:ion)? to)[ :]+([a-z0-9.-]+\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+)(?::\d+)?/i,
      );
      if (host) {
        hosts.add(host[1]!);
        lines.push(v.line);
        continue;
      }
      const path = v.line.match(/((?:[A-Za-z]:)?[\\/][^\s'"`]+)/);
      if (path && addPath(path[1]!)) lines.push(v.line);
    }
    for (const raw of stderr.split('\n')) {
      const line = raw.trim();
      const quoted = QUOTED_DENIAL.exec(line);
      const bare = line.includes("'") ? null : BARE_DENIAL.exec(line);
      const candidate = quoted?.[1] ?? bare?.[1];
      if (candidate && addPath(candidate)) lines.push(line);
    }
    return { paths: [...paths], hosts: [...hosts], lines };
  }

  async close(): Promise<void> {
    if (this.initialized) await SandboxManager.reset().catch(() => {});
  }
}

interface RunOutcomeLike {
  output: string;
  wallTimedOut: boolean;
}

function isAbsoluteLike(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/');
}

/** Git Bash's `/c/Users/x` back to `C:\Users\x` so it resolves. */
function fromPosix(p: string): string {
  const m = p.match(/^\/([a-z])\/(.*)$/i);
  return m ? `${m[1]!.toUpperCase()}:\\${m[2]!.replace(/\//g, '\\')}` : p;
}

/** Whether a violation path is a directory: it exists as one, or it has
 *  no extension, because a write's target usually does not exist yet. */
function looksLikeDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return extname(p) === '';
  }
}

/** The one elevated step: provisions the sandbox account and the network
 *  fence behind a single UAC prompt. `cancelled` is a choice, not an
 *  error. */
export async function setupWindowsSandbox(): Promise<{ cancelled: boolean; status: string }> {
  if (process.platform !== 'win32') {
    throw new Error('the elevated setup step exists on Windows only');
  }
  let result;
  try {
    result = await installWindowsSandboxAsync({
      srtWin: resolveSrtWin({ path: await srtWinHome() }),
    });
  } catch (e) {
    if (e instanceof Error && 'code' in e && e.code === 'install_timeout') {
      return { cancelled: true, status: 'The administrator prompt was not answered.' };
    }
    throw e;
  }
  if (result.cancelled)
    return { cancelled: true, status: 'The administrator prompt was dismissed.' };
  return {
    cancelled: false,
    status: result.user.provisioned
      ? 'The sandbox account and the network fence are installed.'
      : 'The install ran but the sandbox account is still missing.',
  };
}
