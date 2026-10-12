import type { ReactNode } from 'react';
import { Button } from './Button.js';

export interface ConsentBannerProps {
  /** The one plain sentence that asks, with its link to the policy. */
  children: ReactNode;
  /** The name a screen reader gives the banner. */
  label: string;
  allowLabel: string;
  declineLabel: string;
  onAllow: () => void;
  onDecline: () => void;
}

/**
 * The small card at the foot of a page that asks a visitor's consent: one
 * sentence and its two answers, drawn the same so neither is pushed. Its
 * look is `.hs-consent` in the stylesheet.
 * @category Surfaces
 */
export function ConsentBanner({
  children,
  label,
  allowLabel,
  declineLabel,
  onAllow,
  onDecline,
}: ConsentBannerProps) {
  return (
    <section className="hs-consent" aria-label={label}>
      <p className="hs-consent-text">{children}</p>
      <div className="hs-consent-actions">
        <Button onClick={onDecline}>{declineLabel}</Button>
        <Button onClick={onAllow}>{allowLabel}</Button>
      </div>
    </section>
  );
}
