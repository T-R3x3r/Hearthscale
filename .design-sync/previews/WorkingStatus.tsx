import { WorkingStatus } from '@hearthscale/ui';

// The mark, working, beside a two-line account of what it is doing —
// the label always has a subject, never a bare "Thinking".

const stage: React.CSSProperties = { width: 520 };

/** Mid-plan: the running step, the phase, and the clock. */
export function MidPlan() {
  return (
    <div style={stage}>
      <WorkingStatus
        label="Reading ~/Downloads/receipts-q2-final.xlsx"
        meta="Step 3 of 5 · 1m 12s · 8,417 tokens"
      />
    </div>
  );
}

/** No plan yet — the answer itself is the work. */
export function WritingTheAnswer() {
  return (
    <div style={stage}>
      <WorkingStatus label="Writing the answer" meta="Working · 24s" />
    </div>
  );
}

/** Blocked on the user: the mark rests while an approval waits. */
export function Blocked() {
  return (
    <div style={stage}>
      <WorkingStatus
        label="Waiting on your approval"
        meta="Blocked · needs one approval"
        thinking={false}
      />
    </div>
  );
}
