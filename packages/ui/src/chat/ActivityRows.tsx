/**
 * The rows of a turn's work: one call, the live row that names what runs
 * now, a finished run folded into one sentence, the opened list of a run,
 * a group of thoughts and calls, and the helpers a turn handed work to.
 * Every call opens to what it did, in blocks rather than raw data.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DecisionBy, StopReason } from '@hearthscale/contract';
import { AppIcon } from '../AppIcon.js';
import { Button } from '../Button.js';
import { ChatIcon } from '../chat-icons.js';
import { Meter } from '../Meter.js';
import { shineClass, useShine } from '../shine.js';
import { ChevronRightGlyph } from '../shell-icons.js';
import { StatusWord, type StatusTone } from '../StatusWord.js';
import { Markdown } from './markdown.js';
import { useChat, useWebLinks } from './source.js';
import type { TimelineRow } from './timeline.js';
import {
  formatDuration,
  groupMark,
  groupSentence,
  inputOf,
  progressLabel,
  text,
  workLabel,
  type WorkMark,
} from './tool-words.js';
import type { WorkEntry, WorkStatus } from './work.js';

/** The words at the end of a call's row, for the states that need them. */
const STATUS_WORDS: Partial<Record<WorkStatus, { words: string; tone: StatusTone }>> = {
  waiting: { words: 'Waiting for you', tone: 'warn' },
  failed: { words: 'Failed', tone: 'bad' },
  declined: { words: 'Declined', tone: 'bad' },
  stopped: { words: 'Stopped', tone: 'dim' },
  skipped: { words: 'Skipped', tone: 'dim' },
  unknown: { words: 'Interrupted', tone: 'warn' },
};

/** An app's own icon, once the host has loaded it. */
export function useAppIcon(app: string | null): string | null {
  const { source } = useChat();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!app || !source.appIcon) return;
    let live = true;
    void source.appIcon(app).then(
      (url) => {
        if (live) setSrc(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [app, source]);
  return src;
}

/** A row's mark: a role, or the icon of the app that owns the tool. */
function WorkMarkIcon({ mark }: { mark: WorkMark }) {
  const icon = useAppIcon('app' in mark ? mark.app : null);
  return (
    <span className="hs-work-mark">
      {'role' in mark ? <ChatIcon name={mark.role} /> : <AppIcon src={icon} size={16} />}
    </span>
  );
}

/** A row's words, shining while `on`. */
export function WorkLabel({ on, children }: { on: boolean; children: ReactNode }) {
  const ref = useShine<HTMLSpanElement>(on);
  return (
    <span ref={ref} className={shineClass('hs-work-label', on)}>
      {children}
    </span>
  );
}

/** Who let a call run or refused it, in words, when it is worth saying:
 *  every refusal, and a run the person, the review or a permission let
 *  through. */
function decisionWords(decision: WorkEntry['decision']): string | null {
  if (!decision) return null;
  if (decision.decision === 'run') {
    const allowed: Partial<Record<DecisionBy, string>> = {
      person: 'Allowed by you',
      review: 'Allowed by the review',
      grant: 'Allowed by a permission you gave',
    };
    return allowed[decision.by] ?? null;
  }
  const refused: Partial<Record<DecisionBy, string>> = {
    person: 'Declined by you',
    review: 'Refused by the review',
    floor: 'Refused: this is never allowed',
    path: 'Not run',
  };
  const words = refused[decision.by] ?? 'Refused';
  return decision.reason ? `${words}: ${decision.reason}` : words;
}

/** What a call did, as blocks: the command and its output, the file, the
 *  prompt, the reason it was refused, and raw arguments only for a tool
 *  the transcript has no words for. */
function WorkBody({ entry }: { entry: WorkEntry }) {
  const [raw, setRaw] = useState(false);
  const decision = decisionWords(entry.decision);
  const args = entry.args;
  const input = inputOf(args);
  const blocks: ReactNode[] = [];
  let known = true;
  switch (entry.name) {
    case 'bash':
      blocks.push(
        <pre key="command" className="hs-work-command">
          {text(args.command)}
        </pre>,
      );
      break;
    case 'exec':
    case 'python': {
      const file =
        args.file && typeof args.file === 'object' ? (args.file as Record<string, unknown>) : null;
      if (file) {
        blocks.push(
          <span key="path" className="hs-work-path">
            {[text(file.root), text(file.path)].filter(Boolean).join('/')}
          </span>,
        );
        if (args.args !== undefined)
          blocks.push(
            <pre key="args" className="hs-work-command">
              {JSON.stringify(args.args, null, 2)}
            </pre>,
          );
      } else {
        blocks.push(
          <pre key="code" className="hs-work-command">
            {text(args.code)}
          </pre>,
        );
      }
      break;
    }
    case 'read':
    case 'write':
    case 'edit':
    case 'find':
    case 'grep':
      blocks.push(
        <span key="path" className="hs-work-path">
          {[text(args.root), text(args.path)].filter(Boolean).join('/')}
        </span>,
      );
      break;
    case 'generate':
      blocks.push(
        <span key="prompt" className="hs-work-text">
          {text(input.prompt) || text(input.text)}
        </span>,
      );
      break;
    case 'memory':
      if (text(args.fact))
        blocks.push(
          <span key="fact" className="hs-work-text">
            {text(args.fact)}
          </span>,
        );
      break;
    case 'spawn_agent':
      blocks.push(
        <span key="task" className="hs-work-text">
          {text(args.task)}
        </span>,
      );
      break;
    case 'message_agent':
      blocks.push(
        <span key="message" className="hs-work-text">
          {text(args.message)}
        </span>,
      );
      break;
    default:
      known = false;
  }
  return (
    <div className="hs-work-body">
      {blocks}
      {decision && (
        <span
          className="hs-work-decision"
          data-refused={entry.decision?.decision === 'refused' ? 'true' : undefined}
        >
          {decision}
        </span>
      )}
      {entry.output && entry.decision?.decision !== 'refused' && (
        <pre className="hs-work-output hs-scroll">{entry.output}</pre>
      )}
      {entry.cleared && <span className="hs-work-note">The model no longer sees this output.</span>}
      {!known && Object.keys(args).length > 0 && (
        <>
          <button type="button" className="hs-work-more" onClick={() => setRaw((r) => !r)}>
            {raw ? 'Hide the details' : 'Show the details'}
          </button>
          {raw && (
            <pre className="hs-work-output hs-scroll">
              {`${entry.label?.title ?? entry.name}\n${JSON.stringify(args, null, 2)}`}
            </pre>
          )}
        </>
      )}
    </div>
  );
}

/** One call: its mark, its words, how long it took on hover, how it ended,
 *  what it did when opened, and under it the calls made while it ran. A
 *  program or a command that runs on past its answer shines and can be
 *  stopped. */
export const WorkRow = memo(function WorkRow({ entry }: { entry: WorkEntry }) {
  const { source, session, words, open, toggle } = useChat();
  const row = useRef<HTMLDivElement | null>(null);
  const { label, mark } = workLabel(entry, entry.status, words);
  const id = `call:${entry.id}`;
  const opened = open.has(id);
  const status = STATUS_WORDS[entry.status];
  const took = entry.endedAt
    ? formatDuration(Date.parse(entry.endedAt) - Date.parse(entry.at))
    : null;
  const running = entry.status === 'running';
  const cell = running ? entry.cell : undefined;
  const process = running ? entry.process : undefined;
  const stop =
    session && cell !== undefined
      ? () => source.stopCell(session, cell)
      : session && process !== undefined
        ? () => source.stopProcess(session, process)
        : null;
  const line = (
    <button
      type="button"
      className="hs-work-line hs-hovbox"
      onClick={() => toggle(id, row.current)}
    >
      <WorkMarkIcon mark={entry.status === 'unknown' ? { role: 'alert' } : mark} />
      <WorkLabel on={stop !== null}>{label}</WorkLabel>
      {status && <StatusWord tone={status.tone}>{status.words}</StatusWord>}
      <span className="hs-work-chevron" data-open={opened ? 'true' : 'false'}>
        <ChevronRightGlyph size={11} />
      </span>
      {took && <span className="hs-work-time">{took}</span>}
    </button>
  );
  return (
    <div
      ref={row}
      className="hs-work-row"
      data-status={entry.status}
      data-cell={cell}
      data-process={process}
    >
      {stop ? (
        <div className="hs-work-head">
          {line}
          <Button size="sm" variant="ghost" onClick={() => void stop().catch(() => {})}>
            Stop
          </Button>
        </div>
      ) : (
        line
      )}
      {opened && <WorkBody entry={entry} />}
      {entry.nested.length > 0 && (
        <div className="hs-work-nested">
          {entry.nested.map((inner) => (
            <WorkRow key={inner.id} entry={inner} />
          ))}
        </div>
      )}
    </div>
  );
});

/** The opened list of a run: a box of its calls that follows new ones
 *  only while the reader is at its end. */
export const OpenedRun = memo(function OpenedRun({ entries }: { entries: WorkEntry[] }) {
  const box = useRef<HTMLDivElement | null>(null);
  const atEnd = useRef(true);
  const [fade, setFade] = useState<'top' | 'bottom' | 'both' | undefined>(undefined);
  const measure = (el: HTMLDivElement) => {
    const below = el.scrollHeight - el.scrollTop - el.clientHeight;
    atEnd.current = below < 8;
    const top = el.scrollTop > 1;
    const bottom = below > 1;
    setFade(top && bottom ? 'both' : top ? 'top' : bottom ? 'bottom' : undefined);
  };
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (atEnd.current) el.scrollTop = el.scrollHeight;
    measure(el);
  }, [entries.length]);
  return (
    <div
      ref={box}
      className="hs-work-group hs-scroll"
      data-fade={fade}
      role="region"
      aria-label="Calls"
      onScroll={(e) => measure(e.currentTarget)}
    >
      {entries.map((entry) => (
        <WorkRow key={entry.id} entry={entry} />
      ))}
    </div>
  );
});

/** The row that stands for the live turn's calls: it names the running
 *  one and shines while it runs; a job shows how far it got. */
export const LiveRow = memo(function LiveRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'work-live' }>;
}) {
  const { words, toggle } = useChat();
  const line = useRef<HTMLDivElement | null>(null);
  const entry = row.entry;
  const { label, mark } = workLabel(entry, entry.status, words);
  const status = STATUS_WORDS[entry.status];
  return (
    <div ref={line} className="hs-work-row hs-work-live" data-status={entry.status}>
      <button
        type="button"
        className="hs-work-line hs-hovbox"
        onClick={() => toggle(row.groupId, line.current)}
      >
        <WorkMarkIcon mark={mark} />
        <WorkLabel on={row.active}>
          {entry.held ??
            (entry.progress !== undefined ? progressLabel(entry, label, entry.progress) : label)}
        </WorkLabel>
        {status && <StatusWord tone={status.tone}>{status.words}</StatusWord>}
        <span className="hs-work-chevron" data-open={row.expanded ? 'true' : 'false'}>
          <ChevronRightGlyph size={11} />
        </span>
      </button>
      {row.active && entry.progress !== undefined && <Meter value={entry.progress} label={label} />}
    </div>
  );
});

/** A finished run of calls as one sentence; the whole row opens it. */
export const RunToggleRow = memo(function RunToggleRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'work-toggle' }>;
}) {
  const { words, toggle } = useChat();
  const line = useRef<HTMLButtonElement | null>(null);
  return (
    <button
      ref={line}
      type="button"
      className="hs-work-toggle hs-hovbox"
      data-failure={row.hasFailure ? 'true' : undefined}
      aria-expanded={row.expanded}
      onClick={() => toggle(row.groupId, line.current)}
    >
      <WorkMarkIcon mark={groupMark(row.entries, words)} />
      <span className="hs-work-sentence">{groupSentence(row.entries)}</span>
    </button>
  );
});

/** A thought, with a one-line preview when calls stand beside it. */
function Thought({
  entry,
  withCalls,
}: {
  entry: Extract<
    Extract<TimelineRow, { kind: 'activity-group' }>['entries'][number],
    { kind: 'reasoning' }
  >;
  withCalls: boolean;
}) {
  const { open, toggle } = useChat();
  const links = useWebLinks();
  const line = useRef<HTMLDivElement | null>(null);
  const id = `thought:${entry.id}`;
  const opened = !withCalls || open.has(id);
  // Markdown marks go; an underscore inside a word, as in a tool's name,
  // stays.
  const preview = entry.text
    .replace(/^\s*(#+|>)\s*/gm, '')
    .replace(/[`*]/g, '')
    .replace(/(^|\W)_+|_+(?=\W|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return (
    <div ref={line} className="hs-thought">
      {withCalls && (
        <button
          type="button"
          className="hs-work-line hs-hovbox"
          onClick={() => toggle(id, line.current)}
        >
          <span className="hs-work-mark">
            <ChatIcon name="brain" />
          </span>
          <span className="hs-thought-preview">{preview}</span>
          <span className="hs-work-chevron" data-open={opened ? 'true' : 'false'}>
            <ChevronRightGlyph size={11} />
          </span>
        </button>
      )}
      {opened && (
        <div className="hs-reasoning hs-scroll">
          <Markdown links={links}>{entry.text}</Markdown>
        </div>
      )}
    </div>
  );
}

/** Thoughts and calls of one turn: the running call while live, else
 *  "Thinking" with the thinking mark; "Thought" or the calls' sentence once
 *  settled; opened, the thoughts and calls in the order they came. */
export const ActivityGroupRow = memo(function ActivityGroupRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'activity-group' }>;
}) {
  const { words, toggle } = useChat();
  const line = useRef<HTMLDivElement | null>(null);
  const calls = row.entries.flatMap((e) => (e.kind === 'work' ? [e.work] : []));
  const thoughts = row.entries.length - calls.length;
  const running = row.active
    ? calls.findLast((c) => c.status === 'running' || c.status === 'waiting')
    : undefined;
  const live = running ? workLabel(running, running.status, words) : null;
  const label = live
    ? (running!.held ??
      (running!.progress !== undefined
        ? progressLabel(running!, live.label, running!.progress)
        : live.label))
    : row.active
      ? 'Thinking'
      : calls.length > 0
        ? groupSentence(calls)
        : thoughts > 1
          ? `Thought (×${thoughts})`
          : 'Thought';
  const mark: WorkMark = live
    ? live.mark
    : !row.active && calls.length > 0
      ? groupMark(calls, words)
      : { role: 'brain' };
  return (
    <div ref={line} className="hs-activity" data-active={row.active ? 'true' : undefined}>
      <button
        type="button"
        className="hs-work-line hs-hovbox"
        onClick={() => toggle(row.groupId, line.current)}
      >
        <WorkMarkIcon mark={mark} />
        <WorkLabel on={row.active && running?.status !== 'waiting'}>{label}</WorkLabel>
        {running?.status === 'waiting' && (
          <StatusWord tone="warn">{STATUS_WORDS.waiting!.words}</StatusWord>
        )}
        <span className="hs-work-chevron" data-open={row.expanded ? 'true' : 'false'}>
          <ChevronRightGlyph size={11} />
        </span>
      </button>
      {running?.progress !== undefined && <Meter value={running.progress} label={label} />}
      {row.expanded && (
        <div className="hs-activity-list">
          {row.entries.map((e) =>
            e.kind === 'reasoning' ? (
              <Thought key={e.id} entry={e} withCalls={calls.length > 0} />
            ) : (
              <WorkRow key={e.id} entry={e.work} />
            ),
          )}
        </div>
      )}
    </div>
  );
});

type HelperState = { words: string; tone: StatusTone; live?: boolean };

/** How a helper's last turn ended, in words: only a clean end is done. */
const HELPER_ENDS: Record<StopReason, HelperState> = {
  end_turn: { words: 'Done', tone: 'ok' },
  error: { words: 'Failed', tone: 'bad' },
  refused: { words: 'Failed', tone: 'bad' },
  cancelled: { words: 'Stopped', tone: 'dim' },
  interrupted: { words: 'Stopped', tone: 'dim' },
  app_disabled: { words: 'Stopped', tone: 'dim' },
  app_update: { words: 'Stopped', tone: 'dim' },
  length: { words: 'Cut off', tone: 'warn' },
  budget: { words: 'Reached its limit', tone: 'warn' },
  no_result: { words: 'No result', tone: 'warn' },
  repeated: { words: 'Stuck', tone: 'warn' },
};

/** One helper's state in words; one that has not run a turn yet takes
 *  the state of the call that starts it. */
function helperState(entry: WorkEntry): HelperState {
  const child = entry.child;
  if (child?.status === 'running') return { words: 'Working', tone: 'info', live: true };
  if (child?.status === 'requires_action') return { words: 'Waiting for you', tone: 'warn' };
  if (child?.stopReason) return HELPER_ENDS[child.stopReason];
  return entry.status === 'running'
    ? { words: 'Starting', tone: 'info', live: true }
    : { words: 'Stopped', tone: 'dim' };
}

/** The helpers a turn handed work to: how many, and whether they are at
 *  it; opened, one row per helper that opens its conversation. */
export const SpawnRow = memo(function SpawnRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'spawn' }>;
}) {
  const { toggle, openSession } = useChat();
  const line = useRef<HTMLDivElement | null>(null);
  const n = row.entries.length;
  const states = row.entries.map(helperState);
  const failedAny = states.some((s) => s.tone === 'bad');
  const label = row.live
    ? `Started ${n === 1 ? 'a helper' : `${n} helpers`}`
    : `${n === 1 ? 'The helper' : `${n} helpers`} finished`;
  return (
    <div ref={line} className="hs-spawn" data-failure={failedAny ? 'true' : undefined}>
      <button
        type="button"
        className="hs-work-line hs-hovbox"
        onClick={() => toggle(row.groupId, line.current)}
      >
        <WorkMarkIcon mark={{ role: 'agent' }} />
        <WorkLabel on={row.live}>{label}</WorkLabel>
        <span className="hs-work-chevron" data-open={row.expanded ? 'true' : 'false'}>
          <ChevronRightGlyph size={11} />
        </span>
      </button>
      {row.expanded && (
        <div className="hs-spawn-members">
          {row.entries.map((entry, i) => {
            const state = states[i]!;
            const child = entry.child;
            const title = child?.title || text(entry.args.title) || text(entry.args.task);
            return (
              <button
                key={entry.id}
                type="button"
                className="hs-spawn-member hs-hovbox"
                disabled={!child || !openSession}
                onClick={() => child && openSession?.(child.id)}
              >
                <span className="hs-spawn-head">
                  <span className="hs-spawn-title">{title}</span>
                  {child && <span className="hs-spawn-agent">{child.agentName}</span>}
                  <StatusWord tone={state.tone} live={state.live ?? false}>
                    {state.words}
                  </StatusWord>
                </span>
                {child?.preview && <span className="hs-spawn-preview">{child.preview}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
