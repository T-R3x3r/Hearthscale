import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { ChevronDownIcon, CheckIcon, GuardIcon, PairIcon, PlusIcon, SendIcon } from './icons.js';
import { Menu } from './Menu.js';
import { MonoLabel } from './Typography.js';
import { OptionNumber } from './QuestionCard.js';

/**
 * How much the agent may do before it asks. There is no "off": the harness is
 * the only way the product answers now, and a model that cannot call tools
 * simply never calls any — which is a fact about the model, not a mode.
 */
export type AgentPermissionMode = 'manual' | 'auto' | 'trusted' | 'bypass';

/** What each mode means, said where the choice is made. */
const PERMISSION_MODES: { mode: AgentPermissionMode; label: string; note: string }[] = [
  { mode: 'manual', label: 'Manual', note: 'Approve every tool call before it runs.' },
  { mode: 'auto', label: 'Auto', note: 'Reads freely; asks before it changes anything.' },
  { mode: 'trusted', label: 'Trusted', note: 'Acts on its own; only shell commands still ask.' },
  { mode: 'bypass', label: 'Bypass', note: 'Never asks — including before running commands.' },
];

export interface ComposerPermissionControl {
  mode: AgentPermissionMode;
  onModeChange: (mode: AgentPermissionMode) => void;
  /** Set when the loaded model cannot call tools; the control says so and locks. */
  disabledReason?: string | null;
}

export interface ComposerToolsControl {
  count: number;
  onClick: () => void;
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
  /** Omit to hide the permission control (surfaces with no agent behind them). */
  permission?: ComposerPermissionControl | null;
  /** The reachable-tool readout; clicking it opens the task panel. */
  tools?: ComposerToolsControl | null;
  /** `MenuItem`s for the `+` menu. Omit to hide the control entirely. */
  addMenu?: ReactNode;
  /** The bar under the composer on the empty screen — tools, mode, provenance. */
  footer?: ReactNode;
  /** The next option's number, when a `QuestionCard` is docked above. */
  optionNumber?: string | null;
  /** Square the top corners and drop the shadow, joining a card above. */
  joined?: boolean;
  /**
   * Reach the textarea from outside — the host uses it to refocus and place
   * the caret when a previous prompt is loaded back into the box.
   */
  textareaRef?: RefObject<HTMLTextAreaElement>;
}

/**
 * The message box, and the one control surface for how the agent behaves:
 * two rows inside a single 18px panel — the draft above, and below it the `+`
 * menu, the reachable-tool count, the permission mode and send.
 *
 * It is the only place in the product that carries a shadow at rest, and it
 * gives that shadow up when a `QuestionCard` docks onto it: two stacked
 * elevated panels read as two objects, and the question is not a second
 * object. Enter sends, Shift+Enter breaks the line.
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
  permission = null,
  tools = null,
  addMenu,
  footer,
  optionNumber = null,
  joined = false,
  textareaRef,
}: ComposerProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = textareaRef ?? innerRef;
  const [menu, setMenu] = useState<'add' | 'permission' | null>(null);

  // Overflow stays hidden until the cap is actually hit: the measured
  // scrollHeight rounds down from a fractional line-height, and that sub-pixel
  // "overflow" would otherwise paint a scrollbar next to a single empty line.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const capped = el.scrollHeight > 168;
    el.style.height = `${capped ? 168 : Math.max(44, el.scrollHeight)}px`;
    el.style.overflowY = capped ? 'auto' : 'hidden';
  }, [draft, ref]);

  useEffect(() => {
    if (menu === null) return;
    const dismiss = () => setMenu(null);
    document.addEventListener('mousedown', dismiss);
    return () => document.removeEventListener('mousedown', dismiss);
  }, [menu]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSend();
  };

  const modeLabel =
    PERMISSION_MODES.find((entry) => entry.mode === permission?.mode)?.label ?? 'Manual';

  return (
    <div className="relative" onMouseDown={(event) => event.stopPropagation()}>
      {menu === 'add' && (
        <FloatingMenu left={10} width={252}>
          {addMenu}
        </FloatingMenu>
      )}

      {menu === 'permission' && permission && (
        <FloatingMenu left={56} width={288}>
          <div className="px-2.5 pt-1.5 pb-2">
            <MonoLabel>Agent permissions</MonoLabel>
          </div>
          {PERMISSION_MODES.map((entry) => (
            <button
              key={entry.mode}
              type="button"
              onClick={() => {
                permission.onModeChange(entry.mode);
                setMenu(null);
              }}
              className="flex w-full cursor-pointer items-start gap-2.5 rounded-(--r-sm) border-0 bg-transparent px-2.5 py-2 text-left hover:bg-(--hover)"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold">{entry.label}</span>
                <span
                  className="mt-0.5 block text-[12px] leading-[1.45]"
                  style={{ color: entry.mode === 'bypass' ? 'var(--fg2)' : 'var(--fg3)' }}
                >
                  {entry.note}
                </span>
              </span>
              {entry.mode === permission.mode && (
                <span className="mt-px flex" style={{ color: 'var(--gold)' }}>
                  <CheckIcon size={18} />
                </span>
              )}
            </button>
          ))}
        </FloatingMenu>
      )}

      <div
        className={joined ? 'rounded-b-[18px]' : 'rounded-[18px]'}
        // Longhands, not the `border` shorthand: a shorthand followed by
        // `borderTopColor: undefined` resets the top edge to `currentColor`
        // rather than leaving the shorthand's colour in place.
        style={{
          background: 'var(--panel)',
          borderWidth: 1,
          borderStyle: 'solid',
          borderColor: 'var(--line2)',
          borderTopColor: joined ? 'var(--line)' : 'var(--line2)',
          boxShadow: joined ? 'none' : 'var(--shadow)',
        }}
      >
        <div className="flex items-start gap-2.5 px-[18px] pt-[15px]">
          {optionNumber !== null && (
            <span className="mt-[3px]">
              <OptionNumber>{optionNumber}</OptionNumber>
            </span>
          )}
          <textarea
            ref={ref}
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            placeholder={placeholder}
            disabled={disabled}
            autoFocus={autoFocus}
            aria-label="Message your local model"
            className="block min-h-[44px] w-full min-w-0 flex-1 resize-none border-0 bg-transparent text-[15.5px] leading-[1.5] outline-none disabled:opacity-60"
          />
        </div>

        <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-2.5">
          {addMenu && (
            <ControlButton
              title="Add context"
              square
              onClick={() => setMenu(menu === 'add' ? null : 'add')}
            >
              <PlusIcon size={20} />
            </ControlButton>
          )}

          {tools && (
            <ControlButton title="Tools in this task" onClick={tools.onClick}>
              <PairIcon size={20} />
              <span className="font-mono text-[11px]">{tools.count} tools</span>
            </ControlButton>
          )}

          {permission && (
            <ControlButton
              title={permission.disabledReason ?? 'Agent permissions'}
              disabled={Boolean(permission.disabledReason)}
              strong
              onClick={() => setMenu(menu === 'permission' ? null : 'permission')}
            >
              <GuardIcon size={20} />
              <span className="text-[13.5px] font-semibold">{modeLabel}</span>
              <ChevronDownIcon size={16} />
            </ControlButton>
          )}

          <div className="flex-1" />

          {onStop ? (
            <button
              type="button"
              onClick={onStop}
              disabled={stopping}
              title={stopping ? 'Stopping…' : 'Stop generating'}
              aria-label="Stop generation"
              className="grid size-8 cursor-pointer place-items-center rounded-(--r) border disabled:cursor-default disabled:opacity-50"
              style={{
                borderColor: 'var(--line2)',
                background: 'var(--panel2)',
                color: 'var(--fg)',
              }}
            >
              <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!canSend}
              title="Send"
              aria-label="Send message"
              className="grid size-8 place-items-center rounded-(--r) border-0 disabled:cursor-default"
              style={
                canSend
                  ? { background: 'var(--grad)', color: 'var(--goldink)', cursor: 'pointer' }
                  : { background: 'transparent', color: 'var(--fg3)', opacity: 0.5 }
              }
            >
              <SendIcon size={20} />
            </button>
          )}
        </div>

        {footer && (
          <div
            className="flex flex-wrap items-center gap-4 rounded-b-[17px] border-t px-3.5 py-[9px]"
            style={{ borderColor: 'var(--line)', background: 'var(--panel2)' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** A menu floated over the composer's control row, anchored to its trigger. */
function FloatingMenu({
  left,
  width,
  children,
}: {
  left: number;
  width: number;
  children: ReactNode;
}) {
  return (
    <div
      className="absolute bottom-11 z-40 flex overflow-hidden rounded-(--r-lg)"
      style={{ left, filter: 'drop-shadow(0 10px 28px rgba(0,0,0,.34))' }}
    >
      <Menu width={width}>{children}</Menu>
    </div>
  );
}

/** One control on the composer's bottom row. Quiet until hovered — the row is
 *  configuration, and the draft above it is the content. */
function ControlButton({
  title,
  children,
  onClick,
  disabled = false,
  square = false,
  strong = false,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  square?: boolean;
  strong?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={[
        'flex h-8 cursor-pointer items-center gap-[7px] rounded-(--r) border-0 bg-transparent',
        square ? 'w-8 justify-center' : 'px-[9px]',
        'hover:bg-(--hover) hover:text-(--fg)',
        'disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent',
      ].join(' ')}
      style={{ color: strong ? 'var(--fg)' : 'var(--fg2)' }}
    >
      {children}
    </button>
  );
}
