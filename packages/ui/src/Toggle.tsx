export interface ToggleProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  'aria-label'?: string;
}

/**
 * The switch used by settings rows. It is a squared-off track, not a pill —
 * the product has no circular knobs.
 * @category Forms
 */
export function Toggle({ checked, onChange, disabled = false, ...rest }: ToggleProps) {
  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className="hs-toggle flex h-[23px] w-10 shrink-0 cursor-pointer items-center rounded-md border p-0.5 disabled:cursor-default"
      style={{
        background: checked ? 'var(--grad)' : 'var(--bubble)',
        borderColor: checked ? 'transparent' : 'var(--line2)',
        justifyContent: checked ? 'flex-end' : 'flex-start',
      }}
    >
      <span
        className="size-[19px] rounded"
        style={{ background: checked ? 'var(--goldink)' : 'var(--fg3)' }}
      />
    </button>
  );
}
