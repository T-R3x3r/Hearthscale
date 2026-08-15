import { AgentErrorCard } from '@hearthscale/ui';

// A failure stated in full: what broke, the raw error as evidence, and the
// one gold way forward.

const stage: React.CSSProperties = { width: 520 };

/** The canonical failure: prose says what survived, mono says what broke. */
export function WithRemedy() {
  return (
    <div style={stage}>
      <AgentErrorCard
        label="Step 4 failed · notion"
        detail={'NotionError: API token is invalid or expired (401)\n  at Client.request (notion/client.ts:212)'}
        remedy={{ label: 'Reconnect Notion', onClick: () => {} }}
      >
        The summary is written and saved locally, but it could not be posted to Notion — the
        connection has expired. Steps 1–3 are unaffected.
      </AgentErrorCard>
    </div>
  );
}

/** Nothing to do but know about it: no remedy row at all. */
export function NoRemedy() {
  return (
    <div style={stage}>
      <AgentErrorCard
        label="Search failed · exa"
        detail="fetch failed: ETIMEDOUT after 30s"
      >
        The web search timed out, so the answer below is written from the documents alone.
      </AgentErrorCard>
    </div>
  );
}
