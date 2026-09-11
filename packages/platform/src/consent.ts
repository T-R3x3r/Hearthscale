/**
 * The consent broker: the decision ladder, and the asks it raises. An ask
 * is a durable, addressed event every paired surface receives; first
 * answer wins; at the deadline, and at once where no surface is attached
 * to answer, the call fails with `consent.unattended` instead of waiting.
 */
import { randomUUID } from 'node:crypto';
import type {
  Ask,
  AskAnswer,
  AskKind,
  ConsentEntry,
  GrantCapability,
  PlatformEvent,
  Principal,
} from '@hearthscale/contract';
import {
  FILE_TOKEN,
  resolvePath,
  type GateResult,
  type Tool,
  type ToolGate,
} from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { GrantStore } from './grants.ts';
import { isInsideAny } from './paths.ts';
import type { LevelStore } from './levels.ts';
import { judge } from './review/judge.ts';
import type { ReviewVerdict } from './review/reviewer.ts';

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
  /** One reviewer turn on the session's own chat card, for an action the
   *  judge abstained on, described in words. It throws where no review
   *  could be obtained, and a review that cannot be obtained is not an
   *  approval. */
  review: (
    appId: string,
    sessionId: string,
    action: string,
    signal: AbortSignal,
  ) => Promise<ReviewVerdict>;
  /** How many surfaces are attached to the event stream. An ask nobody
   *  can answer is never parked. */
  attachedStreams: () => number;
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
   *  deadline passed, the turn was aborted, or no surface was attached
   *  to answer it. */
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
      // Nobody is attached to answer it, so the ask is on the record and
      // the notification is the only surface it reaches; the caller
      // fails now instead of at the deadline.
      if (this.options.attachedStreams() === 0) {
        this.options.emit({
          type: 'notify',
          title: `${principalLabel(principal)} is waiting for approval`,
          body: `${subjectOf(kind, facts)} — nothing was attached to answer.`,
          ...(sessionId && { sessionId }),
        });
        this.close(ask.id, null);
      }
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
    // A `sessions.spawn` subject is an app, not a path, so it reads as
    // what the allowance lets the holder do with it. A `terminal` subject
    // is the folder a shell starts in, under the window that holds the
    // tab, which is what the card said.
    const label =
      grant.capability === 'sessions.spawn'
        ? `start sessions in ${grant.path.replace(/^app:/, '')}`
        : grant.capability === 'terminal'
          ? `A terminal may start in ${grant.path} from the ${principalLabel(ask.principal)} window`
          : `${grant.capability === 'fs.write' ? 'read and write' : 'read'} ${grant.path}`;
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
   *  the ask as its last step. Only Supervised ever asks: Full access runs
   *  everything a conversation can answer, and Auto runs what stays inside
   *  the app's reach and reviews the rest, running or refusing it. */
  gateFor(appId: string, sessionId: string, signal: AbortSignal): ToolGate {
    const principal: Principal = { kind: 'app', id: appId };
    return async ({ tool, args, argumentsText }) => {
      const path = pathOf(tool, args);
      const level = this.options.levels.levelFor(appId);

      // 1. The deny list holds regardless of the level.
      if (tool.mutating && path && isInsideAny(path, this.options.denyWrite)) {
        return { run: false, error: `refused: ${path} is inside the Hearthscale data root` };
      }

      // 2. Full access answers everything a conversation can answer.
      if (level === 'skip') return { run: true, by: 'level' };

      const denyRead = path !== undefined && isInsideAny(path, this.options.denyRead);
      const own = tool.origin === 'app' && this.options.ownSandbox(appId);
      const command =
        tool.definition.name === 'bash'
          ? String((args as { command?: unknown }).command ?? '')
          : null;

      // 3. Auto asks nothing either. A command is judged and then
      // reviewed; a file beyond the app's root and granted trees, or in
      // the deny-read set, is reviewed; everything else runs, because the
      // fence and the grants already bound what it can touch.
      if (level === 'auto') {
        if (command !== null)
          return this.reviewed(appId, sessionId, command, `Shell command:\n${command}`, signal);
        if (path && (denyRead || !this.withinReach(principal, tool, path))) {
          const verb = tool.mutating ? 'write' : 'read';
          return this.reviewed(
            appId,
            sessionId,
            null,
            `File ${verb} outside the app's granted folders, with the ${tool.definition.name} tool:\n${path}\nArguments:\n${argumentsText.slice(0, 1500)}`,
            signal,
          );
        }
        if (!tool.mutating && !tool.outbound) {
          return tool.origin === 'app'
            ? { run: true, by: 'manifest' }
            : { run: true, by: 'silent' };
        }
        if (path && this.options.grants.covers(principal, 'fs.write', path)) {
          return { run: true, by: 'grant' };
        }
        return { run: true, by: 'level' };
      }

      // 4. Supervised. A read inside the deny-read set asks, whatever the
      // tool is.
      if (!denyRead) {
        // 5. A tool that changes nothing and sends nothing runs silently,
        // unless the app authored its own sandbox, whose every tool is
        // ask-tier (§9). An app tool’s flags are its manifest’s consented
        // facts, and the silence they buy is recorded as the manifest’s
        // doing.
        if (!own && !tool.mutating && !tool.outbound) {
          return tool.origin === 'app'
            ? { run: true, by: 'manifest' }
            : { run: true, by: 'silent' };
        }
        // 6. A connector tool is outbound, so the durable grant the
        // user's first yes minted is what silences it.
        if (tool.origin === 'connector' && tool.connector) {
          return this.gateConnector(appId, tool.connector, tool.definition.name, sessionId, signal);
        }
        // 7. Under an enforced quiet sandbox, the shell runs silently: a
        // process that cannot write or connect is a read (§9). The tool
        // itself raises the violation card when the fence pushes back.
        if (command !== null && this.options.sandboxEnforced()) {
          return { run: true, by: 'sandbox' };
        }
        // 8. A durable grant the user created covers it.
        if (
          path &&
          !tool.outbound &&
          WRITE_GRANTABLE.has(tool.definition.name) &&
          this.options.grants.covers(principal, 'fs.write', path)
        ) {
          return { run: true, by: 'grant' };
        }
      }

      // 9. Ask.
      const facts: Ask['facts'] = {
        tool: tool.definition.name,
        argumentsText,
        ...(path && { path }),
        ...(command !== null && { command }),
        ...(denyRead && { denyRead: true }),
        ...(command !== null && !this.options.sandboxEnforced() && { unsandboxed: true }),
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

  /** A connector tool: the durable `connector` grant for this app and
   *  connector silences it, the skip silences it and mints nothing, and
   *  anything else raises one `connector.use` ask whose yes mints the
   *  grant. */
  private async gateConnector(
    appId: string,
    connector: string,
    toolName: string,
    sessionId: string,
    signal: AbortSignal,
  ): Promise<GateResult> {
    const principal: Principal = { kind: 'app', id: appId };
    const held = this.options.grants
      .list()
      .some(
        (g) =>
          g.capability === 'connector' &&
          g.subject === connector &&
          g.principal.kind === 'app' &&
          g.principal.id === appId,
      );
    if (held) return { run: true, by: 'grant' };
    if (this.options.levels.levelFor(appId) === 'skip') return { run: true, by: 'level' };
    const resolution = await this.ask(
      'connector.use',
      principal,
      { connector, tool: toolName },
      sessionId,
      signal,
    );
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
    const label = `${appId} may use ${connector}`;
    const added = await this.options.grants.add({
      principal,
      capability: 'connector',
      subject: connector,
      label,
      createdAt: new Date().toISOString(),
    });
    if (added) {
      await this.options.authority.append('grant.added', label, { principal });
      this.options.emit({ type: 'grant/changed' });
    }
    return {
      run: true,
      by: 'user',
      answeredBy: resolution.answeredBy,
      ...(added && { grantAdded: true }),
    };
  }

  /** True when the path lies inside the tool's own root or a tree the
   *  user granted the app, for reading or for writing. */
  private withinReach(principal: Principal, tool: Tool, path: string): boolean {
    if (tool.root !== undefined && isInsideAny(path, [tool.root])) return true;
    return (
      this.options.grants.covers(principal, 'fs.read', path) ||
      this.options.grants.covers(principal, 'fs.write', path)
    );
  }

  /** The `auto` level's answer for one action: the free judge, for a
   *  command, then the reviewer, then the verdict. `low` runs unless the
   *  user refused it, `high` runs only where the user asked for it, and
   *  `too_destructive` never runs. Nothing here asks: an action the review
   *  does not clear is refused, and the refusal names the reason, as is a
   *  review that could not be obtained. */
  private async reviewed(
    appId: string,
    sessionId: string,
    command: string | null,
    action: string,
    signal: AbortSignal,
  ): Promise<GateResult> {
    if (command !== null && (await judge(command))) {
      return { run: true, by: 'review', review: { stage: 'judge' } };
    }
    let verdict: ReviewVerdict;
    try {
      verdict = await this.options.review(appId, sessionId, action, signal);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      return {
        run: false,
        error: `refused: no review of this call was obtained: ${why}`,
        record: { decision: 'refused', by: 'review' },
      };
    }
    const review: ConsentEntry['review'] = {
      stage: 'reviewer',
      model: verdict.model,
      risk: verdict.risk,
      authorization: verdict.authorization,
      ...(verdict.correctness && { correctness: verdict.correctness }),
    };
    const runs =
      verdict.risk === 'low'
        ? verdict.authorization !== 'explicitly_no'
        : verdict.risk === 'high' && verdict.authorization === 'explicitly_yes';
    if (!runs) {
      return {
        run: false,
        error: `refused by the review: ${verdict.reason}`,
        record: { decision: 'refused', by: 'review', review },
      };
    }
    return { run: true, by: 'review', review };
  }
}

/** Who the ask would give the allowance to, as a notification names
 *  them. */
function principalLabel(principal: Principal): string {
  return principal.kind === 'core' ? 'Hearthscale' : principal.id;
}

/** What a notification says was asked. The card's own words live in the
 *  surface that draws it, so the facts carry the subject here. */
function subjectOf(kind: AskKind, facts: Ask['facts']): string {
  return facts.tool ? `the ${facts.tool} call did not run` : `a ${kind} request went unanswered`;
}

/** The resolved absolute path a call would touch, for the tools that
 *  carry one. It resolves against the root the tool was built with, so the
 *  gate decides on the path the tool opens. An attachment token is not a
 *  path: attaching minted its read grant, so the read runs like any silent
 *  read. */
function pathOf(tool: Tool, args: unknown): string | undefined {
  const name = tool.definition.name;
  if (name !== 'read' && name !== 'write' && name !== 'edit' && name !== 'find') return undefined;
  if (tool.root === undefined) return undefined;
  const { path } = args as { path?: unknown };
  if (typeof path !== 'string') return undefined;
  if (FILE_TOKEN.test(path.trim())) return undefined;
  return resolvePath(tool.root, path);
}
