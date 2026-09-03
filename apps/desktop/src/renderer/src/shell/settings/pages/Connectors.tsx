/**
 * The connector registry: install once here, grant per app on the bind
 * card. States, pending tools, the login relay and the add form.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry, ConnectorInfo } from '@hearthscale/contract';
import { SettingsButton, SettingsSelect, SettingsTitle } from '@hearthscale/ui';
import { connectorAction, listConnectors, removeConnector, upsertConnector } from '../../../api.ts';

export function ConnectorsPage({ apps }: { apps: AppCatalogEntry[] }) {
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    id: '',
    kind: 'stdio' as 'stdio' | 'http',
    command: '',
    url: '',
    secretVar: '',
    secretValue: '',
  });

  const refresh = () =>
    void listConnectors()
      .then(setConnectors)
      .catch(() => {});
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, []);

  const act = async (id: string, run: () => Promise<unknown>) => {
    setBusy(id);
    setNotice(null);
    try {
      await run();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
    refresh();
  };

  const add = () =>
    act('add', async () => {
      const id = draft.id.trim();
      const transport =
        draft.kind === 'stdio'
          ? {
              kind: 'stdio' as const,
              command: draft.command.trim().split(/\s+/)[0],
              args: draft.command.trim().split(/\s+/).slice(1),
            }
          : { kind: 'http' as const, url: draft.url.trim() };
      const secretRef = draft.secretVar.trim() ? `connector:${id}/${draft.secretVar.trim()}` : null;
      await upsertConnector(
        {
          id,
          transport,
          enabled: true,
          ...(secretRef && { envSecrets: { [draft.secretVar.trim()]: secretRef } }),
        },
        secretRef ? { [secretRef]: draft.secretValue } : undefined,
      );
      setDraft({ id: '', kind: 'stdio', command: '', url: '', secretVar: '', secretValue: '' });
    });

  const field: CSSProperties = {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid var(--cardb)',
    background: 'var(--hov)',
    color: 'var(--text)',
    fontSize: 12.5,
    outline: 'none',
  };

  const stateColor: Record<string, string> = {
    connected: 'var(--ok)',
    connecting: 'var(--mut)',
    disabled: 'var(--mut)',
    needs_auth: 'var(--warn)',
    needs_client_registration: 'var(--warn)',
    failed: 'var(--bad)',
  };

  /** The publisher of an app-backed connector, named as the nav names it. */
  const publisher = (appId: string) => {
    const entry = apps.find((a) => a.manifest.id === appId);
    if (!entry) return `published by ${appId}`;
    return `published by the ${entry.manifest.name} ${isPlugin(entry.manifest) ? 'plugin' : 'app'}`;
  };

  return (
    <>
      <SettingsTitle
        title="Connectors"
        sub="Servers installed once and granted per app; an app only ever names a slot."
      />
      {notice && <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>{notice}</span>}
      {connectors.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing installed yet.</p>
      )}
      {connectors.map((c) => {
        const pending = c.tools.filter((t) => !t.pinned);
        const isHttp = c.config.transport.kind === 'http';
        return (
          <div
            key={c.config.id}
            data-row={`c-${c.config.id}`}
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px solid var(--cardb)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 13.5, fontWeight: 620, color: 'var(--text)' }}>
                {c.config.id}
              </span>
              <span style={{ fontSize: 12, color: stateColor[c.state] ?? 'var(--mut)' }}>
                {c.state.replace(/_/g, ' ')}
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 11.5, color: 'var(--mut)' }}>
                {c.tools.filter((t) => t.pinned).length} tools · ~{c.tokenCost} tokens when bound
              </span>
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontFamily: 'var(--font-mono)',
                color: 'var(--mut)',
                wordBreak: 'break-all',
              }}
            >
              {c.config.transport.kind === 'stdio'
                ? `${c.config.transport.command} ${(c.config.transport.args ?? []).join(' ')}`
                : c.config.transport.kind === 'http'
                  ? c.config.transport.url
                  : publisher(c.config.transport.app)}
            </span>
            {c.error && <span style={{ fontSize: 12, color: 'var(--bad)' }}>{c.error}</span>}
            {pending.length > 0 && (
              <span style={{ fontSize: 12, color: 'var(--text)' }}>
                {pending.length} tool{pending.length === 1 ? '' : 's'} waiting on your card:{' '}
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                  {pending.map((t) => t.name).join(', ')}
                </span>
              </span>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {c.state === 'disabled' && (
                <SettingsButton
                  strong
                  label="Connect"
                  onClick={() =>
                    void act(c.config.id, () => connectorAction(c.config.id, 'reconnect'))
                  }
                />
              )}
              {c.state === 'failed' && (
                <SettingsButton
                  strong
                  label="Reconnect"
                  onClick={() =>
                    void act(c.config.id, () => connectorAction(c.config.id, 'reconnect'))
                  }
                />
              )}
              {pending.length > 0 && (
                <SettingsButton
                  label="Review new tools"
                  onClick={() =>
                    void act(c.config.id, () => connectorAction(c.config.id, 'reconnect'))
                  }
                />
              )}
              {isHttp && c.state === 'needs_auth' && (
                <SettingsButton
                  strong
                  label="Sign in"
                  onClick={() =>
                    void act(c.config.id, async () => {
                      const outcome = await window.hearthscale.connectorLogin(c.config.id);
                      if (outcome.error) throw new Error(outcome.error);
                    })
                  }
                />
              )}
              {isHttp && c.state === 'connected' && (
                <SettingsButton
                  label="Log out"
                  onClick={() =>
                    void act(c.config.id, () => connectorAction(c.config.id, 'logout'))
                  }
                />
              )}
              {c.state !== 'disabled' && (
                <SettingsButton
                  label="Disconnect"
                  onClick={() =>
                    void act(c.config.id, () => connectorAction(c.config.id, 'disconnect'))
                  }
                />
              )}
              <SettingsButton
                label="Remove"
                onClick={() => void act(c.config.id, () => removeConnector(c.config.id))}
              />
              {busy === c.config.id && <span style={{ fontSize: 12, color: 'var(--mut)' }}>…</span>}
            </div>
          </div>
        );
      })}

      <div
        data-row="install"
        style={{
          padding: '12px 14px',
          borderRadius: 10,
          border: '1px dashed var(--cardb)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 620, color: 'var(--text)' }}>
          Install a connector
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            style={{ ...field, width: 140 }}
            placeholder="id (e.g. gmail)"
            value={draft.id}
            onChange={(e) => setDraft({ ...draft, id: e.target.value })}
          />
          <SettingsSelect
            value={draft.kind}
            options={[
              { value: 'stdio', label: 'command (stdio)' },
              { value: 'http', label: 'url (http)' },
            ]}
            onPick={(kind) => setDraft({ ...draft, kind })}
            minWidth={170}
          />
          {draft.kind === 'stdio' ? (
            <input
              style={{ ...field, flex: 1 }}
              placeholder="npx some-mcp-server --flag"
              value={draft.command}
              onChange={(e) => setDraft({ ...draft, command: e.target.value })}
            />
          ) : (
            <input
              style={{ ...field, flex: 1 }}
              placeholder="https://mcp.example.com/mcp"
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            />
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            style={{ ...field, width: 140 }}
            placeholder="secret env (optional)"
            value={draft.secretVar}
            onChange={(e) => setDraft({ ...draft, secretVar: e.target.value })}
          />
          <input
            type="password"
            style={{ ...field, flex: 1 }}
            placeholder="secret value — goes to the OS keychain, never a file"
            value={draft.secretValue}
            onChange={(e) => setDraft({ ...draft, secretValue: e.target.value })}
          />
          <SettingsButton
            strong
            label="Install"
            onClick={() => {
              if (draft.id.trim() && (draft.command.trim() || draft.url.trim())) void add();
            }}
          />
        </div>
      </div>
    </>
  );
}
