import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { AgentIcon, AttachIcon, SendIcon, StopIcon } from './icons.js';
import { IconButton } from './Button.js';

export type AgentModeChoice = 'off' | 'manual' | 'auto' | 'trusted' | 'bypass';

/** What each mode means, said where the choice is made. */
const AGENT_MODES: { mode: AgentModeChoice; label: string; hint: string }[] = [
  { mode: 'off', label: 'Off', hint: 'Plain chat — no tools' },
  { mode: 'manual', label: 'Manual', hint: 'Ask before every tool' },
  { mode: 'auto', label: 'Auto', hint: 'Read freely; ask before changing anything' },
  { mode: 'trusted', label: 'Trusted', hint: 'Only commands still ask' },
  { mode: 'bypass', label: 'Bypass', hint: 'Never asks — including running commands' },
];

/**
 * Agent mode, per conversation and off by default. `disabledReason` set means
 * the control renders but cannot leave "off" — shown as the tooltip, so "this
 * model can't use tools" is discoverable where the choice is made.
 */
export interface ComposerAgentControl {
  mode: AgentModeChoice;
  onModeChange: (mode: AgentModeChoice) => void;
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
      {agent && <AgentModeMenu control={agent} />}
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

function AgentModeMenu({ control }: { control: ComposerAgentControl }) {
  const [open, setOpen] = useState(false);
  const on = control.mode !== 'off';
  const label = on
    ? `Agent · ${AGENT_MODES.find((entry) => entry.mode === control.mode)?.label ?? control.mode}`
    : 'Agent';

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    document.addEventListener('mousedown', dismiss);
    return () => document.removeEventListener('mousedown', dismiss);
  }, [open]);

  return (
    <div className="relative shrink-0" onMouseDown={(event) => event.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={Boolean(control.disabledReason)}
        title={control.disabledReason ?? 'Agent mode'}
        aria-label="Agent mode"
        aria-pressed={on}
        className="flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium whitespace-nowrap disabled:cursor-default disabled:opacity-45"
        style={
          on
            ? { borderColor: 'var(--gold)', background: 'var(--bubble)', color: 'var(--gold)' }
            : { borderColor: 'var(--line)', background: 'transparent', color: 'var(--fg2)' }
        }
      >
        <AgentIcon size={13} />
        {label}
      </button>

      {open && (
        <div
          className="absolute bottom-[calc(100%+8px)] left-0 z-40 w-[280px] rounded-(--r) border p-1.5"
          style={{
            borderColor: 'var(--line)',
            background: 'var(--panel)',
            boxShadow: 'var(--shadow)',
          }}
        >
          {AGENT_MODES.map((entry) => (
            <button
              key={entry.mode}
              type="button"
              onClick={() => {
                control.onModeChange(entry.mode);
                setOpen(false);
              }}
              className="flex w-full cursor-pointer flex-col gap-0.5 rounded-(--r-sm) border-0 bg-transparent px-2.5 py-2 text-left hover:bg-(--hover)"
            >
              <span
                className="text-[13px] font-medium"
                style={{ color: entry.mode === control.mode ? 'var(--gold)' : 'var(--fg)' }}
              >
                {entry.label}
              </span>
              <span
                className="text-[11.5px]"
                style={{ color: entry.mode === 'bypass' ? 'var(--fg2)' : 'var(--fg3)' }}
              >
                {entry.hint}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
