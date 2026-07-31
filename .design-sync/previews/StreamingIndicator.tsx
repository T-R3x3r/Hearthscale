import { StreamingIndicator, ChatBubble } from '@hearthscale/ui';

const thread: React.CSSProperties = { width: '100%', maxWidth: 700 };

export function Default() {
  return (
    <div style={thread}>
      <StreamingIndicator />
    </div>
  );
}

/** Above a reply that is still arriving, with the gold caret at the tail. */
export function AboveAPartialReply() {
  return (
    <div style={thread}>
      <ChatBubble>Explain where this answer is running.</ChatBubble>
      <StreamingIndicator />
      <div className="chat-markdown hs-stream-tail">
        <p>
          It is running on the machine you paired — the model is loaded there and the tokens travel
          back to this browser over the relay. Nothing about the
        </p>
        <span className="hs-caret" aria-hidden="true" />
      </div>
    </div>
  );
}
