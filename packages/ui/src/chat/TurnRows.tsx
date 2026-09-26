/**
 * The rows around a turn's work: the live turn's header and its end
 * placeholder, the fold of a settled turn, the compaction separator and
 * the mark where the model reads word for word again, notices of what
 * went wrong, an app's own entry, and the card of the files a turn
 * changed.
 */
import { useEffect, useRef, useState } from 'react';
import type { Entry } from '@hearthscale/contract';
import { AppIcon } from '../AppIcon.js';
import { ChatIcon } from '../chat-icons.js';
import { Chip } from '../Chip.js';
import { SystemIcon } from '../panel/fileIcons.js';
import { ChevronRightGlyph, DocGlyph } from '../shell-icons.js';
import { ThreadMark } from '../ThreadMark.js';
import { Markdown } from './markdown.js';
import { WorkLabel } from './ActivityRows.js';
import { useChat } from './source.js';
import type { TimelineRow } from './timeline.js';
import { baseName, formatDuration } from './tool-words.js';

/** The live turn's age, written straight into the span once a second so
 *  the tick never draws the transcript again; it stands still while the
 *  turn waits for the person. */
function Elapsed({ since, paused }: { since: number; paused: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const paint = () => {
      if (ref.current)
        ref.current.textContent = formatDuration(Math.floor((Date.now() - since) / 1000) * 1000);
    };
    paint();
    if (paused) return;
    const timer = setInterval(paint, 1000);
    return () => clearInterval(timer);
  }, [since, paused]);
  return <span ref={ref} className="hs-working-clock" />;
}

/** The live turn's header: how long it has worked, or what it waits on
 *  before its first words, such as a model loading into memory. */
export function WorkingRow({
  row,
  waiting,
}: {
  row: Extract<TimelineRow, { kind: 'working' }>;
  waiting?: string;
}) {
  return (
    <div className="hs-working" role="status">
      {waiting ? (
        <span>{waiting}</span>
      ) : (
        <span>
          Working
          {row.since !== null && (
            <>
              {' for '}
              <Elapsed since={row.since} paused={row.paused} />
            </>
          )}
        </span>
      )}
    </div>
  );
}

/** The end of the live turn while the model thinks, or while a card of
 *  the turn waits for the person. */
export function ThinkingRow({ row }: { row: Extract<TimelineRow, { kind: 'thinking' }> }) {
  return (
    <div className="hs-activity" data-active="true">
      <span className="hs-work-line">
        <span className="hs-work-mark">
          <ChatIcon name={row.waitingForYou ? 'clock' : 'brain'} />
        </span>
        <WorkLabel on={!row.waitingForYou}>
          {row.waitingForYou ? 'Waiting for you' : 'Thinking'}
        </WorkLabel>
      </span>
    </div>
  );
}

/** A settled turn's work folded behind one line: "Worked for 22s". */
export function TurnFoldRow({ row }: { row: Extract<TimelineRow, { kind: 'turn-fold' }> }) {
  const { toggle } = useChat();
  const line = useRef<HTMLButtonElement | null>(null);
  return (
    <button
      ref={line}
      type="button"
      className="hs-turn-fold"
      aria-expanded={row.expanded}
      onClick={() => toggle(row.id, line.current)}
    >
      <span>{row.label}</span>
      <span className="hs-work-chevron" data-open={row.expanded ? 'true' : 'false'}>
        <ChevronRightGlyph size={11} />
      </span>
    </button>
  );
}

/** The separator where earlier messages were compacted, opening to the
 *  summary the model reads in their place and to who wrote it. */
export function CompactionRow({ row }: { row: Extract<TimelineRow, { kind: 'compaction' }> }) {
  const { source } = useChat();
  const [open, setOpen] = useState(false);
  const fold = row.entry;
  const model = source.modelLabel?.(fold.model) ?? 'the model';
  const where =
    fold.location === 'local'
      ? `Written on this computer by ${model}.`
      : `Written by ${model}; the earlier messages left this computer for ${fold.provider}.`;
  return (
    <div className="hs-compaction">
      <button
        type="button"
        className="hs-compaction-line"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <ThreadMark>
          <ChatIcon name="compact" size={13} />
          Earlier messages were compacted
        </ThreadMark>
      </button>
      {open && (
        <div className="hs-compaction-body">
          <span className="hs-compaction-where">{where}</span>
          <Markdown>{fold.summary}</Markdown>
        </div>
      )}
    </div>
  );
}

/** Where the model reads the conversation word for word again after a
 *  compaction. */
export function TailMarkRow() {
  return (
    <div className="hs-tail-mark">
      <ThreadMark>The model reads word for word from here</ThreadMark>
    </div>
  );
}

/** Something that went wrong or stopped, in words. */
export function NoticeRow({ row }: { row: Extract<TimelineRow, { kind: 'notice' }> }) {
  return (
    <div
      className="hs-notice-row"
      data-tone={row.tone}
      role={row.tone === 'bad' ? 'alert' : undefined}
    >
      <span className="hs-work-mark">
        <ChatIcon name="alert" />
      </span>
      <span className="hs-notice-text">{row.text}</span>
    </div>
  );
}

/** An app's own entry: its icon and name, what it recorded, and what the
 *  model reads of it behind a disclosure. */
export function AppEntryRow({ row }: { row: Extract<TimelineRow, { kind: 'app-entry' }> }) {
  const { source, words } = useChat();
  const [open, setOpen] = useState(false);
  const [icon, setIcon] = useState<string | null>(null);
  const entry: Extract<Entry, { type: 'app.entry' }> = row.entry;
  useEffect(() => {
    if (!source.appIcon) return;
    let live = true;
    void source.appIcon(entry.app).then(
      (url) => {
        if (live) setIcon(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [entry.app, source]);
  const appName =
    [...words.tools.values()].find((t) => t.source === entry.app)?.sourceName ?? entry.app;
  const data =
    entry.data && typeof entry.data === 'object' ? (entry.data as Record<string, unknown>) : {};
  const title =
    typeof data.name === 'string' ? words.tools.get(`${entry.app}_${data.name}`)?.title : undefined;
  const what =
    entry.kind === 'view.call' && title
      ? `${title} from its view`
      : entry.kind.replace(/[._-]/g, ' ');
  return (
    <div className="hs-app-entry">
      <button
        type="button"
        className="hs-work-line hs-hovbox"
        disabled={!entry.context}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="hs-work-mark">
          <AppIcon src={icon} size={16} />
        </span>
        <span className="hs-work-label">
          {appName}: {what}
        </span>
        {entry.context && (
          <span className="hs-work-chevron" data-open={open ? 'true' : 'false'}>
            <ChevronRightGlyph size={11} />
          </span>
        )}
      </button>
      {open && entry.context && (
        <div className="hs-work-body">
          <pre className="hs-work-output hs-scroll">{entry.context}</pre>
        </div>
      )}
    </div>
  );
}

/** The files a turn changed, with their system icons, how many lines each
 *  gained and lost where they are in a repository, and the Diff. */
export function ChangedFilesCard({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'changed-files' }>;
}) {
  const { source } = useChat();
  const [counts, setCounts] = useState<Record<string, { added: number; removed: number }>>({});
  const key = row.paths.join('\n');
  useEffect(() => {
    if (!source.changeCounts) return;
    let live = true;
    void source.changeCounts(row.paths).then(
      (known) => {
        if (live) setCounts(known);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [key, source]);
  const n = row.paths.length;
  return (
    <div className="hs-changed">
      <div className="hs-changed-head">
        <span className="hs-changed-title">Changed {n === 1 ? '1 file' : `${n} files`}</span>
        {source.showChanges && Object.keys(counts).length > 0 && (
          <button
            type="button"
            className="hs-changed-show"
            onClick={() => source.showChanges?.(row.paths)}
          >
            Show changes
          </button>
        )}
      </div>
      <div className="hs-changed-files">
        {row.paths.map((path) => {
          const count = counts[path];
          return (
            <Chip
              key={path}
              title={path}
              icon={
                <SystemIcon
                  path={path}
                  size={14}
                  source={source.fileIcon}
                  fallback={<DocGlyph size={13} />}
                />
              }
            >
              {baseName(path)}
              {count && (
                <>
                  {' '}
                  <span className="hs-diff-count" data-kind="add">
                    +{count.added}
                  </span>{' '}
                  <span className="hs-diff-count" data-kind="del">
                    −{count.removed}
                  </span>
                </>
              )}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}
