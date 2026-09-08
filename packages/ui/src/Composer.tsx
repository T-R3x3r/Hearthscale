import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { PlusIcon, SendIcon, ToolsIcon } from './icons.js';
import { Menu } from './Menu.js';
import { OptionNumber } from './QuestionCard.js';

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
  /**
   * How many things the agent can reach, shown as a readout. Not a control —
   * the task panel is where the list lives, and the header is what opens it.
   */
  toolCount?: number | null;
  /** `MenuItem`s for the `+` menu. Omit to hide the control entirely. */
  addMenu?: ReactNode;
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
 * The message box: two rows inside a single 18px panel — the draft above,
 * and below it the `+` menu, the reachable-tool count and send.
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
  toolCount = null,
  addMenu,
  optionNumber = null,
  joined = false,
  textareaRef,
}: ComposerProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = textareaRef ?? innerRef;
  const [menu, setMenu] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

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

  // Any press outside the open menu closes it — including a press elsewhere
  // *inside* the composer, which is why this tests the menu's own subtree
  // rather than the composer's. Escape closes it too: a menu that can only be
  // dismissed with the mouse is a menu a keyboard user is stuck in.
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      const open = rootRef.current?.querySelector('[data-composer-menu]');
      if (target && open?.contains(target)) return;
      setMenu(false);
    };
    // `KeyboardEvent` here is the DOM one, not React's synthetic type of the
    // same name imported above.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSend();
  };

  return (
    <div
      ref={rootRef}
      className="hs-composer relative"
      onMouseDown={(event) => event.stopPropagation()}
    >
      {menu && (
        <div
          data-composer-menu
          className="absolute bottom-11 left-2.5 z-40 flex overflow-hidden rounded-(--r-lg)"
          style={{ filter: 'drop-shadow(0 10px 28px rgba(0,0,0,.34))' }}
        >
          <Menu width={252}>{addMenu}</Menu>
        </div>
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
            <button
              type="button"
              title="Add context"
              aria-label="Add context"
              onClick={() => setMenu(!menu)}
              // Quiet until hovered: the row is configuration, and the draft
              // above it is the content.
              className="flex size-8 cursor-pointer items-center justify-center rounded-(--r) border-0 bg-transparent hover:bg-(--hover) hover:text-(--fg)"
              style={{ color: 'var(--fg2)' }}
            >
              <PlusIcon size={20} />
            </button>
          )}

          {toolCount !== null && (
            <span
              title="What the agent can reach in this conversation"
              className="flex h-8 items-center gap-[7px] px-[9px]"
              style={{ color: 'var(--fg2)' }}
            >
              <ToolsIcon size={20} />
              <span className="font-mono text-[11px]">{toolCount} tools</span>
            </span>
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
      </div>
    </div>
  );
}
