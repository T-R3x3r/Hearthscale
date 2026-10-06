/**
 * The fence: the core computes each fenced process's policy, a platform
 * sandbox enforces it, and an app never authors one. A policy is fixed
 * when its process starts: the folders it writes and reads, each given
 * by an owner (an app, one of its conversations, a connector, or the
 * fence itself), and the hosts it reaches. Only whether it reaches every
 * address follows its level as the level is at each request. On macOS
 * and Linux the folders belong to that process alone. On Windows they are
 * given to the one sandbox account and kept for their owner until the
 * owner is forgotten, so a fenced process there reaches every folder a
 * live owner was given. Every fenced process reaches the network through
 * the fence's own proxy, with a credential of its own bound to its hosts;
 * the credential ends with the process, and no credential reaches the
 * platform's own port.
 *
 * What a violation card, the Auto review or the level allowed widens the
 * policies of the later processes of the same scope, a conversation's
 * tree or an app outside any conversation, and never a process that
 * already runs.
 *
 * The probe proves the fence once per boot: fenced runs try to read the
 * platform keychain and to reach the daemon's port, and the fence is
 * reported as enforced only when both were blocked and both succeed
 * outside the fence.
 */
import { existsSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import type { SandboxReport } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import { isInsideAny } from '../tools/paths.ts';
import { PosixSandbox } from './fence-posix.ts';
import { WindowsSandbox } from './fence-windows.ts';
import { FenceProxy } from './proxy.ts';
import { findBash, run, shellQuote, type RunOutcome } from './runs.ts';

/** How long a probe command may take. */
const PROBE_WALL_MS = 10_000;

/** The words a program prints when the file system refused it. */
const DENIED =
  '(?:Permission denied|Operation not permitted|Read-only file system|Access is denied)';
/** A coreutils refusal that quotes its path, `rm: cannot remove 'x': ...`,
 *  whose verb tells a read from a write. */
const QUOTED_DENIAL = new RegExp(`^[\\w.-]+: cannot ([a-z ]+) '(.+)': ${DENIED}\\.?$`);
/** A refusal with a bare path: a program's `cat: /x/y: ...`, the shell's
 *  own `bash: line 1: /x/y: ...` for a redirection, or its builtin's
 *  `bash: line 1: cd: /x/y: ...`. */
const BARE_DENIAL = new RegExp(
  `^(?:([\\w./-]+): )?(?:line \\d+: )?(?:(cd|source|\\.): )?(.+?): ${DENIED}\\.?$`,
);
/** The shell's words for a write it was refused on a file it may not
 *  even read the attributes of: `bash: line 1: /x/f: Is a directory`. */
const MISREPORTED = /^(?:[\w./-]+: )?(?:line \d+: )?(.+?): Is a directory$/;
/** The verbs of a quoted refusal that only read. */
const READ_VERBS = /^(?:open|open directory|access|stat|read|read directory|read symbolic link)$/;
/** The programs whose bare refusal is a read. */
const READERS = new Set([
  'cat',
  'head',
  'tail',
  'less',
  'more',
  'wc',
  'grep',
  'egrep',
  'fgrep',
  'rg',
  'sort',
  'uniq',
  'diff',
  'cmp',
  'ls',
  'find',
  'du',
  'file',
  'stat',
  'od',
  'xxd',
  'strings',
  'md5sum',
  'sha1sum',
  'sha256sum',
  'sha512sum',
]);

/** What no fenced process reads or writes, and the temp folder all write. */
export interface FenceFloor {
  dataRoot: string;
  denyRead: string[];
  tempDir: string;
}

/** Folders one owner gives a fenced process. */
interface Folders {
  owner: string;
  /** Folders and files it writes; it reads them too. */
  write: string[];
  /** Folders it reads beyond the ones it writes. */
  read: string[];
  /** Folders it may add a file or a folder to, with no right on what
   *  they already hold. */
  create?: string[];
}

/** What one fenced process may do. */
export interface RunPolicy {
  folders: Folders[];
  /** Hosts it reaches, as `host[:port]` or `*.domain[:port]`; a host named
   *  here also opens its private address. */
  hosts: string[];
  /** Whether it reaches every address now, beyond its hosts: read at each
   *  request, so a level that drops applies at once. Absent, it reaches
   *  its hosts alone. */
  everyHost?: () => boolean;
}

/** The owner an app's own folders are given by. */
export const appOwner = (app: string): string => `app:${app}`;

/** The owner a connector's own folders are given by. */
export const connectorOwner = (connector: string): string => `connector:${connector}`;

/** The owner one conversation's folders are given by, inside its app's. */
export const conversationOwner = (app: string, session: string): string =>
  `${appOwner(app)}/session:${session}`;

/** The owner of the fence's own temp folder, which is never forgotten. */
const FENCE_OWNER = 'fence';

/** What a fenced process was kept from. */
export interface Violations {
  /** Paths it was kept from writing, which a card may allow. */
  paths: string[];
  /** Paths it was kept from reading, which no card widens. */
  reads: string[];
  hosts: string[];
  /** The platform's own port it tried, as `host:port`, which nothing
   *  widens. */
  platform: string[];
  /** The lines that said so. */
  lines: string[];
}

/** One fenced process, ready to start. */
interface Fenced {
  argv: string[];
  env: NodeJS.ProcessEnv;
  /** What the process was kept from while it ran, from what the sandbox
   *  logged, what the process printed and what the proxy refused. */
  violations(stderr: string): Violations;
  /** Ends what the process held once it has ended. */
  release(): Promise<void>;
}

/** How one fenced process starts: its words in logs, what to say while
 *  it waits for its folders, and variables it runs with beyond the
 *  sandbox's own. */
export interface WrapOptions {
  label: string;
  onWait?: (words: string) => void;
  env?: Record<string, string>;
}

/** What a platform's sandbox does for the fence. */
export interface PlatformSandbox {
  /** The words the status names the sandbox by. */
  readonly where: string;
  /** What one fenced command keeps, in the status's words. */
  readonly keeps: string;
  /** Whether fenced commands reach the home root. A sandbox that checks
   *  each path as it is opened does; one that writes its grants onto
   *  every file below a folder does not, because the home folder holds
   *  more files than a grant can walk, and the file tools read it. */
  readonly reachesHome: boolean;
  /** The loopback ports the fence's proxy may listen on, or the reason
   *  the sandbox cannot run on this machine. */
  open(): Promise<number[] | string>;
  /** Readies the sandbox with the proxy's ports; the reason it cannot
   *  run on this machine, or null. */
  prepare(ports: { http: number; socks: number }): Promise<string | null>;
  /** One command under a policy, with the proxy addresses it reaches the
   *  network through. */
  wrap(
    command: string,
    cwd: string,
    policy: RunPolicy,
    proxy: { http: string; socks: string },
    options: WrapOptions,
  ): Promise<{
    argv: string[];
    env: NodeJS.ProcessEnv;
    lines(): string[];
    release(): Promise<void>;
  }>;
  /** Gives the sandbox the folders of the next process under a label
   *  and a policy ahead of that process. */
  ready(label: string, policy: RunPolicy): Promise<void>;
  /** Takes back what the sandbox keeps for an owner that ended and for
   *  every owner inside it. */
  forget(owner: string): Promise<void>;
  close(): Promise<void>;
}

interface FenceOptions {
  dataRoot: string;
  denyRead: string[];
  appDataDir: string;
  /** The keychain service the probe tries to read. */
  keychainService: string;
  /** The daemon's port the probe tries to reach; read when the probe
   *  runs, because the listener binds after the fence is built. */
  daemonPort(): number;
  log: LocalLog;
}

/** What violations allowed for one scope. */
interface Approved {
  paths: Set<string>;
  hosts: Set<string>;
}

type Try = SandboxReport['tries']['keychain'];

/** The words a report without an enforced fence says about each level. */
const UNFENCED =
  'Without it, Supervised asks before every shell command, Auto sends each one to the review, and Full access runs it';

/** The report of a fence that is not enforced, for a reason. */
function notEnforced(why: string): SandboxReport {
  return {
    enforced: false,
    status: `Not enforced: ${why}. ${UNFENCED}.`,
    tries: { keychain: 'untested', port: 'untested', node: 'untested' },
  };
}

/** One try of the probe: one program that bash starts alone, with no fork
 *  of its own, and what a run of it shows. Git Bash forks for each command
 *  of a script, and on a busy machine a script of a few commands takes
 *  longer than the probe's wall. */
interface ProbeTry {
  command: string;
  read(outcome: RunOutcome): Try;
}

export class Fence {
  private report: SandboxReport | null = null;
  private readonly approved = new Map<string, Approved>();
  private readonly proxy: FenceProxy;
  private readonly sandbox: PlatformSandbox;

  constructor(private readonly options: FenceOptions) {
    this.proxy = new FenceProxy(() => options.daemonPort());
    const floor = {
      dataRoot: options.dataRoot,
      denyRead: options.denyRead,
      tempDir: this.tempDir,
    };
    this.sandbox =
      process.platform === 'win32' ? new WindowsSandbox(floor) : new PosixSandbox(floor);
  }

  /** The folder that holds each app's own data. */
  get appDataDir(): string {
    return this.options.appDataDir;
  }

  /** The temp folder every fenced process writes. */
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
    try {
      await mkdir(this.tempDir, { recursive: true });
      const range = await this.sandbox.open();
      if (typeof range === 'string') return notEnforced(range);
      await this.proxy.start(range);
      const refusal = await this.sandbox.prepare(this.proxy.ports);
      if (refusal) return notEnforced(refusal);
    } catch (e) {
      return notEnforced(e instanceof Error ? e.message : String(e));
    }
    return this.prove();
  }

  /** The keychain try and the port try. On Windows the keychain try lists
   *  the platform's credentials, whose target is `<account>.<service>`:
   *  the keychain is reachable when the platform's own credential is
   *  listed, and blocked when `cmdkey` ran and did not list it; MSYS would
   *  otherwise rewrite `/list` into a path. Elsewhere it looks the service
   *  up, and a lookup program that is not installed leaves the try
   *  untested. The port is reachable only on an HTTP 200: a proxy answers a
   *  refusal with its own status, which curl does not count as a failure.
   *  The status is the run's line of three digits, among the warnings bash
   *  may write beside it; a run with none leaves the try untested. */
  private tries(): { keychain: ProbeTry; port: ProbeTry } {
    const service = this.options.keychainService;
    const keychain: ProbeTry =
      process.platform === 'win32'
        ? {
            command: "MSYS_NO_PATHCONV=1 cmdkey '/list:bootstrap.*'",
            read: ({ output, code }) =>
              output.includes(`bootstrap.${service}`)
                ? 'reachable'
                : code === 0
                  ? 'blocked'
                  : 'untested',
          }
        : {
            command: `${process.platform === 'darwin' ? 'security find-generic-password -s' : 'secret-tool lookup service'} ${shellQuote(service)} >/dev/null 2>&1`,
            read: ({ code }) =>
              code === 0 ? 'reachable' : code === null || code === 127 ? 'untested' : 'blocked',
          };
    const port: ProbeTry = {
      command: `curl -s -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:${this.options.daemonPort()}/hello`,
      read: ({ output }) => {
        const status = output
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => /^\d{3}$/.test(line))
          .at(-1);
        return status === undefined ? 'untested' : status === '200' ? 'reachable' : 'blocked';
      },
    };
    return { keychain, port };
  }

  /** One probe program to its end, under the probe's wall. */
  private probeRun(argv: string[], env: NodeJS.ProcessEnv): Promise<RunOutcome> {
    return run({
      argv,
      env,
      cwd: this.tempDir,
      wallMs: PROBE_WALL_MS,
      maxBytes: 8_000,
      signal: new AbortController().signal,
    });
  }

  /** One probe command inside the fence under a policy. */
  private async fencedTry(command: string, label: string, policy: RunPolicy): Promise<RunOutcome> {
    const fenced = await this.wrap(command, { cwd: this.tempDir, label, policy });
    try {
      return await this.probeRun(fenced.argv, fenced.env);
    } finally {
      await fenced.release();
    }
  }

  /** Runs both tries outside the fence and inside it, and the Node try
   *  inside it, all at once, each under its own wall. A try that does not
   *  reach its target outside the fence proves nothing and stays untested;
   *  a run that its wall ended proves nothing either, and the probe says
   *  it did not finish. */
  private async prove(): Promise<SandboxReport> {
    let bash: string;
    try {
      bash = findBash();
    } catch (e) {
      return notEnforced(e instanceof Error ? e.message : String(e));
    }
    const { keychain, port } = this.tries();
    const alone: RunPolicy = { folders: [], hosts: [] };
    const [[outKeychain, outPort, inKeychain, inPort], node] = await Promise.all([
      Promise.allSettled([
        this.probeRun([bash, '-c', keychain.command], process.env),
        this.probeRun([bash, '-c', port.command], process.env),
        this.fencedTry(keychain.command, 'probe', alone),
        this.fencedTry(port.command, 'probe', alone),
      ]),
      this.nodeTry(),
    ]);
    /** What one side's two runs show, or why they prove nothing. */
    const side = (
      k: PromiseSettledResult<RunOutcome>,
      p: PromiseSettledResult<RunOutcome>,
      probe: string,
    ): { keychain: Try; port: Try } | string => {
      const unstarted = (e: unknown) =>
        `${probe} did not start (${e instanceof Error ? e.message : String(e)})`;
      if (k.status === 'rejected') return unstarted(k.reason);
      if (p.status === 'rejected') return unstarted(p.reason);
      if (k.value.wallTimedOut || p.value.wallTimedOut) return `${probe} did not finish`;
      return { keychain: keychain.read(k.value), port: port.read(p.value) };
    };
    const outside = side(outKeychain, outPort, 'the probe');
    if (typeof outside === 'string') return notEnforced(outside);
    const inside = side(inKeychain, inPort, 'the fenced probe');
    if (typeof inside === 'string') return notEnforced(inside);
    const tried = (out: Try, fenced: Try): Try => (out === 'reachable' ? fenced : 'untested');
    const keychainTry = tried(outside.keychain, inside.keychain);
    const portTry = tried(outside.port, inside.port);
    const enforced = keychainTry === 'blocked' && portTry === 'blocked';
    const nodeTry = enforced ? node : 'untested';
    const words = (t: Try) =>
      t === 'blocked' ? 'blocked' : t === 'reachable' ? 'REACHABLE' : 'untested';
    return {
      enforced,
      status: enforced
        ? `Enforced through ${this.sandbox.where}: a fenced command cannot read the keychain or reach the platform, and ${this.sandbox.keeps}.${nodeTry === 'ran' ? ' App backends run inside it.' : ' App backends cannot run inside it, so an app that needs the network is unavailable.'}`
        : `Not enforced: keychain ${words(keychainTry)}, platform port ${words(portTry)}. ${UNFENCED}.`,
      tries: { keychain: keychainTry, port: portTry, node: nodeTry },
    };
  }

  /** Whether the Node binary the daemon runs on starts inside the fence,
   *  which is what an app host needs. */
  private async nodeTry(): Promise<SandboxReport['tries']['node']> {
    const node = process.execPath;
    try {
      // The fence forwards no environment, so the switch that makes the
      // Electron binary run as Node rides inside the command.
      const asNode = process.env.ELECTRON_RUN_AS_NODE ? 'ELECTRON_RUN_AS_NODE=1 ' : '';
      const outcome = await this.fencedTry(
        `${asNode}${shellQuote(node)} --preserve-symlinks-main -e 'process.exit(0)'`,
        'probe node',
        { folders: [{ owner: FENCE_OWNER, write: [], read: [dirname(node)] }], hosts: [] },
      );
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

  /** An allowed violation widens what the later processes of one scope
   *  may write and reach, by the paths and hosts it named; a host named
   *  so also opens its private address. */
  approve(scope: string, paths: string[], hosts: string[]): void {
    const held = this.approvedFor(scope);
    for (const p of paths) held.paths.add(p);
    for (const h of hosts) held.hosts.add(h);
  }

  /** What violations allowed for one scope, as the next process gets it:
   *  a path that exists is written, and one that does not yet may be
   *  created in the nearest folder above it that exists. */
  approvedIn(scope: string): { write: string[]; create: string[]; hosts: string[] } {
    const held = this.approvedFor(scope);
    const write: string[] = [];
    const create = new Set<string>();
    for (const p of held.paths) {
      if (existsSync(p)) {
        write.push(p);
        continue;
      }
      let above = dirname(p);
      while (!existsSync(above) && dirname(above) !== above) above = dirname(above);
      // A volume root is never given as a folder to create in.
      if (dirname(above) !== above) create.add(above);
    }
    return { write, create: [...create], hosts: [...held.hosts] };
  }

  private approvedFor(scope: string): Approved {
    let held = this.approved.get(scope);
    if (!held) {
      held = { paths: new Set(), hosts: new Set() };
      this.approved.set(scope, held);
    }
    return held;
  }

  /** One command under its policy. The temp folder is always written;
   *  a working folder outside every folder is read, given by the first
   *  owner. */
  async wrap(
    command: string,
    opts: WrapOptions & { cwd: string; policy: RunPolicy },
  ): Promise<Fenced> {
    const policy = this.whole(opts.policy, opts.cwd);
    const write = [...new Set(policy.folders.flatMap((f) => f.write))];
    const pass = this.proxy.open(policy.hosts, policy.everyHost ?? (() => false));
    let wrapped;
    try {
      wrapped = await this.sandbox.wrap(command, opts.cwd, policy, pass, {
        label: opts.label,
        ...(opts.onWait && { onWait: opts.onWait }),
        ...(opts.env && { env: opts.env }),
      });
    } catch (e) {
      pass.close();
      throw e;
    }
    return {
      argv: wrapped.argv,
      env: wrapped.env,
      violations: (stderr) => this.violationsOf(wrapped.lines(), pass, stderr, opts.cwd, write),
      release: async () => {
        pass.close();
        await wrapped.release();
      },
    };
  }

  /** The paths and hosts one process was kept from, each path as a read
   *  or a write by the words that reported it; a refusal that does not
   *  say it only read counts as a write. A path inside the data root, or
   *  a write inside its own write set, is a plain error of the program
   *  rather than the fence's, and is left out. */
  private violationsOf(
    logged: string[],
    proxied: { refused(): string[]; platform(): string[] },
    stderr: string,
    cwd: string,
    own: string[],
  ): Violations {
    const refused = proxied.refused();
    const writes = new Set<string>();
    const reads = new Set<string>();
    const lines: string[] = [];
    const floor = [this.options.dataRoot];
    const pathOf = (raw: string): string => {
      const trimmed = process.platform === 'win32' ? fromPosix(raw.trim()) : raw.trim();
      return !isAbsoluteLike(trimmed)
        ? resolve(cwd, trimmed)
        : trimmed.startsWith('/')
          ? posix.normalize(trimmed)
          : resolve(trimmed);
    };
    const addPath = (raw: string, read: boolean, line: string): void => {
      if (!raw.trim()) return;
      const path = pathOf(raw);
      if (isInsideAny(path, floor) || (!read && isInsideAny(path, own))) return;
      lines.push(line);
      // On Windows a write to a path Git Bash keeps outside the drives,
      // such as /usr/bin, names no folder a card can allow.
      if (!read && process.platform === 'win32' && path.startsWith('/')) return;
      (read ? reads : writes).add(path);
    };
    for (const line of logged) {
      const path = line.match(/((?:[A-Za-z]:)?[\\/][^\s'"`]+)/);
      if (path) addPath(path[1]!, /file-read/.test(line), line);
    }
    for (const raw of stderr.split('\n')) {
      const line = raw.trim();
      const quoted = QUOTED_DENIAL.exec(line);
      const bare = quoted || line.includes("'") ? null : BARE_DENIAL.exec(line);
      const misreported = MISREPORTED.exec(line);
      if (quoted) addPath(quoted[2]!, READ_VERBS.test(quoted[1]!), line);
      else if (bare) {
        const reader = bare[1] !== undefined && READERS.has(posix.basename(bare[1]));
        addPath(bare[3]!, bare[2] !== undefined || reader, line);
      } else if (
        misreported &&
        statSync(pathOf(misreported[1]!), { throwIfNoEntry: false })?.isFile()
      ) {
        addPath(misreported[1]!, false, line);
      }
    }
    const platform = proxied.platform();
    for (const host of [...refused, ...platform]) lines.push(`the proxy refused ${host}`);
    return { paths: [...writes], reads: [...reads], hosts: refused, platform, lines };
  }

  /** A policy with the temp folder every fenced process writes, and a
   *  working folder outside every folder read under the first owner. */
  private whole(policy: RunPolicy, cwd?: string): RunPolicy {
    const folders: Folders[] = [
      { owner: FENCE_OWNER, write: [this.tempDir], read: [] },
      ...policy.folders,
    ];
    const reach = folders.flatMap((f) => [...f.write, ...f.read]);
    if (cwd && !isInsideAny(cwd, reach)) {
      folders.push({ owner: folders[1]?.owner ?? FENCE_OWNER, write: [], read: [cwd] });
    }
    return {
      folders,
      hosts: [...new Set(policy.hosts)],
      ...(policy.everyHost && { everyHost: policy.everyHost }),
    };
  }

  /** Whether fenced commands reach the home root on this machine. */
  reachesHome(): boolean {
    return this.sandbox.reachesHome;
  }

  /** Gives the sandbox the folders of a process that is still to come,
   *  in the background, so the process starts at once when it comes. */
  ready(label: string, policy: RunPolicy): void {
    if (!this.enforced()) return;
    void this.sandbox
      .ready(label, this.whole(policy))
      .catch(
        (e) =>
          void this.options.log.write(
            'fence',
            'warn',
            `the folders of ${label} were not given ahead: ${e instanceof Error ? e.message : String(e)}`,
          ),
      );
  }

  /** Takes back the folders an owner that ended was given, and those of
   *  every owner inside it. It runs on in the background, because taking
   *  a large folder back walks every file below it. */
  forget(owner: string): void {
    if (!this.enforced()) return;
    void this.sandbox
      .forget(owner)
      .catch(
        (e) =>
          void this.options.log.write(
            'fence',
            'warn',
            `the folders of ${owner} were not taken back: ${e instanceof Error ? e.message : String(e)}`,
          ),
      );
  }

  async close(): Promise<void> {
    await this.sandbox.close();
    await this.proxy.close();
  }
}

function isAbsoluteLike(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/');
}

/** Git Bash's `/c/Users/x` back to `C:\Users\x` so it resolves. */
function fromPosix(p: string): string {
  const m = p.match(/^\/([a-z])\/(.*)$/i);
  return m ? `${m[1]!.toUpperCase()}:\\${m[2]!.replace(/\//g, '\\')}` : p;
}
