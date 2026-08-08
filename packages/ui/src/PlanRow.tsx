export type PlanStepState = 'done' | 'recovered' | 'failed' | 'running' | 'skipped' | 'pending';

/** The glyph that replaces the step number once a step has an outcome. */
const GLYPH: Record<PlanStepState, string | null> = {
  done: '✓',
  recovered: '↻',
  failed: '!',
  skipped: '–',
  running: null,
  pending: null,
};

export interface PlanRowProps {
  /** 1-based; shown while the step has no outcome of its own. */
  index: number;
  label: string;
  state: PlanStepState;
  /** The tool the step will use — tinted gold when it changes something. */
  tool?: string | undefined;
  /** The kind of access, e.g. `read`, `write`, `verify`. */
  kind?: string | undefined;
  /** Gold when the tool changes or watches something. */
  loud?: boolean;
}

/**
 * One step of the agent's plan in the task panel: a status marker, the step,
 * and the two micro-tags that say what it will reach for.
 *
 * Done and skipped steps are struck through and dimmed rather than removed —
 * the value of a plan is that it still shows what was decided against.
 * @category Chat
 */
export function PlanRow({ index, label, state, tool, kind, loud = false }: PlanRowProps) {
  const finished = state === 'done' || state === 'recovered';
  const struck = state === 'done' || state === 'skipped';

  return (
    <div
      className="flex items-start gap-2.5 rounded-(--r-sm) px-2 py-[7px]"
      style={{
        background: state === 'running' || state === 'failed' ? 'var(--hover)' : 'transparent',
      }}
    >
      <span
        className="mt-px grid size-[18px] flex-none place-items-center rounded-full border font-mono text-[10px]"
        style={{
          background: finished
            ? 'var(--grad)'
            : state === 'failed'
              ? 'var(--danger)'
              : 'transparent',
          borderColor: finished
            ? 'transparent'
            : state === 'failed'
              ? 'var(--danger)'
              : state === 'running'
                ? 'var(--gold)'
                : 'var(--line2)',
          color: finished
            ? 'var(--goldink)'
            : state === 'failed'
              ? '#fff'
              : state === 'running'
                ? 'var(--gold)'
                : 'var(--fg3)',
        }}
      >
        {GLYPH[state] ?? index}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className="text-[13px]"
          style={{
            color:
              state === 'failed'
                ? 'var(--fg)'
                : finished || state === 'skipped'
                  ? 'var(--fg3)'
                  : state === 'running'
                    ? 'var(--fg)'
                    : 'var(--fg2)',
            textDecoration: struck ? 'line-through' : 'none',
          }}
        >
          {label}
        </div>
        {(tool || kind) && (
          <div className="mt-[3px] flex items-center gap-1.5">
            {tool && (
              <span
                className="rounded-full border px-[5px] py-px font-mono text-[9.5px] tracking-[0.08em] uppercase"
                style={{
                  borderColor: 'var(--line)',
                  background: 'var(--panel2)',
                  color: loud ? 'var(--gold)' : 'var(--fg3)',
                }}
              >
                {tool}
              </span>
            )}
            {kind && (
              <span
                className="font-mono text-[9.5px] tracking-[0.08em] uppercase"
                style={{ color: 'var(--fg3)' }}
              >
                {kind}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
