/**
 * The skip and the durable grants: what runs without asking, and for
 * whom. The picker browses the platform machine's filesystem through
 * `/fs/list`, so it works unchanged against a remote platform.
 */
import { useEffect, useState } from 'react';
import type {
  Grant,
  GrantCapability,
  SandboxCapabilities,
  TrustState,
} from '@hearthscale/contract';
import { SettingsTitle, SectionTitle, SettingsButton, ToggleRow } from '@hearthscale/ui';
import {
  addGrant,
  getHello,
  getTrust,
  listApps,
  listGrants,
  listReaderClaims,
  promoteReader,
  request,
  revokeGrant,
  setTrust,
  type ReaderClaim,
} from '../../../api.ts';
import { grantRowId } from '../search.ts';

export function PermissionsPage() {
  const [trust, setTrustState] = useState<TrustState | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [apps, setApps] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupNote, setSetupNote] = useState<string | null>(null);

  const refresh = () => {
    void getTrust().then(setTrustState);
    void listGrants().then(setGrants);
    void listApps().then((catalog) =>
      setApps(catalog.filter((a) => a.state === 'enabled').map((a) => a.manifest.id)),
    );
    void getHello()
      .then((hello) => setSandbox(hello.sandbox ?? null))
      .catch(() => {});
  };
  useEffect(refresh, []);

  const enforced = sandbox?.fsWrite === 'enforced' && sandbox.net === 'enforced';
  const runSetup = async () => {
    setSetupBusy(true);
    const outcome = await window.hearthscale.sandboxSetup();
    setSetupNote(outcome.status);
    setSetupBusy(false);
    refresh();
  };

  const flipGlobal = async () => {
    if (!trust) return;
    setTrustState(await setTrust({ ...trust, global: !trust.global }));
  };
  const flipApp = async (id: string) => {
    if (!trust) return;
    const apps = trust.apps.includes(id) ? trust.apps.filter((a) => a !== id) : [...trust.apps, id];
    setTrustState(await setTrust({ ...trust, apps }));
  };

  return (
    <>
      <SettingsTitle
        title="Permissions"
        sub="What runs without asking. Every silent call is still recorded."
      />
      <SectionTitle first>The sandbox</SectionTitle>
      {sandbox && (
        <div
          data-row="sandbox"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 2px 14px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text)' }}>{sandbox.status}</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>
            reads {sandbox.fsRead} · writes {sandbox.fsWrite} · network {sandbox.net} · processes{' '}
            {sandbox.process}
          </span>
          {!enforced && (
            <SettingsButton
              strong
              label={setupBusy ? 'Waiting for the administrator prompt…' : 'Set up (administrator)'}
              onClick={() => {
                if (!setupBusy) void runSetup();
              }}
            />
          )}
          {setupNote && (
            <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
              {setupNote} A restart of Hearthscale applies it.
            </span>
          )}
        </div>
      )}

      <ToggleRow
        id="skip"
        title="Skip approvals for every app"
        sub={
          enforced
            ? 'Every mutating and outbound action runs without asking — including shell commands'
            : 'Every mutating and outbound action runs without asking — on this machine that includes unsandboxed shell commands'
        }
        on={trust?.global ?? false}
        onFlip={() => void flipGlobal()}
      />
      {apps.map((id) => (
        <ToggleRow
          key={id}
          title={`Skip approvals for ${id}`}
          sub={`Every action of ${id} runs without asking`}
          on={trust?.global || (trust?.apps.includes(id) ?? false)}
          onFlip={() => void flipApp(id)}
        />
      ))}

      <span data-row="folders" style={{ display: 'contents' }}>
        <SectionTitle>Folders and files</SectionTitle>
      </span>
      <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 6 }}>
        Durable grants you created. A grant covers the path and everything under it.
      </span>
      {grants.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--mut)', padding: '10px 2px' }}>
          Nothing granted yet.
        </span>
      )}
      {grants.map((g) => (
        <div
          key={grantRowId(g)}
          className="hs-setrow"
          data-row={grantRowId(g)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 2px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span
              style={{
                fontSize: 13,
                color: 'var(--text)',
                fontFamily: 'var(--font-mono)',
                wordBreak: 'break-all',
              }}
            >
              {g.subject}
            </span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>
              {g.capability === 'fs.write' ? 'read and write' : 'read'} ·{' '}
              {g.principal.kind === 'app' ? g.principal.id : g.principal.kind}
            </span>
          </span>
          <SettingsButton label="Revoke" onClick={() => void revokeGrant(g).then(refresh)} />
        </div>
      ))}
      <div data-row="grant" style={{ padding: '12px 2px' }}>
        {picking ? (
          <FolderPicker
            apps={apps}
            onDone={() => {
              setPicking(false);
              refresh();
            }}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <SettingsButton strong label="Grant a folder…" onClick={() => setPicking(true)} />
        )}
      </div>

      <ReadersSection />
    </>
  );
}

/** File-format readers apps contribute, and which app is promoted to serve
 *  every app's reads of an extension (§7.10). A reader serves only its own
 *  app until promoted here; promotion is revocable. */
function ReadersSection() {
  const [claims, setClaims] = useState<ReaderClaim[]>([]);
  const refresh = () => void listReaderClaims().then(setClaims);
  useEffect(refresh, []);

  if (claims.length === 0) return null;
  return (
    <>
      <span data-row="readers" style={{ display: 'contents' }}>
        <SectionTitle>File readers</SectionTitle>
      </span>
      <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 6 }}>
        An app reads its own files with its reader. Promote one to read an extension for every app.
      </span>
      {claims.map((claim) => (
        <div
          key={claim.ext}
          className="hs-setrow"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 2px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13, color: 'var(--text)', fontFamily: 'var(--font-mono)' }}>
              {claim.ext}
            </span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>
              {claim.promoted
                ? `${claim.promoted} serves every app`
                : `${claim.apps.join(', ')} — own reads only`}
            </span>
          </span>
          <select
            value={claim.promoted ?? ''}
            onChange={(e) => void promoteReader(claim.ext, e.target.value || null).then(refresh)}
            style={{
              padding: '4px 10px',
              borderRadius: 8,
              fontSize: 12,
              background: 'var(--glass)',
              color: 'var(--text)',
              border: '1px solid var(--tipline)',
              flex: 'none',
            }}
          >
            <option value="">Own reads only</option>
            {claim.apps.map((app) => (
              <option key={app} value={app}>
                {app} serves every app
              </option>
            ))}
          </select>
        </div>
      ))}
    </>
  );
}

/** Browses the platform machine's own disk; the chosen path is validated
 *  there, never on this machine. */
function FolderPicker({
  apps,
  onDone,
  onCancel,
}: {
  apps: string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [listing, setListing] = useState<{ path: string; root: string; dirs: string[] } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [app, setApp] = useState(apps[0] ?? 'chat');

  const load = (path?: string) => {
    void request(`/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          path: string;
          root: string;
          dirs: string[];
          error?: string;
        };
        if (!res.ok) setError(body.error ?? 'could not list');
        else {
          setError(null);
          setListing(body);
        }
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  useEffect(() => load(), []);

  const up = () => {
    if (!listing) return;
    const parent = listing.path.replace(/[\\/][^\\/]+[\\/]?$/, '');
    load(parent.length < listing.root.length ? listing.root : parent);
  };

  const grant = async (capability: GrantCapability) => {
    if (!listing) return;
    await addGrant(listing.path, capability, app);
    onDone();
  };

  return (
    <div
      style={{
        border: '1px solid var(--line)',
        borderRadius: 10,
        padding: '10px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <SettingsButton label="Up" onClick={up} />
        <span
          style={{
            fontSize: 12,
            fontFamily: 'var(--font-mono)',
            color: 'var(--text)',
            wordBreak: 'break-all',
          }}
        >
          {listing?.path ?? '…'}
        </span>
      </div>
      {error && <span style={{ fontSize: 12, color: 'var(--bad)' }}>{error}</span>}
      <div
        className="hs-scroll"
        style={{
          maxHeight: 180,
          overflow: 'hidden auto',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {(listing?.dirs ?? []).map((d) => (
          <span
            key={d}
            className="hs-hovbox-ink"
            onClick={() =>
              listing &&
              load(
                `${listing.path.replace(/[\\/]$/, '')}${listing.path.includes('\\') ? '\\' : '/'}${d}`,
              )
            }
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              fontSize: 12.5,
              color: 'var(--mut)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            {d}
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {apps.length > 1 && (
          <select
            className="hs-in"
            value={app}
            onChange={(e) => setApp(e.target.value)}
            style={{
              fontSize: 12,
              background: 'var(--hov)',
              border: '1px solid var(--tipline)',
              borderRadius: 6,
              color: 'var(--text)',
              padding: '3px 6px',
            }}
          >
            {apps.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        )}
        <span style={{ flex: 1 }} />
        <SettingsButton label="Cancel" onClick={onCancel} />
        <SettingsButton label="Allow read" onClick={() => void grant('fs.read')} />
        <SettingsButton strong label="Allow read & write" onClick={() => void grant('fs.write')} />
      </div>
    </div>
  );
}
