import type { InputHTMLAttributes } from 'react';

export interface TextInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'className'
> {
  variant?: 'text' | 'number' | 'password' | 'email' | 'url' | 'date' | 'datetime-local';
}

/**
 * A one-line field with a box: text, a number, a secret drawn as dots, an
 * email address, a web address, a day, or a day and a time.
 * The caret is the focus; the box shows no ring. Its whole look is
 * `.hs-input` in the stylesheet, keyed on `data-variant`.
 * @category Forms
 */
export function TextInput({ variant = 'text', ...rest }: TextInputProps) {
  return <input {...rest} type={variant} className="hs-input" data-variant={variant} />;
}
