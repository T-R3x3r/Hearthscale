import { SystemMessage, ChatBubble } from '@hearthscale/ui';

const thread: React.CSSProperties = { width: '100%', maxWidth: 700 };

export function Default() {
  return (
    <div style={thread}>
      <SystemMessage>
        You are running locally on the user&apos;s own hardware. Answer plainly and never claim to
        have network access.
      </SystemMessage>
    </div>
  );
}

/** Opening a thread: the system turn, then the first question. */
export function AtThreadStart() {
  return (
    <div style={thread}>
      <SystemMessage>Model switched to qwen3-14b-q4_k_m on Mac mini (living room).</SystemMessage>
      <ChatBubble>Good. Now re-run the summary with the bigger model.</ChatBubble>
    </div>
  );
}
