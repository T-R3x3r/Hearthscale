import { useEffect, useState, type ReactNode } from 'react';
import { Button, Mark } from '@hearthscale/ui';
import { api, field } from './api';

/** What the page shows: the link as the api states it, or the approval the
 *  visitor has just given. */
type Shown =
  | { state: 'loading' }
  | { state: 'pending'; name: string; fingerprint: string }
  | { state: 'approved' | 'expired' | 'refused' | 'linked' };

/** The title and the sentence of each state that ends the flow. */
const ENDS: Record<'approved' | 'expired' | 'refused' | 'linked', [string, string]> = {
  expired: [
    'Link expired',
    'This link is no longer valid. Start again from the Hearthscale app on your computer.',
  ],
  approved: ['Already approved', 'Return to the Hearthscale app.'],
  refused: ['Approval refused', 'Open the link from the Hearthscale app to approve it.'],
  linked: ['Computer linked', 'You can close this tab and return to the Hearthscale app.'],
};

/**
 * A device link's approval, at `/link/<id>`, in the sign-in's column: the
 * computer's name and key fingerprint, and the button that adds it to the
 * visitor's account. A visitor with no session, or with no name yet, goes
 * to the sign-in, which returns here through `/api/link/<id>`.
 */
export function DeviceLink({ path }: { path: string }) {
  const id = path.slice('/link/'.length);
  const [shown, setShown] = useState<Shown>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Shows the state an answer of the api names; an answer with no state
   *  the page knows is an error. */
  const show = (data: unknown) => {
    const state = field(data, 'state');
    const name = field(data, 'name');
    const fingerprint = field(data, 'fingerprint');
    if (state === 'signed-out') {
      location.replace(`/account?returnTo=${encodeURIComponent(`/api/link/${id}`)}`);
    } else if (state === 'pending' && name && fingerprint) {
      setShown({ state, name, fingerprint });
    } else if (
      state === 'approved' ||
      state === 'linked' ||
      state === 'expired' ||
      state === 'refused'
    ) {
      setShown({ state });
    } else {
      throw new Error('The api answered no state of the link');
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        show((await api(`/link/${id}/state`)).data);
      } catch {
        setError('The link could not load. Refresh this page to try again.');
      }
    })();
  }, []);

  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await api(`/link/${id}/approve`, {});
      if (ok) setShown({ state: 'linked' });
      else show(data);
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setBusy(false);
    }
  };

  let title = 'Link this computer?';
  let body: ReactNode = null;
  if (shown.state === 'loading') {
    body = !error && (
      <p className="site-tier-note" role="status">
        Loading the link…
      </p>
    );
  } else if (shown.state === 'pending') {
    body = (
      <>
        <p className="site-tier-lead">
          <strong>{shown.name}</strong> asks to join your account’s list of computers. Its key
          fingerprint is <code>{shown.fingerprint}</code>. Linking only makes it visible to your
          other computers — connecting still asks for approval on the computer itself.
        </p>
        <Button variant="primary" size="lg" disabled={busy} onClick={() => void approve()}>
          Link computer
        </Button>
      </>
    );
  } else {
    const [end, words] = ENDS[shown.state];
    title = end;
    body = <p className="site-tier-lead">{words}</p>;
  }
  return (
    <section className="site-wrap site-signin site-reveal">
      <div className="site-reveal-item">
        <Mark width={72} height={56} />
      </div>
      <h1 className="site-tier-title site-reveal-item">{title}</h1>
      <div className="site-signin-body site-reveal-item">
        {body}
        {error && (
          <p className="site-form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
