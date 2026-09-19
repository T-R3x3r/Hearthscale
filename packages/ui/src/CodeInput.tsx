import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';

export interface CodeInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function CodeInput({ label, value, onChange, disabled, autoFocus }: CodeInputProps) {
  return (
    <div className="hs-code-field" data-disabled={disabled || undefined}>
      <OTPInput
        aria-label={label}
        name="code"
        value={value}
        onChange={onChange}
        maxLength={6}
        minLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        autoFocus={autoFocus}
        disabled={disabled}
        pasteTransformer={(text) => text.replace(/\D/g, '')}
        containerClassName="hs-code-input"
        noScriptCSSFallback={null}
        render={({ slots }) => (
          <div className="hs-code-slots" aria-hidden="true">
            {slots.map(({ char, isActive, hasFakeCaret }, index) => (
              <span key={index} className="hs-code-slot" data-active={isActive || undefined}>
                {char}
                {hasFakeCaret && <span className="hs-code-caret" />}
              </span>
            ))}
          </div>
        )}
      />
    </div>
  );
}
