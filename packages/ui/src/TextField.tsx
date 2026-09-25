import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Always label a field; the product has no placeholder-only inputs. */
  label: ReactNode;
  /** Rendered in muted weight beside the label, e.g. "(optional)". */
  labelNote?: string;
  /** Muted line under the field for format or consequence. */
  hint?: ReactNode;
}

/**
 * A labelled text input. It shows nothing on focus: no outline, no border
 * colour, no ring. The caret is the focus. A text control matches
 * `:focus-visible` on a click as well, so any focus treatment would draw on
 * every click, and the product never does that on an input.
 * @category Forms
 */
export function TextField({ label, labelNote, hint, id, className, ...rest }: TextFieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <div className="hs-text-field">
      <label htmlFor={inputId} className="hs-field-label">
        {label} {labelNote && <span className="hs-field-note">{labelNote}</span>}
      </label>
      <input
        {...rest}
        id={inputId}
        className={className ? `hs-field-input ${className}` : 'hs-field-input'}
      />
      {hint && <p className="hs-field-hint">{hint}</p>}
    </div>
  );
}
