/**
 * A state in one or two words at the end of a row: "Failed", "Waiting for
 * you", "Interrupted". The tone colours it; `live` makes it shine while
 * the state lasts. Its whole look is `.hs-status` in the stylesheet.
 * @category Status
 */
import type { ReactNode } from 'react';
import { shineClass, useShine } from './shine.js';

export type StatusTone = 'ok' | 'bad' | 'warn' | 'info' | 'dim';

export interface StatusWordProps {
  tone: StatusTone;
  live?: boolean;
  children: ReactNode;
}

export function StatusWord({ tone, live = false, children }: StatusWordProps) {
  const ref = useShine<HTMLSpanElement>(live);
  return (
    <span ref={ref} className={shineClass('hs-status', live)} data-tone={tone}>
      {children}
    </span>
  );
}
