export interface ToggleProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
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
      onClick={() => onChange?.(!checked)}
      className="hs-toggle"
    >
      <span className="hs-toggle-thumb" />
    </button>
  );
}
