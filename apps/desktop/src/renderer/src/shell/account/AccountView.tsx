import { useCallback, useEffect, useState } from 'react';
import type {
  AccountDevice,
  AccountDirectory,
  AccountState,
  ModelsAnswer,
  ProviderSummary,
} from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  LaptopGlyph,
  ListRow,
  PersonGlyph,
  SettingControls,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  SignOutGlyph,
  StatusWord,
  useFloatingTips,
} from '@hearthscale/ui';
import { usePlatformEvent } from '../../events.ts';
import { client } from '../../platform.ts';
import { accountWords, plural } from '../words.ts';
import { withDirectory } from './directory.ts';

/** What a computer on the account runs, by the identity it linked. */
const KIND_WORDS: Record<AccountDevice['kind'], string> = {
  platform: 'Hearthscale',
  inference: 'Server',
};

interface Computer {
  key: string;
  devices: AccountDevice[];
  here: boolean;
}

function computersOf(directory: AccountDirectory): Computer[] {
  const groups = new Map<string, AccountDevice[]>();
  for (const device of directory.devices) {
    const key = [device.endpointId, ...(device.partner ? [device.partner] : [])]
      .map((id) => id.toLowerCase())
      .sort()
      .join(':');
    groups.set(key, [...(groups.get(key) ?? []), device]);
  }
  return [...groups.entries()]
    .map(([key, devices]) => ({
      key,
      devices,
      here: devices.some((d) => d.self),
    }))
    .sort((a, b) => Number(b.here) - Number(a.here));
}

function serverHere(computer: Computer, models: ModelsAnswer | null): ProviderSummary | null {
  const servers = computer.devices
    .filter((d) => d.kind === 'inference')
    .map((d) => d.endpointId.toLowerCase());
  if (!models || servers.length === 0) return null;
  return (
    models.providers.find(
      (p) =>
        p.kind === 'hearthd' &&
        (p.remote ? servers.includes(p.remote.endpointId.toLowerCase()) : computer.here),
    ) ?? null
  );
}

function onlineOf(computer: Computer, server: ProviderSummary | null): boolean | null {
  if (computer.here) return true;
  if (server?.status === 'ready') return true;
  if (server?.status === 'unreachable') return false;
  return null;
}

function computerWords(
  computer: Computer,
  server: ProviderSummary | null,
  online: boolean | null,
  models: ModelsAnswer | null,
): string {
  const programs = [...new Set(computer.devices.map((d) => KIND_WORDS[d.kind]))].join(' and ');
  const served =
    server && models && online
      ? models.cards.filter((c) => c.provider === server.id && c.state === 'ready').length
      : null;
  return [
    ...(computer.here ? ['This computer'] : []),
    programs,
    ...(served === null ? [] : [`${plural(served, 'model')} here`]),
  ].join(', ');
}

function computerName(computer: Computer): string {
  return (computer.devices.find((d) => d.kind === 'platform') ?? computer.devices[0])?.name ?? '';
}

export function AccountView({ front }: { front: boolean }) {
  const [state, setState] = useState<AccountState | null>(null);
  const [directory, setDirectory] = useState<AccountDirectory | 'unavailable' | null>(null);
  const [models, setModels] = useState<ModelsAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const tips = useFloatingTips();

  const readAccount = useCallback(() => {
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
  const readModels = useCallback(() => {
    void client.models
      .list()
      .then(setModels)
      .catch(() => setModels(null));
  }, []);
  const read = useCallback(() => {
    readAccount();
    readModels();
  }, [readAccount, readModels]);
  useEffect(() => {
    if (front) read();
  }, [front, read]);
  usePlatformEvent(['account.changed'], () => {
    if (front) readAccount();
  });
  usePlatformEvent(['provider.changed'], () => {
    if (front) readModels();
  });
  const linking = state?.linking ?? null;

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
                <InfoRow
                  title={
                    typeof directory === 'object' && directory
                      ? directory.account.name
                      : 'Your account'
                  }
                  value={
                    <SettingControls>
                      <StatusWord tone="ok">Signed in</StatusWord>
                      <Button onClick={() => open(`${state.origin}/account`)}>
                        Manage your account
                      </Button>
                      <Button disabled={busy} onClick={() => setLeaving(true)}>
                        Sign out
                      </Button>
                    </SettingControls>
                  }
                />
              ) : linking ? (
                <InfoRow
                  title="Waiting for the approval in your browser…"
                  value={
                    <SettingControls>
                      <Button icon={<PersonGlyph size={13} />} onClick={() => open(linking)}>
                        Open the approval page
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() => void act(() => client.account.cancelLink())}
                      >
                        Cancel
                      </Button>
                    </SettingControls>
                  }
                />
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
                  computersOf(directory).map((computer) => {
                    const server = serverHere(computer, models);
                    const online = onlineOf(computer, server);
                    const { hover, tip } = tips(
                      computer.key,
                      computerWords(computer, server, online, models),
                    );
                    return (
                      <ListRow
                        key={computer.key}
                        mark={<LaptopGlyph size={16} />}
                        title={
                          <span {...hover}>
                            {computerName(computer)}
                            {tip}
                          </span>
                        }
                        {...(online !== null && {
                          actions: (
                            <StatusWord tone={online ? 'ok' : 'dim'}>
                              {online ? 'Online' : 'Offline'}
                            </StatusWord>
                          ),
                        })}
                      />
                    );
                  })
                )}
              </SettingsCard>
            </>
          )}
        </div>
      </div>
      {leaving && (
        <ShellConfirm
          title="Sign out of your account?"
          body="This computer and its Server leave your account until you sign in again."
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
