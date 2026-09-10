export interface ToggleProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /** Inert: the switch states a fact and takes no press. The row around
   *  it dims where the setting is unavailable; the switch stays plain. */
  disabled?: boolean;
  'aria-label'?: string;
}

/** A controlled settings switch. @category Forms */
export function Toggle({ checked, onChange, disabled = false, ...rest }: ToggleProps) {
  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="hs-tog"
      data-on={checked ? 'true' : 'false'}
      onClick={() => onChange?.(!checked)}
    >
      <span className="hs-toggle-thumb" />
    </button>
  );
}
