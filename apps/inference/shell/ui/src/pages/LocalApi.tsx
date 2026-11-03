import { useEffect, useState } from 'react';
import {
  InfoRow,
  SettingsButton,
  SettingsCard,
  SettingsSection,
  SettingsSearch,
  ToggleRow,
  ServerLog,
  type ServerLogEntry,
} from '@hearthscale/ui';
import { del, get, patch, post } from '../daemon.ts';
import { host as windowHost } from '../host.ts';

import { SurfacesPage } from './Surfaces.tsx';
import type { Host, Knock, SurfaceRow, DaemonSettings } from '../types.ts';

export function LocalApiPage({
  host,
  surfaces,
  knocks,
  linked,
  settings,
  onChanged,
}: {
  host: Host;
  surfaces: SurfaceRow[];
  knocks: Knock[];
  linked: boolean;
  settings: DaemonSettings;
  onChanged: () => void;
}) {
  const [logs, setLogs] = useState<ServerLogEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [follow, setFollow] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await get<{ entries: ServerLogEntry[] }>('/local/logs');
        if (live) setLogs(result.entries);
      } catch (e) {
        if (live) setFailure(String(e));
      } finally {
        if (live) timer = setTimeout(() => void poll(), 1000);
      }
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  const change = async (key: 'jit' | 'verboseLogs' | 'redactLogs', value: boolean) => {
    setSaving(true);
    setFailure(null);
    try {
      await patch('/local/settings', { [key]: value });
      onChanged();
    } catch (e) {
      setFailure(String(e));
    } finally {
      setSaving(false);
    }
  };
  const [copied, setCopied] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const copy = async (what: string, value: string) => {
    setFailure(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setFailure('The clipboard could not be written. Try copying again.');
    }
  };
  const remote = windowHost().remote !== null;
  return (
    <>
      {/* The Local API answers on the Server's own computer only. */}
      {!remote && (
        <>
          <SettingsSection first>Local API</SettingsSection>
          <SettingsCard>
            <InfoRow
              title={`${windowHost().base}/v1`}
              sub="Chat, images and audio through an OpenAI-compatible API on this computer."
              value={
                <SettingsButton
                  label={copied === 'endpoint' ? 'Copied' : 'Copy address'}
                  onClick={() => void copy('endpoint', `${windowHost().base}/v1`)}
                />
              }
            />
            <InfoRow
              title="Access token"
              sub="Include this token as the Bearer authorization header."
              value={
                <SettingsButton
                  label={copied === 'token' ? 'Copied' : 'Copy token'}
                  onClick={() => void copy('token', windowHost().bearer ?? '')}
                />
              }
            />
            <InfoRow
              title="Connected to Hearthscale"
              sub="Applications connected through Hearthscale can use these models through its own API."
              value={null}
            />
          </SettingsCard>
        </>
      )}
      <SurfacesPage
        first={remote}
        host={host}
        surfaces={surfaces}
        knocks={knocks}
        linked={linked}
        onChanged={onChanged}
      />
      <SettingsSection>API behavior</SettingsSection>
      <SettingsCard>
        <ToggleRow
          title="Just-in-time model loading"
          sub="Load an installed model when a request needs it. With this off, load text models explicitly in My models."
          on={settings.jit}
          {...(!saving && { onFlip: () => void change('jit', !settings.jit) })}
        />
        <InfoRow
          title="Authenticated access"
          sub="Loopback clients use the access token. Remote devices connect over encrypted iroh connections when they are on this account or hold a standing grant. Hearthscale on this account and computers allowed to manage reach the management routes too."
          value={null}
        />
      </SettingsCard>
      <SettingsSection>Logs</SettingsSection>
      <SettingsCard>
        <ToggleRow
          title="Verbose logs"
          sub="Include debug diagnostics. Raw runtime output is included only when request-content redaction is off."
          on={settings.verboseLogs}
          {...(!saving && { onFlip: () => void change('verboseLogs', !settings.verboseLogs) })}
        />
        <ToggleRow
          title="Redact request content in logs"
          sub="Hide prompts, lyrics, request payloads and raw runtime output. Authentication headers are never recorded."
          on={settings.redactLogs}
          {...(!saving && { onFlip: () => void change('redactLogs', !settings.redactLogs) })}
        />
        <ToggleRow
          title="Follow latest events"
          on={follow}
          onFlip={() => setFollow((value) => !value)}
        />
        <InfoRow
          title="Server logs"
          sub="Recent events from this Server session, including local and remote requests."
          value={
            <div className="hs-settings-actions">
              {!remote && (
                <SettingsButton
                  label="Open logs folder"
                  onClick={() => void post('/local/logs/open').catch((e) => setFailure(String(e)))}
                />
              )}
              <SettingsButton
                label="Clear view"
                onClick={() =>
                  void del('/local/logs')
                    .then(() => setLogs([]))
                    .catch((e) => setFailure(String(e)))
                }
              />
            </div>
          }
        />
        <div className="hs-settings-textarea">
          <SettingsSearch
            value={filter}
            onChange={setFilter}
            placeholder="Filter events, model or request ID"
          />
        </div>
        <ServerLog
          entries={logs.filter((entry) =>
            JSON.stringify(entry).toLowerCase().includes(filter.toLowerCase()),
          )}
          follow={follow}
        />
      </SettingsCard>
      {failure && (
        <p className="hs-model-error" role="alert">
          {failure}
        </p>
      )}
    </>
  );
}
