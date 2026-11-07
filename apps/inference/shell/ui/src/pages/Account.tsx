/** The link is shared with Hearthscale on this computer: signing in or out on either does both. */
import { Fragment, useEffect, useState } from 'react';
import {
  HearthPulse,
  InfoRow,
  ModelAvatar,
  ModelLibraryRow,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  useFloatingTips,
} from '@hearthscale/ui';
import { get, post } from '../daemon.ts';
import { host } from '../host.ts';
import type { Account, DirectoryDevice } from '../types.ts';

const DIRECTORY_EVERY_MS = 60_000;

/** One computer: its Hearthscale and its Server, where they are partners. */
interface Computer {
  key: string;
  name: string;
  here: boolean;
  platform: DirectoryDevice | null;
  server: DirectoryDevice | null;
}

function computers(devices: DirectoryDevice[]): Computer[] {
  const groups = new Map<string, Computer>();
  for (const device of devices) {
    const key =
      device.partner !== null && device.partner < device.endpointId
        ? device.partner
        : device.endpointId;
    const group = groups.get(key) ?? {
      key,
      name: device.name,
      here: false,
      platform: null,
      server: null,
    };
    group.here ||= device.self;
    if (device.kind === 'inference') group.server = device;
    else group.platform = device;
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, name: (group.platform ?? group.server)?.name ?? group.name }))
    .sort((a, b) => Number(b.here) - Number(a.here));
}

function ServerState({ device }: { device: DirectoryDevice }) {
  const { hover, tip } = useFloatingTips()(
    device.endpointId,
    device.models === null
      ? 'Its models are not available.'
      : device.models?.length === 0
        ? 'It has no models.'
        : undefined,
  );
  return (
    <span {...hover}>
      {device.online ? 'Online' : 'Offline'}
      {tip}
    </span>
  );
}

export function AccountPage({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const [devices, setDevices] = useState<DirectoryDevice[] | null>(null);
  const [unlinkFailure, setUnlinkFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!account.linked) {
      setDevices(null);
      return;
    }
    // `kept=1` reuses the Server's last directory and asks only the Servers again.
    const read = (path: string) =>
      void get<{ devices: DirectoryDevice[] }>(path)
        .then((r) => setDevices(r.devices))
        .catch(() => setDevices(null));
    read('/local/directory');
    const timer = setInterval(() => {
      if (!document.hidden) read('/local/directory?kept=1');
    }, DIRECTORY_EVERY_MS);
    return () => clearInterval(timer);
  }, [account.linked]);

  // The approval happens in a browser and the daemon raises no frame for
  // it, so the page asks while a link is in flight, and never otherwise.
  useEffect(() => {
    if (!account.linking) return;
    const timer = setInterval(onChanged, 2000);
    return () => clearInterval(timer);
  }, [account.linking, onChanged]);

  const remote = host().remote;
  return (
    <>
      <SettingsSection first>Account</SettingsSection>
      {!account.linked && !account.linking && (
        <InfoRow
          title={`${remote ?? 'This device'} is not linked`}
          sub={
            remote === null
              ? 'Link this Server to your Hearthscale account, and your other devices can use the models with no approval.'
              : 'Only the Server’s own device can link it to your Hearthscale account.'
          }
          value={
            remote === null && (
              <SettingsButton
                label="Sign in and link"
                strong
                tip="Signing in here also signs in Hearthscale on this device."
                onClick={() => void post('/local/link').then(onChanged)}
              />
            )
          }
        />
      )}
      {!account.linked && account.linking && (
        <InfoRow
          title={
            <span className="hs-server-pending">
              <HearthPulse state="thinking" size={11} />
              Waiting for approval in your browser…
            </span>
          }
          value={
            remote === null && (
              <SettingsButton
                label="Open the page again"
                onClick={() => void post('/local/link').then(onChanged)}
              />
            )
          }
        />
      )}
      {account.linked && (
        <>
          <InfoRow
            title="Linked to your account"
            value={
              remote === null && (
                <SettingsButton
                  label="Unlink"
                  danger
                  tip="Unlinking here also signs out Hearthscale on this device."
                  onClick={() => {
                    setUnlinkFailure(null);
                    void post('/local/unlink')
                      .then(onChanged)
                      .catch((error: unknown) =>
                        setUnlinkFailure(error instanceof Error ? error.message : String(error)),
                      );
                  }}
                />
              )
            }
          />
          {unlinkFailure && <SettingsNote tone="bad">{unlinkFailure}</SettingsNote>}
          {computers(devices ?? []).map((computer) => (
            <Fragment key={computer.key}>
              <SettingsSection>
                {computer.here ? (remote ?? 'This device') : computer.name}
              </SettingsSection>
              <SettingsCard>
                <InfoRow
                  title={
                    computer.platform && computer.server
                      ? 'Hearthscale and Server'
                      : computer.server
                        ? 'Server'
                        : 'Hearthscale'
                  }
                  value={
                    computer.server ? (
                      <ServerState device={computer.server} />
                    ) : computer.platform?.connected ? (
                      'Connected'
                    ) : null
                  }
                />
                {computer.server?.models?.map((model) => (
                  <ModelLibraryRow
                    key={model.id}
                    name={model.label}
                    mark={<ModelAvatar identity={model.identity} size={24} />}
                    facts={null}
                    actions={null}
                  />
                ))}
              </SettingsCard>
            </Fragment>
          ))}
        </>
      )}
    </>
  );
}
