import { useEffect } from 'react';
import { Button, IconButton } from './Button.js';
import { ChevronDownIcon, ChevronUpIcon } from './icons.js';
import { MonoLabel } from './Typography.js';

export interface QuestionOption {
  label: string;
  /** A few words on the trade-off, right-aligned. */
  note?: string | undefined;
}

export interface QuestionPager {
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}

export interface QuestionCardProps {
  question: string;
  options: QuestionOption[];
  /** The option the user already chose, if they are looking back at it. */
  selected?: string | null;
  onPick: (label: string) => void;
  /** Hand the decision back to the agent. Omit to remove the control. */
  onSkip?: (() => void) | undefined;
  skipLabel?: string;
  /** Only rendered when there is more than one question in flight. */
  pager?: QuestionPager | undefined;
}

/**
 * The agent's question, docked to the top of the composer so the two read as
 * one object: the numbered options are answers 1..n, and whatever the user
 * types is answer n+1.
 *
 * The host is responsible for the other half of that join — pass `joined` to
 * the `Composer` underneath, which squares its top corners and drops its
 * shadow. Two components rather than one because the composer outlives the
 * question and must not be remounted when it closes.
 * @category Chat
 */
export function QuestionCard({
  question,
  options,
  selected = null,
  onPick,
  onSkip,
  skipLabel = 'Skip · decide for me',
  pager,
}: QuestionCardProps) {
  // 1..9 pick an option. Bound on `window` and guarded on the target, so the
  // shortcut works while the composer holds focus but never eats a digit the
  // user is actually typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const index = Number(event.key) - 1;
      const option = Number.isInteger(index) ? options[index] : undefined;
      if (!option) return;
      event.preventDefault();
      onPick(option.label);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, onPick]);

  return (
    <div
      role="group"
      aria-label="The agent needs a decision"
      className="overflow-hidden rounded-t-(--r-lg) border border-b-0 pb-0.5"
      style={{ borderColor: 'var(--line2)', background: 'var(--panel)' }}
    >
      <div
        className="flex items-center gap-3 border-b py-3 pr-2.5 pl-4"
        style={{ borderColor: 'var(--line)' }}
      >
        <MonoLabel>Needs a decision</MonoLabel>
        <div className="flex-1" />
        {onSkip && (
          <Button variant="ghost" size="sm" onClick={onSkip}>
            {skipLabel}
          </Button>
        )}
        {pager && pager.total > 1 && (
          <>
            <span className="font-mono text-[10.5px]" style={{ color: 'var(--fg3)' }}>
              {pager.index + 1} of {pager.total}
            </span>
            <IconButton
              size="sm"
              aria-label="Previous question"
              onClick={pager.onPrev}
              disabled={pager.index === 0}
            >
              <span className="flex -rotate-90">
                <ChevronUpIcon size={16} />
              </span>
            </IconButton>
            <IconButton
              size="sm"
              aria-label="Next question"
              onClick={pager.onNext}
              disabled={pager.index >= pager.total - 1}
            >
              <span className="flex -rotate-90">
                <ChevronDownIcon size={16} />
              </span>
            </IconButton>
          </>
        )}
      </div>

      <p className="mt-0 mb-0 px-4 pt-3.5 pb-1 text-[15px] font-semibold">{question}</p>

      {options.length > 0 && (
        <div className="px-2 pt-2 pb-2.5">
          {options.map((option, index) => (
            <button
              key={option.label}
              type="button"
              onClick={() => onPick(option.label)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-(--r) border-0 p-2.5 text-left hover:bg-(--hover)"
              style={{
                background: selected === option.label ? 'var(--hover)' : 'transparent',
              }}
            >
              <OptionNumber>{String(index + 1)}</OptionNumber>
              <span className="flex-1 text-[14px]">{option.label}</span>
              {option.note && (
                <span className="text-[12.5px]" style={{ color: 'var(--fg3)' }}>
                  {option.note}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The 20px mono chip an option is numbered with. Exported because the
 * composer wears the same chip for the free-text answer — that shared shape
 * is what makes "type your own" read as the next option rather than an escape
 * from the list.
 * @category Chat
 */
export function OptionNumber({ children }: { children: string }) {
  return (
    <span
      className="grid size-5 flex-none place-items-center rounded-(--r-sm) border font-mono text-[11px]"
      style={{ borderColor: 'var(--line2)', color: 'var(--fg3)' }}
    >
      {children}
    </span>
  );
}
