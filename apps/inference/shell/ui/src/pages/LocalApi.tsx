/**
 * Local API: the loopback endpoint any OpenAI-compatible tool on this
 * machine can use, the one bearer token that opens it, and the three
 * settings that decide what stays loaded.
 */
import { useState } from 'react';
import {
  InfoRow,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  SettingsTitle,
  ToggleRow,
} from '@hearthscale/ui';
import { BASE, patch, token } from '../daemon.ts';
import type { DaemonSettings, Host } from '../types.ts';

const KEEP_ALIVE = [
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: '600', label: '10 minutes' },
  { value: '1800', label: '30 minutes' },
  { value: '3600', label: '1 hour' },
];

export function LocalApiPage({
  host,
  settings,
  onChanged,
}: {
  host: Host;
  settings: DaemonSettings;
  onChanged: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (what: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  };
  const write = (fields: Partial<DaemonSettings>) =>
    void patch('/local/settings', fields).then(onChanged);

  return (
    <>
      <SettingsTitle title="Local API" />
      <InfoRow
        id="endpoint"
        title={`${BASE}/v1`}
        sub="Chat, images and the model list, in the OpenAI shape. This machine only: nothing outside it reaches this address."
        value={
          <SettingsButton
            label={copied === 'endpoint' ? 'Copied' : 'Copy'}
            onClick={() => copy('endpoint', `${BASE}/v1`)}
          />
        }
      />
      <InfoRow
        id="token"
        title="Bearer token"
        sub="Every request from this machine carries it. It is this install's one token, held by the operating system."
        value={
          <SettingsButton
            label={copied === 'token' ? 'Copied' : 'Copy'}
            onClick={() => copy('token', token())}
          />
        }
      />
      <InfoRow
        id="platform"
        title="The Hearthscale app serves the same models"
        sub={`On its own OpenAI endpoint, with its own token, at the port its discovery file names — ${host.platformDiscoveryFile}.`}
        value={null}
      />

      <SettingsSection>What stays loaded</SettingsSection>
      <ToggleRow
        id="jit"
        title="Load a model when a request names it"
        sub="With this off, a request for a model that is not loaded is refused, and this host serves only what someone loaded here."
        on={settings.jit}
        onFlip={() => write({ jit: !settings.jit })}
      />
      <InfoRow
        id="keep-alive"
        title="Keep a model loaded for"
        sub="After its last request. A pinned model ignores this."
        value={
          <SettingsSelect
            value={String(settings.keepAliveSeconds)}
            options={KEEP_ALIVE}
            onPick={(value) => write({ keepAliveSeconds: Number(value) })}
          />
        }
      />
      <InfoRow
        id="max-loaded"
        title="Models loaded at once"
        sub="Reached, the least recently used idle model makes room."
        value={
          <SettingsSelect
            value={String(settings.maxLoaded)}
            options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))}
            onPick={(value) => write({ maxLoaded: Number(value) })}
          />
        }
      />
    </>
  );
}
