import { Composer, QuestionCard } from '@hearthscale/ui';

// The agent's question, docked onto the composer: numbered options are
// answers 1..n, and the composer's own chip is answer n+1.

const stage: React.CSSProperties = { width: 520 };

/** The canonical join: options above, the composer wearing the next number. */
export function Docked() {
  return (
    <div style={stage}>
      <QuestionCard
        question="Three files in ~/Downloads look like the Q2 receipts. Which should the summary cover?"
        options={[
          'receipts-q2-final.xlsx only',
          'All three, merged into one table',
          'Skip the scans, spreadsheets only',
        ]}
        onPick={() => {}}
        onSkip={() => {}}
      />
      <Composer
        draft=""
        onDraftChange={() => {}}
        onSend={() => {}}
        canSend={false}
        placeholder="Type your own answer"
        optionNumber="4"
        joined
      />
    </div>
  );
}

/** A clarify with no suggestions — the composer is the only answer. */
export function NoOptions() {
  return (
    <div style={stage}>
      <QuestionCard
        question="What should the cover email say about the missing March invoices?"
        options={[]}
        onPick={() => {}}
        onSkip={() => {}}
      />
      <Composer
        draft=""
        onDraftChange={() => {}}
        onSend={() => {}}
        canSend={false}
        placeholder="Type your own answer"
        optionNumber="1"
        joined
      />
    </div>
  );
}

/** No skip control — the agent will not decide this one on its own. */
export function NoSkip() {
  return (
    <div style={stage}>
      <QuestionCard
        question="The draft already exists. Overwrite it, or keep both copies?"
        options={['Overwrite report-draft.md', 'Keep both, suffix the new one']}
        onPick={() => {}}
      />
      <Composer
        draft=""
        onDraftChange={() => {}}
        onSend={() => {}}
        canSend={false}
        placeholder="Type your own answer"
        optionNumber="3"
        joined
      />
    </div>
  );
}
