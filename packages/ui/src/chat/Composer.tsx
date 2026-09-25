/**
 * The composer: a textarea that sends on Enter and breaks on Shift+Enter,
 * the attachments riding the next message as chips, a `+` that adds one,
 * and one button that is Stop while a turn runs, Send while there is a
 * draft or an attachment, and nothing otherwise. A message sent while a
 * turn runs is a steer: it lands as the next round of that turn.
 */
import { useRef, type ReactNode } from 'react';
import { FileChip } from '../FileChip.js';
import { AttachPlusGlyph, DocGlyph, ImageGlyph, SendGlyph } from '../shell-icons.js';

/** One attachment the next message carries. */
export interface ComposerAttachment {
  asset: string;
  name: string;
  mediaType: string;
}

export interface ComposerProps {
  draft: string;
  onDraftChange: (text: string) => void;
  onSend: () => void;
  running: boolean;
  onStop: () => void;
  placeholder: string;
  attachments: ComposerAttachment[];
  /** Opens the host's picker; the host uploads and adds the chip. A host
   *  with no picker leaves the control out. */
  onAttach?: () => void;
  onRemoveAttachment: (asset: string) => void;
  /** What sits left of the button, after the `+`: the level control. */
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
  attachments,
  onAttach,
  onRemoveAttachment,
  leading,
}: ComposerProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const ready = draft.trim() || attachments.length > 0;
  return (
    <div className="hs-chat-composer">
      <span className="hs-composer-glimmer" />
      {attachments.length > 0 && (
        <div className="hs-scroll hs-composer-files">
          {attachments.map((a) => (
            <FileChip
              key={a.asset}
              mark={
                a.mediaType.startsWith('image/') ? <ImageGlyph size={14} /> : <DocGlyph size={14} />
              }
              name={a.name}
              title={a.name}
              onRemove={() => onRemoveAttachment(a.asset)}
            />
          ))}
        </div>
      )}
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
        {onAttach && (
          <span className="hs-hovmut hs-composer-attach" title="Attach a file" onClick={onAttach}>
            <AttachPlusGlyph size={16} />
          </span>
        )}
        {leading}
        <span style={{ flex: 1 }} />
        {running && !ready ? (
          <span className="hs-composer-stop" onClick={onStop} title="Stop">
            <svg width={12} height={12} viewBox="0 0 20 20">
              <rect x={5} y={5} width={10} height={10} rx={1.5} fill="currentColor" />
            </svg>
          </span>
        ) : ready ? (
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
