/**
 * What runs without asking, and who may read what: the sandbox, the global
 * skip, the grants grouped by app, the folder picker and the file readers.
 * The picker browses the platform machine's filesystem through `/fs/list`,
 * so it works unchanged against a remote platform.
 */
import { useEffect, useState } from 'react';
import type {
  AppLeftover,
  GrantCapability,
  SandboxCapabilities,
  TrustState,
} from '@hearthscale/contract';
import {
  PlusGlyph,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  SettingsTitle,
  ShellConfirm,
  ToggleRow,
  TrashGlyph,
  UiIcon,
} from '@hearthscale/ui';
import { formatBytes } from '../format.ts';
import {
  addGrant,
  getHello,
  getTrust,
  listApps,
  listLeftovers,
  listReaderClaims,
  promoteReader,
  removeLeftover,
  request,
  setTrust,
  type ReaderClaim,
} from '../../../api.ts';
import { GrantGroups } from '../GrantGroups.tsx';

export function PermissionsPage({ reveal }: { reveal: string | null }) {
  const [trust, setTrustState] = useState<TrustState | null>(null);
  const [apps, setApps] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [granted, setGranted] = useState(0);
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupNote, setSetupNote] = useState<string | null>(null);

  const refresh = () => {
    void getTrust().then(setTrustState);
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

  return (
    <>
      <SettingsTitle
        title="Permissions"
        sub="What runs without asking, and who may read what. Every silent call is still recorded."
      />
      <SettingsSection first icon={<UiIcon name="permissions" />}>
        The sandbox
      </SettingsSection>
      {sandbox && (
        <div
          className="hs-setrow"
          data-row="sandbox"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 2px 14px',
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

      <SettingsSection
        icon={<UiIcon name="permissions" />}
        action={
          picking ? undefined : (
            <span data-row="grant" style={{ display: 'flex' }}>
              <SettingsButton
                strong
                icon={<PlusGlyph size={13} />}
                label="Grant a folder"
                onClick={() => setPicking(true)}
              />
            </span>
          )
        }
      >
        <span data-row="access">Access</span>
      </SettingsSection>
      <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
        Grouped by the app that holds the grant. A grant covers the path and everything below it.
      </span>
      {picking && (
        <div style={{ padding: '10px 2px 4px' }}>
          <FolderPicker
            apps={apps}
            onDone={() => {
              setPicking(false);
              setGranted((n) => n + 1);
            }}
            onCancel={() => setPicking(false)}
          />
        </div>
      )}
      <GrantGroups key={granted} reveal={reveal} />

      <ReadersSection />
      <LeftoverSection onRemoved={() => setGranted((n) => n + 1)} />
    </>
  );
}

/** File-format readers apps contribute, and which app is promoted to serve
 *  every app's reads of an extension (§7.10). A reader serves only its own
 *  app until promoted here; promotion is revocable. */
/** What apps whose folders are gone still hold. Nothing here is touched
 *  until the user asks: an app whose folder merely moved keeps its work. */
function LeftoverSection({ onRemoved }: { onRemoved: () => void }) {
  const [rows, setRows] = useState<AppLeftover[]>([]);
  const [doomed, setDoomed] = useState<AppLeftover | null>(null);
  const refresh = () =>
    void listLeftovers()
      .then(setRows)
      .catch(() => setRows([]));
  useEffect(refresh, []);
  if (rows.length === 0) return null;
  return (
    <>
      <SettingsSection icon={<UiIcon name="archive" />}>Left behind</SettingsSection>
      <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 2 }}>
        Apps that are no longer installed, and what this machine still holds for them.
      </span>
      {rows.map((row) => {
        const held = [
          row.sessions > 0 &&
            `${row.sessions} conversation${row.sessions === 1 ? '' : 's'} · ${formatBytes(row.bytes)}`,
          row.grants > 0 && `${row.grants} grant${row.grants === 1 ? '' : 's'}`,
          row.connectors > 0 && `${row.connectors} connector${row.connectors === 1 ? '' : 's'}`,
          row.data && 'app data',
          row.trusted && 'a skip-approvals entry',
        ].filter(Boolean);
        return (
          <div
            key={row.id}
            className="hs-setrow"
            data-row={`leftover-${row.id}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '12px 2px',
            }}
          >
            <span
              style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
            >
              <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{row.id}</span>
              <span style={{ fontSize: 12, color: 'var(--mut)' }}>
                No folder on disk. Still holds {held.length ? held.join(', ') : 'a consent record'}.
              </span>
            </span>
            <SettingsButton
              danger
              icon={<TrashGlyph size={13} />}
              label="Remove"
              onClick={() => setDoomed(row)}
            />
          </div>
        );
      })}
      {doomed && (
        <ShellConfirm
          title={`Remove ${doomed.id} and everything it left?`}
          body={
            doomed.sessions > 0
              ? `${doomed.sessions} conversation${doomed.sessions === 1 ? '' : 's'} (${formatBytes(doomed.bytes)}) ${doomed.sessions === 1 ? 'goes' : 'go'} with it, and cannot be recovered.`
              : 'Its grants, connectors and app data go with it.'
          }
          action={`Remove ${doomed.id}`}
          onConfirm={() => {
            const id = doomed.id;
            setDoomed(null);
            void removeLeftover(id).then(() => {
              refresh();
              onRemoved();
            });
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
    </>
  );
}

function ReadersSection() {
  const [claims, setClaims] = useState<ReaderClaim[]>([]);
  const refresh = () => void listReaderClaims().then(setClaims);
  useEffect(refresh, []);

  if (claims.length === 0) return null;
  return (
    <>
      <span data-row="readers" style={{ display: 'contents' }}>
        <SettingsSection icon={<UiIcon name="about" />}>File readers</SettingsSection>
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
          <SettingsSelect
            value={claim.promoted ?? ''}
            options={[
              { value: '', label: 'Own reads only' },
              ...claim.apps.map((app) => ({ value: app, label: `${app} serves every app` })),
            ]}
            onPick={(next) => void promoteReader(claim.ext, next || null).then(refresh)}
            minWidth={200}
          />
        </div>
      ))}
    </>
  );
}

/** Browses the platform machine's own disk; the chosen path is validated
 *  there, never on this machine. The grant needs an app named first. */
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
  const [app, setApp] = useState('');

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
    if (!listing || !app) return;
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
        <SettingsSelect
          value={app}
          options={[
            { value: '', label: 'Grant to which app' },
            ...apps.map((a) => ({ value: a, label: a })),
          ]}
          onPick={setApp}
          minWidth={170}
        />
        <span style={{ flex: 1 }} />
        <SettingsButton label="Cancel" onClick={onCancel} />
        <span style={{ display: 'flex', gap: 8, opacity: app ? 1 : 0.45 }}>
          <SettingsButton label="Allow read" onClick={() => void grant('fs.read')} />
          <SettingsButton
            strong
            label="Allow read & write"
            onClick={() => void grant('fs.write')}
          />
        </span>
      </div>
    </div>
  );
}
