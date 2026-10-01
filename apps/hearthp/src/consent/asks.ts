/**
 * Asks: the cards a turn raises, durable in the session log. `ask.opened`
 * is fsynced before a card is shown; an answer is one fsync of
 * `ask.closed` with the option and the grant the core computed, and the
 * grant is applied before the call resumes. First answer wins strictly.
 * The deadline is absolute and survives a restart; an ask raised while no
 * window is attached parks with no deadline, and the agent's question has
 * none: it waits until it is answered or its turn stops. An abort closes
 * the ask. A pick option is answered with the path the person picked,
 * checked before the ask closes, and the caller receives the path. A
 * question is answered with a choice or the person's own words, grants
 * nothing, and stays out of the authority log. A form an MCP server asks
 * for is answered with its values, which must fit the form's schema; it
 * grants nothing either.
 */
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import {
  schemaProblem,
  type Ask,
  type AskAnswer,
  type AskFacts,
  type AskKind,
  type AskOption,
  type Entry,
  type Grant,
  type Origin,
  type PrincipalRef,
} from '@hearthscale/contract';
import type { AuthorityLog } from '../authority/log.ts';
import type { GrantStore } from '../authority/grants.ts';
import { Refusal } from '../authority/principals.ts';
import type { LocalLog } from '../boot/log.ts';
import type { EventBus } from '../session/bus.ts';
import type { SessionStore } from '../session/store/store.ts';

/** How long an open card waits before it expires. */
const ASK_DEADLINE_MS = 10 * 60_000;

export interface AskResolution {
  ask: string;
  allow: boolean;
  outcome: 'answered' | 'expired' | 'closed' | 'covered';
  option?: string;
  grant?: Grant;
  answeredBy?: PrincipalRef;
  /** The path the person picked, on a pick option. */
  path?: string;
  /** The person's own words, answering a question. */
  text?: string;
  /** The form's values, on an allowed answer to an `elicitation` card. */
  content?: Record<string, unknown>;
}

interface OpenAsk {
  ask: Ask;
  origin: Origin;
  timer: NodeJS.Timeout | null;
  /** Closes the ask when it aborts. */
  signal: AbortSignal;
  resolve: (resolution: AskResolution) => void;
}

export interface AsksOptions {
  store: SessionStore;
  grants: GrantStore;
  authority: AuthorityLog;
  bus: EventBus;
  log: LocalLog;
  /** How many attachments can draw a card now. */
  windows(): number;
}

export interface OpenAskInput {
  session: string;
  /** The root of the session's tree, for a child's card. */
  authoritySession: string;
  turn: string;
  callId: string;
  kind: AskKind;
  principal: PrincipalRef;
  chain: PrincipalRef[];
  facts: AskFacts;
  options: AskOption[];
  origin: Origin;
  signal: AbortSignal;
  /** Epoch ms the card expires at, for a card whose subject ends then;
   *  absent, the card waits its own time. */
  deadline?: number;
}

export class Asks {
  private readonly open = new Map<string, OpenAsk>();

  constructor(private readonly options: AsksOptions) {}

  list(): Ask[] {
    return [...this.open.values()].map((o) => o.ask);
  }

  private emit(entry: Entry): void {
    this.options.bus.emit({ type: 'entry', entry });
  }

  /** Opens a durable ask and parks the caller on its answer. */
  async ask(input: OpenAskInput): Promise<AskResolution> {
    const now = Date.now();
    const parked = this.options.windows() === 0;
    const question = input.kind === 'question';
    const ask: Ask = {
      id: randomUUID(),
      kind: input.kind,
      principal: input.principal,
      chain: input.chain,
      session: input.session,
      authoritySession: input.authoritySession,
      turn: input.turn,
      callId: input.callId,
      facts: input.facts,
      options: input.options,
      openedAt: new Date(now).toISOString(),
      ...(!parked &&
        !question && {
          deadline: new Date(input.deadline ?? now + ASK_DEADLINE_MS).toISOString(),
        }),
    };
    this.emit(
      await this.options.store.append(
        input.session,
        { type: 'ask.opened', ask },
        { by: { kind: 'core' }, origin: input.origin, fsync: true },
      ),
    );
    this.options.bus.emit({ type: 'session.changed', session: input.session });
    if (parked) {
      // With no window attached the card waits; the notice reaches the
      // next window that attaches and names the conversation.
      const title = this.options.store.summary(input.session)?.title ?? 'a conversation';
      this.options.bus.emit({
        type: 'notify',
        app: input.principal.kind === 'app' ? input.principal.id : '',
        title: question ? 'A question for you' : 'Waiting for your answer',
        body: question
          ? `${title} asks: ${input.facts.question ?? ''}`
          : input.kind === 'elicitation'
            ? `${title} asks you to fill a form: ${input.facts.text ?? ''}`
            : `${title} needs a permission before it can go on.`,
        session: input.session,
      });
    }
    return this.wait(ask, input.origin, input.signal);
  }

  /** Opens an ask that belongs to no session: a surface's own click on a
   *  file or a folder outside every root, or a backend's request outside
   *  any call. It lives in memory only, so a restart drops it, and windows
   *  learn of it through `ask.changed`. The signal, when given, closes it. */
  askOutside(
    input: Omit<
      OpenAskInput,
      'session' | 'authoritySession' | 'turn' | 'callId' | 'origin' | 'signal'
    > & { signal?: AbortSignal },
  ): Promise<AskResolution> {
    const now = Date.now();
    const ask: Ask = {
      id: randomUUID(),
      kind: input.kind,
      principal: input.principal,
      chain: input.chain,
      facts: input.facts,
      options: input.options,
      openedAt: new Date(now).toISOString(),
      deadline: new Date(input.deadline ?? now + ASK_DEADLINE_MS).toISOString(),
    };
    this.options.bus.emit({ type: 'ask.changed' });
    return this.wait(ask, 'user', input.signal ?? new AbortController().signal);
  }

  /** Registers an ask the log holds open after a restart and parks the
   *  caller on it; a deadline already past expires it at once. */
  restore(ask: Ask, origin: Origin, signal: AbortSignal): Promise<AskResolution> {
    return this.wait(ask, origin, signal);
  }

  private wait(ask: Ask, origin: Origin, signal: AbortSignal): Promise<AskResolution> {
    return new Promise<AskResolution>((resolve) => {
      this.open.set(ask.id, { ask, origin, timer: this.expiry(ask), signal, resolve });
      const closed = () =>
        void this.close(ask.id, { ask: ask.id, allow: false, outcome: 'closed' });
      if (signal.aborted) closed();
      else signal.addEventListener('abort', closed, { once: true });
    });
  }

  /** The timer that expires an ask at its deadline; none without one. */
  private expiry(ask: Ask): NodeJS.Timeout | null {
    if (!ask.deadline) return null;
    return setTimeout(
      () => void this.close(ask.id, { ask: ask.id, allow: false, outcome: 'expired' }),
      Math.max(0, Date.parse(ask.deadline) - Date.now()),
    );
  }

  /** Records a grant the person gave, logs it, tells the windows, and
   *  closes the asks it now covers; answers whether it was new. */
  async mint(grant: Grant, by: PrincipalRef): Promise<boolean> {
    if (!(await this.options.grants.add(grant))) return false;
    await this.options.authority.append(by, { type: 'grant.added', grant });
    this.options.bus.emit({ type: 'grant.changed' });
    await this.coverBy(grant);
    return true;
  }

  /** The path a pick answer names, checked: an absolute path to a folder
   *  or a file, as the option asks, that a file grant may cover. A path
   *  that fails is refused in words and the ask stays open. */
  private async picked(pick: 'folder' | 'file', path: string | undefined): Promise<string> {
    const what = pick === 'folder' ? 'a folder' : 'a file';
    if (!path || !isAbsolute(path)) {
      throw new Refusal(
        'invalid',
        `This answer picks ${what}: it carries the absolute path the person picked.`,
      );
    }
    const target = resolve(path);
    const info = await stat(target).catch(() => null);
    if (!info) throw new Refusal('invalid', `${target} does not exist`);
    if (pick === 'folder' ? !info.isDirectory() : !info.isFile()) {
      throw new Refusal('invalid', `${target} is not ${what}`);
    }
    const refusal = await this.options.grants.fileRefusal(target);
    if (refusal) throw new Refusal('refused', refusal);
    return target;
  }

  /** A surface's answer; false when no such ask is open. The grant the
   *  chosen option carries is recorded before the parked call resumes. */
  async answer(id: string, answer: AskAnswer, by: PrincipalRef): Promise<boolean> {
    const held = this.open.get(id);
    if (!held) return false;
    const question = held.ask.kind === 'question';
    const text = question && answer.allow ? answer.text?.trim() : undefined;
    const option = answer.allow ? held.ask.options.find((o) => o.id === answer.option) : undefined;
    if (answer.allow && !option && !text) return false;
    if (answer.path !== undefined && !option?.pick) {
      throw new Refusal('invalid', 'a path answers a pick option only');
    }
    const form = held.ask.kind === 'elicitation';
    if (answer.content !== undefined && !(form && answer.allow)) {
      throw new Refusal('invalid', 'content answers a form only, when the person sends it');
    }
    const content = form && answer.allow ? (answer.content ?? {}) : undefined;
    const schema = held.ask.facts.schema;
    const wrong = content && schema && schemaProblem(schema, content, 'the form');
    if (wrong) throw new Refusal('invalid', wrong);
    const path = option?.pick ? await this.picked(option.pick, answer.path) : undefined;
    if (this.open.get(id) !== held) return false;
    // The map entry goes first, so a second answer arriving while the
    // grant is written finds nothing.
    this.open.delete(id);
    if (held.timer) clearTimeout(held.timer);
    const grant: Grant | undefined = option?.grant && {
      principal: option.grant.principal,
      right: option.grant.right,
      subject: option.grant.subject,
      label: option.label,
      createdAt: new Date().toISOString(),
      ...(option.grant.pin && { pin: option.grant.pin }),
      // A session grant belongs to the tree: a child's card grants the
      // root, so the siblings and the root itself are covered.
      ...(option.grant.scope === 'session' &&
        held.ask.authoritySession && { session: held.ask.authoritySession }),
    };
    try {
      if (grant) await this.mint(grant, by);
      if (!question) {
        await this.options.authority.append(by, {
          type: 'ask.answered',
          ask: id,
          kind: held.ask.kind,
          option: option?.id ?? 'no',
          allow: answer.allow,
        });
      }
    } catch (e) {
      // A grant or an answer record the store refuses leaves the ask open
      // for another answer, unless its call stopped meanwhile.
      this.open.set(id, held);
      held.timer = this.expiry(held.ask);
      this.options.bus.emit({ type: 'ask.changed' });
      if (held.signal.aborted) void this.close(id, { ask: id, allow: false, outcome: 'closed' });
      throw e;
    }
    await this.finish(held, {
      ask: id,
      allow: answer.allow,
      outcome: 'answered',
      ...(option && { option: option.id }),
      ...(grant && { grant }),
      answeredBy: by,
      ...(path && { path }),
      ...(text && { text }),
      ...(content && { content }),
    });
    return true;
  }

  /** Closes every open ask a grant now covers, with the grant as its
   *  answer, so the parked calls resume: an ask is covered when one of
   *  its options would grant a right the principal now holds for the
   *  ask's tree. */
  private async coverBy(grant: Grant): Promise<void> {
    for (const held of [...this.open.values()]) {
      const covered = held.ask.options.some(
        (o) =>
          o.grant &&
          this.options.grants.covers(
            o.grant.principal,
            o.grant.right,
            o.grant.subject,
            held.ask.authoritySession,
          ),
      );
      if (!covered) continue;
      this.open.delete(held.ask.id);
      if (held.timer) clearTimeout(held.timer);
      await this.finish(held, { ask: held.ask.id, allow: true, outcome: 'covered', grant });
    }
  }

  /** Closes an ask on its abort or its deadline. The caller resumes also
   *  when the close cannot be recorded, and the local log keeps the
   *  failure. */
  private async close(id: string, resolution: AskResolution): Promise<void> {
    const held = this.open.get(id);
    if (!held) return;
    this.open.delete(id);
    if (held.timer) clearTimeout(held.timer);
    try {
      await this.finish(held, resolution);
    } catch (e) {
      await this.options.log.write(
        'ask',
        'error',
        `${held.ask.session}: the close of a card was not recorded: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  private async finish(held: OpenAsk, resolution: AskResolution): Promise<void> {
    const session = held.ask.session;
    if (!session) {
      this.options.bus.emit({ type: 'ask.changed' });
      held.resolve(resolution);
      return;
    }
    try {
      this.emit(
        await this.options.store.append(
          session,
          {
            type: 'ask.closed',
            ask: held.ask.id,
            outcome: resolution.outcome,
            ...(resolution.answeredBy && { answeredBy: resolution.answeredBy }),
            ...(resolution.option && { option: resolution.option }),
            allow: resolution.allow,
            ...(resolution.grant && { grant: resolution.grant }),
            ...(resolution.text && { text: resolution.text }),
          },
          { by: resolution.answeredBy ?? { kind: 'core' }, origin: held.origin, fsync: true },
        ),
      );
    } finally {
      this.options.bus.emit({ type: 'session.changed', session });
      held.resolve(resolution);
    }
  }
}
