/**
 * The composer: a textarea that sends on Enter and breaks on Shift+Enter,
 * and one button that is Stop while a turn runs, Send while there is a
 * draft, and nothing otherwise. A message sent while a turn runs is a
 * steer: it lands as the next round of that turn.
 */
import { useRef, type ReactNode } from 'react';
import { SendGlyph } from '../shell-icons.js';

export interface ComposerProps {
  draft: string;
  onDraftChange: (text: string) => void;
  onSend: () => void;
  running: boolean;
  onStop: () => void;
  placeholder: string;
  /** What sits left of the button: attachments, the level control. */
  leading?: ReactNode;
}

/** @category Chat */
export function Composer({
  draft,
  onDraftChange,
  onSend,
  running,
  onStop,
  placeholder,
  leading,
}: ComposerProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="hs-chat-composer">
      <span className="hs-composer-glimmer" />
      <textarea
        ref={taRef}
        className="hs-ta hs-scroll hs-composer-input"
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        placeholder={placeholder}
      />
      <div className="hs-composer-toolbar">
        {leading}
        <span style={{ flex: 1 }} />
        {running && !draft.trim() ? (
          <span className="hs-composer-stop" onClick={onStop} title="Stop">
            <svg width={12} height={12} viewBox="0 0 20 20">
              <rect x={5} y={5} width={10} height={10} rx={1.5} fill="currentColor" />
            </svg>
          </span>
        ) : draft.trim() ? (
          <span
            className="hs-composer-send"
            onClick={onSend}
            title={running ? 'Send as a follow-up' : 'Send'}
          >
            <SendGlyph size={18} />
          </span>
        ) : (
          <span className="hs-composer-disabled">
            <SendGlyph size={18} />
          </span>
        )}
      </div>
    </div>
  );
}
