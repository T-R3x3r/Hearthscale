import { useState } from 'react';
import { authClient } from './auth-client.ts';
import { Mark } from '@hearthscale/ui';

/**
 * The sign-in screen. Every "log in" affordance in the product lands here
 * first; the Google redirect only starts once the user clicks through.
 */
export function LoginPage({
  sessionError,
  callbackPath,
  errorPath,
}: {
  sessionError: string | undefined;
  callbackPath: string;
  errorPath: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  const signIn = async () => {
    setSubmitting(true);
    setSignInError(null);
    const origin = window.location.origin;
    const result = await authClient.signIn.social({
      provider: 'google',
      callbackURL: `${origin}${callbackPath}`,
      errorCallbackURL: `${origin}${errorPath}`,
    });

    // A successful request redirects to Google, so this branch normally only
    // renders when Better Auth rejected the request before navigation.
    if (result.error) {
      setSubmitting(false);
      setSignInError(result.error.message ?? 'Could not start Google sign-in');
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center p-10">
      <div className="w-full max-w-[400px] text-center">
        <span className="inline-block">
          <Mark width={52} height={41} />
        </span>
        <h1 className="mt-[22px] mb-2 text-[27px] font-semibold tracking-[-0.02em]">
          Sign in to your local AI
        </h1>
        <p className="m-0 mb-7 text-[14.5px] leading-[1.6]" style={{ color: 'var(--fg2)' }}>
          Use Google to manage devices and pair the machine running Hearthscale.
        </p>

        {(signInError || sessionError) && (
          <p
            className="mx-auto mb-5 max-w-[360px] rounded-(--r) border px-3 py-2 text-[13px]"
            style={{ borderColor: 'var(--line2)', background: 'var(--panel)', color: 'var(--fg2)' }}
          >
            {signInError ?? 'Sign-in is temporarily unavailable'}
          </p>
        )}

        <button
          type="button"
          onClick={() => void signIn()}
          disabled={submitting}
          className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-(--r-sm) border p-[13px] text-[14.5px] font-medium hover:border-(--fg2) disabled:cursor-default disabled:opacity-50"
          style={{ borderColor: 'var(--line2)', background: 'var(--panel)' }}
        >
          <span
            className="grid size-[18px] place-items-center rounded text-[11px] font-bold"
            style={{ background: 'var(--bubble)', color: 'var(--fg2)' }}
          >
            G
          </span>
          {submitting ? 'Opening Google…' : 'Continue with Google'}
        </button>
        <p
          className="mt-[22px] mb-0 font-mono text-[10.5px] tracking-[0.12em] uppercase"
          style={{ color: 'var(--fg3)' }}
        >
          Personal use is free
        </p>
      </div>
    </div>
  );
}
