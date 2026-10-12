import { ConsentBanner } from '@hearthscale/ui';

/**
 * The site's cookie banner. A `transform` on the wrapper makes it the containing block for the
 * banner's `position: fixed`, so it is captured inside the card instead of against the whole
 * viewport; on the site it sits at the foot of the window.
 */
const stage: React.CSSProperties = {
  position: 'relative',
  transform: 'translateZ(0)',
  height: 220,
  width: '100%',
  overflow: 'hidden',
  borderRadius: 12,
  background:
    'radial-gradient(320px 220px at 20% 10%, rgba(94,150,196,.22), transparent 70%), radial-gradient(300px 260px at 85% 90%, rgba(255,157,46,.16), transparent 70%), var(--bg)',
};

/** The question a first visit sees, with its link to the policy. */
export function Cookies() {
  return (
    <div className="hs-shell" style={stage}>
      <ConsentBanner
        label="Cookies"
        allowLabel="Allow analytics"
        declineLabel="No thanks"
        onAllow={() => {}}
        onDecline={() => {}}
      >
        May we use PostHog to record how you use this site: the pages you visit, your clicks and a
        replay of each visit, with everything you type hidden? <a href="#privacy">Privacy policy</a>
      </ConsentBanner>
    </div>
  );
}
