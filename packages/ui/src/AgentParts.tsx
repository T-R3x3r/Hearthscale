import { CheckIcon, CloseIcon } from './icons.js';

/** One `inference.part`, in the shape every front door renders from. */
export interface AgentPartView {
  partId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  title: string;
  detail?: string | undefined;
}

/**
 * The agent's tool activity for one reply: an ordered list the host upserts
 * into by `partId` as parts change state. Detail carries the todo plan or a
 * failure message and renders as-is.
 * @category Chat
 */
export function AgentParts({ parts }: { parts: AgentPartView[] }) {
  if (parts.length === 0) return null;

  return (
    <div
      role="log"
      aria-label="Agent activity"
      className="mb-3 flex flex-col gap-1 rounded-(--r) border px-3 py-2.5"
      style={{ borderColor: 'var(--line)', background: 'var(--panel2)' }}
    >
      {parts.map((part) => (
        <div key={part.partId} className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-[13px]">
            <PartStatusMark status={part.status} />
            <span style={{ color: part.status === 'failed' ? 'var(--fg2)' : 'var(--fg)' }}>
              {part.title}
            </span>
          </div>
          {part.detail && (
            <pre
              className="m-0 pl-6 font-mono text-[11.5px] leading-[1.6] whitespace-pre-wrap"
              style={{ color: 'var(--fg2)' }}
            >
              {part.detail}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}

function PartStatusMark({ status }: { status: AgentPartView['status'] }) {
  if (status === 'completed') return <CheckIcon size={13} stroke="var(--gold)" />;
  if (status === 'failed') return <CloseIcon size={13} stroke="var(--fg3)" />;
  return (
    <span
      className="mx-[3.5px] size-1.5 shrink-0 rounded-full"
      style={{
        background: status === 'running' ? 'var(--grad)' : 'var(--fg3)',
        animation: status === 'running' ? 'hs-pulse 1.4s ease-in-out infinite' : undefined,
      }}
    />
  );
}
