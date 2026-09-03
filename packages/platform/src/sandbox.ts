/**
 * The sandbox (`docs/PLATFORM.md` §9): the host computes the policy, the
 * bundled provider (`@anthropic-ai/sandbox-runtime`) only enforces it,
 * and an app never authors one.
 *
 * The provider holds one session-level allow set (on Windows the write
 * fence is ACL grants stamped at initialization, so allows are session
 * scope and only denies narrow per run). The quiet tier is a per-run
 * narrowing of that session: writes denied everywhere but session temp
 * and the app's own data. Network is session-level and starts empty —
 * the runner injects its own proxy env, so a per-run override cannot
 * narrow it — and a host reaches an agent only after a violation card is
 * approved, which adds it and re-initializes. A consented run drops the
 * write denials the card approved.
 */
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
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

/** The quiet tier's wall deadline; a longer command goes to the card. */
const QUIET_WALL_MS = 10_000;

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
      return none(`The sandbox provider is missing dependencies: ${check.errors.join('; ')}`);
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
      this.dirty = true;
    }
    for (const h of hosts) this.session.hosts.add(h);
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
    // The working tree must exist before its ACLs are stamped; a narrow
    // shell workspace is created on first use.
    if (cwd) {
      await mkdir(cwd, { recursive: true }).catch(() => {});
      this.grantCwd(cwd);
    }
    await this.pruneCwds();
    const next = this.ensureChain.then(async () => {
      if (this.initialized && !this.dirty) return;
      await mkdir(this.tempDir, { recursive: true });
      if (this.initialized) await SandboxManager.reset();
      await SandboxManager.initialize(await this.buildConfig());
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
    };
  }

  /** The quiet tier's per-run narrowing (§9): writes only session temp
   *  and the app's own data, no network. These are per-exec denies over
   *  the session's granted trees — enforced at exec, never stamped, so
   *  they cost nothing whatever the tree's size. */
  private quietOverrides(appId: string, cwd: string): Partial<SandboxRuntimeConfig> {
    const keep = new Set([this.tempDir, join(this.options.appDataDir, appId)]);
    const denyWrite = [...this.session.write, cwd, this.options.appDataDir].filter(
      (p) => !keep.has(p),
    );
    return {
      network: { allowedDomains: [], deniedDomains: ['*'] },
      filesystem: { denyRead: [], allowWrite: [], denyWrite },
    };
  }

  /** Wraps one command for a tier; `commandId` keys its violations. */
  async wrap(
    command: string,
    opts: { cwd: string; appId: string; tier: 'quiet' | 'consented' },
  ): Promise<{ argv: string[]; env: NodeJS.ProcessEnv; commandId: string }> {
    await this.ensureSession(opts.cwd);
    const commandId = randomUUID();
    const override = opts.tier === 'quiet' ? this.quietOverrides(opts.appId, opts.cwd) : undefined;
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
   *  endpoints join the shared set. */
  async wrapConnector(
    command: string,
    opts: { dir: string; readDirs: string[]; endpoints: string[] },
  ): Promise<{ argv: string[]; env: NodeJS.ProcessEnv }> {
    this.session.write.add(opts.dir);
    for (const d of [opts.dir, ...opts.readDirs]) this.session.read.add(d);
    for (const h of opts.endpoints) this.session.hosts.add(h);
    this.dirty = true;
    await this.ensureSession();
    const keep = new Set([this.tempDir, opts.dir]);
    const denyWrite = [...this.session.write, this.options.appDataDir].filter((p) => !keep.has(p));
    const { argv, env } = await SandboxManager.wrapWithSandboxArgv(
      command,
      findBash(),
      { filesystem: { denyRead: [], allowWrite: [], denyWrite } },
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
      paths.add(isAbsoluteLike(trimmed) ? trimmed : resolve(cwd, trimmed));
    };
    for (const v of SandboxManager.getSandboxViolationStore().getViolationsForCommand(commandId)) {
      const host = v.line.match(
        /(?:host|domain|connect(?:ion)? to)[ :]+([a-z0-9.-]+\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+)(?::\d+)?/i,
      );
      if (host) {
        hosts.add(host[1]);
        continue;
      }
      const path = v.line.match(/((?:[A-Za-z]:)?[\\/][^\s'"`]+)/);
      if (path) addPath(path[1]);
    }
    // On Windows a denied write reaches the process as its own access
    // error; the target is what the shell named before the reason.
    for (const line of stderr.split('\n')) {
      if (!/EACCES|EPERM|Permission denied|Access is denied|Operation not permitted/i.test(line)) {
        continue;
      }
      // `bash: line 1: <target>: Permission denied` — the target sits
      // between the last `: ` pair and the reason.
      const shellForm = line.match(
        /(?::\s*line\s+\d+)?:\s*(.+?):\s*(?:Permission denied|Operation not permitted)/i,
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
    ask: (facts: Ask['facts'], sessionId: string, signal: AbortSignal) => Promise<boolean>,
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
