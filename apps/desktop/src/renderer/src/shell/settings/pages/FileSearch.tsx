/**
 * The File search page: the places of the device's index, a folder or
 * the whole device, each with how far the index has read it (its files,
 * their words, their meanings, the pages with no text and the files it
 * could not read, with why), and the model the meanings come from with
 * the Server that runs it. The page reads the status again on each
 * `index.changed`.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AppRecord, IndexPlaceStatus, IndexStatus, IndexUnread } from '@hearthscale/contract';
import {
  anchorFrom,
  Button,
  FactRow,
  FolderGlyph,
  InfoRow,
  ListRow,
  MenuSurface,
  MItem,
  PlusGlyph,
  SettingControls,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  StatusWord,
  ThisDeviceGlyph,
  TrashGlyph,
  useFloatingTips,
  type MenuAnchor,
  type StatusTone,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { usePlatformEvent } from '../../../events.ts';
import { listed, placeName, problemWords } from '../../words.ts';

/** A count and its noun, the count grouped as the person's language
 *  groups digits. */
const counted = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** A path inside a place, from the place's folder. */
function within(place: { path?: string }, path: string): string {
  const root = place.path?.replace(/[\\/]+$/, '');
  return root && path.startsWith(root) ? path.slice(root.length + 1) : path;
}

/** A state in a few words, with its reason in a tooltip where it has one. */
function Word({
  tone,
  live,
  tip,
  children,
}: {
  tone: StatusTone;
  live?: boolean;
  tip?: string;
  children: string;
}) {
  const { hover, tip: shown } = useFloatingTips()('word', tip);
  const word = (
    <StatusWord tone={tone} live={live === true}>
      {children}
    </StatusWord>
  );
  return tip ? (
    <span tabIndex={0} aria-label={`${children}: ${tip}`} {...hover}>
      {word}
      {shown}
    </span>
  ) : (
    word
  );
}

/** What the index does now, across every place; a pause shows only while
 *  something is left to read. */
function nowWords(status: IndexStatus): ReactNode {
  const working =
    Boolean(status.reading) ||
    status.places.some((s) => s.scanning || s.waiting > 0 || s.meanings < s.passages);
  if (!working) return <Word tone="ok">Up to date</Word>;
  if (status.paused === 'chat') return <Word tone="dim">Paused while a reply is written</Word>;
  if (status.paused === 'battery') {
    return <Word tone="dim">Paused while the device runs on battery</Word>;
  }
  if (status.paused === 'battery-saver') {
    return <Word tone="dim">Paused while battery saver is on</Word>;
  }
  if (status.reading) {
    return (
      <Word tone="info" live>
        {`Reading ${status.reading.slice(Math.max(status.reading.lastIndexOf('/'), status.reading.lastIndexOf('\\')) + 1)}`}
      </Word>
    );
  }
  const { unavailable } = status.meanings;
  if (unavailable !== undefined && status.places.some((s) => s.meanings < s.passages)) {
    return (
      <Word tone="warn" tip={unavailable}>
        Waiting for the meanings model
      </Word>
    );
  }
  return (
    <Word tone="info" live>
      Working
    </Word>
  );
}

/** The model the meanings come from, or why none is made. */
function meaningsWords(status: IndexStatus): ReactNode {
  const { model, unavailable } = status.meanings;
  if (unavailable !== undefined) {
    return (
      <Word tone="warn" tip={unavailable}>
        Waiting
      </Word>
    );
  }
  return model ?? <Word tone="dim">None yet</Word>;
}

function filesWords(s: IndexPlaceStatus): ReactNode {
  if (!s.scanning) return counted(s.files, 'file');
  return (
    <Word tone="info" live>
      {s.files === 0 ? 'Finding files' : `Finding files, ${counted(s.files, 'file')} so far`}
    </Word>
  );
}

function wordsWords(s: IndexPlaceStatus, paused: boolean): ReactNode {
  const total = s.read + s.waiting;
  if (s.waiting === 0 && !s.scanning) {
    return total === 0 ? <Word tone="dim">No files with words</Word> : <Word tone="ok">Ready</Word>;
  }
  if (total === 0) return <Word tone="dim">Waiting for the files</Word>;
  return (
    <Word tone="info" live={!paused}>
      {`${s.read.toLocaleString()} of ${counted(total, 'file')}`}
    </Word>
  );
}

function meaningWords(s: IndexPlaceStatus, status: IndexStatus): ReactNode {
  if (s.passages === 0) return <Word tone="dim">Waiting for the words</Word>;
  if (s.meanings >= s.passages) return <Word tone="ok">Ready</Word>;
  const share = `${s.meanings.toLocaleString()} of ${counted(s.passages, 'passage')}`;
  if (status.meanings.unavailable !== undefined) {
    return (
      <Word tone="warn" tip={status.meanings.unavailable}>
        {share}
      </Word>
    );
  }
  return (
    <Word tone="info" live={status.paused === undefined}>
      {share}
    </Word>
  );
}

/** One place's card: what the index found and read there, the files it
 *  could not read on request, and the actions on the place. */
function PlaceCard({
  s,
  status,
  apps,
  onRemove,
  onFailed,
}: {
  s: IndexPlaceStatus;
  status: IndexStatus;
  apps: AppRecord[];
  onRemove: () => void;
  onFailed: (words: string) => void;
}) {
  const { place } = s;
  const [unread, setUnread] = useState<IndexUnread[] | null>(null);
  const [showing, setShowing] = useState(false);
  const notRead = s.unread + s.cloud;
  const readUnread = useCallback(() => {
    void client.index.unread(place.id).then(setUnread, (e: unknown) => onFailed(problemWords(e)));
  }, [place.id]);
  useEffect(() => {
    if (showing) readUnread();
  }, [showing, readUnread, notRead, s.blank]);
  const asked = place.apps.map((id) => apps.find((a) => a.id === id)?.manifest.name ?? id);
  return (
    <>
      <SettingsSection
        action={
          <Button variant="danger" icon={<TrashGlyph size={13} />} onClick={onRemove}>
            Remove
          </Button>
        }
      >
        {placeName(place)}
      </SettingsSection>
      <SettingsCard>
        <ListRow
          id={`place-${place.id}`}
          mark={
            place.path === undefined ? <ThisDeviceGlyph size={16} /> : <FolderGlyph size={16} />
          }
          title={place.path ?? 'Every fixed drive'}
        />
        {asked.length > 0 && (
          <InfoRow
            title="Added by"
            value={place.person ? `You and ${listed(asked)}` : listed(asked)}
          />
        )}
        <InfoRow title="Files" value={filesWords(s)} />
        <InfoRow title="Words" value={wordsWords(s, status.paused !== undefined)} />
        <InfoRow title="Meanings" value={meaningWords(s, status)} />
        {s.blank > 0 && (
          <InfoRow
            title="Pages with no text"
            value={
              <SettingControls>
                {counted(s.blank, 'page')}
                <SettingsButton
                  label="Read pages"
                  tip="Read the words on these pages with the vision model on the Server. Without a graphics card, this takes a while."
                  onClick={() =>
                    void client.index
                      .readPages(place.id)
                      .catch((e: unknown) => onFailed(problemWords(e)))
                  }
                />
              </SettingControls>
            }
          />
        )}
        {(notRead > 0 || s.blank > 0) && (
          <InfoRow
            title="Files not read in full"
            value={
              <SettingsButton
                label={showing ? 'Hide' : 'Show'}
                onClick={() => setShowing((on) => !on)}
              />
            }
          />
        )}
        {showing &&
          unread?.map((file) => (
            <InfoRow key={file.path} title={within(place, file.path)} value={file.reason} />
          ))}
      </SettingsCard>
    </>
  );
}

export function FileSearchPage({ apps }: { apps: AppRecord[] }) {
  const [status, setStatus] = useState<IndexStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [addingDevice, setAddingDevice] = useState(false);
  const [doomed, setDoomed] = useState<IndexPlaceStatus | null>(null);
  const refresh = useCallback(() => {
    void client.index.status().then(setStatus, (e: unknown) => setNotice(problemWords(e)));
  }, []);
  useEffect(refresh, [refresh]);
  usePlatformEvent(['index.changed'], refresh);
  const act = (work: () => Promise<unknown>) => {
    setNotice(null);
    void work()
      .then(refresh)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const addFolder = async () => {
    setMenu(null);
    const path = await window.hearthscale.pickFolder();
    if (path) act(() => client.index.add({ kind: 'folder', path }));
  };
  if (!status) return notice ? <SettingsNote tone="bad">{notice}</SettingsNote> : null;
  const device = status.places.some((s) => s.place.kind === 'device');

  return (
    <>
      <SettingsSection
        first
        action={
          <>
            <Button
              data-row="add-place"
              icon={<PlusGlyph size={13} />}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              onClick={(e) => {
                const next = anchorFrom('add-place', e);
                setMenu((current) => (current ? null : next));
              }}
            >
              Add
            </Button>
            {menu && (
              <MenuSurface keyboard anchor={menu} onDismiss={() => setMenu(null)}>
                <MItem
                  icon={<FolderGlyph size={14} />}
                  label="Folder…"
                  onClick={() => void addFolder()}
                />
                {!device && (
                  <MItem
                    icon={<ThisDeviceGlyph size={14} />}
                    label="This device…"
                    onClick={() => {
                      setMenu(null);
                      setAddingDevice(true);
                    }}
                  />
                )}
              </MenuSurface>
            )}
          </>
        }
      >
        File search
      </SettingsSection>
      <SettingsCard>
        {status.places.length === 0 ? (
          <SettingsNote id="places">
            Add a folder or this device, and agents can search the files in it.
          </SettingsNote>
        ) : (
          <>
            <FactRow label="Status" value={nowWords(status)} />
            <FactRow label="Meanings model" value={meaningsWords(status)} />
            {status.meanings.server && <FactRow label="Server" value={status.meanings.server} />}
            {status.meanings.switching && (
              <FactRow
                label="Changing to"
                value={
                  <Word tone="info" live>
                    {`${status.meanings.switching.model}, ${status.meanings.switching.done.toLocaleString()} of ${counted(status.meanings.switching.total, 'passage')}`}
                  </Word>
                }
              />
            )}
          </>
        )}
      </SettingsCard>
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      {status.places.map((s) => (
        <PlaceCard
          key={s.place.id}
          s={s}
          status={status}
          apps={apps}
          onRemove={() => setDoomed(s)}
          onFailed={setNotice}
        />
      ))}

      {addingDevice && (
        <ShellConfirm
          title="Search every file on this device?"
          body="Adding this device includes every fixed drive, except system and program folders, caches, hidden files and folders, dependency and build folders, and the folders that hold passwords and browser profiles. The first pass can take hours."
          action="Add this device"
          tone="primary"
          icon={<ThisDeviceGlyph size={13} />}
          onConfirm={() => {
            setAddingDevice(false);
            act(() => client.index.add({ kind: 'device' }));
          }}
          onCancel={() => setAddingDevice(false)}
        />
      )}
      {doomed && (
        <ShellConfirm
          title={`Remove ${placeName(doomed.place)} from file search?`}
          body="The words and meanings read there are deleted from the index. The files stay where they are."
          action="Remove"
          onConfirm={() => {
            const { id } = doomed.place;
            setDoomed(null);
            act(() => client.index.remove(id));
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
    </>
  );
}
