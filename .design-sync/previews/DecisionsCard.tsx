import { DecisionsCard } from '@hearthscale/ui';

// The user's answers, kept on the timeline where the work can be read
// against them after the questions themselves have scrolled away.

const stage: React.CSSProperties = { width: 520 };

/** A task's worth of answers on record. */
export function OnRecord() {
  return (
    <div style={stage}>
      <DecisionsCard
        decisions={[
          { question: 'Which receipts to include', answer: 'Q2 only' },
          { question: 'Existing summary.xlsx', answer: 'Keep both' },
          { question: 'Currency for the totals', answer: 'EUR' },
        ]}
      />
    </div>
  );
}

/** One decision — the card earns its place with a single answer too. */
export function SingleDecision() {
  return (
    <div style={stage}>
      <DecisionsCard
        decisions={[{ question: 'Tone for the cover email', answer: 'Formal, no emoji' }]}
      />
    </div>
  );
}
