export interface ToggleProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /** Inert: the switch states a fact and takes no press. The row around
   *  it dims where the setting is unavailable; the switch stays plain. */
  disabled?: boolean;
  'aria-label'?: string;
}

/**
 * The switch: the one `.hs-tog` every surface draws, a squared-off track
 * with a knob that moves along it — the product has no circular knobs.
 * Its shape is pinned by the theme guard, so a theme never restyles it.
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
      className="hs-tog"
      data-on={checked ? 'true' : 'false'}
      onClick={() => onChange?.(!checked)}
    >
      <i />
    </button>
  );
}
