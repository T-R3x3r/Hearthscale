import { OverflowIcon, PinnedIcon } from './icons.js';

export interface ConversationRowProps {
  title: string;
  /** The open conversation keeps the hover fill permanently. */
  active?: boolean;
  /** Shows the gold filled pin before the overflow trigger. */
  pinned?: boolean;
  onOpen?: () => void;
  onOpenMenu?: () => void;
}

/**
 * One conversation in the sidebar list. The title truncates on one line — it
 * never wraps, and there is no preview line under it.
 *
 * Group rows under a `<SectionLabel>` by recency (Today, Yesterday, Previous
 * 7 days, Previous 30 days, Older); the sidebar has no other ordering.
 * @category Navigation
 */
export function ConversationRow({
  title,
  active = false,
  pinned = false,
  onOpen,
  onOpenMenu,
}: ConversationRowProps) {
  return (
    <div
      onClick={onOpen}
      className="hs-conversation-row flex cursor-pointer items-center gap-1.5 rounded-(--r) py-[7px] pr-1.5 pl-2 hover:bg-(--hover)"
      style={active ? { background: 'var(--hover)' } : undefined}
    >
      <span className="min-w-0 flex-1 overflow-hidden text-[13.5px] leading-[1.3] text-ellipsis whitespace-nowrap">
        {title}
      </span>
      {pinned && <PinnedIcon />}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onOpenMenu?.();
        }}
        title="More"
        aria-label={`Options for ${title}`}
        className="flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 opacity-55 hover:bg-(--line) hover:opacity-100"
        style={{ color: 'var(--fg3)' }}
      >
        <OverflowIcon />
      </button>
    </div>
  );
}
