import { MonoLabel } from './Typography.js';

export interface Decision {
  question: string;
  answer: string;
}

/**
 * What the user decided, kept where the work can be read against it. The
 * agent's questions scroll away as it works; the answers it is acting on
 * should not have to be scrolled back to.
 * @category Chat
 */
export function DecisionsCard({ decisions }: { decisions: Decision[] }) {
  if (decisions.length === 0) return null;

  return (
    <div
      className="hs-decisions-card rounded-(--r-lg) border border-dashed px-4 py-3.5"
      style={{ borderColor: 'var(--line2)', background: 'var(--panel2)' }}
    >
      <MonoLabel>Decisions on record</MonoLabel>
      <div className="mt-3 flex flex-col gap-[9px]">
        {decisions.map((decision, index) => (
          <div key={`${decision.question}-${index}`} className="flex items-baseline gap-2.5">
            <span className="flex-1 text-[13.5px]" style={{ color: 'var(--fg2)' }}>
              {decision.question}
            </span>
            <span className="text-right text-[13.5px] font-semibold">{decision.answer}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
