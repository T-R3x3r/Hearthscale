/**
 * The sandbox (`docs/PLATFORM.md` §9): the host computes the policy, the
 * bundled provider (`@anthropic-ai/sandbox-runtime`) only enforces it,
 * and an app never authors one.
 *
 * On Windows the write fence is ACL grants stamped at initialization, so
 * the allow set is session scope and a run may only deny inside it. Off
 * Windows the whole filesystem policy is an argument of the exec, so
 * each run carries its own and nothing is stamped. Either way the quiet
 * tier writes only session temp and the app's own data, and a consented
 * run drops the write denials the card approved. Network is session
 * level on every platform — the proxy's filter reads the session
 * configuration and never sees a per-run override — and starts empty; a
 * host reaches an agent only after a violation card is approved, which
 * adds it.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { dirname, extname, join, posix, resolve, sep } from 'node:path';
import {
  SandboxManager,
  VENDORED_SRT_WIN_EXE,
  checkWindowsSandboxStatusAsync,
  installWindowsSandboxAsync,
  resolveSrtWin,
  uninstallWindowsSandbox,
  type SandboxRuntimeConfig,
} from '@anthropic-ai/sandbox-runtime';
import type { Ask, SandboxCapabilities } from '@hearthscale/contract';
import { isInsideAny } from './paths.ts';
import {
  BASH_DEFINITION,
  executeShell,
  findBash,
  shellResult,
  type Tool,
  type ToolRun,
} from '@hearthscale/agent';

const execFileAsync = promisify(execFile);

/** The quiet tier's wall deadline; a longer command goes to the card. */
const QUIET_WALL_MS = 10_000;

/**
 * The vendored `apply-seccomp`, which the Linux fence execs by path from
 * inside the namespace. A packaged client requires the library from
 * `app.asar`, a path only Node's own file reads resolve, so the library's
 * own lookup lands on an archive entry no `exec` can run and the fence
 * fails with "Not a directory". The unpacked copy beside it is the file.
 */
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

/**
 * The broker binary must be readable by the sandbox account before any
 * ACL grant runs — the vendored copy inside the user profile is not.
 * ProgramData is readable by every local user and outside every write
 * grant, which the library's own guidance asks for, so the binary lives
 * there. The bundled source (`vendor/srt-win/...` inside the package) is
 * present when the platform runs from source; a packaged desktop build
 * that has not yet bundled the vendor tree still works off the copy an
 * earlier setup placed there.
 */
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

export interface CoreSandboxOptions {
  dataRoot: string;
  denyRead: string[];
  appsDir: string;
  appDataDir: string;
}

interface SessionSets {
  /** Paths the sandbox account may read; ACL-granted at initialize. */
  read: Set<string>;
  /** Paths the session may ever write; the quiet tier denies most. */
  write: Set<string>;
  /** Hosts a consented run may reach. */
  hosts: Set<string>;
}

export class CoreSandbox {
  private capabilities: SandboxCapabilities | null = null;
  // Network is denied by default and stays session-level: the srt-win
  // runner injects its own proxy env into the fenced process, so a
  // per-exec network override cannot narrow it. A host reaches an agent
  // only after a violation card is approved, which adds it here.
  private readonly session: SessionSets = {
    read: new Set(),
    write: new Set(),
    hosts: new Set(),
  };
  private initialized = false;
  private dirty = false;
  private ensureChain: Promise<void> = Promise.resolve();

  constructor(private readonly options: CoreSandboxOptions) {}

  /** The session temp folder fenced runs may write. */
  get tempDir(): string {
    return join(tmpdir(), 'hearthscale-sandbox');
  }

  /** Probes once and caches; `status` is shown verbatim in settings. */
  async probe(): Promise<SandboxCapabilities> {
    if (this.capabilities) return this.capabilities;
    this.capabilities = await this.probeNow();
    return this.capabilities;
  }

  private async probeNow(): Promise<SandboxCapabilities> {
    if (process.platform === 'win32') {
      try {
        const srtWin = resolveSrtWin({ path: await srtWinHome() });
        const status = await checkWindowsSandboxStatusAsync({ srtWin });
        if (!status.user.provisioned) {
          return none('The Windows sandbox is not set up. Run the administrator step in Settings.');
        }
        // A platform that died mid-session left its per-exec deny ACEs
        // on the trees it fenced; the helper prunes dead holders and
        // drops what they stamped, or every later consented write fails.
        await execFileAsync(srtWin.exe, [...srtWin.prependArgs, 'acl', 'recover']);
        // The proof is a real initialization: it stamps the session ACLs
        // and then verifies the egress fence behaviorally, failing
        // closed on a stale install.
        await this.ensureSession();
        return {
          fsRead: 'enforced',
          fsWrite: 'enforced',
          net: 'enforced',
          process: 'tree',
          status: 'Enforced: a dedicated sandbox account, filesystem ACLs and a network fence.',
        };
      } catch (e) {
        return none(
          `The Windows sandbox is not active: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    if (!SandboxManager.isSupportedPlatform()) {
      return none('This platform has no sandbox provider; every shell command asks.');
    }
    const check = await SandboxManager.checkDependenciesAsync();
    if (check.errors.length > 0) {
      return none(`Not enforced, so every shell command asks: ${check.errors.join('; ')}`);
    }
    try {
      await this.proveFence();
    } catch (e) {
      return none(
        `Not enforced, so every shell command asks: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    return {
      fsRead: 'enforced',
      fsWrite: 'enforced',
      net: 'enforced',
      process: 'tree',
      status:
        process.platform === 'darwin'
          ? 'Enforced through macOS sandbox-exec.'
          : 'Enforced through bubblewrap and seccomp.',
    };
  }

  /** The proof the dependency check cannot give: one trivial command
   *  through the fence. A machine with every program installed can still
   *  fail to start a fenced process — an unprivileged user namespace the
   *  kernel refuses is the common cause — and a fence that never runs
   *  must report `none` rather than a boundary that is not there. */
  private async proveFence(): Promise<void> {
    await this.ensureSession();
    const { argv, env } = await SandboxManager.wrapWithSandboxArgv(
      'exit 0',
      findBash(),
      this.posixPolicy([this.tempDir]),
      undefined,
      this.tempDir,
      { commandId: randomUUID(), commandText: 'exit 0' },
    );
    const outcome = await executeShell({
      argv,
      env: { ...process.env, ...env },
      cwd: this.tempDir,
      wallMs: QUIET_WALL_MS,
      signal: new AbortController().signal,
      file: () => Promise.reject(new Error('a probe command writes no files')),
    });
    if (outcome.wallTimedOut) throw new Error('the fenced command did not finish');
    if (outcome.code !== 0) {
      throw new Error(outcome.stderr.trim() || `the fenced command exited with ${outcome.code}`);
    }
  }

  enforced(): boolean {
    return this.capabilities?.fsWrite === 'enforced' && this.capabilities.net === 'enforced';
  }

  /** Whether a spawned connector process can be fenced under the sandbox
   *  account on this platform. On Windows the account cannot execute a
   *  command binary outside its working tree (a `node`/`npx` server never
   *  starts), so a connector runs as an ordinary child process there —
   *  isolated by process and the consent gate, not the OS account. macOS
   *  and Linux grant reads by path without that limit, so the fence holds.
   *  The shell tier is unaffected either way. */
  canFenceConnectors(): boolean {
    return process.platform !== 'win32' && this.enforced();
  }

  /** A card approval widens the session allow set; quiet runs never see
   *  the write width, because they deny it back per exec. Approving a
   *  file grants its containing folder — the unit a write needs, and
   *  what "always allow in this folder" means. */
  approve(paths: string[], hosts: string[]): void {
    for (const p of paths) {
      const dir = looksLikeDir(p) ? p : dirname(p);
      this.session.write.add(dir);
      this.session.read.add(dir);
    }
    for (const h of hosts) this.session.hosts.add(h);
    if (paths.length > 0 || hosts.length > 0) this.dirty = true;
  }

  /** Grants the working tree once (the ACL stamp the sandbox account
   *  needs to enter and read the cwd). The grant is scoped to the cwd —
   *  fast for a project folder, slow only for a whole-home root. */
  private grantCwd(cwd: string): void {
    this.cwds.add(cwd);
    if (this.session.read.has(cwd) && this.session.write.has(cwd)) return;
    this.session.read.add(cwd);
    this.session.write.add(cwd);
    this.dirty = true;
  }

  /** Working trees granted so far. A tree renamed or removed since its
   *  grant is dropped before the next stamp: the ACL library recreates a
   *  missing granted path as an empty file. */
  private readonly cwds = new Set<string>();

  private async pruneCwds(): Promise<void> {
    for (const dir of this.cwds) {
      const exists = await stat(dir)
        .then(() => true)
        .catch(() => false);
      if (exists) continue;
      this.cwds.delete(dir);
      this.session.read.delete(dir);
      this.session.write.delete(dir);
      this.dirty = true;
    }
  }

  private async ensureSession(cwd?: string): Promise<void> {
    const win = process.platform === 'win32';
    // A command runs inside its working tree, so a narrow shell
    // workspace is created on first use. On Windows the tree also
    // carries the sandbox account's ACLs, which only a session stamp
    // gives it.
    if (cwd) await mkdir(cwd, { recursive: true }).catch(() => {});
    if (win) {
      if (cwd) this.grantCwd(cwd);
      await this.pruneCwds();
    }
    const next = this.ensureChain.then(async () => {
      if (this.initialized && !this.dirty) return;
      await mkdir(this.tempDir, { recursive: true });
      const config = await this.buildConfig();
      if (!this.initialized) {
        // The macOS log reader and the Linux seccomp observer are what
        // fill the violation store off Windows, and each starts only
        // with the monitor argument on.
        await SandboxManager.initialize(config, undefined, true);
      } else if (win) {
        // A widened allow set is a new set of ACLs, and only a fresh
        // initialization stamps them.
        await SandboxManager.reset();
        await SandboxManager.initialize(config, undefined, true);
      } else {
        // Off Windows the network allow set is the whole of the
        // session's policy, and it swaps live with no proxy rebind.
        SandboxManager.updateConfig(config);
      }
      this.initialized = true;
      this.dirty = false;
    });
    // A failed initialization must not poison every later attempt.
    this.ensureChain = next.catch(() => {});
    return next;
  }

  private srtWinPath: string | null = null;

  private async buildConfig(): Promise<SandboxRuntimeConfig> {
    this.srtWinPath ??= process.platform === 'win32' ? await srtWinHome() : null;
    return this.buildConfigSync();
  }

  private buildConfigSync(): SandboxRuntimeConfig {
    const allowRead = [...new Set([...this.session.read, ...this.session.write])];
    const allowWrite = [...new Set([...this.session.write, this.tempDir, this.options.appDataDir])];
    // On Windows every deny is a stamped ACE that propagates over the
    // whole tree, and the sandbox account starts with no reach at all —
    // so a deny outside every allowed tree is structural already, and
    // stamping it (a browser profile holds hundreds of thousands of
    // files) would stall the session. Only denies that carve an allowed
    // tree are stamped.
    const win = process.platform === 'win32';
    const allows = [...new Set([...allowRead, ...allowWrite])];
    const denyRead = win
      ? this.options.denyRead.filter((d) => isInsideAny(d, allows))
      : [...this.options.denyRead];
    const denyWrite = [this.options.dataRoot, this.options.appsDir].filter(
      (d) => !win || isInsideAny(d, allows),
    );
    return {
      network: {
        allowedDomains: [...this.session.hosts],
        deniedDomains: [],
      },
      filesystem: { denyRead, allowRead, allowWrite, denyWrite },
      ...(this.srtWinPath && {
        windows: { srtWin: { path: this.srtWinPath } },
      }),
      ...(APPLY_SECCOMP && { seccomp: { applyPath: APPLY_SECCOMP } }),
    };
  }

  /** The quiet tier's per-run narrowing on Windows (§9): the working
   *  tree and the other apps' data are denied for this one exec, so a
   *  quiet run writes only session temp, the app's own data and what a
   *  card already widened the session to. `srt-win exec` stamps each
   *  per-exec deny as an inheritable ACE on the path and a delete-child
   *  deny on its parent for the exec's lifetime, propagated over every
   *  file beneath them, so the list holds only these two small trees. */
  private quietOverrides(appId: string, cwd: string): Partial<SandboxRuntimeConfig> {
    const keep = new Set([this.tempDir, join(this.options.appDataDir, appId)]);
    const denyWrite = [cwd, this.options.appDataDir].filter((p) => !keep.has(p));
    return { filesystem: { denyRead: [], allowWrite: [], denyWrite } };
  }

  /** The whole filesystem policy of one run off Windows, where the
   *  wrapper takes it per exec: the deny-read floor and every approved
   *  read hold, and `allowWrite` is what this run alone may write.
   *  Everything writable is readable, as it is in the session set. */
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

  /** What one run of a tier carries beyond the session configuration. */
  private runPolicy(
    tier: 'quiet' | 'consented',
    appId: string,
    cwd: string,
  ): Partial<SandboxRuntimeConfig> | undefined {
    if (process.platform === 'win32') {
      return tier === 'quiet' ? this.quietOverrides(appId, cwd) : undefined;
    }
    return this.posixPolicy(
      tier === 'quiet'
        ? [this.tempDir, join(this.options.appDataDir, appId)]
        : [this.tempDir, this.options.appDataDir, cwd, ...this.session.write],
    );
  }

  /** Wraps one command for a tier; `commandId` keys its violations. */
  async wrap(
    command: string,
    opts: { cwd: string; appId: string; tier: 'quiet' | 'consented' },
  ): Promise<{ argv: string[]; env: NodeJS.ProcessEnv; commandId: string }> {
    await this.ensureSession(opts.cwd);
    const commandId = randomUUID();
    const override = this.runPolicy(opts.tier, opts.appId, opts.cwd);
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

  /** Wraps a connector's server process under the core policy (§8):
   *  writes only inside its own folder, reads the folder and its command's
   *  own directory, network only to its declared endpoints. The network
   *  allowlist is session-level (see the class note), so a connector's
   *  endpoints join the shared set. Only a platform that can fence a
   *  connector reaches this. */
  async wrapConnector(
    command: string,
    opts: { dir: string; readDirs: string[]; endpoints: string[] },
  ): Promise<{ argv: string[]; env: NodeJS.ProcessEnv }> {
    this.session.write.add(opts.dir);
    for (const d of [opts.dir, ...opts.readDirs]) this.session.read.add(d);
    for (const h of opts.endpoints) this.session.hosts.add(h);
    this.dirty = true;
    await this.ensureSession();
    const { argv, env } = await SandboxManager.wrapWithSandboxArgv(
      command,
      findBash(),
      this.posixPolicy([this.tempDir, opts.dir]),
      undefined,
      opts.dir,
      { commandId: `connector:${opts.dir}` },
    );
    return { argv, env: { ...process.env, ...env } };
  }

  /** The denied paths and hosts one run tripped over, from the provider's
   *  violation store and the denial lines the process printed. Relative
   *  targets resolve against the run's cwd, so a card names an absolute
   *  path and an approval grants the right one. */
  violationsFor(
    commandId: string,
    stderr: string,
    cwd: string,
  ): { paths: string[]; hosts: string[] } {
    const paths = new Set<string>();
    const hosts = new Set<string>();
    const addPath = (raw: string) => {
      const trimmed = fromPosix(raw.trim().replace(/^['"`]|['"`]$/g, ''));
      if (!trimmed) return;
      if (!isAbsoluteLike(trimmed)) {
        paths.add(resolve(cwd, trimmed));
        return;
      }
      // A violation line carries the target as the process named it,
      // joined to the run's cwd, so `.` segments reach the store; the
      // card names one spelling of one path.
      paths.add(trimmed.startsWith('/') ? posix.normalize(trimmed) : trimmed);
    };
    for (const v of SandboxManager.getSandboxViolationStore().getViolationsForCommand(commandId)) {
      const host = v.line.match(
        /(?:network-outbound|host|domain|connect(?:ion)? to)[ :]+([a-z0-9.-]+\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+)(?::\d+)?/i,
      );
      if (host) {
        hosts.add(host[1]);
        continue;
      }
      const path = v.line.match(/((?:[A-Za-z]:)?[\\/][^\s'"`]+)/);
      if (path) addPath(path[1]);
    }
    // A denied write also reaches the process as its own error: an
    // access error where the fence is an ACL or a Seatbelt rule, a
    // read-only filesystem where it is a read-only bind mount. The
    // target is what the shell named before the reason.
    for (const line of stderr.split('\n')) {
      if (
        !/EACCES|EPERM|EROFS|Permission denied|Access is denied|Operation not permitted|Read-only file system/i.test(
          line,
        )
      ) {
        continue;
      }
      // `bash: line 1: <target>: Permission denied` — the target sits
      // between the last `: ` pair and the reason.
      const shellForm = line.match(
        /(?::\s*line\s+\d+)?:\s*(.+?):\s*(?:Permission denied|Operation not permitted|Read-only file system)/i,
      );
      if (shellForm) {
        addPath(shellForm[1]);
        continue;
      }
      const quoted = line.match(/'([^']+)'/);
      if (quoted) addPath(quoted[1]);
    }
    return { paths: [...paths], hosts: [...hosts] };
  }

  /** The two-tier bash of §9: quiet first and silent, the card on a
   *  violation or on the wall deadline, then the consented run. */
  bashTool(
    cwd: string,
    appId: string,
    ask: (
      facts: Ask['facts'],
      sessionId: string,
      signal: AbortSignal,
      run: ToolRun,
    ) => Promise<boolean>,
  ): Tool {
    return {
      definition: BASH_DEFINITION,
      mutating: true,
      outbound: false,
      execute: async (args: unknown, run: ToolRun): Promise<string> => {
        const { command, timeout } = args as { command: string; timeout?: number };
        const base = {
          cwd,
          timeoutS: timeout,
          signal: run.signal,
          onUpdate: run.onUpdate,
          file: run.file,
        };

        const quietWrap = await this.wrap(command, { cwd, appId, tier: 'quiet' });
        const quiet = await executeShell({
          ...base,
          argv: quietWrap.argv,
          env: quietWrap.env,
          wallMs: QUIET_WALL_MS,
        });

        if (!quiet.wallTimedOut && !quiet.aborted && quiet.code === 0) {
          return shellResult(quiet, timeout);
        }
        if (quiet.aborted || quiet.timedOut) return shellResult(quiet, timeout);

        if (quiet.wallTimedOut) {
          // Too long to pre-check: the card says so, and the consented
          // run starts over — the killed quiet run wrote nothing.
          const allowed = await ask(
            { tool: 'bash', command, notPreChecked: true },
            run.sessionId,
            run.signal,
            run,
          );
          if (!allowed) throw new Error('The user did not consent to this command.');
          return this.consentedRun(command, cwd, appId, base, timeout);
        }

        const violations = this.violationsFor(quietWrap.commandId, quiet.stderr, cwd);
        if (violations.paths.length === 0 && violations.hosts.length === 0) {
          // An ordinary failure; the fence was never in the way.
          return shellResult(quiet, timeout);
        }
        const allowed = await ask(
          {
            tool: 'bash',
            command,
            ...(violations.paths.length && { paths: violations.paths }),
            ...(violations.hosts.length && { hosts: violations.hosts }),
          },
          run.sessionId,
          run.signal,
          run,
        );
        if (!allowed) {
          throw new Error(
            `The user did not allow access to ${[...violations.paths, ...violations.hosts].join(', ')}.`,
          );
        }
        this.approve(violations.paths, violations.hosts);
        return this.consentedRun(command, cwd, appId, base, timeout);
      },
    };
  }

  private async consentedRun(
    command: string,
    cwd: string,
    appId: string,
    base: Omit<Parameters<typeof executeShell>[0], 'argv' | 'env'>,
    timeout?: number,
  ): Promise<string> {
    const wrap = await this.wrap(command, { cwd, appId, tier: 'consented' });
    const outcome = await executeShell({ ...base, argv: wrap.argv, env: wrap.env });
    return shellResult(outcome, timeout);
  }

  async close(): Promise<void> {
    if (this.initialized) await SandboxManager.reset().catch(() => {});
  }
}

function none(status: string): SandboxCapabilities {
  return { fsRead: 'none', fsWrite: 'none', net: 'none', process: 'none', status };
}

/** An absolute Windows (`C:\…`), UNC (`\\…`) or POSIX (`/…`) path. */
function isAbsoluteLike(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/');
}

/** Git Bash's `/c/Users/x` back to `C:\Users\x` so it resolves. */
function fromPosix(p: string): string {
  const m = p.match(/^\/([a-z])\/(.*)$/i);
  return m ? `${m[1].toUpperCase()}:\\${m[2].replace(/\//g, '\\')}` : p;
}

/** A best guess whether a violation path is a directory: it exists as
 *  one, or it has no file extension. A write's target usually does not
 *  exist yet, so the extension heuristic carries the common case. */
function looksLikeDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return extname(p) === '';
  }
}

/** The one elevated step (§9): provisions the sandbox account and the
 *  network fence, behind a single UAC prompt. `cancelled` is a choice,
 *  not an error. */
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
    // An unanswered elevation prompt is a choice like a dismissed one:
    // nothing installed, nothing broken, run it again when ready.
    if (e instanceof Error && 'code' in e && e.code === 'install_timeout') {
      return { cancelled: true, status: 'The administrator prompt was not answered.' };
    }
    throw e;
  }
  if (result.cancelled) {
    return { cancelled: true, status: 'The administrator prompt was dismissed.' };
  }
  return {
    cancelled: false,
    status: result.user.provisioned
      ? 'The sandbox account and the network fence are installed.'
      : 'The install ran but the sandbox account is still missing.',
  };
}

/** Removes the account, the filters and the machine state; one prompt. */
export async function removeWindowsSandbox(): Promise<void> {
  if (process.platform !== 'win32') return;
  uninstallWindowsSandbox();
}
