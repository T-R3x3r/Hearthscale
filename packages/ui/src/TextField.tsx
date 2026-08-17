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
 * A labelled text input. Focus moves the border to gold — the only focus
 * affordance the product uses, so never remove the outline without it.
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
        {label}{' '}
        {labelNote && (
          <span className="font-normal" style={{ color: 'var(--fg3)' }}>
            {labelNote}
          </span>
        )}
      </label>
      <input
        {...rest}
        id={inputId}
        className={[
          'w-full rounded-(--r) border outline-none focus:border-(--gold)',
          appearance === 'code'
            ? 'px-3.5 py-3 font-mono text-[19px] tracking-[0.2em] uppercase'
            : 'px-3.5 py-[11px] text-sm',
          className ?? '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{
          borderColor: 'var(--line2)',
          background: 'var(--panel2)',
          color: 'var(--fg)',
          ...style,
        }}
      />
      {hint && (
        <p className="mt-2 mb-0 text-[12.5px]" style={{ color: 'var(--fg3)' }}>
          {hint}
        </p>
      )}
    </div>
  );
}
