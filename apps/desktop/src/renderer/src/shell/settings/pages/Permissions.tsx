/** The sandbox, permission levels and durable access grants. */
import { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppLeftover, SandboxCapabilities } from '@hearthscale/contract';
import {
  PlusGlyph,
  anchorFrom,
  MenuSurface,
  MItem,
  type MenuAnchor,
  PERMISSION_LEVEL_LABELS,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  ShellConfirm,
  TrashGlyph,
} from '@hearthscale/ui';
import { docsUrl } from '../../docs.ts';
import { formatBytes } from '../format.ts';
import {
  getHello,
  listLeftovers,
  listReaderClaims,
  promoteReader,
  removeLeftover,
  type ReaderClaim,
} from '../../../api.ts';
import { sandboxEnforced, useLevels } from '../../../levels.ts';
import { PlatformEvents, usePlatformEvent } from '../../../events.ts';
import { GrantGroups } from '../GrantGroups.tsx';
import { LevelRow } from '../LevelRow.tsx';
import { SandboxCard } from '../SandboxCard.tsx';
import { FileGrantDialog } from '../FileGrantDialog.tsx';

export function PermissionsPage({ reveal }: { reveal: string | null }) {
  const { levels, set } = useLevels(useContext(PlatformEvents));
  const [pickerMenu, setPickerMenu] = useState<MenuAnchor | null>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [granted, setGranted] = useState(0);
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null>(null);

  const refresh = () => {
    void getHello()
      .then((hello) => setSandbox(hello.sandbox ?? null))
      .catch(() => {});
  };
  useEffect(refresh, []);

  const pick = async (kind: 'folder' | 'files') => {
    setPickerMenu(null);
    if (picking) return;
    setPicking(true);
    setPickError(null);
    try {
      setPaths(await window.hearthscale.pick(kind));
    } catch (error) {
      setPickError(error instanceof Error ? error.message : String(error));
    } finally {
      setPicking(false);
    }
  };

  const enforced = sandboxEnforced(sandbox);

  return (
    <>
      <SettingsSection first>The sandbox</SettingsSection>
      {sandbox && (
        <SandboxCard
          sandbox={sandbox}
          onSetUp={refresh}
          helpOpen={() => void window.hearthscale.openExternal(docsUrl('permissions', 'sandbox'))}
        />
      )}

      {levels && (
        <LevelRow
          levels={levels}
          enforced={enforced}
          onChange={(l) => set(undefined, l)}
          helpOpen={() => void window.hearthscale.openExternal(docsUrl('permissions', 'level'))}
        />
      )}

      <GrantGroups
        key={granted}
        reveal={reveal}
        action={
          <span data-row="grant" className="hs-settings-section-action">
            <SettingsButton
              icon={<PlusGlyph size={13} />}
              label="Grant access"
              onClick={(event) => {
                const next = anchorFrom('grant', event);
                setPickerMenu((current) => (current ? null : next));
              }}
            />
            {pickerMenu &&
              createPortal(
                <MenuSurface anchor={pickerMenu} onDismiss={() => setPickerMenu(null)}>
                  <MItem label="File" onClick={() => void pick('files')} />
                  <MItem label="Folder" onClick={() => void pick('folder')} />
                </MenuSurface>,
                pickerMenu.element.closest('.hs-shell')!,
              )}
          </span>
        }
      />
      {pickError && (
        <p role="alert" className="hs-selection-error">
          {pickError}
        </p>
      )}
      {paths.length > 0 && (
        <FileGrantDialog
          paths={paths}
          onChanged={() => setGranted((n) => n + 1)}
          onClose={() => setPaths([])}
        />
      )}

      <ReadersSection />
      <LeftoverSection onRemoved={() => setGranted((n) => n + 1)} />
    </>
  );
}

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
  // An app whose folder has just gone is a leftover the moment the
  // supervisor's watch drops its record, which is after the call that
  // deleted it answered.
  usePlatformEvent('app/changed', refresh);
  if (rows.length === 0) return null;
  return (
    <>
      <SettingsSection>Left behind</SettingsSection>
      {rows.map((row) => {
        const held = [
          row.sessions > 0 &&
            `${row.sessions} conversation${row.sessions === 1 ? '' : 's'} (${formatBytes(row.bytes)})`,
          row.grants > 0 && `${row.grants} grant${row.grants === 1 ? '' : 's'}`,
          row.connectors > 0 && `${row.connectors} connector${row.connectors === 1 ? '' : 's'}`,
          row.data && 'app data',
          row.level && `a permission level of its own (${PERMISSION_LEVEL_LABELS[row.level]})`,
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
              padding: '12px 18px',
            }}
          >
            <span
              style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
            >
              <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{row.id}</span>
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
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

/** Readers serve their own app until promoted to serve every app's reads. */
function ReadersSection() {
  const [claims, setClaims] = useState<ReaderClaim[]>([]);
  const refresh = () => void listReaderClaims().then(setClaims);
  useEffect(refresh, []);

  if (claims.length === 0) return null;
  return (
    <>
      <span data-row="readers" style={{ display: 'contents' }}>
        <SettingsSection>File readers</SettingsSection>
      </span>
      {claims.map((claim) => (
        <div
          key={claim.ext}
          className="hs-setrow"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 18px',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span
              style={{
                fontSize: 'var(--fs-row)',
                color: 'var(--text)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {claim.ext}
            </span>
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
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
