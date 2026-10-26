/**
 * The Permissions page: the fence with its three tries and its setup
 * step, the level every app follows, what every app may reach with the
 * controls that grant files and folders, the switch that lets paired
 * computers control this one with the computers paired to drive it, the
 * file readers across apps, and what removed apps left behind. Every fact comes from the platform; a change is one call on the
 * client, and the page redraws from the event stream.
 */
import { useCallback, useEffect, useState } from 'react';
import type {
  AppLeftover,
  AppRecord,
  LevelState,
  ReaderClaim,
  RemoteState,
  SandboxReport,
} from '@hearthscale/contract';
import {
  anchorFrom,
  Button,
  DocGlyph,
  EndpointId,
  FactRow,
  FolderGlyph,
  InfoRow,
  ListRow,
  MenuSurface,
  MItem,
  PairedGlyph,
  PlusGlyph,
  SegmentedControl,
  SelectionDialog,
  SettingsNote,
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
import { usePlatformEvent } from '../../../events.ts';
import { AppMark } from '../../AppMark.tsx';
import { settingChanged } from '../../telemetry.ts';
import { listed, plural, problemWords } from '../../words.ts';
import { GrantGroups, holdsFiles } from '../GrantGroups.tsx';
import { LevelRow } from '../LevelRow.tsx';

const FENCE_HELP =
  'What holds a shell command: a fenced command cannot read the keychain or reach Hearthscale, and can still start an app. The fence tries all three once per start.';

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
      setNote(problemWords(e));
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
        reasons.push(`${name} was not granted: ${problemWords(e).replace(/\.$/, '')}.`);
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
  const [claims, setClaims] = useState<ReaderClaim[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useCallback(
    () =>
      void client.readers
        .list()
        .then(setClaims)
        .catch(() => {}),
    [],
  );
  useEffect(refresh, [refresh]);
  usePlatformEvent(['reader.changed', 'grant.changed', 'app.changed'], refresh);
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
            onFlip={() => {
              setProblem(null);
              void (
                claim.promoted
                  ? client.readers.demote(claim.app, claim.extension)
                  : client.readers.promote(claim.app, claim.extension)
              )
                .then(() => settingChanged({ setting: 'file_reader', value: !claim.promoted }))
                .catch((e: unknown) => setProblem(problemWords(e)));
            }}
          />
        );
      })}
      {problem && <SettingsNote tone="bad">{problem}</SettingsNote>}
    </>
  );
}

/** What an absent app still holds, in words. */
function heldWords(row: AppLeftover, pages: Set<string>): string[] {
  return [
    ...(row.appData ? ['its data folder'] : []),
    ...(pages.has(row.id) ? ['what its pages keep'] : []),
    ...(row.grants > 0 ? [plural(row.grants, 'permission')] : []),
    ...(row.secrets > 0 ? [plural(row.secrets, 'secret or sign-in', 'secrets or sign-ins')] : []),
    ...(row.level ? ['its own permission level'] : []),
    ...(row.consent ? ['the record of what you approved'] : []),
  ];
}

/** What removed apps left: nothing here goes until the person deletes it,
 *  so an app whose folder only moved keeps its work. */
function LeftBehind() {
  const [rows, setRows] = useState<AppLeftover[]>([]);
  /** The apps whose pages keep browser data in this client. */
  const [pages, setPages] = useState<Set<string>>(() => new Set());
  const [doomed, setDoomed] = useState<AppLeftover | null>(null);
  /** A failed delete, or the words of a service that did not confirm
   *  that it ended a removed app's sign-in. */
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = useCallback(
    () =>
      void Promise.all([client.apps.leftovers(), window.hearthscale.appStorage.apps()])
        .then(([leftovers, held]) => {
          setPages(new Set(held));
          setRows(leftovers);
        })
        .catch(() => {}),
    [],
  );
  useEffect(refresh, [refresh]);
  usePlatformEvent(['app.changed', 'grant.changed'], refresh);
  if (rows.length === 0 && !notice) return null;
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
          title={row.name ?? <span className="hs-mono">{row.id}</span>}
          sub={`No longer installed. It left ${listed(heldWords(row, pages))}.`}
          actions={
            <Button variant="danger" icon={<TrashGlyph size={13} />} onClick={() => setDoomed(row)}>
              Delete
            </Button>
          }
        />
      ))}
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      {doomed && (
        <ShellConfirm
          title={`Delete what ${doomed.name ?? doomed.id} left behind?`}
          body={`This deletes ${listed(heldWords(doomed, pages))}. It cannot be undone.`}
          action="Delete"
          onConfirm={() => {
            const id = doomed.id;
            setDoomed(null);
            setNotice(null);
            void client.apps
              .removeLeftover(id)
              .then((unrevoked) => {
                setNotice(unrevoked);
                refresh();
              })
              .catch((e: unknown) => setNotice(problemWords(e)));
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

export function PermissionsPage({
  apps,
  reveal,
}: {
  /** The installed apps, which hold the access the page lists. */
  apps: AppRecord[];
  reveal: string | null;
}) {
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [report, setReport] = useState<SandboxReport | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [granting, setGranting] = useState<Granting | null>(null);
  const [offline, setOffline] = useState<boolean | null>(null);

  const refreshLevels = useCallback(
    () =>
      void client.levels
        .get()
        .then(setLevels)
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
    refreshReport();
    void window.hearthscale.views.offline().then(setOffline);
  }, [refreshLevels, refreshReport]);
  const flipOffline = (on: boolean) => {
    setOffline(on);
    settingChanged({ setting: 'views_offline', value: on });
    void window.hearthscale.views.setOffline(on);
  };
  usePlatformEvent(['level.changed'], refreshLevels);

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
      {levels && <LevelRow levels={levels} />}
      {offline !== null && (
        <ToggleRow
          id="views-offline"
          title="Keep app views offline"
          on={offline}
          onFlip={() => flipOffline(!offline)}
        />
      )}

      <GrantGroups
        apps={apps}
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

      <PairedComputers />
      <Readers apps={apps} />
      <LeftBehind />
    </>
  );
}

/** The switch that lets paired computers control this one, the endpoint
 *  id another computer pairs with, and the computers paired to drive this
 *  one, each with its unpairing. */
function PairedComputers() {
  const [state, setState] = useState<RemoteState | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = useCallback(
    () =>
      void client.remote
        .state()
        .then(setState)
        .catch(() => {}),
    [],
  );
  useEffect(refresh, [refresh]);
  usePlatformEvent(['remote.changed'], refresh);
  if (!state) return null;
  const { endpointId } = state;
  const flip = () => {
    const on = !state.on;
    setBusy(true);
    setNotice(null);
    void client.remote
      .setOn(on)
      .then((next) => {
        setState(next);
        settingChanged({ setting: 'remote_control', value: on });
      })
      .catch((e: unknown) => {
        setNotice(problemWords(e));
        refresh();
      })
      .finally(() => setBusy(false));
  };
  return (
    <>
      <SettingsSection>
        <span data-row="paired">Paired computers</span>
      </SettingsSection>
      <ToggleRow
        id="remote-control"
        title="Let paired computers control this computer"
        help="While this is off, no paired computer controls this one and no pairing card opens. Paired computers stay listed."
        on={state.on}
        {...(!busy && { onFlip: flip })}
      />
      {endpointId && (
        <InfoRow
          id="pair-id"
          title={
            <>
              Endpoint id <EndpointId id={endpointId} />
            </>
          }
          help="Run hearthscale pair with this id on another computer to drive this one from there. You confirm it here. When this computer pairs with another, the card there shows this id."
          value={
            <Button
              onClick={() => {
                void navigator.clipboard.writeText(endpointId);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          }
        />
      )}
      {state.problem && <SettingsNote tone="bad">{state.problem}</SettingsNote>}
      {state.paired.map((computer) => (
        <ListRow
          key={computer.endpointId}
          id={`paired:${computer.endpointId.slice(0, 8)}`}
          mark={<PairedGlyph size={16} />}
          title={
            <>
              {computer.name} <EndpointId id={computer.endpointId} />
            </>
          }
          actions={
            <Button
              variant="danger"
              icon={<TrashGlyph size={13} />}
              onClick={() => {
                setNotice(null);
                void client.remote
                  .unpair(computer.endpointId)
                  .catch((e: unknown) => setNotice(problemWords(e)));
              }}
            >
              Unpair
            </Button>
          }
        />
      ))}
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
    </>
  );
}
