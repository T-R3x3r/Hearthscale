/**
 * The account in a tab: the account this computer is signed in to and the
 * computers on it, from the platform's link to the account service. The
 * sign-in and the approval of the link happen in the system browser, and
 * so does what only the site offers. While a link waits for its approval,
 * the page reads the state again every two seconds; it reads it again each
 * time its tab comes to the front.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AccountDirectory, AccountState } from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  PersonGlyph,
  SettingsActions,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  SignOutGlyph,
  StatusWord,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { accountWords } from '../words.ts';
import { withDirectory } from './directory.ts';

/** What a computer on the account runs, by the identity it linked. */
const KIND_WORDS: Record<AccountDirectory['devices'][number]['kind'], string> = {
  platform: 'Hearthscale',
  inference: 'Server',
};

export function AccountView({ front }: { front: boolean }) {
  const [state, setState] = useState<AccountState | null>(null);
  const [directory, setDirectory] = useState<AccountDirectory | 'unavailable' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const read = useCallback(() => {
    void client.account
      .state()
      .then(async (next) => {
        setState(next);
        const reading = await withDirectory(next);
        setState(reading.state);
        setDirectory(reading.directory);
      })
      .catch((e: unknown) => setProblem(accountWords(e)));
  }, []);
  useEffect(() => {
    if (front) read();
  }, [front, read]);
  const linking = state?.linking ?? null;
  useEffect(() => {
    if (!linking) return;
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, [linking, read]);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(accountWords(e));
    } finally {
      setBusy(false);
      read();
    }
  };
  const open = (url: string) => void window.hearthscale.openExternal(url);
  const signIn = () =>
    act(async () => {
      window.hearthscale.telemetry.account('account');
      const started = await client.account.link();
      open(started.linking);
    });

  const linked = state?.linked === true;
  return (
    <div className="hs-page-main">
      <div className="hs-scroll hs-settings-scroll">
        <div className="hs-settings-content">
          <SettingsSection first>Account</SettingsSection>
          {state && (
            <SettingsCard>
              {linked ? (
                <>
                  <InfoRow
                    title={
                      typeof directory === 'object' && directory
                        ? directory.account.name
                        : 'Your account'
                    }
                    value={<StatusWord tone="ok">Signed in</StatusWord>}
                  />
                  <SettingsActions>
                    <Button onClick={() => open(`${state.origin}/account`)}>
                      Manage your account
                    </Button>
                    <Button disabled={busy} onClick={() => setLeaving(true)}>
                      Sign out
                    </Button>
                  </SettingsActions>
                </>
              ) : linking ? (
                <>
                  <SettingsNote>Waiting for the approval in your browser…</SettingsNote>
                  <SettingsActions>
                    <Button icon={<PersonGlyph size={13} />} onClick={() => open(linking)}>
                      Open the approval page
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() => void act(() => client.account.cancelLink())}
                    >
                      Cancel
                    </Button>
                  </SettingsActions>
                </>
              ) : (
                <InfoRow
                  title="Sign in or create an account"
                  value={
                    <Button
                      icon={<PersonGlyph size={13} />}
                      disabled={busy}
                      onClick={() => void signIn()}
                    >
                      Sign in
                    </Button>
                  }
                />
              )}
            </SettingsCard>
          )}
          {problem && <SettingsNote tone="bad">{problem}</SettingsNote>}
          {linked && (
            <>
              <SettingsSection>Your computers</SettingsSection>
              <SettingsCard>
                {directory === null ? (
                  <SettingsNote>Reading your computers…</SettingsNote>
                ) : directory === 'unavailable' ? (
                  <SettingsNote>Your computers are not available right now.</SettingsNote>
                ) : (
                  directory.devices.map((device) => (
                    <InfoRow
                      key={`${device.kind}:${device.endpointId}`}
                      title={device.name}
                      value={KIND_WORDS[device.kind]}
                    />
                  ))
                )}
              </SettingsCard>
            </>
          )}
        </div>
      </div>
      {leaving && (
        <ShellConfirm
          title="Sign out of your account?"
          body="This computer leaves your account until you sign in again."
          action="Sign out"
          icon={<SignOutGlyph size={13} />}
          onConfirm={() => {
            setLeaving(false);
            window.hearthscale.telemetry.account('signed_out');
            void act(() => client.account.unlink());
          }}
          onCancel={() => setLeaving(false)}
        />
      )}
    </div>
  );
}
