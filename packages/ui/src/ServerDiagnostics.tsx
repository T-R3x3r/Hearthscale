import { useEffect, useRef } from 'react';
import { percentWords } from './chat/tool-words.js';

export interface ServerLogEntry {
  sequence: number;
  time: number;
  level: string;
  target: string;
  fields: Record<string, string>;
}

/** A bounded, selectable technical log with optional follow mode. @category Models */
export function ServerLog({
  entries,
  follow = true,
}: {
  entries: ServerLogEntry[];
  follow?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (follow && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [entries, follow]);
  return (
    <div
      ref={viewport}
      className="hs-server-log hs-scroll"
      role="log"
      aria-label="Server log"
      aria-live="off"
      tabIndex={0}
    >
      {entries.length ? (
        entries.map((entry) => (
          <div className="hs-server-log-line" key={entry.sequence} data-level={entry.level}>
            <time dateTime={new Date(entry.time).toISOString()}>
              {new Date(entry.time).toLocaleTimeString()}
            </time>
            <span>{entry.level}</span>
            <span>
              {entry.fields.message}
              {Object.entries(entry.fields)
                .filter(([key]) => key !== 'message')
                .map(([key, value]) => `, ${key}=${value}`)
                .join('')}
            </span>
          </div>
        ))
      ) : (
        <span>No events yet.</span>
      )}
    </div>
  );
}

/** Live execution state; an unknown amount of work has no percentage. @category Models */
export function ModelExecution({
  phase,
  elapsed,
  progress,
  detail,
}: {
  phase: string;
  elapsed: number;
  progress: number | null;
  detail?: string;
}) {
  return (
    <div className="hs-model-execution" role="status">
      <div className="hs-model-execution-heading">
        <span>{phase}</span>
        <span>
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
          {progress !== null ? `, ${percentWords(progress)}` : ''}
        </span>
      </div>
      <progress
        aria-label="Generation progress"
        max={1}
        {...(progress === null ? {} : { value: progress })}
      />
      {detail && <span className="hs-model-execution-detail">{detail}</span>}
    </div>
  );
}
