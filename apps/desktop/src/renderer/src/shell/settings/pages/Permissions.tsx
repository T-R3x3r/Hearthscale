/**
 * The Permissions page: the fence with its three tries and its setup
 * step, the level every app follows, what every app may reach with the
 * controls that grant files and folders, the file readers across apps,
 * and what removed apps left behind. Every fact comes from the platform;
 * a change is one call on the client, and the page redraws from the event
 * stream.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppLeftover,
  AppRecord,
  LevelState,
  ReaderClaim,
  SandboxReport,
} from '@hearthscale/contract';
import {
  anchorFrom,
  Button,
  DocGlyph,
  FactRow,
  FolderGlyph,
  InfoRow,
  ListRow,
  MenuSurface,
  MItem,
  PlusGlyph,
  SegmentedControl,
  SelectionDialog,
  SettingsSection,
  ShellConfirm,
  StatusWord,
  ToggleRow,
  TrashGlyph,
  UiIcon,
  type MenuAnchor,
  type StatusTone,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';
import { AppMark } from '../../AppMark.tsx';
import { GrantGroups, holdsFiles } from '../GrantGroups.tsx';
import { LevelRow } from '../LevelRow.tsx';

const FENCE_HELP =
  'What holds a shell command: a fenced command cannot read the keychain or reach Hearthscale. The fence tries both once per start.';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The words of a list: "a, b and c". */
const listWords = (parts: string[]) =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

type Try = { tone: StatusTone; words: string };

const BLOCK_TRY: Record<SandboxReport['tries']['keychain'], Try> = {
  blocked: { tone: 'ok', words: 'Blocked' },
  reachable: { tone: 'bad', words: 'Not blocked' },
  untested: { tone: 'dim', words: 'Not tried' },
};

const RUN_TRY: Record<SandboxReport['tries']['node'], Try> = {
  ran: { tone: 'ok', words: 'Works' },
  failed: { tone: 'bad', words: 'Fails' },
  untested: { tone: 'dim', words: 'Not tried' },
};

/** The fence's state in its words, the three tries as rows, and the one
 *  elevated step on Windows while the fence is not enforced. */
function Fence({ report, onSetUp }: { report: SandboxReport; onSetUp: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const setUp = async () => {
    setBusy(true);
    try {
      const outcome = await client.sandbox.setup();
      setNote(
        outcome.cancelled
          ? outcome.status
          : `${outcome.status} A restart of Hearthscale applies it.`,
      );
      onSetUp();
    } catch (e) {
      setNote(message(e));
    } finally {
      setBusy(false);
    }
  };
  const fact = (label: string, t: Try) => (
    <FactRow label={label} value={<StatusWord tone={t.tone}>{t.words}</StatusWord>} />
  );
  return (
    <>
      <InfoRow
        id="sandbox"
        title={report.status}
        help={FENCE_HELP}
        {...(note && { sub: note })}
        value={
          !report.enforced && window.hearthscale.platformName === 'win32' ? (
            <Button variant="primary" disabled={busy} onClick={() => void setUp()}>
              {busy ? 'Waiting for the administrator prompt…' : 'Set up (administrator)'}
            </Button>
          ) : null
        }
      />
      {fact('Reads the keychain', BLOCK_TRY[report.tries.keychain])}
      {fact('Reaches Hearthscale', BLOCK_TRY[report.tries.port])}
      {fact('Starts an app', RUN_TRY[report.tries.node])}
    </>
  );
}

/** Files or a folder the person picked, and the apps that may open them,
 *  read only or read and write. Each grant carries its label in words. */
function GrantDialog({
  paths,
  apps,
  preselected,
  onClose,
}: {
  paths: string[];
  apps: AppRecord[];
  preselected: string[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(preselected);
  const [mode, setMode] = useState<'read' | 'write'>('read');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = apps
    .filter((a) => holdsFiles(a) && (a.state === 'enabled' || preselected.includes(a.id)))
    .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
  const grant = async () => {
    setBusy(true);
    setError(null);
    const words = mode === 'write' ? 'Read and write' : 'Read only';
    const failed: string[] = [];
    const reasons: string[] = [];
    for (const id of selected) {
      try {
        for (const path of paths) {
          await client.grants.add({
            principal: { kind: 'app', id },
            right: mode === 'write' ? 'fs.write' : 'fs.read',
            subject: path,
            label: `${words}: ${path}`,
          });
        }
      } catch (e) {
        failed.push(id);
        const name = apps.find((a) => a.id === id)?.manifest.name ?? id;
        reasons.push(`${name} was not granted: ${message(e).replace(/\.$/, '')}.`);
      }
    }
    setBusy(false);
    if (failed.length === 0) onClose();
    else {
      setSelected(failed);
      setError(reasons.join(' '));
    }
  };
  return (
    <SelectionDialog
      title="Grant access"
      description={<span className="hs-mono">{paths.join('\n')}</span>}
      options={options.map((a) => ({
        id: a.id,
        name: a.manifest.name,
        icon: <AppMark app={a} size={20} />,
      }))}
      selected={selected}
      onChange={setSelected}
      action="Grant access"
      onSubmit={() => void grant()}
      onCancel={onClose}
      busy={busy}
      emptyMessage="No enabled app works with files."
      error={error}
    >
      <SegmentedControl
        label="Access"
        value={mode}
        options={[
          { value: 'read', label: 'Read only' },
          { value: 'write', label: 'Read and write' },
        ]}
        onChange={setMode}
        disabled={busy}
      />
    </SelectionDialog>
  );
}

/** Every file format an app reads for the read tool, across apps, with
 *  the switch that lets its reader serve every app. */
function Readers({ apps }: { apps: AppRecord[] }) {
  const subscribe = useContext(PlatformEvents);
  const [claims, setClaims] = useState<ReaderClaim[]>([]);
  const refresh = useCallback(
    () =>
      void client.readers
        .list()
        .then(setClaims)
        .catch(() => {}),
    [],
  );
  useEffect(refresh, [refresh]);
  useEffect(
    () =>
      subscribe((event) => {
        if (
          event.type === 'reader.changed' ||
          event.type === 'grant.changed' ||
          event.type === 'app.changed'
        ) {
          refresh();
        }
      }),
    [subscribe, refresh],
  );
  const nameOf = (id: string) => apps.find((a) => a.id === id)?.manifest.name ?? id;
  const sorted = [...claims].sort(
    (a, b) => a.extension.localeCompare(b.extension) || nameOf(a.app).localeCompare(nameOf(b.app)),
  );
  return (
    <>
      <SettingsSection>
        <span data-row="readers">File readers</span>
      </SettingsSection>
      {sorted.length === 0 && (
        <InfoRow title="No installed app reads other file formats." value={null} />
      )}
      {sorted.map((claim) => {
        const name = nameOf(claim.app);
        return (
          <ToggleRow
            key={`${claim.app}/${claim.extension}`}
            id={`reader:${claim.app}/${claim.extension}`}
            title={`${name} reads ${claim.extension} files`}
            sub={claim.promoted ? 'For every app' : 'For itself only'}
            on={claim.promoted}
            onFlip={() =>
              void (
                claim.promoted
                  ? client.readers.demote(claim.app, claim.extension)
                  : client.readers.promote(claim.app, claim.extension)
              ).catch(() => {})
            }
          />
        );
      })}
    </>
  );
}

/** What an absent app still holds, in words. */
function heldWords(row: AppLeftover): string[] {
  return [
    ...(row.appData ? ['its data folder'] : []),
    ...(row.grants > 0 ? [`${row.grants} permission${row.grants === 1 ? '' : 's'}`] : []),
    ...(row.level ? ['its own permission level'] : []),
    ...(row.consent ? ['the record of what you approved'] : []),
  ];
}

/** What removed apps left: nothing here goes until the person deletes it,
 *  so an app whose folder only moved keeps its work. */
function LeftBehind() {
  const subscribe = useContext(PlatformEvents);
  const [rows, setRows] = useState<AppLeftover[]>([]);
  const [doomed, setDoomed] = useState<AppLeftover | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(
    () =>
      void client.apps
        .leftovers()
        .then(setRows)
        .catch(() => {}),
    [],
  );
  useEffect(refresh, [refresh]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'app.changed' || event.type === 'grant.changed') refresh();
      }),
    [subscribe, refresh],
  );
  if (rows.length === 0) return null;
  return (
    <>
      <SettingsSection>
        <span data-row="left-behind">Left behind</span>
      </SettingsSection>
      {rows.map((row) => (
        <ListRow
          key={row.id}
          id={`leftover:${row.id}`}
          mark={<UiIcon name="app" size={16} />}
          title={<span className="hs-mono">{row.id}</span>}
          sub={`No longer installed. It left ${listWords(heldWords(row))}.`}
          actions={
            <Button
              size="sm"
              variant="danger"
              icon={<TrashGlyph size={13} />}
              onClick={() => setDoomed(row)}
            >
              Delete
            </Button>
          }
        />
      ))}
      {error && (
        <p className="hs-settings-note hs-model-error" role="alert">
          {error}
        </p>
      )}
      {doomed && (
        <ShellConfirm
          title={`Delete what ${doomed.id} left behind?`}
          body={`This deletes ${listWords(heldWords(doomed))}. It cannot be undone.`}
          action="Delete"
          onConfirm={() => {
            const id = doomed.id;
            setDoomed(null);
            setError(null);
            void client.apps
              .removeLeftover(id)
              .then(refresh)
              .catch((e: unknown) => setError(message(e)));
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
    </>
  );
}

/** The files or folder picked, and the apps the grant starts with. */
interface Granting {
  paths: string[];
  apps: string[];
}

export function PermissionsPage({ reveal }: { reveal: string | null }) {
  const subscribe = useContext(PlatformEvents);
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [report, setReport] = useState<SandboxReport | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [granting, setGranting] = useState<Granting | null>(null);

  const refreshLevels = useCallback(
    () =>
      void client.levels
        .get()
        .then(setLevels)
        .catch(() => {}),
    [],
  );
  const refreshApps = useCallback(
    () =>
      void client.apps
        .list()
        .then(setApps)
        .catch(() => {}),
    [],
  );
  const refreshReport = useCallback(
    () =>
      void client
        .hello()
        .then((hello) => setReport(hello.sandbox))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    refreshLevels();
    refreshApps();
    refreshReport();
  }, [refreshLevels, refreshApps, refreshReport]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'level.changed') refreshLevels();
        if (event.type === 'app.changed') refreshApps();
      }),
    [subscribe, refreshLevels, refreshApps],
  );

  const pick = async (kind: 'files' | 'folder', preselected: string[]) => {
    setMenu(null);
    const paths =
      kind === 'files'
        ? await window.hearthscale.pickFiles()
        : [await window.hearthscale.pickFolder()].filter((p): p is string => p !== null);
    if (paths.length > 0) setGranting({ paths, apps: preselected });
  };

  return (
    <>
      <SettingsSection first>The fence</SettingsSection>
      {report && <Fence report={report} onSetUp={refreshReport} />}
      {levels && (
        <LevelRow
          levels={levels}
          onChange={(level) =>
            void client.levels
              .set(undefined, level)
              .then(setLevels)
              .catch(() => {})
          }
        />
      )}

      <GrantGroups
        reveal={reveal}
        onGrantFolder={(app) => void pick('folder', [app])}
        action={
          <>
            <Button
              data-row="grant"
              icon={<PlusGlyph size={13} />}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              onClick={(e) => {
                const next = anchorFrom('grant', e);
                setMenu((current) => (current ? null : next));
              }}
            >
              Grant access
            </Button>
            {menu && (
              <MenuSurface keyboard anchor={menu} onDismiss={() => setMenu(null)}>
                <MItem
                  icon={<DocGlyph size={14} />}
                  label="File"
                  onClick={() => void pick('files', [])}
                />
                <MItem
                  icon={<FolderGlyph size={14} />}
                  label="Folder"
                  onClick={() => void pick('folder', [])}
                />
              </MenuSurface>
            )}
          </>
        }
      />
      {granting && (
        <GrantDialog
          paths={granting.paths}
          apps={apps}
          preselected={granting.apps}
          onClose={() => setGranting(null)}
        />
      )}

      <Readers apps={apps} />
      <LeftBehind />
    </>
  );
}
