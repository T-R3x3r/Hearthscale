import type { KeyboardEvent } from 'react';

/** The key handler of an element that acts as a button: Enter or Space
 *  presses it, as they press a button element. */
export function pressOnKey(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  e.currentTarget.click();
}
