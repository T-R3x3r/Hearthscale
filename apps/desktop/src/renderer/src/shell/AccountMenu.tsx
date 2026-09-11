/**
 * The account menu behind the title bar's profile mark. The account
 * belongs to the platform, so this surface holds no token and no name of
 * its own: it reads `GET /account`, and the computer list only while the
 * menu is open. It links the platform and never the local engine — an
 * engine links from its own dashboard or its own CLI.
 *
 * An unlinked account draws no menu: the press itself starts the link and
 * opens the sign-in page in the browser. The surface draws only for a link
 * in flight, a linked account, or a link that could not start.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AccountDirectory } from '@hearthscale/contract';
import { MDivider, MenuSurface, MItem, MSection, type MenuAnchor } from '@hearthscale/ui';
import {
  cancelAccountLink,
  getAccount,
  getAccountDirectory,
  startAccountLink,
  unlinkAccount,
} from '../api.ts';

const FACT =
  'Linking lists your computers so they can use each other for inference. Everything here works without an account.';

/** What the menu draws. `unreachable` is a linked computer whose account
 *  service did not answer, which is an ordinary state and not an error. */
type View =
  | { kind: 'unlinked' }
  | { kind: 'linking'; url: string }
  | { kind: 'linked'; directory: AccountDirectory }
  | { kind: 'unreachable' };

/** A line of prose in a menu: the fact under a row, or why a press did
 *  not take. */
function Note({ children }: { children: string }) {
  return (
    <div
      style={{
        padding: '3px 10px 5px',
        fontSize: 'var(--fs-mono-xs)',
        lineHeight: 1.45,
        color: 'var(--dim)',
      }}
    >
      {children}
    </div>
  );
}

/** Why a link could not start. 409 says the platform is linked already,
 *  which the redrawn menu says better than a sentence. */
function whyNotStarted(status: number, error: string): string | null {
  if (status === 409) return null;
  if (status === 502) return 'The account service did not answer.';
  if (error === 'secret-store-unavailable')
    return 'This computer has no secret store, so an account cannot be linked here.';
  return 'This computer names no account service.';
}

export function AccountMenu({ anchor, onDismiss }: { anchor: MenuAnchor; onDismiss: () => void }) {
  const [view, setView] = useState<View | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const read = useCallback(async () => {
    const state = await getAccount();
    if (state.linking) {
      setView({ kind: 'linking', url: state.linking });
      return;
    }
    if (!state.linked) {
      setView({ kind: 'unlinked' });
      return;
    }
    const listing = await getAccountDirectory();
    // A 401 says the row was revoked on another computer; the platform has
    // already forgotten the token, so the card is the unlinked one.
    if (listing === 'unlinked') setView({ kind: 'unlinked' });
    else if (listing === 'unavailable') setView({ kind: 'unreachable' });
    else setView({ kind: 'linked', directory: listing });
  }, []);

  useEffect(() => {
    void (async () => {
      const state = await getAccount();
      if (!state.linked && !state.linking) {
        const started = await startAccountLink();
        if ('linking' in started) {
          void window.hearthscale.openExternal(started.linking);
          onDismiss();
          return;
        }
        setNote(whyNotStarted(started.status, started.error));
      }
      await read();
    })();
  }, [read, onDismiss]);

  // The flow raises no platform event and it is bounded to ten minutes, so
  // the poll runs while a link is in flight and at no other time.
  const linking = view?.kind === 'linking';
  useEffect(() => {
    if (!linking) return;
    const timer = setInterval(() => void read(), 2000);
    return () => clearInterval(timer);
  }, [linking, read]);

  const open = (url: string) => void window.hearthscale.openExternal(url);

  const link = async () => {
    // A second press answers the same URL, but a browser opens a second tab
    // for it, so the tab opens only where nothing was in flight.
    if (starting || linking) return;
    setStarting(true);
    const started = await startAccountLink();
    setStarting(false);
    if ('linking' in started) {
      setNote(null);
      open(started.linking);
    } else setNote(whyNotStarted(started.status, started.error));
    await read();
  };

  const unlink = async () => {
    const done = await unlinkAccount();
    // The record is kept when the revoke fails, because only this computer
    // can ever remove its own row.
    setNote(
      'error' in done
        ? 'The account service did not answer, so this computer is still linked.'
        : null,
    );
    await read();
  };

  if (!view) return null;
  return (
    <MenuSurface anchor={anchor} align="right" onDismiss={onDismiss} minWidth={244} maxWidth={302}>
      {view.kind === 'linking' && (
        <>
          <MItem disabled label="Waiting for approval in your browser…" />
          <MItem label="Re-open the approval page" onClick={() => open(view.url)} />
          <MDivider />
          <MItem
            label="Cancel"
            onClick={() => {
              void cancelAccountLink().then(read);
            }}
          />
        </>
      )}
      {view.kind === 'unlinked' && (
        <>
          <MItem label="Sign in and link" onClick={() => void link()} />
          <Note>{note ?? FACT}</Note>
        </>
      )}
      {view.kind === 'unreachable' && (
        <>
          <MItem disabled label="Linked" />
          <Note>Your computer list is not available right now.</Note>
        </>
      )}
      {view.kind === 'linked' && (
        <>
          <MItem disabled label={view.directory.account.name} />
          <MSection>Your computers</MSection>
          {/* The list is read-only: a device is removed only from itself. */}
          {view.directory.devices.map((device) => (
            <MItem
              key={`${device.kind}:${device.endpointId}`}
              disabled
              label={device.name}
              chip={device.kind === 'inference' ? 'engine' : 'platform'}
              {...(device.self ? { sub: 'this computer' } : {})}
            />
          ))}
          <MDivider />
          <MItem label="Unlink" onClick={() => void unlink()} />
          {note && <Note>{note}</Note>}
        </>
      )}
    </MenuSurface>
  );
}
