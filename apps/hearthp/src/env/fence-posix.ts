/**
 * The fence on macOS and Linux: the sandbox runtime enforces each
 * process's own read and write lists per exec, and sends its network to
 * the fence's proxy, whose ports it is given in place of its own. The
 * runtime writes the proxy's address into the command without a
 * credential; the process's own credential is written into that address,
 * and a command the runtime did not route through the proxy is refused.
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { SandboxManager, type SandboxRuntimeConfig } from '@anthropic-ai/sandbox-runtime';
import type { FenceFloor, PlatformSandbox, RunPolicy, WrapOptions } from './fence.ts';
import { findBash } from './runs.ts';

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

export class PosixSandbox implements PlatformSandbox {
  readonly where = process.platform === 'darwin' ? 'macOS sandbox-exec' : 'bubblewrap and seccomp';
  readonly keeps = 'each one keeps the folders and hosts it started with';
  readonly reachesHome = true;
  private ports = { http: 0, socks: 0 };
  private initialized = false;

  constructor(private readonly floor: FenceFloor) {}

  /** Any free loopback port serves: the runtime lets the process reach
   *  exactly the ports it is given. */
  async open(): Promise<number[]> {
    return [0, 0];
  }

  async prepare(ports: { http: number; socks: number }): Promise<string | null> {
    if (!SandboxManager.isSupportedPlatform()) return 'this platform has no sandbox provider';
    const check = await SandboxManager.checkDependenciesAsync();
    if (check.errors.length > 0) return check.errors.join('; ');
    this.ports = ports;
    await SandboxManager.initialize(
      {
        network: {
          allowedDomains: [],
          deniedDomains: [],
          httpProxyPort: ports.http,
          socksProxyPort: ports.socks,
        },
        filesystem: this.filesystem({ folders: [], hosts: [], reviewed: [] }),
        ...(APPLY_SECCOMP && { seccomp: { applyPath: APPLY_SECCOMP } }),
      },
      undefined,
      true,
    );
    this.initialized = true;
    return null;
  }

  private filesystem(policy: RunPolicy): SandboxRuntimeConfig['filesystem'] {
    // A folder a process may add entries to is as much as the runtime
    // can allow: writing it.
    const write = [
      ...new Set([
        this.floor.tempDir,
        ...policy.folders.flatMap((f) => [...f.write, ...(f.create ?? [])]),
      ]),
    ];
    return {
      denyRead: [...this.floor.denyRead],
      allowRead: [...new Set([...policy.folders.flatMap((f) => f.read), ...write])],
      allowWrite: write,
      denyWrite: [this.floor.dataRoot],
    };
  }

  async wrap(
    command: string,
    cwd: string,
    policy: RunPolicy,
    proxy: { http: string; socks: string },
    options: WrapOptions,
  ) {
    const commandId = randomUUID();
    const wrapped = await SandboxManager.wrapWithSandboxArgv(
      command,
      findBash(),
      { filesystem: this.filesystem(policy) },
      undefined,
      cwd,
      { commandId, commandText: options.label },
    );
    const credential = credentialed(this.ports, proxy);
    const argv = wrapped.argv.map(credential.apply);
    const env: NodeJS.ProcessEnv = { ...process.env, ...options.env };
    for (const [key, value] of Object.entries(wrapped.env)) {
      if (value !== undefined) env[key] = credential.apply(value);
    }
    if (!credential.applied()) {
      throw new Error('the sandbox runtime did not route the command through the fence proxy');
    }
    return {
      argv,
      env,
      lines: () =>
        SandboxManager.getSandboxViolationStore()
          .getViolationsForCommand(commandId)
          .map((v) => v.line),
      release: async () => {},
    };
  }

  /** Nothing is given ahead of a process. */
  async ready(): Promise<void> {}

  /** Nothing is kept between processes. */
  async forget(): Promise<void> {}

  async close(): Promise<void> {
    if (this.initialized) await SandboxManager.reset().catch(() => {});
  }
}

/** Writes a process's credential into the proxy addresses the runtime
 *  wrote without one, and tells whether any was found. */
function credentialed(
  ports: { http: number; socks: number },
  proxy: { http: string; socks: string },
) {
  const userinfo = (url: string) => {
    const parsed = new URL(url);
    return `${parsed.username}:${parsed.password}@`;
  };
  const swaps: [string, string][] = [
    [`://localhost:${ports.http}`, `://${userinfo(proxy.http)}localhost:${ports.http}`],
    [`://localhost:${ports.socks}`, `://${userinfo(proxy.socks)}localhost:${ports.socks}`],
  ];
  let found = false;
  return {
    apply: (text: string): string => {
      let out = text;
      for (const [plain, withCredential] of swaps) {
        if (!out.includes(plain)) continue;
        found = true;
        out = out.split(plain).join(withCredential);
      }
      return out;
    },
    applied: () => found,
  };
}
