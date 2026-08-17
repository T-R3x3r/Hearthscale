/**
 * The three states a plan step can actually be in. The `todo` tool rewrites a
 * markdown checklist, so done and pending are all a model can write; running
 * is the step being worked on now. There is deliberately no `failed` or
 * `skipped` — a step's failure is a timeline entry, and the model's next
 * rewrite of the list is what says whether it moved on.
 */
export type PlanStepState = 'done' | 'running' | 'pending';

export interface PlanRowProps {
  /** 1-based; shown until the step is done, when a check replaces it. */
  index: number;
  label: string;
  state: PlanStepState;
}

/**
 * One step of the agent's plan in the task panel: a status marker and the step.
 *
 * Done steps are struck through and dimmed rather than removed — the value of
 * a plan is that it still shows the ground already covered.
 * @category Chat
 */
export function PlanRow({ index, label, state }: PlanRowProps) {
  const done = state === 'done';

  return (
    <div
      data-state={state}
      className="hs-plan-row flex items-start gap-2.5 rounded-(--r-sm) px-2 py-[7px]"
      style={{ background: state === 'running' ? 'var(--hover)' : 'transparent' }}
    >
      <span
        className="mt-px grid size-[18px] flex-none place-items-center rounded-full border font-mono text-[10px]"
        style={{
          background: done ? 'var(--grad)' : 'transparent',
          borderColor: done ? 'transparent' : state === 'running' ? 'var(--gold)' : 'var(--line2)',
          color: done ? 'var(--goldink)' : state === 'running' ? 'var(--gold)' : 'var(--fg3)',
        }}
      >
        {done ? '✓' : index}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className="text-[13px]"
          style={{
            color: done ? 'var(--fg3)' : state === 'running' ? 'var(--fg)' : 'var(--fg2)',
            textDecoration: done ? 'line-through' : 'none',
          }}
        >
          {label}
        </div>
      </div>
    </div>
  );
}
