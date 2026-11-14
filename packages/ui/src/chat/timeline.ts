/**
 * The transcript's rows, derived from a session's entries and its live
 * turn. The log becomes a list of timeline entries in the order the
 * person reads them: prompts, thoughts, answers, calls, and what calls
 * made. The rows then fold that list: a settled turn behind "Worked for
 * 22s", a finished run of calls into one sentence, the live turn into one
 * row that names what runs now. What a call made for the person, its
 * pictures, sounds and views, and the helpers it started, never folds.
 */
import type { Entry, PermissionLevel, StopReason, UserPart } from '@hearthscale/contract';
import {
  changedOf,
  citationsOf,
  mediaOf,
  settledTurns,
  type Cited,
  type MediaItem,
  type WorkEntry,
} from './work.js';
import { formatDuration } from './tool-words.js';

type UserMessage = Extract<Entry, { type: 'user.message' }>;
type AppEntry = Extract<Entry, { type: 'app.entry' }>;
type Folded = Extract<Entry, { type: 'compaction.folded' }>;

type NoticeTone = 'bad' | 'warn';

/** One thing the person reads, in order, before any folding. */
type TimelineEntry =
  | {
      kind: 'user';
      id: string;
      at: string;
      entry: UserMessage | null;
      text: string;
      /** A prompt not yet logged carries its parts here. */
      parts?: UserPart[];
    }
  | { kind: 'reasoning'; id: string; turn: string; text: string }
  | {
      kind: 'assistant';
      id: string;
      /** The answer's place in its turn, the same while it streams and
       *  once it is logged. */
      key: string;
      at: string;
      turn: string;
      text: string;
      /** The answer's words came as the model's reasoning. */
      reasoning?: true;
    }
  | { kind: 'work'; id: string; turn: string; work: WorkEntry }
  | { kind: 'media'; id: string; turn: string; items: MediaItem[]; call: WorkEntry }
  | { kind: 'view'; id: string; turn: string; work: WorkEntry }
  | { kind: 'changed-files'; id: string; turn: string; paths: string[] }
  | { kind: 'citations'; id: string; turn: string; cited: Cited[] }
  | { kind: 'compaction'; id: string; entry: Folded }
  | { kind: 'thread-mark'; id: string }
  | { kind: 'level'; id: string; level: PermissionLevel }
  | { kind: 'notice'; id: string; turn: string | null; tone: NoticeTone; text: string }
  | { kind: 'app-entry'; id: string; entry: AppEntry };

type ActivityEntry = Extract<TimelineEntry, { kind: 'reasoning' | 'work' }>;

/** One row of the transcript. */
export type TimelineRow =
  | {
      kind: 'user';
      id: string;
      at: string;
      entry: UserMessage | null;
      text: string;
      parts?: UserPart[];
    }
  | {
      kind: 'assistant';
      id: string;
      /** The answer's place in its turn, the same while it streams and
       *  once it is logged. */
      key: string;
      at: string;
      turn: string;
      text: string;
      /** The answer's words came as the model's reasoning. */
      reasoning?: true;
      /** The actions under a settled turn's final answer show here. */
      meta: boolean;
    }
  /** The actions of a final answer, moved below the calls that followed it. */
  | { kind: 'assistant-meta'; id: string; at: string; answer: string; text: string }
  | {
      kind: 'activity-group';
      id: string;
      groupId: string;
      turn: string;
      entries: ActivityEntry[];
      expanded: boolean;
      active: boolean;
    }
  | {
      kind: 'work-live';
      id: string;
      groupId: string;
      /** The call the row names: the running one, else the newest. */
      entry: WorkEntry;
      entries: WorkEntry[];
      expanded: boolean;
      active: boolean;
    }
  | {
      kind: 'work-toggle';
      id: string;
      groupId: string;
      turn: string;
      entries: WorkEntry[];
      expanded: boolean;
      hasFailure: boolean;
    }
  /** One call alone, or the opened list of a run. */
  | { kind: 'work'; id: string; entries: WorkEntry[]; opened: boolean }
  | {
      kind: 'spawn';
      id: string;
      groupId: string;
      turn: string;
      entries: WorkEntry[];
      expanded: boolean;
      live: boolean;
    }
  | { kind: 'media'; id: string; turn: string; items: MediaItem[]; call: WorkEntry }
  | { kind: 'view'; id: string; work: WorkEntry }
  | { kind: 'changed-files'; id: string; paths: string[] }
  /** The files a settled turn's calls link to, under its answer. */
  | { kind: 'citations'; id: string; cited: Cited[] }
  | { kind: 'turn-fold'; id: string; label: string; expanded: boolean }
  /** The live turn's header; its clock stands still while the turn waits
   *  for the person. */
  | { kind: 'working'; id: string; since: number; paused: boolean }
  | { kind: 'thinking'; id: string; waitingForYou: boolean }
  | { kind: 'compaction'; id: string; entry: Folded }
  | { kind: 'thread-mark'; id: string }
  /** Where the level the turns run at changes, before the first reply at
   *  the new one. */
  | { kind: 'level'; id: string; level: PermissionLevel }
  | { kind: 'notice'; id: string; tone: NoticeTone; text: string }
  | { kind: 'app-entry'; id: string; entry: AppEntry }
  /** A message sent while the turn runs, which the turn has not read yet. */
  | { kind: 'queued'; id: string; text: string };

/** The live turn as the chat holds it between entries. */
export interface LiveTurn {
  turn: string | null;
  /** When the turn started, for the working row's clock. */
  since: number;
  text: string;
  reasoning: string;
  /** A card of the turn waits for the person. */
  waitingForYou: boolean;
}

interface TimelineInput {
  path: Entry[];
  all: Entry[];
  work: ReadonlyMap<string, WorkEntry>;
  /** The running turn, or null while none runs. */
  live: LiveTurn | null;
  /** The prompt sent and not yet in the log. */
  pending: { text: string; parts: UserPart[] } | null;
  /** Messages sent while the turn runs, not yet read. */
  queued: string[];
  /** The ids of the groups, runs and folds the person opened. */
  open: ReadonlySet<string>;
  /** The platform stopped while a turn ran. */
  stopped: boolean;
}

/** One id for whatever row stands for the live turn's activity, so the
 *  row changes in place as it turns from thinking to a call and back. */
const LIVE_ROW = 'live-activity-row';

/** The words a reply's ending says when it is not a clean end. */
const ENDINGS: Partial<Record<Extract<Entry, { type: 'agent.message' }>['stop'], string>> = {
  interrupted: 'Hearthscale stopped while this reply was being written.',
  length: 'The reply reached the model’s length limit.',
};

/** The words a turn's ending says after its last reply, where the reply
 *  itself does not say why the turn ended. */
const TURN_ENDINGS: Partial<Record<StopReason, string>> = {
  repeated:
    'The reply stopped because the same step was repeated again and again. Send a message to continue, or choose another model.',
};

/** The words of a reply that reached its length limit before any answer. */
const UNANSWERED =
  'The whole reply was used for thinking, and no answer was written. Ask again, or ask for a shorter answer.';

/** The prompt's text, its text parts one per line. */
export function promptText(entry: UserMessage): string {
  return entry.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join('\n');
}

/** The log in reading order, before any folding. */
function timelineEntriesOf(input: TimelineInput): TimelineEntry[] {
  const { path, all, work, live } = input;
  const out: TimelineEntry[] = [];
  // Each turn's final answer, and the calls that came before it: their
  // pictures and sounds wait for the final answer, the rest follow their
  // call.
  const finalAnswer = new Map<string, string>();
  const lastReply = new Map<string, string>();
  for (const entry of path) {
    if (entry.type !== 'agent.message') continue;
    lastReply.set(entry.turn, entry.id);
    if (entry.parts.some((p) => p.kind === 'text' && p.text.trim()))
      finalAnswer.set(entry.turn, entry.id);
  }
  const turnEnding = new Map<string, string>();
  for (const entry of all) {
    const words = entry.type === 'turn.finished' && TURN_ENDINGS[entry.stopReason];
    if (words) turnEnding.set(entry.turn, words);
  }
  const waitingMedia = new Map<string, Extract<TimelineEntry, { kind: 'media' }>[]>();
  const changed = new Map<string, Set<string>>();
  const cited = new Map<string, Map<string, Cited>>();
  const answers = new Map<string, number>();
  const answerKey = (turn: string) => {
    const n = answers.get(turn) ?? 0;
    answers.set(turn, n + 1);
    return `answer:${turn}:${n}`;
  };
  const settled = settledTurns(all);
  const started = new Set(
    [...work.values()].flatMap((w) => [
      ...(w.process !== undefined ? [`bash_wait:${w.process}`] : []),
      ...(w.cell !== undefined ? [`exec_wait:${w.cell}`] : []),
    ]),
  );
  /** Whether a call collects a program or a command the conversation
   *  started. */
  const collected = (call: WorkEntry) => {
    if (call.name !== 'bash_wait' && call.name !== 'exec_wait') return false;
    const number = call.name === 'bash_wait' ? call.args.process : call.args.cell;
    return started.has(`${call.name}:${String(number)}`);
  };
  // The level each turn ran at: the newest `session.level` before its
  // start. A mark stands before the first reply of a turn whose level is
  // not the one the transcript shows last.
  const levels = new Map<string, PermissionLevel>();
  let logged: PermissionLevel | undefined;
  for (const entry of all) {
    if (entry.type === 'session.level') logged = entry.level;
    if (entry.type === 'turn.started' && logged) levels.set(entry.turn, logged);
  }
  let shownLevel: PermissionLevel | undefined;
  const markLevel = (turn: string) => {
    const level = levels.get(turn);
    if (level === undefined || level === shownLevel) return;
    shownLevel = level;
    out.push({ kind: 'level', id: `level:${turn}`, level });
  };
  const cards = all
    .filter((e) => e.type === 'compaction.folded' || e.type === 'compaction.failed')
    .sort((a, b) => a.seq - b.seq);
  const lastFold = cards.filter((e): e is Folded => e.type === 'compaction.folded').at(-1);
  let nextCard = 0;
  const placeCards = (beforeSeq: number) => {
    while (nextCard < cards.length && cards[nextCard]!.seq < beforeSeq) {
      const card = cards[nextCard]!;
      if (card.type === 'compaction.folded') {
        out.push({ kind: 'compaction', id: card.id, entry: card });
      } else if (card.type === 'compaction.failed') {
        out.push({
          kind: 'notice',
          id: card.id,
          turn: null,
          tone: 'warn',
          text: `The summary of earlier messages failed on ${card.model}: ${card.reason}. They stay as they are.`,
        });
      }
      nextCard += 1;
    }
  };
  const flushMedia = (turn: string) => {
    for (const media of waitingMedia.get(turn) ?? []) out.push(media);
    waitingMedia.delete(turn);
  };
  // A file the turn changed is no source of its answer.
  const flushCards = (turn: string) => {
    const paths = changed.get(turn);
    const sources = [...(cited.get(turn)?.values() ?? [])].filter((link) => !paths?.has(link.path));
    if (sources.length && settled.has(turn)) {
      out.push({ kind: 'citations', id: `cited:${turn}`, turn, cited: sources });
    }
    cited.delete(turn);
    if (paths?.size && settled.has(turn)) {
      out.push({ kind: 'changed-files', id: `changed:${turn}`, turn, paths: [...paths] });
    }
    changed.delete(turn);
  };
  for (const entry of path) {
    placeCards(entry.seq);
    if (lastFold && entry.id === lastFold.tailStart) {
      out.push({ kind: 'thread-mark', id: `tail:${lastFold.id}` });
    }
    switch (entry.type) {
      case 'user.message':
        out.push({ kind: 'user', id: entry.id, at: entry.at, entry, text: promptText(entry) });
        break;
      case 'agent.message': {
        markLevel(entry.turn);
        const reasoning = entry.parts
          .filter((p) => p.kind === 'reasoning')
          .map((p) => p.text)
          .join('');
        const answer = entry.parts
          .filter((p) => p.kind === 'text')
          .map((p) => p.text)
          .join('');
        if (reasoning.trim()) {
          out.push({
            kind: 'reasoning',
            id: `${entry.id}:thought`,
            turn: entry.turn,
            text: reasoning,
          });
        }
        const final = finalAnswer.get(entry.turn) === entry.id;
        if (final) flushMedia(entry.turn);
        if (answer.trim()) {
          out.push({
            kind: 'assistant',
            id: entry.id,
            key: answerKey(entry.turn),
            at: entry.at,
            turn: entry.turn,
            text: answer,
            ...(entry.parts.some((p) => p.kind === 'text' && p.reasoning) && {
              reasoning: true as const,
            }),
          });
        }
        for (const call of entry.toolCalls ?? []) {
          const held = work.get(call.id);
          if (!held) continue;
          // The collection of a program or a command has no row: the
          // program's or the command's row shows its state and output.
          // One that names no program or command of the conversation has
          // a row of its own, since no other row shows what it answered.
          if (!collected(held)) {
            out.push({ kind: 'work', id: call.id, turn: entry.turn, work: held });
          }
          if (held.view) {
            out.push({ kind: 'view', id: `view:${call.id}`, turn: entry.turn, work: held });
          }
          const items = mediaOf(held);
          if (items.length) {
            const media = {
              kind: 'media' as const,
              id: `media:${call.id}`,
              turn: entry.turn,
              items,
              call: held,
            };
            if (finalAnswer.has(entry.turn) && !final) {
              waitingMedia.set(entry.turn, [...(waitingMedia.get(entry.turn) ?? []), media]);
            } else out.push(media);
          }
          // Notes the memory tool keeps are the agent's own, not the
          // person's files.
          const paths = changedOf(held);
          if (paths.length && held.name !== 'memory') {
            const set = changed.get(entry.turn) ?? new Set<string>();
            for (const path of paths) set.add(path);
            changed.set(entry.turn, set);
          }
          const links = citationsOf(held);
          if (links.length) {
            const kept = cited.get(entry.turn) ?? new Map<string, Cited>();
            for (const link of links) if (!kept.has(link.uri)) kept.set(link.uri, link);
            cited.set(entry.turn, kept);
          }
        }
        if ((entry.toolCalls ?? []).length === 0) {
          flushCards(entry.turn);
          if (entry.stop === 'error' || entry.stop === 'refused') {
            out.push({
              kind: 'notice',
              id: `${entry.id}:ending`,
              turn: entry.turn,
              tone: 'bad',
              text:
                entry.stop === 'refused'
                  ? `The turn did not run: ${entry.error ?? 'it was refused'}`
                  : `The turn failed: ${entry.error ?? 'the model gave no reason'}`,
            });
          }
        }
        // A reply cut at the length limit ends its turn once its calls
        // are answered, so the ending shows after them too; one that only
        // thought says so.
        const answered =
          (entry.toolCalls ?? []).length > 0 ||
          entry.parts.some((part) => part.kind === 'text' && !part.reasoning);
        const ending = entry.stop === 'length' && !answered ? UNANSWERED : ENDINGS[entry.stop];
        if (ending) {
          out.push({
            kind: 'notice',
            id: `${entry.id}:ending`,
            turn: entry.turn,
            tone: 'warn',
            text: ending,
          });
        }
        const turnWords = lastReply.get(entry.turn) === entry.id && turnEnding.get(entry.turn);
        if (turnWords) {
          out.push({
            kind: 'notice',
            id: `${entry.id}:turn-ending`,
            turn: entry.turn,
            tone: 'warn',
            text: turnWords,
          });
        }
        break;
      }
      case 'app.entry':
        out.push({ kind: 'app-entry', id: entry.id, entry });
        break;
      case 'budget.reached':
        out.push({
          kind: 'notice',
          id: entry.id,
          turn: entry.turn,
          tone: 'warn',
          text:
            entry.what === 'rounds'
              ? 'The reply stopped at its limit of requests. Send a message to continue.'
              : 'The reply stopped at its limit of tokens. Send a message to continue.',
        });
        break;
      case 'repair.interrupted':
        out.push({
          kind: 'notice',
          id: entry.id,
          turn: entry.turn,
          tone: 'warn',
          text: 'Hearthscale stopped while these calls ran; their result is unknown.',
        });
        break;
    }
  }
  for (const turn of waitingMedia.keys()) flushMedia(turn);
  for (const turn of new Set([...cited.keys(), ...changed.keys()])) flushCards(turn);
  placeCards(Number.MAX_SAFE_INTEGER);
  if (input.pending !== null) {
    out.push({
      kind: 'user',
      id: 'pending',
      at: new Date(live?.since ?? Date.now()).toISOString(),
      entry: null,
      text: input.pending.text,
      parts: input.pending.parts,
    });
  }
  if (live?.turn) {
    if (live.reasoning.trim()) {
      out.push({ kind: 'reasoning', id: 'live:thought', turn: live.turn, text: live.reasoning });
    }
    if (live.text.trim()) {
      out.push({
        kind: 'assistant',
        id: 'live:answer',
        key: answerKey(live.turn),
        at: new Date(live.since).toISOString(),
        turn: live.turn,
        text: live.text,
      });
    }
  }
  return out;
}

const turnOf = (entry: TimelineEntry): string | null => ('turn' in entry ? entry.turn : null);

const isSpawn = (entry: TimelineEntry) =>
  entry.kind === 'work' && entry.work.name === 'spawn_agent';

/** A program or a command that runs on past its call's answer. */
const runsOn = (entry: TimelineEntry) =>
  entry.kind === 'work' &&
  (entry.work.cell !== undefined || entry.work.process !== undefined) &&
  entry.work.status === 'running';

/** A call with a row of its own, never part of a run or a group. */
const standsAlone = (entry: TimelineEntry) => isSpawn(entry) || runsOn(entry);

/** Reasoning and calls of one turn: the stuff of an activity group. */
const isActivity = (entry: TimelineEntry): entry is ActivityEntry =>
  entry.kind === 'reasoning' || (entry.kind === 'work' && !standsAlone(entry));

const failed = (work: WorkEntry) => work.status === 'failed' || work.status === 'declined';

/** What never folds: what a call made for the person, the files it links
 *  to, its helpers, its running programs and commands, and what went
 *  wrong. */
const neverFolds = (entry: TimelineEntry) =>
  entry.kind === 'media' ||
  entry.kind === 'view' ||
  entry.kind === 'changed-files' ||
  entry.kind === 'citations' ||
  entry.kind === 'notice' ||
  standsAlone(entry);

interface TurnFold {
  turn: string;
  hidden: Set<string>;
  label: string;
}

/** The folds of the settled turns, by the entry each one stands before. */
function foldsOf(entries: TimelineEntry[], input: TimelineInput): Map<string, TurnFold> {
  const started = new Map<string, number>();
  const finished = new Map<string, Extract<Entry, { type: 'turn.finished' }>>();
  for (const entry of input.all) {
    if (entry.type === 'turn.started') started.set(entry.turn, Date.parse(entry.at));
    if (entry.type === 'turn.finished') finished.set(entry.turn, entry);
  }
  const byTurn = new Map<string, TimelineEntry[]>();
  for (const entry of entries) {
    const turn = turnOf(entry);
    if (!turn || turn === input.live?.turn) continue;
    byTurn.set(turn, [...(byTurn.get(turn) ?? []), entry]);
  }
  const folds = new Map<string, TurnFold>();
  for (const [turn, group] of byTurn) {
    const final = group.findLastIndex((e) => e.kind === 'assistant');
    const end = final === -1 ? group.length : final;
    const trailing = group.filter((e, i) => i > end && e.kind !== 'reasoning' && !neverFolds(e));
    const hidden = new Set<string>();
    group.forEach((entry, i) => {
      if (i === end || neverFolds(entry)) return;
      const loneTrailingCall =
        trailing.length === 1 && entry.kind === 'work' && !failed(entry.work);
      if (i > end && entry.kind !== 'reasoning' && !loneTrailingCall) return;
      hidden.add(entry.id);
    });
    const to = finished.get(turn);
    const stopped = to?.stopReason === 'cancelled';
    // A fold that would hide nothing but thoughts leaves them standing,
    // unless the person stopped the turn: its fold says so.
    if (hidden.size === 0) continue;
    if (!stopped && !group.some((e) => hidden.has(e.id) && e.kind !== 'reasoning')) continue;
    const first = group.find((e) => hidden.has(e.id))!;
    const from = started.get(turn);
    const duration = from !== undefined && to ? formatDuration(Date.parse(to.at) - from) : null;
    const label = stopped
      ? duration
        ? `You stopped after ${duration}`
        : 'You stopped this reply'
      : duration
        ? `Worked for ${duration}`
        : 'Worked';
    folds.set(first.id, { turn, hidden, label });
  }
  return folds;
}

/** The transcript's rows. */
export function timelineRowsOf(input: TimelineInput): TimelineRow[] {
  const entries = timelineEntriesOf(input);
  const { open, live } = input;
  const working = live !== null;
  const liveTurn = live?.turn ?? null;
  const folds = foldsOf(entries, input);
  const collapsed = new Set<string>();
  for (const fold of folds.values()) {
    if (!open.has(`fold:${fold.turn}`)) for (const id of fold.hidden) collapsed.add(id);
  }

  // The live turn's trailing calls, newest last: they make one live row.
  const headerAt = working ? entries.findLastIndex((e) => e.kind === 'user') + 1 : entries.length;
  const liveCalls: Extract<TimelineEntry, { kind: 'work' }>[] = [];
  for (let i = entries.length - 1; i >= headerAt; i -= 1) {
    const entry = entries[i]!;
    if (entry.kind !== 'work' || standsAlone(entry) || entry.turn !== liveTurn) break;
    liveCalls.unshift(entry);
    if (failed(entry.work)) break;
  }
  const newest = liveCalls.at(-1);
  const running = liveCalls.findLast(
    (e) => e.work.status === 'running' || e.work.status === 'waiting',
  );
  const newestFailed = running === undefined && newest !== undefined && failed(newest.work);
  const keepsLive = running !== undefined || (newest !== undefined && !failed(newest.work));
  // A stopped platform moves nothing on: its live rows stand still.
  const moving = !input.stopped;
  const liveGroupId = liveCalls[0] ? `work:${liveCalls[0].id}` : '';
  const liveRow: Extract<TimelineRow, { kind: 'work-live' }> | null =
    liveCalls[0] && newest && !newestFailed
      ? {
          kind: 'work-live',
          id: keepsLive ? LIVE_ROW : `work-live:${liveCalls[0].id}`,
          groupId: liveGroupId,
          entry: (running ?? newest).work,
          entries: liveCalls.map((e) => e.work),
          expanded: open.has(liveGroupId),
          active: keepsLive && moving,
        }
      : null;
  const liveIds = new Set(liveRow || newestFailed ? liveCalls.map((e) => e.id) : []);

  const rows: TimelineRow[] = [];
  let hasActivityRow = false;
  const spawned = new Set<string>();
  let scannedThrough = -1;
  const pushWorking = (turn: LiveTurn) => {
    if (input.stopped) {
      rows.push({
        kind: 'notice',
        id: 'stopped',
        tone: 'bad',
        text: 'Hearthscale stopped. The reply will not finish.',
      });
      return;
    }
    rows.push({ kind: 'working', id: 'working', since: turn.since, paused: turn.waitingForYou });
  };

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    if (working && i === headerAt) pushWorking(live);
    if (liveRow && newest && entry.id === newest.id) {
      rows.push(liveRow);
      hasActivityRow ||= liveRow.active;
      if (liveRow.expanded) {
        rows.push({
          kind: 'work',
          id: `${liveRow.groupId}:open`,
          entries: liveRow.entries,
          opened: true,
        });
      }
    }
    const fold = folds.get(entry.id);
    if (fold) {
      rows.push({
        kind: 'turn-fold',
        id: `fold:${fold.turn}`,
        label: fold.label,
        expanded: open.has(`fold:${fold.turn}`),
      });
    }
    if (collapsed.has(entry.id)) continue;

    // A run of thoughts and calls of one turn with at least one thought is
    // one activity group.
    const turn = turnOf(entry);
    if (i > scannedThrough && turn && isActivity(entry)) {
      const run: ActivityEntry[] = [entry];
      let cursor = i + 1;
      while (cursor < entries.length) {
        const next = entries[cursor]!;
        if (
          !isActivity(next) ||
          turnOf(next) !== turn ||
          collapsed.has(next.id) ||
          folds.has(next.id)
        )
          break;
        run.push(next);
        cursor += 1;
      }
      scannedThrough = cursor - 1;
      if (run.some((e) => e.kind === 'reasoning')) {
        const active =
          working &&
          turn === liveTurn &&
          cursor === entries.length &&
          !newestFailed &&
          (newest === undefined || keepsLive) &&
          moving;
        const groupId = `activity:${entry.id}`;
        rows.push({
          kind: 'activity-group',
          id: active ? LIVE_ROW : groupId,
          groupId,
          turn,
          entries: run,
          expanded: open.has(groupId),
          active,
        });
        hasActivityRow ||= active;
        i = cursor - 1;
        continue;
      }
    }
    if (liveIds.has(entry.id)) continue;

    if (entry.kind === 'work') {
      if (isSpawn(entry)) {
        if (spawned.has(entry.turn)) continue;
        spawned.add(entry.turn);
        const members = entries.flatMap((e) =>
          isSpawn(e) && turnOf(e) === entry.turn && e.kind === 'work' ? [e.work] : [],
        );
        const groupId = `spawn:${entry.turn}`;
        const liveSpawn = members.some(
          (m) =>
            m.status === 'running' ||
            m.child?.status === 'running' ||
            m.child?.status === 'requires_action',
        );
        rows.push({
          kind: 'spawn',
          id: groupId,
          groupId,
          turn: entry.turn,
          entries: members,
          expanded: open.has(groupId),
          live: liveSpawn,
        });
        hasActivityRow ||= working && entry.turn === liveTurn && liveSpawn;
        continue;
      }
      if (runsOn(entry)) {
        rows.push({ kind: 'work', id: entry.id, entries: [entry.work], opened: false });
        continue;
      }
      const run = [entry.work];
      let cursor = i + 1;
      while (cursor < entries.length) {
        const next = entries[cursor]!;
        if (
          next.kind !== 'work' ||
          standsAlone(next) ||
          next.turn !== entry.turn ||
          liveIds.has(next.id) ||
          collapsed.has(next.id) ||
          folds.has(next.id)
        )
          break;
        run.push(next.work);
        cursor += 1;
      }
      i = cursor - 1;
      const groupId = `work:${entry.id}`;
      const runningHere = run.filter(
        (w) => working && w.turn === liveTurn && w.status === 'running',
      );
      if (runningHere.length > 0) {
        rows.push({
          kind: 'work-live',
          id: `work-live:${entry.id}`,
          groupId,
          entry: runningHere.at(-1)!,
          entries: run,
          expanded: open.has(groupId),
          active: moving,
        });
        hasActivityRow = true;
        if (open.has(groupId))
          rows.push({ kind: 'work', id: `${groupId}:open`, entries: run, opened: true });
      } else if (run.length === 1) {
        rows.push({ kind: 'work', id: entry.id, entries: run, opened: false });
      } else {
        rows.push({
          kind: 'work-toggle',
          id: `work-toggle:${entry.id}`,
          groupId,
          turn: entry.turn,
          entries: run,
          expanded: open.has(groupId),
          hasFailure: failed(run.at(-1)!),
        });
        if (open.has(groupId))
          rows.push({ kind: 'work', id: `${groupId}:open`, entries: run, opened: true });
      }
      continue;
    }

    switch (entry.kind) {
      case 'user':
        rows.push({
          kind: 'user',
          id: entry.id,
          at: entry.at,
          entry: entry.entry,
          text: entry.text,
          ...(entry.parts && { parts: entry.parts }),
        });
        break;
      case 'assistant':
        rows.push({
          kind: 'assistant',
          id: entry.id,
          key: entry.key,
          at: entry.at,
          turn: entry.turn,
          text: entry.text,
          ...(entry.reasoning && { reasoning: entry.reasoning }),
          meta: entry.turn !== liveTurn && isFinalAnswer(entries, entry),
        });
        break;
      case 'media':
        rows.push({
          kind: 'media',
          id: entry.id,
          turn: entry.turn,
          items: entry.items,
          call: entry.call,
        });
        break;
      case 'view':
        rows.push({ kind: 'view', id: entry.id, work: entry.work });
        break;
      case 'changed-files':
        rows.push({ kind: 'changed-files', id: entry.id, paths: entry.paths });
        break;
      case 'citations':
        rows.push({ kind: 'citations', id: entry.id, cited: entry.cited });
        break;
      case 'compaction':
        rows.push({ kind: 'compaction', id: entry.id, entry: entry.entry });
        break;
      case 'thread-mark':
        rows.push({ kind: 'thread-mark', id: entry.id });
        break;
      case 'level':
        rows.push({ kind: 'level', id: entry.id, level: entry.level });
        break;
      case 'notice':
        rows.push({ kind: 'notice', id: entry.id, tone: entry.tone, text: entry.text });
        break;
      case 'app-entry':
        rows.push({ kind: 'app-entry', id: entry.id, entry: entry.entry });
        break;
    }
  }
  if (working && headerAt === entries.length) pushWorking(live);
  const answering = entries.at(-1)?.kind === 'assistant' && entries.at(-1)?.id === 'live:answer';
  if (working && !input.stopped && !answering && (!hasActivityRow || newestFailed)) {
    rows.push({ kind: 'thinking', id: LIVE_ROW, waitingForYou: live.waitingForYou });
  }
  input.queued.forEach((text, i) => rows.push({ kind: 'queued', id: `queued:${i}`, text }));
  return withTrailingMeta(rows);
}

/** Whether an answer is its turn's last. */
function isFinalAnswer(
  entries: TimelineEntry[],
  answer: Extract<TimelineEntry, { kind: 'assistant' }>,
): boolean {
  return (
    entries.findLast((e) => e.kind === 'assistant' && e.turn === answer.turn)?.id === answer.id
  );
}

/** A settled answer followed by calls of its own turn keeps its actions
 *  under the last of those calls, so the answer and its calls read as one
 *  reply. */
function withTrailingMeta(rows: TimelineRow[]): TimelineRow[] {
  const moved = new Map<number, Extract<TimelineRow, { kind: 'assistant-meta' }>>();
  const stripped = new Set<string>();
  rows.forEach((row, at) => {
    if (row.kind !== 'assistant' || !row.meta) return;
    let last = -1;
    for (let i = at + 1; i < rows.length; i += 1) {
      const next = rows[i]!;
      if (next.kind === 'user' || next.kind === 'assistant') break;
      const sameTurn =
        next.kind === 'work-toggle' || next.kind === 'activity-group' || next.kind === 'spawn'
          ? next.turn === row.turn
          : next.kind === 'work'
            ? next.entries.some((w) => w.turn === row.turn)
            : false;
      if (sameTurn) last = i;
    }
    if (last < 0) return;
    stripped.add(row.id);
    moved.set(last, {
      kind: 'assistant-meta',
      id: `meta:${row.id}`,
      at: row.at,
      answer: row.id,
      text: row.text,
    });
  });
  const out: TimelineRow[] = [];
  rows.forEach((row, at) => {
    out.push(row.kind === 'assistant' && stripped.has(row.id) ? { ...row, meta: false } : row);
    const meta = moved.get(at);
    if (meta) out.push(meta);
  });
  return out;
}
