/**
 * The Memory page: the switch that turns memory off for every agent, the
 * user-wide store each app may read, and every store's files for the
 * person to read, edit, delete and undo.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type { AppRecord, MemoryState, MemoryStore, ProjectRecord } from '@hearthscale/contract';
import {
  InfoRow,
  SettingsButton,
  SettingsCard,
  SettingsSection,
  ShellTextSheet,
  ToggleRow,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';

/** A store's name in words: the app and the project, or user-wide. */
function storeWords(store: MemoryStore, apps: AppRecord[], projects: ProjectRecord[]): string {
  const app = apps.find((a) => a.id === store.app)?.manifest.name ?? store.app;
  if (!store.project) return `${app}, for every project`;
  const project = projects.find((p) => p.id === store.project)?.name ?? 'a deleted project';
  return `${app}, ${project}`;
}

export function MemoryPage({ apps }: { apps: AppRecord[] }) {
  const subscribe = useContext(PlatformEvents);
  const [state, setState] = useState<MemoryState | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [editing, setEditing] = useState<{ store: MemoryStore; name: string; text: string } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = useCallback(() => {
    void client.memory
      .get()
      .then(setState)
      .catch(() => {});
    void client.projects
      .list()
      .then(setProjects)
      .catch(() => {});
  }, []);
  useEffect(refresh, [refresh]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'root.changed' || event.type === 'project.changed') refresh();
      }),
    [subscribe, refresh],
  );
  const act = (work: () => Promise<unknown>) => {
    setNotice(null);
    void work()
      .then(refresh)
      .catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
  };
  if (!state) return null;

  /** The apps whose agent names the memory root. */
  const rememberers = apps.filter(
    (a) => a.state === 'enabled' && a.manifest.agent?.roots?.includes('memory'),
  );

  return (
    <>
      <SettingsSection first>Memory</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="memory-switch"
          title="Agents keep notes between conversations"
          sub="Off, no agent gets a memory root: nothing is read and a write is refused."
          on={state.enabled}
          onFlip={() => act(() => client.memory.setEnabled(!state.enabled))}
        />
      </SettingsCard>

      {rememberers.length > 0 && (
        <>
          <SettingsSection>Your user-wide notes</SettingsSection>
          <SettingsCard>
            {rememberers.map((a) => (
              <ToggleRow
                key={a.id}
                id={`memory-user-${a.id}`}
                title={`${a.manifest.name} reads your notes outside projects`}
                sub="Read only for the agent; you write them here."
                on={state.userWide.includes(a.id)}
                onFlip={() =>
                  act(() => client.memory.setUserWide(a.id, !state.userWide.includes(a.id)))
                }
              />
            ))}
          </SettingsCard>
        </>
      )}

      <SettingsSection>Stores</SettingsSection>
      {state.stores.length === 0 && (
        <SettingsCard>
          <span className="hs-setrow hs-settings-note">No notes have been written yet.</span>
        </SettingsCard>
      )}
      {state.stores.map((store) => (
        <SettingsCard key={`${store.app}/${store.scope}`}>
          <InfoRow title={storeWords(store, apps, projects)} sub={store.path} value="" />
          {store.files.length === 0 && <span className="hs-setrow hs-settings-note">Empty.</span>}
          {store.files.map((file) => (
            <div
              key={file.name}
              className="hs-setrow"
              style={{ display: 'flex', alignItems: 'center', gap: 10 }}
            >
              <span
                style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
              >
                <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{file.name}</span>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                  {file.bytes} bytes, changed {new Date(file.updatedAt).toLocaleString()}
                </span>
              </span>
              <SettingsButton
                label="Edit"
                onClick={() =>
                  act(async () => {
                    const text = await client.memory.read(store.app, store.scope, file.name);
                    setEditing({ store, name: file.name, text });
                  })
                }
              />
              {file.previous && (
                <SettingsButton
                  label="Undo last change"
                  onClick={() => act(() => client.memory.undo(store.app, store.scope, file.name))}
                />
              )}
              <SettingsButton
                danger
                label="Delete"
                onClick={() => act(() => client.memory.delete(store.app, store.scope, file.name))}
              />
            </div>
          ))}
        </SettingsCard>
      ))}
      {notice && <span className="hs-setrow hs-settings-note">{notice}</span>}

      {editing && (
        <ShellTextSheet
          title={`${editing.name} in ${storeWords(editing.store, apps, projects)}`}
          hint="The agent reads index.md at the start of a conversation and the other files when their line matters."
          placeholder=""
          initial={editing.text}
          onSave={(text) => {
            const { store, name } = editing;
            setEditing(null);
            act(() => client.memory.write(store.app, store.scope, name, text));
          }}
          onCancel={() => setEditing(null)}
        />
      )}
    </>
  );
}
