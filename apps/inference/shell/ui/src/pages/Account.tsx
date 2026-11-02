/**
 * Account: this Server's link to a Hearthscale account, which it shares
 * with Hearthscale on this computer: signing in or out on either signs in
 * or out both. Linked, the page lists the account's computers, this one
 * first, each with the programs it holds, whether each Server answers over
 * iroh and the models it serves, and whether each Hearthscale is
 * connected to this Server.
 */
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
import type { Account, DirectoryDevice } from '../types.ts';

/** How often the page asks again, while the window is seen, whether each
 *  Server answers and what it serves. */
const DIRECTORY_EVERY_MS = 60_000;

interface Computer {
  key: string;
  name: string;
  here: boolean;
  /** Hearthscale first, then the Server. */
  devices: DirectoryDevice[];
}

/** The devices grouped by computer, this Server's first: a computer is
 *  a pair of partners, or a device with no partner alone. */
function computers(devices: DirectoryDevice[]): Computer[] {
  const groups = new Map<string, Computer>();
  for (const device of devices) {
    const key =
      device.partner !== null && device.partner < device.endpointId
        ? device.partner
        : device.endpointId;
    const group = groups.get(key) ?? { key, name: device.name, here: false, devices: [] };
    group.here ||= device.self;
    group.devices.push(device);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => {
      const sorted = group.devices.sort(
        (a, b) => Number(a.kind === 'inference') - Number(b.kind === 'inference'),
      );
      return { ...group, name: sorted[0]?.name ?? group.name, devices: sorted };
    })
    .sort((a, b) => Number(b.here) - Number(a.here));
}

/** Whether a Server answers, with a tip where it serves no models or its
 *  models could not be read. */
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
    // The page opens on the directory read now; each later read takes the
    // directory as the Server last read it and asks only the Servers again.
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

  return (
    <>
      <SettingsSection first>Account</SettingsSection>
      {!account.linked && !account.linking && (
        <InfoRow
          title="This device is not linked"
          sub="Link it to your Hearthscale account and your other computers use its models with no approval."
          value={
            <SettingsButton
              label="Sign in and link"
              strong
              tip="Signing in here also signs in Hearthscale on this computer."
              onClick={() => void post('/local/link').then(onChanged)}
            />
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
            <SettingsButton
              label="Open the page again"
              onClick={() => void post('/local/link').then(onChanged)}
            />
          }
        />
      )}
      {account.linked && (
        <>
          <InfoRow
            title="Linked to your account"
            value={
              <SettingsButton
                label="Unlink"
                danger
                tip="Unlinking here also signs out Hearthscale on this computer."
                onClick={() => {
                  setUnlinkFailure(null);
                  void post('/local/unlink')
                    .then(onChanged)
                    .catch((error: unknown) =>
                      setUnlinkFailure(error instanceof Error ? error.message : String(error)),
                    );
                }}
              />
            }
          />
          {unlinkFailure && <SettingsNote tone="bad">{unlinkFailure}</SettingsNote>}
          {computers(devices ?? []).map((computer) => (
            <Fragment key={computer.key}>
              <SettingsSection>{computer.here ? 'This computer' : computer.name}</SettingsSection>
              <SettingsCard>
                {computer.devices.map((device) => (
                  <Fragment key={device.endpointId}>
                    <InfoRow
                      title={device.kind === 'inference' ? 'Server' : 'Hearthscale'}
                      value={
                        device.kind === 'inference' ? (
                          <ServerState device={device} />
                        ) : device.connected ? (
                          'Connected'
                        ) : null
                      }
                    />
                    {device.models?.map((model) => (
                      <ModelLibraryRow
                        key={model.id}
                        name={model.label}
                        mark={<ModelAvatar identity={model.identity} size={24} />}
                        facts={null}
                        actions={null}
                      />
                    ))}
                  </Fragment>
                ))}
              </SettingsCard>
            </Fragment>
          ))}
        </>
      )}
    </>
  );
}
