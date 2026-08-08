import type { ReactNode } from 'react';
import { Button } from './Button.js';
import { MonoLabel } from './Typography.js';

export interface AgentErrorAction {
  label: string;
  onClick: () => void;
}

export interface AgentErrorCardProps {
  /** The mono header — what failed, and where, e.g. "Step 4 failed · notion". */
  label: string;
  /** The failure in plain words: what is blocked, and what is not. */
  children: ReactNode;
  /** The machine's own words, verbatim. Shown in mono so it reads as evidence. */
  detail?: string | undefined;
  /** The one gold way forward. */
  remedy?: AgentErrorAction | undefined;
  /** A second, quieter route — usually "carry on without it". */
  alternative?: AgentErrorAction | undefined;
}

/**
 * A failure the user has to decide about, stated in full: what broke, the raw
 * error underneath it, and at most two ways forward.
 *
 * The raw line is not decoration. A failure paraphrased into prose is a
 * failure the user cannot search for, and the prose above it is what says
 * which parts of the task survived.
 * @category Chat
 */
export function AgentErrorCard({
  label,
  children,
  detail,
  remedy,
  alternative,
}: AgentErrorCardProps) {
  return (
    <div
      role="group"
      aria-label="Failure"
      className="rounded-(--r-lg) border px-4 pt-[15px] pb-3.5"
      style={{ borderColor: 'var(--danger)', background: 'var(--danger-soft)' }}
    >
      <div className="flex items-center gap-[9px]">
        <span
          aria-hidden="true"
          className="size-[9px] rounded-full"
          style={{ background: 'var(--danger)' }}
        />
        <MonoLabel>{label}</MonoLabel>
      </div>
      <p className="mt-[11px] mb-0 text-[14.5px] leading-[1.55]">{children}</p>
      {detail && (
        <pre
          className="mt-2 mb-0 max-h-40 overflow-y-auto font-mono text-[13px] leading-[1.5] whitespace-pre-wrap"
          style={{ color: 'var(--fg2)' }}
        >
          {detail}
        </pre>
      )}
      {(remedy || alternative) && (
        <div
          className="mt-[15px] flex items-center gap-2 border-t pt-[13px]"
          style={{ borderColor: 'var(--line)' }}
        >
          <div className="flex-1" />
          {alternative && (
            <Button variant="ghost" size="sm" onClick={alternative.onClick}>
              {alternative.label}
            </Button>
          )}
          {remedy && (
            <Button variant="gold" size="sm" onClick={remedy.onClick}>
              {remedy.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
