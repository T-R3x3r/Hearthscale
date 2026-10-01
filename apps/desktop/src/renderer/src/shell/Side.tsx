/**
 * The side column: the documentation's navigation, Settings' navigation,
 * or the sidebar of apps and conversations.
 */
import { client } from '../platform.ts';
import { useShell } from './context.ts';
import { DocsNav } from './docs/DocsNav.tsx';
import { SettingsNav } from './settings/SettingsNav.tsx';
import { Sidebar } from './Sidebar.tsx';

export function Side() {
  const shell = useShell();
  const { apps, sessions, running, unread, projects } = shell.platform;
  const { collapsed, setSdrag } = shell.frame;
  const {
    docs,
    setDocs,
    settings,
    market,
    manifest,
    docsQuery,
    setDocsQuery,
    closeDocs,
    settingsPages,
    setSettingsPage,
    setSettingsQuery,
    closeSettings,
    openMarket,
  } = shell.modes;
  const {
    children,
    selSession,
    selected,
    clickSession,
    selectOnly,
    dropSessions,
    setAppOrder,
    archiveSelection,
    selectedIds,
    selAppId,
    shellApps,
    openLists,
    setOpenLists,
    openApp,
    newSession,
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
  return (
    <div className="hs-side">
      {docs ? (
        <DocsNav
          collapsed={collapsed}
          manifest={typeof manifest === 'object' ? manifest : null}
          slug={docs.slug}
          query={docsQuery}
          onQuery={setDocsQuery}
          onPage={(slug, hash) => setDocs({ slug, hash })}
          onLink={(href) => void window.hearthscale.openExternal(href)}
          onBack={closeDocs}
        />
      ) : settings ? (
        <SettingsNav
          collapsed={collapsed}
          page={settings.page}
          query={settings.query}
          visiblePages={settingsPages}
          apps={apps}
          onPage={setSettingsPage}
          onQuery={setSettingsQuery}
          onBack={closeSettings}
        />
      ) : (
        <Sidebar
          collapsed={collapsed}
          onMarketplace={() => openMarket()}
          apps={shellApps}
          sessions={sessions}
          helpers={children}
          selectedSession={market ? null : selSession}
          selected={market ? new Set<string>() : selected}
          onSessionClick={clickSession}
          onSelectRow={selectOnly}
          onDragging={setSdrag}
          onDrop={(ids, target) => void dropSessions(ids, target)}
          onReorderApps={setAppOrder}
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
          selectedApp={market ? null : selAppId}
          openLists={openLists}
          menuApp={menu?.key === 'app' ? menuTarget : null}
          menuSession={menu?.key === 'session' ? menuTarget : null}
          onToggleList={(id) => setOpenLists((m) => ({ ...m, [id]: !(m[id] ?? false) }))}
          onOpenApp={openApp}
          onAppMenu={(id, e) => openMenu('app', id, e)}
          onNewSession={newSession}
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
          onCreateProject={(app, name) => {
            setCreatingProject(null);
            void client.projects
              .create(app, name)
              .then((p) => setOpenProjects((m) => ({ ...m, [p.id]: true })))
              .catch(() => {});
          }}
          onCreateProjectCancel={() => setCreatingProject(null)}
        />
      )}
    </div>
  );
}
