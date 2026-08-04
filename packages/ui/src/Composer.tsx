import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { AgentIcon, AttachIcon, SendIcon, StopIcon } from './icons.js';
import { IconButton } from './Button.js';

/**
 * Agent mode, per conversation and off by default. `disabledReason` set means
 * the toggle renders but cannot turn on — shown as the tooltip, so "this model
 * can't use tools" is discoverable where the choice is made.
 */
export interface ComposerAgentControl {
  on: boolean;
  onToggle: () => void;
  disabledReason?: string | null;
}

export interface ComposerProps {
  draft: string;
  onDraftChange: (draft: string) => void;
  onSend: () => void;
  /** Supply a handler to swap send for stop — i.e. a generation is running. */
  onStop?: (() => void) | null;
  canSend: boolean;
  stopping?: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  /** Omit to hide the agent toggle entirely (surfaces without an agent). */
  agent?: ComposerAgentControl | null;
  /**
   * Reach the textarea from outside — the host uses it to refocus and place
   * the caret when a previous prompt is loaded back into the box.
   */
  textareaRef?: RefObject<HTMLTextAreaElement>;
}

/**
 * The message box: attach · textarea · send-or-stop, in one rounded elevated
 * panel. It is the only place in the product that carries a shadow at rest.
 *
 * The textarea grows with the draft up to 160px and only then scrolls — so an
 * empty composer never shows a scrollbar. Enter sends, Shift+Enter breaks the
 * line.
 * @category Chat
 */
export function Composer({
  draft,
  onDraftChange,
  onSend,
  onStop = null,
  canSend,
  stopping = false,
  disabled = false,
  placeholder = 'Message your local model',
  autoFocus,
  agent = null,
  textareaRef,
}: ComposerProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = textareaRef ?? innerRef;

  // Overflow stays hidden until the cap is actually hit: the measured
  // scrollHeight rounds down from a fractional line-height, and that sub-pixel
  // "overflow" would otherwise paint a scrollbar next to a single empty line.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const capped = el.scrollHeight > 160;
    el.style.height = `${capped ? 160 : el.scrollHeight}px`;
    el.style.overflowY = capped ? 'auto' : 'hidden';
  }, [draft, ref]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSend();
  };

  return (
    <div
      className="flex items-center gap-2 rounded-[14px] border py-1.5 pr-2 pl-1.5"
      style={{
        borderColor: 'var(--line)',
        background: 'var(--panel)',
        boxShadow: 'var(--shadow)',
      }}
    >
      <button
        type="button"
        title="Attach a file (coming soon)"
        aria-label="Attach a file"
        disabled
        className="grid size-[38px] shrink-0 cursor-default place-items-center rounded-(--r-sm) border-0 bg-transparent"
        style={{ color: 'var(--fg2)' }}
      >
        <AttachIcon size={18} />
      </button>
      {agent && (
        <button
          type="button"
          onClick={agent.onToggle}
          disabled={Boolean(agent.disabledReason)}
          title={agent.disabledReason ?? (agent.on ? 'Agent mode is on' : 'Turn on agent mode')}
          aria-label="Agent mode"
          aria-pressed={agent.on}
          className="flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium disabled:cursor-default disabled:opacity-45"
          style={
            agent.on
              ? { borderColor: 'var(--gold)', background: 'var(--bubble)', color: 'var(--gold)' }
              : { borderColor: 'var(--line)', background: 'transparent', color: 'var(--fg2)' }
          }
        >
          <AgentIcon size={13} />
          Agent
        </button>
      )}
      <textarea
        ref={ref}
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
        onKeyDown={onKeyDown}
        rows={1}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label="Message your local model"
        className="max-h-40 min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-2.5 text-[14.5px] leading-[1.55] outline-none disabled:opacity-60"
      />
      {onStop ? (
        <IconButton
          size="lg"
          variant="bordered"
          onClick={onStop}
          disabled={stopping}
          title={stopping ? 'Stopping…' : 'Stop generating'}
          aria-label="Stop generation"
        >
          <StopIcon />
        </IconButton>
      ) : (
        <IconButton
          size="lg"
          variant="gold"
          onClick={onSend}
          disabled={!canSend}
          title="Send"
          aria-label="Send message"
        >
          <SendIcon size={17} />
        </IconButton>
      )}
    </div>
  );
}
