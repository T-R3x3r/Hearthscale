/**
 * The consent broker: the decision of `docs/PLATFORM.md` §4.4, and the
 * asks it raises. An ask is a durable, addressed event every paired
 * surface receives; first answer wins; at the deadline the call fails
 * with `consent.unattended` instead of waiting forever.
 */
import { randomUUID } from 'node:crypto';
import type {
  Ask,
  AskAnswer,
  AskKind,
  GrantCapability,
  PlatformEvent,
  Principal,
} from '@hearthscale/contract';
import { FILE_TOKEN, resolvePath, type Tool, type ToolGate } from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { GrantStore } from './grants.ts';
import { isInsideAny } from './paths.ts';
import type { LevelStore } from './levels.ts';

/** How long an open ask waits before it refuses. */
const ASK_DEADLINE_MS = 10 * 60_000;

/** The tools whose file writes a durable folder grant may cover. Shell
 *  commands and connector calls never gain one. */
const WRITE_GRANTABLE = new Set(['write', 'edit']);

export interface ConsentBrokerOptions {
  grants: GrantStore;
  levels: LevelStore;
  authority: AuthorityLog;
  /** The deny-read set (§4.4): reading inside always asks. */
  denyRead: string[];
  /** Paths no tool may write into, whatever the level says: the platform
   *  data root and the plugins folder. */
  denyWrite: string[];
  emit: (event: PlatformEvent) => void;
  /** Whether the machine's sandbox holds writes and network (§9); the
   *  ladder's step 4 and the "unsandboxed" label both read it. */
  sandboxEnforced: () => boolean;
  /** Apps under their own sandbox: their reads ask like their mutations,
   *  and the card names the sandbox. */
  ownSandbox: (appId: string) => boolean;
}

interface AskResolution {
  answer: AskAnswer;
  answeredBy?: string;
  grantAdded?: boolean;
}

interface OpenAsk {
  ask: Ask;
  timer: NodeJS.Timeout;
  resolve: (resolution: AskResolution | null) => void;
}

export class ConsentBroker {
  private readonly open = new Map<string, OpenAsk>();
  /** Deny-read paths a surface approved through an ask; cleared at
   *  restart with the asks themselves. */
  readonly approvedReads = new Set<string>();

  constructor(private readonly options: ConsentBrokerOptions) {}

  list(): Ask[] {
    return [...this.open.values()].map((o) => o.ask);
  }

  /** Opens an ask and parks the caller on the answer; `null` means the
   *  deadline passed or the turn was aborted. */
  ask(
    kind: AskKind,
    principal: Principal,
    facts: Ask['facts'],
    sessionId?: string,
    signal?: AbortSignal,
  ): Promise<AskResolution | null> {
    const now = Date.now();
    const ask: Ask = {
      id: randomUUID(),
      kind,
      principal,
      ...(sessionId && { sessionId }),
      facts,
      createdAt: new Date(now).toISOString(),
      deadline: new Date(now + ASK_DEADLINE_MS).toISOString(),
    };
    return new Promise<AskResolution | null>((resolve) => {
      const timer = setTimeout(() => this.close(ask.id, null), ASK_DEADLINE_MS);
      this.open.set(ask.id, { ask, timer, resolve });
      signal?.addEventListener('abort', () => this.close(ask.id, null), { once: true });
      this.options.emit({ type: 'ask/opened', ask });
    });
  }

  /** A surface's answer; false when no such ask is open. A grant riding
   *  the answer is recorded before the parked call resumes. */
  async answer(id: string, answer: AskAnswer, answeredBy: string): Promise<boolean> {
    const entry = this.open.get(id);
    if (!entry) return false;
    let grantAdded = false;
    if (answer.allow && answer.grant) {
      grantAdded = await this.recordGrant(entry.ask, answer.grant);
    }
    // Approving a file the panel raised — a deny-read path or one outside
    // every granted root — keeps it readable until restart, so the retry
    // succeeds without a second card.
    if (answer.allow && entry.ask.facts.path && entry.ask.facts.want === 'fs.read') {
      this.approvedReads.add(entry.ask.facts.path);
    }
    this.close(id, { answer, answeredBy, grantAdded }, answeredBy);
    return true;
  }

  private async recordGrant(
    ask: Ask,
    grant: { path: string; capability: GrantCapability },
  ): Promise<boolean> {
    const label = `${grant.capability === 'fs.write' ? 'read and write' : 'read'} ${grant.path}`;
    const added = await this.options.grants.add({
      principal: ask.principal,
      capability: grant.capability,
      subject: grant.path,
      label,
      createdAt: new Date().toISOString(),
    });
    if (added) {
      await this.options.authority.append('grant.added', label, { principal: ask.principal });
      this.options.emit({ type: 'grant/changed' });
    }
    return added;
  }

  private close(id: string, resolution: AskResolution | null, answeredBy?: string): void {
    const entry = this.open.get(id);
    if (!entry) return;
    this.open.delete(id);
    clearTimeout(entry.timer);
    this.options.emit({
      type: 'ask/closed',
      askId: id,
      allow: resolution?.answer.allow === true,
      ...(answeredBy && { answeredBy }),
      outcome: resolution ? 'answered' : 'expired',
    });
    entry.resolve(resolution);
  }

  /** The gate one session's turns run under: the decision ladder, with
   *  the ask as its last step. */
  gateFor(appId: string, sessionId: string, signal: AbortSignal): ToolGate {
    const principal: Principal = { kind: 'app', id: appId };
    return async ({ tool, args, argumentsText }) => {
      const path = pathOf(tool, args);

      // 1. The deny list holds regardless of the level.
      if (tool.mutating && path && isInsideAny(path, this.options.denyWrite)) {
        return { run: false, error: `refused: ${path} is inside the Hearthscale data root` };
      }

      // 2. A read inside the deny-read set asks, whatever the tool is.
      const denyRead = path !== undefined && isInsideAny(path, this.options.denyRead);
      const own = tool.origin === 'app' && this.options.ownSandbox(appId);
      if (!denyRead) {
        // A connector tool only reaches an agent through the slot
        // binding the user made and the pinned tool set they accepted;
        // that binding is the per-connector durable grant (§8).
        if (tool.origin === 'connector') return { run: true, by: 'grant' };
        // 3. A tool that changes nothing and sends nothing runs silently,
        // unless the app authored its own sandbox, whose every tool is
        // ask-tier (§9). An app tool’s flags are its manifest’s consented
        // facts, and the silence they buy is recorded as the manifest’s
        // doing.
        if (!own && !tool.mutating && !tool.outbound) {
          return tool.origin === 'app'
            ? { run: true, by: 'manifest' }
            : { run: true, by: 'silent' };
        }
        // 4. Under an enforced quiet sandbox, the shell runs silently: a
        // process that cannot write or connect is a read (§9). The tool
        // itself raises the violation card when the fence pushes back.
        if (tool.definition.name === 'bash' && this.options.sandboxEnforced()) {
          return { run: true, by: 'sandbox' };
        }
        // 5. A durable grant the user created covers it.
        if (
          path &&
          !tool.outbound &&
          WRITE_GRANTABLE.has(tool.definition.name) &&
          this.options.grants.covers(principal, 'fs.write', path)
        ) {
          return { run: true, by: 'grant' };
        }
        // 6. The level: `skip` silences everything a conversation can
        // answer, and `auto` silences what stays on this machine.
        const level = this.options.levels.levelFor(appId);
        if (level === 'skip' || (level === 'auto' && !tool.outbound)) {
          return { run: true, by: 'level' };
        }
      }

      // 7. Ask.
      const facts: Ask['facts'] = {
        tool: tool.definition.name,
        argumentsText,
        ...(path && { path }),
        ...(tool.definition.name === 'bash' && {
          command: (args as { command?: string }).command,
        }),
        ...(denyRead && { denyRead: true }),
        ...(tool.definition.name === 'bash' &&
          !this.options.sandboxEnforced() && { unsandboxed: true }),
        ...(tool.origin === 'app' && this.options.ownSandbox(appId) && { sandbox: `app:${appId}` }),
      };
      const resolution = await this.ask('tool', principal, facts, sessionId, signal);
      if (resolution === null) {
        return {
          run: false,
          error: 'nobody was available to approve this call',
          record: { decision: 'unattended' },
        };
      }
      if (!resolution.answer.allow) {
        return {
          run: false,
          error: 'The user did not consent to this call.',
          record: { decision: 'refused', answeredBy: resolution.answeredBy },
        };
      }
      return {
        run: true,
        by: 'user',
        answeredBy: resolution.answeredBy,
        ...(resolution.grantAdded && { grantAdded: true }),
      };
    };
  }
}

/** The resolved absolute path a call would touch, for the tools that
 *  carry one. It resolves against the root the tool was built with, so the
 *  gate decides on the path the tool opens. An attachment token is not a
 *  path: attaching minted its read grant, so the read runs like any silent
 *  read. */
function pathOf(tool: Tool, args: unknown): string | undefined {
  const name = tool.definition.name;
  if (name !== 'read' && name !== 'write' && name !== 'edit') return undefined;
  if (tool.root === undefined) return undefined;
  const { path } = args as { path?: unknown };
  if (typeof path !== 'string') return undefined;
  if (FILE_TOKEN.test(path.trim())) return undefined;
  return resolvePath(tool.root, path);
}
