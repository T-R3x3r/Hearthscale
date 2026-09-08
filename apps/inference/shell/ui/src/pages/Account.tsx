/**
 * Account: this engine's own link to a Hearthscale account, which buys one
 * thing — the directory that lets your other devices find this one without
 * a hand-copied endpoint id. Each program links its own identity, so this
 * is the engine's, not the app's.
 */
import { useEffect, useState } from 'react';
import {
  HearthPulse,
  InfoRow,
  MonoLabel,
  SettingsButton,
  SettingsSection,
  SettingsTitle,
} from '@hearthscale/ui';
import { get, post } from '../daemon.ts';
import { shortKey, type Account, type DirectoryDevice } from '../types.ts';

export function AccountPage({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const [devices, setDevices] = useState<DirectoryDevice[] | null>(null);

  useEffect(() => {
    if (!account.linked) {
      setDevices(null);
      return;
    }
    get<{ devices: DirectoryDevice[] }>('/local/directory')
      .then((r) => setDevices(r.devices))
      .catch(() => setDevices(null));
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
      <SettingsTitle title="Account" />
      {!account.linked && !account.linking && (
        <InfoRow
          title="This device is not linked"
          sub="Link it to your Hearthscale account and your other devices find it without the endpoint id."
          value={
            <SettingsButton
              label="Sign in and link"
              strong
              onClick={() => void post('/local/link').then(onChanged)}
            />
          }
        />
      )}
      {!account.linked && account.linking && (
        <InfoRow
          title={
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
                onClick={() => void post('/local/unlink').then(onChanged)}
              />
            }
          />
          <SettingsSection>Your other devices</SettingsSection>
          {(devices ?? []).filter((d) => !d.self).length === 0 && (
            <InfoRow title="No other device is linked to this account." value={null} />
          )}
          {(devices ?? [])
            .filter((d) => !d.self)
            .map((d) => (
              <InfoRow
                key={d.endpointId}
                title={d.name}
                value={<MonoLabel size={10.5}>{shortKey(d.endpointId)}</MonoLabel>}
              />
            ))}
        </>
      )}
    </>
  );
}
