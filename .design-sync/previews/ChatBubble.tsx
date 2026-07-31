import { ChatBubble, IconButton, CopyIcon, RegenerateIcon, EditIcon, MonoLabel } from '@hearthscale/ui';

const thread: React.CSSProperties = { width: '100%', maxWidth: 700 };

export function Short() {
  return (
    <div style={thread}>
      <ChatBubble>What's using the most memory on this machine right now?</ChatBubble>
    </div>
  );
}

/** Long turns cap at 78% of the thread and keep their line breaks. */
export function Multiline() {
  return (
    <div style={thread}>
      <ChatBubble>
        {`Here's the error I keep getting:

  EBUSY: resource busy or locked, rmdir 'dist/components'

It only happens on Windows, and only when Dropbox is running.`}
      </ChatBubble>
    </div>
  );
}

/** A whole exchange: the bubble, then the reply as plain body text. */
export function InThread() {
  return (
    <div style={thread}>
      <ChatBubble>Summarise what changed for Windows users in 0.3.0.</ChatBubble>
      <div style={{ marginBottom: 30 }}>
        <div className="chat-markdown">
          <p>
            Three things landed for Windows in 0.3.0: the app is now called Hearthscale everywhere
            (including the installer and tray), the data directory moved and migrates itself on
            first launch, and the tray popover picks up the system light or dark theme.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 12, marginLeft: -6 }}>
          <IconButton aria-label="Copy" title="Copy">
            <CopyIcon size={15} />
          </IconButton>
          <IconButton aria-label="Regenerate" title="Regenerate">
            <RegenerateIcon size={15} />
          </IconButton>
          <IconButton aria-label="Edit prompt" title="Edit prompt">
            <EditIcon size={15} />
          </IconButton>
          <span style={{ marginLeft: 8 }}>
            <MonoLabel tracking={0.1}>qwen3-14b-q4_k_m</MonoLabel>
          </span>
        </div>
      </div>
    </div>
  );
}
