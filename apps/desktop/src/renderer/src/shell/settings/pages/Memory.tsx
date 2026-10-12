/**
 * The Memory page: the switch that turns memory off for every agent, the
 * switch per app that gives its agent the user-wide store, to read and
 * keep notes in outside projects, and every store's files for the
 * person to read, edit, delete and undo, each store named by its app and
 * its project.
 */
import { Fragment, useCallback, useEffect, useState } from 'react';
import type { AppRecord, MemoryState, MemoryStore, ProjectRecord } from '@hearthscale/contract';
import {
  Button,
  ListRow,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  ShellTextSheet,
  ToggleRow,
  TrashGlyph,
  sizeWords,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { usePlatformEvent } from '../../../events.ts';
import { settingChanged } from '../../telemetry.ts';
import { problemWords } from '../../words.ts';

/** Whether an app's agent names the memory root, so its switch for the
 *  person's user-wide notes shows. */
export const remembers = (a: AppRecord): boolean =>
  a.state === 'enabled' && a.manifest.agent?.roots?.includes('memory') === true;

/** A store's name in words: the app and the project, or the app's notes
 *  outside projects. */
function storeWords(store: MemoryStore, apps: AppRecord[], projects: ProjectRecord[]): string {
  const app = apps.find((a) => a.id === store.app)?.manifest.name ?? store.app;
  if (!store.project) return `${app}, outside projects`;
  const project = projects.find((p) => p.id === store.project)?.name ?? 'a deleted project';
  return `${app}, ${project}`;
}

export function MemoryPage({ apps }: { apps: AppRecord[] }) {
  const [state, setState] = useState<MemoryState | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [editing, setEditing] = useState<{ store: MemoryStore; name: string; text: string } | null>(
    null,
  );
  const [doomed, setDoomed] = useState<{ store: MemoryStore; name: string } | null>(null);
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
  usePlatformEvent(['root.changed', 'project.changed'], refresh);
  const act = (work: () => Promise<unknown>) => {
    setNotice(null);
    void work()
      .then(refresh)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  if (!state) return null;

  const rememberers = apps.filter(remembers);

  return (
    <>
      <SettingsSection first>Memory</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="memory-switch"
          title="Agents keep notes between conversations"
          help="It covers every agent. While it is off, agents have no memory tool to save a note with."
          sub={
            state.enabled
              ? 'On: an agent with a memory reads its notes when a conversation starts, and saves what it learns.'
              : 'Off: no agent reads or saves notes. The notes below stay as they are.'
          }
          on={state.enabled}
          onFlip={() =>
            act(async () => {
              await client.memory.setEnabled(!state.enabled);
              settingChanged({ setting: 'memory', value: !state.enabled });
            })
          }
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
                sub="The agent reads them and keeps its notes here; you write here too."
                on={state.userWide.includes(a.id)}
                onFlip={() =>
                  act(async () => {
                    const on = !state.userWide.includes(a.id);
                    await client.memory.setUserWide(a.id, on);
                    settingChanged({ setting: 'memory_user_wide', value: on });
                  })
                }
              />
            ))}
          </SettingsCard>
        </>
      )}

      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      {state.stores.length === 0 && (
        <>
          <SettingsSection>Notes</SettingsSection>
          <SettingsCard>
            <SettingsNote>No notes have been written yet.</SettingsNote>
          </SettingsCard>
        </>
      )}
      {state.stores.map((store) => (
        <Fragment key={`${store.app}/${store.scope}`}>
          <SettingsSection>{storeWords(store, apps, projects)}</SettingsSection>
          <SettingsCard>
            {store.scope === 'user' && !store.files.some((file) => file.name === 'index.md') ? (
              <ListRow
                title="Your notes"
                sub="One line per fact. The agent reads them when a conversation outside a project starts."
                actions={
                  <Button onClick={() => setEditing({ store, name: 'index.md', text: '' })}>
                    Write notes
                  </Button>
                }
              />
            ) : (
              store.files.length === 0 && <SettingsNote>No notes yet.</SettingsNote>
            )}
            {store.files.map((file) => (
              <ListRow
                key={file.name}
                title={file.name}
                sub={`${sizeWords(file.bytes)}, changed ${new Date(file.updatedAt).toLocaleString()}`}
                actions={
                  <>
                    <Button
                      onClick={() =>
                        act(async () => {
                          const text = await client.memory.read(store.app, store.scope, file.name);
                          setEditing({ store, name: file.name, text });
                        })
                      }
                    >
                      Edit
                    </Button>
                    {file.previous && (
                      <Button
                        onClick={() =>
                          act(() => client.memory.undo(store.app, store.scope, file.name))
                        }
                      >
                        Undo last change
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      icon={<TrashGlyph size={13} />}
                      onClick={() => setDoomed({ store, name: file.name })}
                    >
                      Delete
                    </Button>
                  </>
                }
              />
            ))}
          </SettingsCard>
        </Fragment>
      ))}

      {doomed && (
        <ShellConfirm
          title={`Delete ${doomed.name}?`}
          body={`The note leaves ${storeWords(doomed.store, apps, projects)} for good.`}
          action="Delete"
          onConfirm={() => {
            const { store, name } = doomed;
            setDoomed(null);
            act(() => client.memory.delete(store.app, store.scope, name));
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
      {editing && (
        <ShellTextSheet
          title={`${editing.name} in ${storeWords(editing.store, apps, projects)}`}
          hint="The agent reads index.md at the start of a conversation and the other files when their line matters."
          placeholder=""
          initial={editing.text}
          action="Save"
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
