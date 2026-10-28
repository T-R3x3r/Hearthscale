/**
 * The person's accounts, one card each: its name, with its kind and the
 * servers it reaches in a tooltip, a switch per app whose manifest uses
 * its kind, Sign in again for an app whose sign-in ended, and Remove. An
 * app asks for the accounts it uses; the person adds them there.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AccountListing, AppRecord } from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  ToggleRow,
  TrashGlyph,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { usePlatformEvent } from '../../events.ts';
import { problemWords } from '../words.ts';

export function AccountsSection({ apps }: { apps: AppRecord[] }) {
  const [accounts, setAccounts] = useState<AccountListing[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AccountListing | null>(null);

  const load = useCallback(() => {
    void client.accounts
      .list()
      .then(setAccounts)
      .catch((e: unknown) => setNotice(problemWords(e)));
  }, []);
  useEffect(load, [load]);
  usePlatformEvent(['accounts.changed', 'grant.changed', 'app.changed'], load);

  /** Runs one change; words it answers, such as a revocation the service
   *  did not confirm, show as the notice. */
  const act = async (key: string, work: () => Promise<string | null | void>) => {
    setBusy(key);
    setNotice(null);
    try {
      const words = await work();
      if (words) setNotice(words);
    } catch (e) {
      setNotice(problemWords(e));
    } finally {
      setBusy(null);
      load();
    }
  };
  const label = (key: string, words: string) => (busy === key ? `${words}…` : words);

  if (!accounts) return notice ? <SettingsNote tone="bad">{notice}</SettingsNote> : null;
  return (
    <>
      <SettingsSection>Accounts</SettingsSection>
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      {accounts.length === 0 && (
        <SettingsCard>
          <SettingsNote>No accounts yet.</SettingsNote>
        </SettingsCard>
      )}
      {accounts.map((account) => {
        const users = apps.filter(
          (a) =>
            account.apps.includes(a.id) ||
            (a.manifest.accounts ?? []).some((need) => need.provider === account.provider),
        );
        return (
          <SettingsCard key={account.id}>
            <InfoRow
              id={`account-${account.id}`}
              title={account.name}
              help={[account.providerName, ...account.hosts].join(', ')}
              value={
                <Button
                  variant="danger"
                  icon={<TrashGlyph size={13} />}
                  disabled={busy !== null}
                  onClick={() => setRemoving(account)}
                >
                  {label(`remove:${account.id}`, 'Remove')}
                </Button>
              }
            />
            {users.map((a) => {
              const key = `${account.id}:${a.id}`;
              if (account.lapsed.includes(a.id)) {
                return (
                  <InfoRow
                    key={a.id}
                    id={`account-${key}`}
                    title={a.manifest.name}
                    value={
                      <Button
                        variant="primary"
                        disabled={busy !== null}
                        onClick={() =>
                          void act(key, () => client.accounts.attach(account.id, a.id))
                        }
                      >
                        {label(key, 'Sign in again')}
                      </Button>
                    }
                  />
                );
              }
              const attached = account.apps.includes(a.id);
              return (
                <ToggleRow
                  key={a.id}
                  id={`account-${key}`}
                  title={a.manifest.name}
                  on={attached}
                  onFlip={() =>
                    void act(key, () =>
                      attached
                        ? client.accounts.detach(account.id, a.id)
                        : client.accounts.attach(account.id, a.id),
                    )
                  }
                />
              );
            })}
          </SettingsCard>
        );
      })}
      {removing && (
        <ShellConfirm
          title={`Remove ${removing.name}?`}
          body="Every app it is attached to loses it, its sign-ins end, and the passwords it keeps in this computer's keychain are deleted."
          action="Remove"
          onConfirm={() => {
            const account = removing;
            setRemoving(null);
            void act(`remove:${account.id}`, () => client.accounts.remove(account.id));
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}
