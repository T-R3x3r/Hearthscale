import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { AttachIcon, SendIcon, StopIcon } from '../icons.tsx';

interface ComposerProps {
  draft: string;
  onDraftChange: (draft: string) => void;
  onSend: () => void;
  onStop: (() => void) | null;
  canSend: boolean;
  stopping: boolean;
  disabled: boolean;
  placeholder: string;
  autoFocus?: boolean;
  textareaRef?: RefObject<HTMLTextAreaElement>;
}

/**
 * The message box: attach · textarea · send-or-stop, in one rounded panel.
 * The attach control is part of the designed surface but has no feature behind
 * it yet, so it renders disabled.
 */
export function Composer({
  draft,
  onDraftChange,
  onSend,
  onStop,
  canSend,
  stopping,
  disabled,
  placeholder,
  autoFocus,
  textareaRef,
}: ComposerProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = textareaRef ?? innerRef;

  // Grow with the draft up to the max height, then scroll. Overflow stays
  // hidden until the cap is actually hit: the measured scrollHeight rounds
  // down from a fractional line-height, and that sub-pixel "overflow" would
  // otherwise paint a scrollbar next to a single empty line.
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
        disabled
        className="grid size-[38px] shrink-0 cursor-default place-items-center rounded-(--r-sm) border-0 bg-transparent"
        style={{ color: 'var(--fg2)' }}
      >
        <AttachIcon size={18} />
      </button>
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
        <button
          type="button"
          onClick={onStop}
          disabled={stopping}
          title={stopping ? 'Stopping…' : 'Stop generating'}
          aria-label="Stop generation"
          className="grid size-[38px] shrink-0 cursor-pointer place-items-center rounded-(--r-sm) border hover:border-(--gold) disabled:opacity-60"
          style={{ borderColor: 'var(--line2)', background: 'var(--panel2)', color: 'var(--fg)' }}
        >
          <StopIcon />
        </button>
      ) : (
        <button
          type="button"
          onClick={onSend}
          disabled={!canSend}
          title="Send"
          aria-label="Send message"
          className="grid size-[38px] shrink-0 cursor-pointer place-items-center rounded-(--r-sm) border-0 hover:brightness-105 disabled:cursor-default disabled:opacity-40"
          style={{ background: 'var(--grad)', color: 'var(--goldink)' }}
        >
          <SendIcon size={17} />
        </button>
      )}
    </div>
  );
}
