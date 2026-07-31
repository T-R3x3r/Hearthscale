import { SectionLabel, ConversationRow } from '@hearthscale/ui';

/** Its only job: heading a recency group in the sidebar. */
export function InSidebar() {
  return (
    <div style={{ width: 264, background: 'var(--side)', padding: 8, borderRadius: 8 }}>
      <SectionLabel>Today</SectionLabel>
      <ConversationRow title="Windows installer signing" active />
      <ConversationRow title="Draft the release notes" pinned />
      <div style={{ height: 14 }} />
      <SectionLabel>Previous 7 days</SectionLabel>
      <ConversationRow title="Why is the relay reconnecting?" />
      <ConversationRow title="Compare Qwen3 8B and 14B" />
    </div>
  );
}

export function TheFullSet() {
  return (
    <div style={{ width: 264, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <SectionLabel>Today</SectionLabel>
      <SectionLabel>Yesterday</SectionLabel>
      <SectionLabel>Previous 7 days</SectionLabel>
      <SectionLabel>Previous 30 days</SectionLabel>
      <SectionLabel>Older</SectionLabel>
    </div>
  );
}
