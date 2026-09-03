/**
 * The connector registry: one row per server, grouped by where it came
 * from, with a detail view carrying its information table and its actions.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry, ConnectorInfo } from '@hearthscale/contract';
import {
  BackGlyph,
  ChevronRightGlyph,
  PlugGlyph,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  SettingsTitle,
  TrashGlyph,
} from '@hearthscale/ui';
import { connectorAction, listConnectors, removeConnector, upsertConnector } from '../../../api.ts';

export function ConnectorsPage({ apps }: { apps: AppCatalogEntry[] }) {
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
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

  const GROUPS: [string, (c: ConnectorInfo) => boolean][] = [
    ['Installed by you', (c) => c.config.transport.kind !== 'app'],
    ['Published by an app', (c) => c.config.transport.kind === 'app'],
  ];

  /** A connector ships no image, so its initial on the shell's own plate
   *  stands for it; one an app publishes takes the plug instead. */
  const Mark = ({ c }: { c: ConnectorInfo }) => (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 30,
        height: 30,
        borderRadius: 9,
        background: 'var(--hov)',
        boxShadow: 'inset 0 0 0 1px var(--cardb)',
        color: 'var(--mut)',
        fontSize: 13,
        fontWeight: 620,
        textTransform: 'uppercase',
        flex: 'none',
      }}
    >
      {c.config.transport.kind === 'app' ? <PlugGlyph size={14} /> : c.config.id.slice(0, 1)}
    </span>
  );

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
  if (open) {
    const c = open;
    const pending = c.tools.filter((t) => !t.pinned);
    const accepted = c.tools.filter((t) => t.pinned);
    const isHttp = c.config.transport.kind === 'http';
    const used = usedBy(c);
    const fact = (label: string, value: string) => (
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 16,
          padding: '9px 2px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <span style={{ width: 130, flex: 'none', fontSize: 12.5, color: 'var(--mut)' }}>
          {label}
        </span>
        <span style={{ flex: 1, fontSize: 12.5, color: 'var(--text)', wordBreak: 'break-all' }}>
          {value}
        </span>
      </div>
    );
    return (
      <>
        <span
          className="hs-hovink"
          onClick={() => setOpenId(null)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            alignSelf: 'flex-start',
            marginBottom: 14,
            fontSize: 12.5,
            color: 'var(--mut)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          <BackGlyph size={13} />
          Connectors
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Mark c={c} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span style={{ fontSize: 18, fontWeight: 620, color: 'var(--text)' }}>
              {c.config.id}
            </span>
            <span style={{ fontSize: 12.5, color: stateColor[c.state] ?? 'var(--mut)' }}>
              {c.state.replace(/_/g, ' ')}
            </span>
          </span>
        </span>
        {notice && <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>{notice}</span>}
        {c.error && <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>{c.error}</span>}

        <SettingsSection>Information</SettingsSection>
        {fact('Transport', c.config.transport.kind)}
        {fact(c.config.transport.kind === 'http' ? 'URL' : 'Runs', where(c))}
        {fact('Tools', `${accepted.length} accepted · ~${c.tokenCost} tokens in a prompt`)}
        {fact('Used by', used.length ? used.join(', ') : 'No app has it attached')}
        {pending.length > 0 &&
          fact(
            'Waiting on you',
            `${pending.length} new tool${pending.length === 1 ? '' : 's'}: ${pending.map((t) => t.name).join(', ')}`,
          )}

        <SettingsSection>Tools</SettingsSection>
        {accepted.length === 0 && (
          <span style={{ fontSize: 13, color: 'var(--dim)', padding: '8px 2px' }}>
            None accepted yet.
          </span>
        )}
        {accepted.map((t) => (
          <div
            key={t.name}
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 12,
              padding: '8px 2px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <span
              style={{
                width: 150,
                flex: 'none',
                fontFamily: 'var(--font-mono)',
                fontSize: 11.5,
                color: 'var(--text)',
              }}
            >
              {t.name}
            </span>
            <span style={{ flex: 1, fontSize: 12, color: 'var(--mut)' }}>{t.description}</span>
          </div>
        ))}

        <SettingsSection>Manage</SettingsSection>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '4px 0' }}>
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
              void act(c.config.id, () => removeConnector(c.config.id)).then(() => setOpenId(null))
            }
          />
          {busy === c.config.id && <span style={{ fontSize: 12, color: 'var(--mut)' }}>…</span>}
        </div>
      </>
    );
  }

  return (
    <>
      <SettingsTitle
        title="Connectors"
        sub="Servers installed once, then attached to the apps that may use them."
      />
      {notice && <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>{notice}</span>}
      {connectors.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing installed yet.</p>
      )}
      {GROUPS.map(([title, pick], group) => {
        const rows = connectors.filter(pick);
        if (rows.length === 0) return null;
        return (
          <div key={title} style={{ display: 'contents' }}>
            <SettingsSection first={group === 0}>{title}</SettingsSection>
            {rows.map((c) => {
              const used = usedBy(c);
              return (
                <div
                  key={c.config.id}
                  className="hs-hovbox"
                  data-row={`c-${c.config.id}`}
                  onClick={() => setOpenId(c.config.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '11px 8px',
                    margin: '0 -8px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <Mark c={c} />
                  <span
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      minWidth: 0,
                    }}
                  >
                    <span style={{ fontSize: 13.5, fontWeight: 620, color: 'var(--text)' }}>
                      {c.config.id}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        color: 'var(--mut)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {c.tools.filter((t) => t.pinned).length} tools ·{' '}
                      {used.length ? `used by ${used.join(', ')}` : 'not attached to any app'}
                    </span>
                  </span>
                  <span style={{ fontSize: 12, color: stateColor[c.state] ?? 'var(--mut)' }}>
                    {c.state.replace(/_/g, ' ')}
                  </span>
                  <ChevronRightGlyph size={12} style={{ color: 'var(--dim)' }} />
                </div>
              );
            })}
          </div>
        );
      })}

      <SettingsSection>Install a connector</SettingsSection>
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
