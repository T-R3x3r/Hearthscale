import type { InputHTMLAttributes } from 'react';

export interface TextInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'className'
> {
  variant?: 'text' | 'number' | 'password';
}

/**
 * A one-line field with a box: text, a number, or a secret drawn as dots.
 * The caret is the focus; the box shows no ring. Its whole look is
 * `.hs-input` in the stylesheet, keyed on `data-variant`.
 * @category Forms
 */
export function TextInput({ variant = 'text', ...rest }: TextInputProps) {
  return <input {...rest} type={variant} className="hs-input" data-variant={variant} />;
}
