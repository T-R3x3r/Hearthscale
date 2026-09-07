/**
 * The connector registry: one row per server, grouped by where it came
 * from, and one connector's own page carrying its information table and
 * its actions. Which page shows is the caller's, so the breadcrumb can
 * name it.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry, ConnectorInfo } from '@hearthscale/contract';
import {
  ChevronRightGlyph,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  SettingsTitle,
  ToggleRow,
  TrashGlyph,
} from '@hearthscale/ui';
import {
  connectorAction,
  installMarketEntry,
  listConnectors,
  removeConnector,
  setConnectorToolOn,
  upsertConnector,
} from '../../../api.ts';
import { ConnectorMark } from '../ConnectorMark.tsx';
import { FactRow } from '../Facts.tsx';

export function ConnectorsPage({
  apps,
  openId,
  onOpen,
}: {
  apps: AppCatalogEntry[];
  /** The connector whose own page shows; null for the list. */
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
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
    borderRadius: 'var(--r-row)',
    border: 'var(--bw) solid var(--cardb)',
    background: 'var(--hov)',
    color: 'var(--text)',
    fontSize: 'var(--fs-body)',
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

  const GROUPS: [string, (c: ConnectorInfo) => boolean][] = [
    ['Installed by you', (c) => c.config.transport.kind !== 'app'],
    ['Published by an app', (c) => c.config.transport.kind === 'app'],
  ];

  /** The apps that have this connector attached, by their own names. */
  const usedBy = (c: ConnectorInfo) =>
    c.bindings.map((b) => apps.find((a) => a.manifest.id === b.app)?.manifest.name ?? b.app);

  /** Where the server comes from, in one line. */
  const where = (c: ConnectorInfo) =>
    c.config.transport.kind === 'stdio'
      ? `${c.config.transport.command} ${(c.config.transport.args ?? []).join(' ')}`.trim()
      : c.config.transport.kind === 'http'
        ? c.config.transport.url
        : publisher(c.config.transport.app);

  const open = connectors.find((c) => c.config.id === openId) ?? null;
  if (openId && connectors.length === 0) return null;
  if (open) {
    const c = open;
    const accepted = c.tools.filter((t) => t.pinned);
    const pending = c.tools.filter((t) => !t.pinned && !t.off);
    const isHttp = c.config.transport.kind === 'http';
    const used = usedBy(c);
    return (
      <>
        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <ConnectorMark connector={c} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span
              style={{
                fontSize: 'var(--fs-title)',
                fontWeight: 'var(--fw-strong)',
                color: 'var(--text)',
              }}
            >
              {c.config.id}
            </span>
            <span
              style={{ fontSize: 'var(--fs-body)', color: stateColor[c.state] ?? 'var(--mut)' }}
            >
              {c.state.replace(/_/g, ' ')}
            </span>
          </span>
        </span>
        {notice && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)' }}>{notice}</span>
        )}
        {c.error && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)' }}>{c.error}</span>
        )}
        {c.registryChanged && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--warn)' }}>
            the registry entry for {c.config.id} changed; re-install to take it
          </span>
        )}

        <SettingsSection>Information</SettingsSection>
        <FactRow label="Transport" value={c.config.transport.kind} />
        <FactRow label={c.config.transport.kind === 'http' ? 'URL' : 'Runs'} value={where(c)} />
        <FactRow
          label="Tools"
          value={`${accepted.length} accepted, about ${c.tokenCost} tokens in a prompt`}
        />
        <FactRow label="Used by" value={used.length ? used.join(', ') : 'No app has it attached'} />
        {pending.length > 0 && (
          <FactRow
            label="Waiting on you"
            value={`${pending.length} new tool${pending.length === 1 ? '' : 's'}: ${pending.map((t) => t.name).join(', ')}`}
          />
        )}

        <SettingsSection>Tools</SettingsSection>
        {c.tools.length === 0 && (
          <span style={{ fontSize: 'var(--fs-row)', color: 'var(--dim)', padding: '8px 2px' }}>
            This connector serves no tools.
          </span>
        )}
        {c.tools.map((t) => (
          <ToggleRow
            key={t.name}
            id={`tool-${t.name}`}
            title={t.name}
            sub={[`~${t.tokens.toLocaleString()} tokens`, t.description]
              .filter(Boolean)
              .join(' · ')}
            on={t.pinned}
            onFlip={() =>
              void act(c.config.id, () => setConnectorToolOn(c.config.id, t.name, !t.pinned))
            }
          />
        ))}

        <SettingsSection>Manage</SettingsSection>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '4px 0' }}>
          {c.registryChanged && (
            <SettingsButton
              strong
              label="Re-install"
              onClick={() => void act(c.config.id, () => installMarketEntry(c.config.id))}
            />
          )}
          {(c.state === 'disabled' || c.state === 'failed') && (
            <SettingsButton
              strong
              label={c.state === 'disabled' ? 'Connect' : 'Reconnect'}
              onClick={() => void act(c.config.id, () => connectorAction(c.config.id, 'reconnect'))}
            />
          )}
          {pending.length > 0 && (
            <SettingsButton
              label="Review new tools"
              onClick={() => void act(c.config.id, () => connectorAction(c.config.id, 'reconnect'))}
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
              onClick={() => void act(c.config.id, () => connectorAction(c.config.id, 'logout'))}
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
            danger
            icon={<TrashGlyph size={13} />}
            label="Remove"
            onClick={() =>
              void act(c.config.id, () => removeConnector(c.config.id)).then(() => onOpen(null))
            }
          />
          {busy === c.config.id && (
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>…</span>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <SettingsTitle title="Connectors" />
      {notice && <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)' }}>{notice}</span>}
      {connectors.length === 0 && (
        <p style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)' }}>Nothing installed yet.</p>
      )}
      {GROUPS.map(([title, pick]) => [title, connectors.filter(pick)] as const)
        .filter(([, rows]) => rows.length > 0)
        .map(([title, rows], group) => (
          <div key={title} style={{ display: 'contents' }}>
            <SettingsSection first={group === 0}>{title}</SettingsSection>
            {rows.map((c) => {
              const used = usedBy(c);
              return (
                <div
                  key={c.config.id}
                  className="hs-hovbox"
                  data-row={`c-${c.config.id}`}
                  onClick={() => onOpen(c.config.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '11px 8px',
                    margin: '0 -8px',
                    borderRadius: 'var(--r-row)',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <ConnectorMark connector={c} />
                  <span
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 'var(--fs-md)',
                        fontWeight: 'var(--fw-strong)',
                        color: 'var(--text)',
                      }}
                    >
                      {c.config.id}
                    </span>
                    <span
                      style={{
                        fontSize: 'var(--fs-sm)',
                        color: 'var(--mut)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {c.tools.filter((t) => t.pinned).length} tools,{' '}
                      {used.length ? `used by ${used.join(', ')}` : 'not attached to any app'}
                    </span>
                  </span>
                  <span
                    style={{ fontSize: 'var(--fs-sm)', color: stateColor[c.state] ?? 'var(--mut)' }}
                  >
                    {c.state.replace(/_/g, ' ')}
                  </span>
                  <ChevronRightGlyph size={12} style={{ color: 'var(--dim)' }} />
                </div>
              );
            })}
          </div>
        ))}

      <SettingsSection>Install a connector</SettingsSection>
      <div
        data-row="install"
        style={{
          padding: '12px 14px',
          borderRadius: 'var(--r-mark)',
          border: 'var(--bw) dashed var(--cardb)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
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
