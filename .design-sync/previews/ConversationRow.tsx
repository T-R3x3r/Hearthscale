import { ConversationRow, SectionLabel } from '@hearthscale/ui';

const rail: React.CSSProperties = {
  width: 264,
  background: 'var(--side)',
  padding: 8,
  borderRadius: 10,
  border: '1px solid var(--line)',
};

/** A real sidebar list: the open row, a pinned row, and plain rows. */
export function InList() {
  return (
    <div style={rail}>
      <SectionLabel>Today</SectionLabel>
      <ConversationRow title="Windows installer signing" active />
      <ConversationRow title="Draft the 0.3.0 release notes" pinned />
      <ConversationRow title="Why is the relay reconnecting?" />
      <div style={{ height: 14 }} />
      <SectionLabel>Previous 7 days</SectionLabel>
      <ConversationRow title="Compare Qwen3 8B and 14B on this machine" />
    </div>
  );
}

export function States() {
  return (
    <div style={rail}>
      <ConversationRow title="Default row" />
      <ConversationRow title="Open conversation" active />
      <ConversationRow title="Pinned conversation" pinned />
      <ConversationRow title="Pinned and open" pinned active />
    </div>
  );
}

/** Long titles truncate on one line — they never wrap. */
export function LongTitle() {
  return (
    <div style={rail}>
      <ConversationRow title="Work out why the Windows installer keeps re-downloading the model after an upgrade" />
    </div>
  );
}
