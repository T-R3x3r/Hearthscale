/**
 * The rows around a turn's work: the live turn's header and its end
 * placeholder, the fold of a settled turn, the compaction separator, the
 * mark where the model reads word for word again and the one where the
 * level the turns run at changes, notices of what went wrong, an app's own
 * entry, the card of the files a turn's calls link to and the card of the
 * files a turn changed.
 */
import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import { PERMISSION_LEVEL_LABELS, type Entry, type PermissionLevel } from '@hearthscale/contract';
import { AppIcon } from '../AppIcon.js';
import { ChatIcon } from '../chat-icons.js';
import { Chip } from '../Chip.js';
import { SystemIcon } from '../fileIcons.js';
import { ChevronRightGlyph, DocGlyph } from '../shell-icons.js';
import { LEVEL_MARKS } from '../PermissionLevelControl.js';
import { ThreadMark } from '../ThreadMark.js';
import { Markdown } from './markdown.js';
import { useAppIcon, WorkLabel } from './ActivityRows.js';
import { useChat, useWebLinks, type ChangedFile } from './source.js';
import type { TimelineRow } from './timeline.js';
import type { Cited } from './work.js';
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
export const WorkingRow = memo(function WorkingRow({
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
          Working for <Elapsed since={row.since} paused={row.paused} />
        </span>
      )}
    </div>
  );
});

/** The end of the live turn while the model thinks, or while a card of
 *  the turn waits for the person. */
export const ThinkingRow = memo(function ThinkingRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'thinking' }>;
}) {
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
});

/** A settled turn's work folded behind one line: "Worked for 22s". */
export const TurnFoldRow = memo(function TurnFoldRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'turn-fold' }>;
}) {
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
});

/** The separator where earlier messages were compacted, opening to the
 *  summary the model reads in their place and to who wrote it. */
export const CompactionRow = memo(function CompactionRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'compaction' }>;
}) {
  const { source } = useChat();
  const links = useWebLinks();
  const [open, setOpen] = useState(false);
  const fold = row.entry;
  const model = source.modelLabel?.(fold.model) ?? 'the model';
  const where =
    fold.location === 'local'
      ? `Written on this device by ${model}.`
      : `Written by ${model}. The earlier messages were sent to ${fold.provider}.`;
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
          <Markdown links={links}>{fold.summary}</Markdown>
        </div>
      )}
    </div>
  );
});

/** Where the model reads the conversation word for word again after a
 *  compaction. */
export const TailMarkRow = memo(function TailMarkRow() {
  return (
    <div className="hs-tail-mark">
      <ThreadMark>From here on, messages are sent to the model in full</ThreadMark>
    </div>
  );
});

/** Where the level the turns run at changes: the level's mark and name. */
export const LevelMarkRow = memo(function LevelMarkRow({ level }: { level: PermissionLevel }) {
  return (
    <div className="hs-level-mark" data-level={level}>
      <ThreadMark>
        {LEVEL_MARKS[level]}
        {PERMISSION_LEVEL_LABELS[level]}
      </ThreadMark>
    </div>
  );
});

/** Something that went wrong or stopped, in words. */
export const NoticeRow = memo(function NoticeRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'notice' }>;
}) {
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
});

/** An app's own entry: its icon and name, what it recorded, and what the
 *  model reads of it behind a disclosure. */
export const AppEntryRow = memo(function AppEntryRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'app-entry' }>;
}) {
  const { source } = useChat();
  const [open, setOpen] = useState(false);
  const entry: Extract<Entry, { type: 'app.entry' }> = row.entry;
  const icon = useAppIcon(entry.app);
  const appName = source.appName(entry.app) ?? entry.app;
  const what = entry.kind.replace(/[._-]/g, ' ');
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
});

/** What a link calls its page, as a label that starts with a capital: its
 *  name after the file's, else the page's number. */
function pageWords(cited: Cited): string {
  const lead = `${baseName(cited.path)}, `;
  const words = cited.name.startsWith(lead) ? cited.name.slice(lead.length) : `page ${cited.page}`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** The files a turn's calls link to, a row for each with its system icon,
 *  and the pages linked in it; a press on a page opens the file there, and
 *  a press on the file opens it whole where a link names it whole, else at
 *  its first page linked, each where its tooltip says. */
export const CitationsCard = memo(function CitationsCard({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'citations' }>;
}) {
  const { source, session } = useChat();
  const files = new Map<string, Cited[]>();
  for (const cited of row.cited) files.set(cited.path, [...(files.get(cited.path) ?? []), cited]);
  const press = (cited: Cited | undefined, opens: string | null) => {
    const open = source.openCited;
    return session !== null && cited && opens !== null && open
      ? {
          onClick: (e: MouseEvent<HTMLElement>) =>
            open(session, cited.path, cited.page, e.currentTarget),
        }
      : {};
  };
  return (
    <div className="hs-cited">
      <div className="hs-cited-head">
        <span className="hs-cited-title">Sources</span>
      </div>
      <div className="hs-cited-files">
        {[...files].map(([path, links]) => {
          const opens = source.citedOpens?.(path) ?? null;
          const tip = (where: string) => (opens === null ? where : `${opens}\n${where}`);
          const pages = links
            .filter((cited) => cited.page !== null)
            .sort((a, b) => a.page! - b.page!);
          const whole = links.find((cited) => cited.page === null) ?? pages[0];
          return (
            <div key={path} className="hs-cited-file">
              <Chip
                title={tip(path)}
                {...press(whole, opens)}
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
              </Chip>
              {pages.length > 0 && (
                <span className="hs-cited-pages">
                  {pages.map((cited) => (
                    <Chip key={cited.uri} title={tip(cited.name)} {...press(cited, opens)}>
                      {pageWords(cited)}
                    </Chip>
                  ))}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

/** The files a turn changed, with their system icons and how many lines
 *  each gained and lost where they are in a repository; a press on a file
 *  opens it where its tooltip says. */
export const ChangedFilesCard = memo(function ChangedFilesCard({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'changed-files' }>;
}) {
  const { source, session } = useChat();
  const [files, setFiles] = useState<Record<string, ChangedFile>>({});
  const key = row.paths.join('\n');
  useEffect(() => {
    if (!source.changedFiles) return;
    let live = true;
    void source.changedFiles(row.paths).then(
      (known) => {
        if (live) setFiles(known);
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
      </div>
      <div className="hs-changed-files">
        {row.paths.map((path) => {
          const count = files[path]?.counts;
          const opens = files[path]?.opens;
          const open = source.openChanged;
          return (
            <Chip
              key={path}
              title={opens === undefined ? path : `${opens}\n${path}`}
              {...(session !== null &&
                opens !== undefined &&
                open && {
                  onClick: (e: MouseEvent<HTMLElement>) => open(session, path, e.currentTarget),
                })}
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
});
