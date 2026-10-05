import { useFloatingTips } from '../ShellMenu.js';

const DRIVEN_TIP = 'An agent is driving this tab';

/** The mark on a tab an agent drives, with its tip. */
export function DrivenDot() {
  const { hover, tip } = useFloatingTips()('driven', DRIVEN_TIP);
  return (
    <span className="hs-tab-dot" aria-label={DRIVEN_TIP} {...hover}>
      {tip}
    </span>
  );
}
