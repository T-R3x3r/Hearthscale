import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
  WebAuthnError,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import {
  BrandMark,
  Button,
  CodeInput,
  KeyGlyph,
  LaptopGlyph,
  ListRow,
  Mark,
  TextField,
  MailGlyph,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  SignInMethod,
  TrashGlyph,
  entryAt,
  useFloatingTips,
} from '@hearthscale/ui';
import { api, field } from './api';
import { when } from './Publishing';

const SOCIAL = [
  { id: 'google', name: 'Google', brand: 'google' },
  { id: 'huggingface', name: 'Hugging Face', brand: 'huggingface' },
  { id: 'github', name: 'GitHub', brand: 'github' },
] as const;
type SocialId = (typeof SOCIAL)[number]['id'];
interface Session {
  user: { email: string; name: string };
  session: { createdAt: string };
}
interface Passkey {
  id: string;
  name: string | null;
  createdAt: string;
}
/** One computer of the account: its one or two linked programs. */
interface Computer {
  devices: { endpointId: string; kind: 'platform' | 'inference'; name: string }[];
}

/** The name a computer shows under: its Hearthscale's, else its Server's. */
const computerName = (computer: Computer) =>
  (computer.devices.find((d) => d.kind === 'platform') ?? computer.devices[0])?.name ?? '';

/** What a computer runs, in words. */
const computerPrograms = (computer: Computer) => {
  const kinds = new Set(computer.devices.map((d) => d.kind));
  return kinds.size === 2
    ? 'Runs Hearthscale and the Server'
    : kinds.has('platform')
      ? 'Runs Hearthscale'
      : 'Runs the Server';
};

/** What a fresh sign-in is asked for, and what the page says around it. */
const REAUTH = {
  delete: {
    note: 'Confirm your email before deleting your account.',
    done: 'Email confirmed. You can now delete your account.',
  },
  passkey: {
    note: 'Confirm your email before adding a passkey.',
    done: 'Email confirmed. You can now add a passkey.',
  },
} as const;

/** Whether a passkey prompt ended without an answer: the person closed it,
 *  it timed out, or another prompt took its place. */
const dismissed = (err: unknown) =>
  err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'AbortError');

/** The options of a passkey sign-in. The api refuses a passkey whose device
 *  did not verify the person, so the request asks the device for that check. */
const passkeyRequest = (data: unknown): PublicKeyCredentialRequestOptionsJSON => ({
  ...(data as PublicKeyCredentialRequestOptionsJSON),
  userVerification: 'required',
});

/** The api's `freshAge`: how long after a sign-in its session may add a
 *  passkey without a new email code. */
const FRESH_MS = 10 * 60_000;

/** This browser's record that its person answered "Not now" to the offer of
 *  a passkey after a sign-in. */
const OFFER_DECLINED = 'hearthscale.passkey-offer-declined';

function offerDeclined(): boolean {
  try {
    return localStorage.getItem(OFFER_DECLINED) !== null;
  } catch {
    return false;
  }
}

/** Where a sign-in may return to: a device link's approval page, a
 *  Marketplace entry's page, or a page of the usage dashboard, which this
 *  site's `admin.` host serves. */
function returnTarget(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (/^\/api\/link\/[A-Za-z0-9_-]{22}$/.test(value)) return value;
  if (entryAt(value)) return value;
  const dashboard = `${location.protocol}//admin.${location.host}`;
  return URL.canParse(value) && new URL(value).origin === dashboard ? value : null;
}

export function Account() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [social, setSocial] = useState<SocialId[]>([]);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [passkeyEnabled, setPasskeyEnabled] = useState(false);
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [computers, setComputers] = useState<Computer[] | 'unavailable' | null>(null);
  const [removing, setRemoving] = useState<Computer | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [view, setView] = useState<'email' | 'code' | 'link'>('email');
  const [link, setLink] = useState('');
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [lastUsed, setLastUsed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [reauth, setReauth] = useState<keyof typeof REAUTH | null>(null);
  const [offering, setOffering] = useState(false);
  const [autofillRound, setAutofillRound] = useState(0);
  const [emailFocused, setEmailFocused] = useState(false);
  const tips = useFloatingTips();

  const refresh = async () => {
    const current = await api('/auth/get-session');
    const value = current.ok && current.data ? (current.data as Session) : null;
    setSession(value);
    return value;
  };

  useEffect(() => {
    const target = returnTarget(new URLSearchParams(location.search).get('returnTo'));
    setReturnTo(target);
    const token = new URLSearchParams(location.hash.slice(1)).get('login');
    if (token) {
      history.replaceState(null, '', location.pathname + location.search);
      setLink(token);
      setView('link');
    }
    const entry = document.cookie
      .split('; ')
      .find((cookie) => cookie.startsWith('better-auth.last_used_login_method='));
    setLastUsed(entry ? entry.slice(entry.indexOf('=') + 1) : null);
    void (async () => {
      try {
        const [current, methods] = await Promise.all([refresh(), api('/sign-in/methods')]);
        if (!methods.ok) throw new Error('Sign-in is unavailable. Try again later.');
        const options = methods.data as {
          social: SocialId[];
          emailOtp: boolean;
          passkey: boolean;
        };
        const passkey = options.passkey && browserSupportsWebAuthn();
        setSocial(options.social);
        setEmailEnabled(options.emailOtp);
        setPasskeyEnabled(passkey);
        if (token) {
          const result = await api('/sign-in/link', { link: token });
          if (!result.ok) {
            setView('email');
            setLink('');
            setError(field(result.data, 'message') ?? 'This link has expired. Request a new code.');
          } else setEmail(field(result.data, 'email') ?? '');
        } else if (current) await proceed(current, target, passkey);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign-in could not load.');
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const loadComputers = async () => {
    const result = await api('/account/devices').catch(() => null);
    setComputers(result?.ok ? (result.data as { computers: Computer[] }).computers : 'unavailable');
  };

  const named = session !== null && session.user.name.trim() !== '';
  useEffect(() => {
    if (named) void loadComputers();
    else setComputers(null);
  }, [named]);

  const loadPasskeys = async () => {
    const result = await api('/auth/passkey/list-user-passkeys');
    if (!result.ok)
      throw new Error('Could not load your passkeys. Refresh this page to try again.');
    const list = result.data as Passkey[];
    setPasskeys(list);
    return list;
  };

  /** After a sign-in: the account's passkeys, then the offer of a passkey
   *  when it has none and its session can still add one, otherwise the
   *  page the sign-in returns to. */
  const proceed = async (current: Session, target: string | null, passkey: boolean) => {
    if (!current.user.name.trim()) return;
    if (
      passkey &&
      (await loadPasskeys()).length === 0 &&
      !offerDeclined() &&
      Date.now() - Date.parse(current.session.createdAt) < FRESH_MS
    ) {
      setOffering(true);
      return;
    }
    if (target) location.replace(target);
  };

  // A passkey offered in the email field's autofill. The request starts when
  // the field first gets the focus, so opening the page makes no challenge
  // and sets no cookie; it waits until the person picks a passkey there, and
  // another prompt, or leaving the email view, ends it.
  useEffect(() => {
    if (!ready || session || view !== 'email' || !passkeyEnabled || !emailEnabled || !emailFocused)
      return;
    let live = true;
    const arm = async () => {
      if (!(await browserSupportsWebAuthnAutofill())) return;
      const options = await api('/auth/passkey/generate-authenticate-options');
      if (!live || !options.ok) return;
      const response = await startAuthentication({
        optionsJSON: passkeyRequest(options.data),
        useBrowserAutofill: true,
      }).catch(() => null);
      if (!response) return;
      await run(() => finishPasskeySignIn(response));
      setAutofillRound((round) => round + 1);
    };
    arm().catch(() => undefined);
    return () => {
      live = false;
      WebAuthnAbortService.cancelCeremony();
    };
  }, [ready, session, view, passkeyEnabled, emailEnabled, emailFocused, autofillRound]);

  useEffect(() => {
    if (!resendAt || view !== 'code') return;
    const update = () => {
      const time = Date.now();
      setNow(time);
      if (time >= resendAt) clearInterval(timer);
    };
    const timer = setInterval(update, 1000);
    update();
    return () => clearInterval(timer);
  }, [resendAt, view]);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const submit = (action: () => Promise<void>) => (event: FormEvent) => {
    event.preventDefault();
    void run(action);
  };
  const requireOk = (result: Awaited<ReturnType<typeof api>>, message: string) => {
    if (!result.ok) throw new Error(field(result.data, 'message') ?? message);
  };
  const send = async (address = email) => {
    const normalized = address.trim().toLowerCase();
    const result = await api('/sign-in/code', { email: normalized, returnTo });
    requireOk(result, 'Could not request a code. Try again.');
    setEmail(normalized);
    setCode('');
    setView('code');
    setLink('');
    const requestedAt = Date.now();
    setNow(requestedAt);
    setResendAt(requestedAt + 60_000);
    setNotice(null);
  };
  const verify = async () => {
    const result = await api(
      '/sign-in/verify',
      view === 'link' ? { link } : { email, code, returnTo },
    );
    requireOk(result, 'This code is invalid or expired. Request a new code.');
    setLastUsed('email');
    setCode('');
    setLink('');
    setView('email');
    const target = returnTarget(field(result.data, 'returnTo'));
    setReturnTo(target);
    history.replaceState(
      null,
      '',
      target ? `/account?returnTo=${encodeURIComponent(target)}` : '/account',
    );
    const current = await refresh();
    if (!current) throw new Error('Could not load your account. Refresh this page to continue.');
    if (reauth) {
      setReauth(null);
      setNotice(REAUTH[reauth].done);
    } else {
      setNotice(null);
      await proceed(current, target, passkeyEnabled);
    }
  };
  const saveName = async () => {
    const result = await api('/sign-in/name', { name: name.trim() });
    requireOk(result, 'Could not save your name. Try again.');
    const current = await refresh();
    if (!current?.user.name.trim())
      throw new Error('Could not load your account. Refresh this page to continue.');
    setName('');
    await proceed(current, returnTo, passkeyEnabled);
  };
  const socialSignIn = async (provider: SocialId) => {
    const callbackURL = returnTo ? `/account?returnTo=${encodeURIComponent(returnTo)}` : '/account';
    const result = await api('/auth/sign-in/social', { provider, callbackURL });
    requireOk(result, 'Sign-in with this provider did not start.');
    const url = field(result.data, 'url');
    if (!url) throw new Error('Sign-in with this provider did not start.');
    location.assign(url);
  };
  const passkeySignIn = async () => {
    const options = await api('/auth/passkey/generate-authenticate-options');
    if (!options.ok) throw new Error('Sign-in with a passkey did not start. Try again.');
    let response;
    try {
      response = await startAuthentication({ optionsJSON: passkeyRequest(options.data) });
    } catch (err) {
      if (dismissed(err)) return;
      throw new Error('Sign-in with a passkey did not finish. Try again.');
    }
    await finishPasskeySignIn(response);
  };
  const finishPasskeySignIn = async (response: AuthenticationResponseJSON) => {
    const result = await api('/auth/passkey/verify-authentication', { response });
    if (!result.ok)
      throw new Error(
        field(result.data, 'code') === 'PASSKEY_NOT_FOUND'
          ? 'This passkey is not on a Hearthscale account. Sign in another way.'
          : 'Sign-in with a passkey did not finish. Try again.',
      );
    setLastUsed('passkey');
    const current = await refresh();
    if (!current) throw new Error('Could not load your account. Refresh this page to continue.');
    await proceed(current, returnTo, passkeyEnabled);
  };
  /** Adds a passkey; false when none was added and no error says why. */
  const addPasskey = async () => {
    setNotice(null);
    const options = await api('/auth/passkey/generate-register-options');
    if (!options.ok && field(options.data, 'code') === 'SESSION_NOT_FRESH') {
      if (!emailEnabled) throw new Error('Sign out and sign in again before adding a passkey.');
      await send(session!.user.email);
      setReauth('passkey');
      return false;
    }
    if (!options.ok) throw new Error('Could not add a passkey. Try again.');
    let response;
    try {
      response = await startRegistration({
        optionsJSON: options.data as PublicKeyCredentialCreationOptionsJSON,
      });
    } catch (err) {
      if (dismissed(err)) return false;
      throw new Error(
        err instanceof WebAuthnError && err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
          ? 'This passkey is already on your account.'
          : 'Could not add a passkey. Try again.',
      );
    }
    const result = await api('/auth/passkey/verify-registration', { response });
    if (!result.ok) throw new Error('Could not add a passkey. Try again.');
    await loadPasskeys();
    setNotice('Passkey added.');
    return true;
  };
  const leaveOffer = () => {
    setOffering(false);
    if (returnTo) location.replace(returnTo);
  };
  const acceptOffer = async () => {
    if (await addPasskey()) leaveOffer();
  };
  const declineOffer = () => {
    try {
      localStorage.setItem(OFFER_DECLINED, '1');
    } catch {
      // A browser that keeps nothing offers the passkey again.
    }
    leaveOffer();
  };
  const removePasskey = async (id: string) => {
    setNotice(null);
    const result = await api('/auth/passkey/delete-passkey', { id });
    if (!result.ok) throw new Error('Could not remove the passkey. Try again.');
    await loadPasskeys();
  };
  const removeComputer = async (computer: Computer) => {
    setNotice(null);
    const result = await api(
      `/account/devices/${encodeURIComponent(computer.devices[0]!.endpointId)}`,
      undefined,
      'DELETE',
    );
    await loadComputers();
    if (!result.ok) throw new Error('Could not remove the computer. Try again.');
  };
  const signOut = async () => {
    const result = await api('/auth/sign-out', {});
    requireOk(result, 'Could not sign out. Try again.');
    setSession(null);
    setPasskeys([]);
    setDeleting(false);
    setNotice(null);
    setReauth(null);
    setEmail('');
    setName('');
    setCode('');
    setView('email');
  };
  const deleteAccount = async () => {
    const result = await api('/auth/delete-user', {});
    if (!result.ok && field(result.data, 'code') === 'SESSION_EXPIRED') {
      if (!emailEnabled)
        throw new Error('Sign out and sign in again before deleting your account.');
      await send(session!.user.email);
      setReauth('delete');
      return;
    }
    requireOk(result, 'Could not delete your account. Try again.');
    setSession(null);
    setPasskeys([]);
    setDeleting(false);
    setEmail('');
    setNotice('Your account is deleted.');
  };
  const cancelCode = () => {
    setView('email');
    setCode('');
    setLink('');
    setError(null);
    setNotice(null);
    setReauth(null);
  };

  let title = 'Sign in or create an account';
  let body: ReactNode;
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  if (!ready) {
    body = (
      <p className="site-tier-note" role="status">
        Loading sign-in…
      </p>
    );
  } else if (view === 'link') {
    title = 'Confirm your sign-in';
    body = (
      <form className="site-signin-form" onSubmit={submit(verify)}>
        <p className="site-tier-lead">Continue as {email} in this browser.</p>
        <SignInMethod type="submit" disabled={busy}>
          Continue to Hearthscale
        </SignInMethod>
        <p className="site-tier-note">
          To sign in on another device, enter the code from your email there instead.
        </p>
        <button type="button" className="site-more" disabled={busy} onClick={cancelCode}>
          Use a different email
        </button>
      </form>
    );
  } else if (view === 'code') {
    title = reauth ? 'Confirm it’s you' : 'Check your email';
    body = (
      <form className="site-signin-form" onSubmit={submit(verify)}>
        <p className="site-tier-lead">Enter the six-digit code sent to {email}.</p>
        {reauth && <p className="site-tier-note">{REAUTH[reauth].note}</p>}
        <CodeInput label="Sign-in code" autoFocus value={code} disabled={busy} onChange={setCode} />
        <SignInMethod type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Please wait…' : 'Continue'}
        </SignInMethod>
        <p className="site-tier-note">Code expires in 10 minutes.</p>
        <div className="site-signin-links">
          <button
            type="button"
            className="site-more"
            disabled={busy || remaining > 0}
            onClick={() => void run(() => send())}
          >
            {remaining > 0 ? `Resend in ${remaining}s` : 'Send another code'}
          </button>
          <button type="button" className="site-more" disabled={busy} onClick={cancelCode}>
            {reauth ? 'Cancel' : 'Use a different email'}
          </button>
        </div>
      </form>
    );
  } else if (session && !session.user.name.trim()) {
    title = 'What should we call you?';
    body = (
      <form className="site-signin-form" onSubmit={submit(saveName)}>
        <TextField
          label="Name"
          placeholder="Name"
          autoComplete="name"
          maxLength={80}
          required
          autoFocus
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
        <SignInMethod type="submit" disabled={busy || !name.trim()}>
          Continue
        </SignInMethod>
        <button
          type="button"
          className="site-more"
          disabled={busy}
          onClick={() => void run(signOut)}
        >
          Use a different email
        </button>
      </form>
    );
  } else if (session && offering) {
    title = 'Sign in faster next time';
    const { hover, tip } = tips(
      'offer',
      'Next time, your fingerprint, face or screen lock signs you in.',
    );
    body = (
      <>
        <SignInMethod
          type="button"
          disabled={busy}
          onClick={() => void run(acceptOffer)}
          {...hover}
        >
          <KeyGlyph size={16} />
          Add a passkey
        </SignInMethod>
        {tip}
        <button type="button" className="site-more" disabled={busy} onClick={declineOffer}>
          Not now
        </button>
      </>
    );
  } else if (session) {
    title = 'Your account';
    body = (
      <>
        <p className="site-tier-lead">Signed in as {session.user.email}.</p>
        <div className="site-stack">
          <a href="/account/publishing" className="site-glass-link">
            Publishing
          </a>
        </div>
        <div className="site-account-part">
          <SettingsSection first>Your computers</SettingsSection>
          <SettingsCard>
            {computers === null ? (
              <SettingsNote>Reading your computers…</SettingsNote>
            ) : computers === 'unavailable' ? (
              <SettingsNote>Your computers are not available right now.</SettingsNote>
            ) : computers.length === 0 ? (
              <SettingsNote>No computer is linked to your account.</SettingsNote>
            ) : (
              computers.map((computer) => {
                const key = computer.devices[0]!.endpointId;
                const name = computerName(computer);
                const { hover, tip } = tips(`computer-${key}`, computerPrograms(computer));
                return (
                  <ListRow
                    key={key}
                    mark={<LaptopGlyph size={16} />}
                    title={
                      <span {...hover}>
                        {name}
                        {tip}
                      </span>
                    }
                    actions={
                      <Button
                        variant="danger"
                        icon={<TrashGlyph size={13} />}
                        disabled={busy}
                        aria-label={`Remove ${name}`}
                        onClick={() => setRemoving(computer)}
                      >
                        Remove
                      </Button>
                    }
                  />
                );
              })
            )}
          </SettingsCard>
        </div>
        {removing && (
          <ShellConfirm
            title={`Remove ${computerName(removing)}?`}
            body="This computer leaves your account until it signs in again. It no longer uses the Servers on your account, and within five minutes they no longer let it in."
            action="Remove"
            onConfirm={() => {
              setRemoving(null);
              void run(() => removeComputer(removing));
            }}
            onCancel={() => setRemoving(null)}
          />
        )}
        {passkeyEnabled && (
          <div className="site-account-part">
            <SettingsSection first>Passkeys</SettingsSection>
            {passkeys.length > 0 && (
              <SettingsCard>
                {passkeys.map((key) => (
                  <ListRow
                    key={key.id}
                    mark={<KeyGlyph size={16} />}
                    title={key.name ?? 'Passkey'}
                    actions={
                      <>
                        <span className="hs-setting-value">{when(key.createdAt)}</span>
                        <Button
                          variant="danger"
                          icon={<TrashGlyph size={13} />}
                          disabled={busy}
                          aria-label={`Remove ${key.name ?? 'passkey'} added on ${when(key.createdAt)}`}
                          onClick={() => void run(() => removePasskey(key.id))}
                        >
                          Remove
                        </Button>
                      </>
                    }
                  />
                ))}
              </SettingsCard>
            )}
            <SignInMethod type="button" disabled={busy} onClick={() => void run(addPasskey)}>
              <KeyGlyph size={16} />
              Add a passkey
            </SignInMethod>
          </div>
        )}
        <div className="site-stack">
          <SignInMethod type="button" disabled={busy} onClick={() => void run(signOut)}>
            Sign out
          </SignInMethod>
          {!deleting && (
            <SignInMethod
              type="button"
              disabled={busy}
              onClick={() => {
                setDeleting(true);
                setNotice(null);
              }}
            >
              Delete your account
            </SignInMethod>
          )}
        </div>
        {deleting && (
          <form className="site-signin-form" onSubmit={submit(deleteAccount)}>
            <p className="site-tier-note">
              This deletes your account and its list of computers. It cannot be undone.
            </p>
            <SignInMethod type="submit" disabled={busy}>
              Delete my account
            </SignInMethod>
            <button
              type="button"
              className="site-more"
              disabled={busy}
              onClick={() => {
                setDeleting(false);
                setNotice(null);
              }}
            >
              Keep my account
            </button>
          </form>
        )}
      </>
    );
  } else {
    body = (
      <>
        {(social.length > 0 || passkeyEnabled) && (
          <div className="site-stack">
            {SOCIAL.filter(({ id }) => social.includes(id)).map(({ id, name, brand }) => (
              <SignInMethod
                key={id}
                type="button"
                disabled={busy}
                last={lastUsed === id}
                onClick={() => void run(() => socialSignIn(id))}
              >
                <BrandMark brand={brand} size={18} />
                Continue with {name}
              </SignInMethod>
            ))}
            {passkeyEnabled && (
              <SignInMethod
                type="button"
                disabled={busy}
                last={lastUsed === 'passkey'}
                onClick={() =>
                  void run(passkeySignIn).then(() => setAutofillRound((round) => round + 1))
                }
              >
                <KeyGlyph size={16} />
                Continue with a passkey
              </SignInMethod>
            )}
          </div>
        )}
        {(social.length > 0 || passkeyEnabled) && emailEnabled && (
          <div className="site-or">
            <span>or</span>
          </div>
        )}
        {emailEnabled ? (
          <form className="site-signin-form" onSubmit={submit(() => send())}>
            <TextField
              label="Email"
              placeholder="Email"
              type="email"
              autoComplete="email webauthn"
              onFocus={() => setEmailFocused(true)}
              maxLength={254}
              required
              value={email}
              disabled={busy}
              onChange={(event) => setEmail(event.target.value)}
            />
            <SignInMethod type="submit" disabled={busy} last={lastUsed === 'email'}>
              <MailGlyph size={16} />
              {busy ? 'Please wait…' : 'Continue with email'}
            </SignInMethod>
            <p className="site-tier-note">Verifying your email creates your account.</p>
          </form>
        ) : (
          <p className="site-tier-note">Email sign-in is currently unavailable.</p>
        )}
        <p className="site-tier-note">
          By creating an account, you agree to the <a href="/legal/terms">Terms of Service</a> and{' '}
          <a href="/legal/privacy">Privacy Policy</a>.
        </p>
      </>
    );
  }
  return (
    <section className="site-wrap site-signin">
      <div>
        <Mark width={72} height={56} />
      </div>
      <h1 className="site-tier-title">{title}</h1>
      <div className="site-signin-body">
        {body}
        {error && (
          <p className="site-form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="site-tier-note" role="status">
            {notice}
          </p>
        )}
      </div>
    </section>
  );
}
