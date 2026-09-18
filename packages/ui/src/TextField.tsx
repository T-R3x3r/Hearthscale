import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Always label a field; the product has no placeholder-only inputs. */
  label: ReactNode;
  /** Rendered in muted weight beside the label, e.g. "(optional)". */
  labelNote?: string;
  /** Muted line under the field for format or consequence. */
  hint?: ReactNode;
  /**
   * `code` is the pairing-code treatment: mono, 19px, wide tracking, uppercase.
   * Use it only for short machine-issued strings the user retypes.
   */
  appearance?: 'default' | 'code';
}

/**
 * A labelled text input. It shows nothing on focus: no outline, no border
 * colour, no ring. The caret is the focus. A text control matches
 * `:focus-visible` on a click as well, so any focus treatment would draw on
 * every click, and the product never does that on an input.
 * @category Forms
 */
export function TextField({
  label,
  labelNote,
  hint,
  appearance = 'default',
  id,
  className,
  style,
  ...rest
}: TextFieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <div className="hs-text-field" data-variant={appearance}>
      <label htmlFor={inputId} className="mb-2 block text-[13.5px] font-medium">
        {label} {labelNote && <span className="hs-field-note font-normal">{labelNote}</span>}
      </label>
      <input
        {...rest}
        id={inputId}
        className={[
          'hs-field-input w-full rounded-(--r-row) border outline-none',
          appearance === 'code'
            ? 'px-3.5 py-3 font-mono text-[19px] tracking-[0.2em] uppercase'
            : 'px-3.5 py-[11px] text-sm',
          className ?? '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={style}
      />
      {hint && <p className="hs-field-hint mt-2 mb-0 text-[12.5px]">{hint}</p>}
    </div>
  );
}
