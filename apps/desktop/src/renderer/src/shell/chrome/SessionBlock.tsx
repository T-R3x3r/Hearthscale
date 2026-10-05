/**
 * An app's projects and conversations at the left of its tab: the
 * sidebar's block of that one app. A row opens its conversation in the
 * tab, and the app row's `+` starts a new one there.
 */
import { client } from '../../platform.ts';
import { useShell } from '../context.ts';
import { Sidebar } from '../Sidebar.tsx';

export function SessionBlock({ app, tab }: { app: string; tab: string }) {
  const shell = useShell();
  const { sessions, running, unread, projects } = shell.platform;
  const { setSdrag } = shell.frame;
  const { workspace } = shell;
  const {
    children,
    selected,
    clickSession,
    selectOnly,
    dropSessions,
    archiveSelection,
    selectedIds,
    shellApps,
    openLists,
    setOpenLists,
    openApp,
    openProjects,
    setOpenProjects,
    clickProject,
  } = shell.sessions;
  const {
    menu,
    menuTarget,
    openMenu,
    setDeleting,
    renaming,
    setRenaming,
    renamingProject,
    setRenamingProject,
    creatingProject,
    setCreatingProject,
  } = shell.menus;
  const { needsYou } = shell.asks;
  const shown = shellApps.find((a) => a.id === app);
  const held = workspace.state.tabs[tab];
  if (!shown || held?.kind !== 'app') return null;
  // The block holds one app, so its list stands open until the person
  // folds it.
  const open = openLists[app] ?? true;
  return (
    <Sidebar
      apps={[shown]}
      sessions={sessions}
      helpers={children}
      selectedSession={held.session}
      selected={selected}
      onSessionClick={(id, mods, order) => {
        if (mods.shift || mods.ctrl) {
          clickSession(id, mods, order);
          return;
        }
        selectOnly(id);
        workspace.showSession(tab, id);
      }}
      onSelectRow={selectOnly}
      onDragging={setSdrag}
      onDrop={(ids, target) => void dropSessions(ids, target)}
      onSelectionMove={(id, e) => openMenu('move', id, e)}
      onSelectionArchive={archiveSelection}
      onSelectionDelete={() => setDeleting(selectedIds())}
      running={running}
      unread={unread}
      waiting={needsYou}
      renaming={renaming}
      onRename={(id, title) => {
        setRenaming(null);
        void client.sessions.patch(id, { title });
      }}
      onRenameCancel={() => setRenaming(null)}
      onPin={(id, pinned) => void client.sessions.patch(id, { pinned })}
      selectedApp={app}
      openLists={{ ...openLists, [app]: open }}
      menuApp={menu?.key === 'app' ? menuTarget : null}
      menuSession={menu?.key === 'session' ? menuTarget : null}
      onToggleList={(id) => setOpenLists((m) => ({ ...m, [id]: !(m[id] ?? true) }))}
      onOpenApp={openApp}
      onAppMenu={(id, e) => openMenu('app', id, e)}
      onNewSession={(_, project) => workspace.newSession(tab, project ?? undefined)}
      onNewChoice={(id, e) => openMenu('new', id, e)}
      onSessionMenu={(id, e) => openMenu('session', id, e)}
      projects={projects}
      openProjects={openProjects}
      onProjectClick={clickProject}
      onOpenProject={(id) => setOpenProjects((m) => ({ ...m, [id]: true }))}
      menuProject={menu?.key === 'project' ? menuTarget : null}
      onProjectMenu={(id, e) => openMenu('project', id, e)}
      renamingProject={renamingProject}
      onRenameProject={(id, name) => {
        setRenamingProject(null);
        void client.projects.patch(id, { name }).catch(() => {});
      }}
      onRenameProjectCancel={() => setRenamingProject(null)}
      creatingProject={creatingProject}
      onCreateProject={(id, name) => {
        setCreatingProject(null);
        void client.projects
          .create(id, name)
          .then((p) => setOpenProjects((m) => ({ ...m, [p.id]: true })))
          .catch(() => {});
      }}
      onCreateProjectCancel={() => setCreatingProject(null)}
    />
  );
}
