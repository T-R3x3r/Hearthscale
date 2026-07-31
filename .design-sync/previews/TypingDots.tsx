import { TypingDots, ChatBubble, StreamingIndicator } from '@hearthscale/ui';

const thread: React.CSSProperties = { width: '100%', maxWidth: 700 };

/** The gap between "sent" and the first token. */
export function Waiting() {
  return (
    <div style={thread}>
      <TypingDots />
    </div>
  );
}

/** In place: the question, the streaming banner, then the dots. */
export function InThread() {
  return (
    <div style={thread}>
      <ChatBubble>Explain where this answer is running.</ChatBubble>
      <StreamingIndicator />
      <TypingDots />
    </div>
  );
}
