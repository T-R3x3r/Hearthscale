/**
 * The window's menus and the sheets their items open: the menu open and
 * what it acts on, the row being renamed or made, the confirmations of a
 * delete or a revoke, and a project's instructions.
 */
import { useCallback, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  anchorFrom,
  ArchiveGlyph,
  AttachPlusGlyph,
  CloseGlyph,
  DocGlyph,
  FolderGlyph,
  ForkGlyph,
  GearGlyph,
  MaximizeGlyph,
  MDivider,
  MenuSurface,
  MItem,
  PencilGlyph,
  PinGlyph,
  ProjectGlyph,
  RestoreGlyph,
  ShellConfirm,
  ShellTextSheet,
  SplitGlyph,
  SwapGlyph,
  TrashGlyph,
  type Direction,
  type MenuAnchor,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import { useShell } from './context.ts';
import { appPage } from './settings/corePages.tsx';
import { renamable, shownTiles } from './workspace/model.ts';

export function useMenus() {
  /** The app whose permissions are about to be revoked. */
  const [revoking, setRevoking] = useState<string | null>(null);
  const [renamingProject, setRenamingProject] = useState<string | null>(null);
  /** The app a new project is being named for. */
  const [creatingProject, setCreatingProject] = useState<string | null>(null);
  /** The project whose instructions sheet is open. */
  const [instructionsFor, setInstructionsFor] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  /** What the open menu acts on, by the menu's key: a session, an app, a
   *  project, a file of the Files tab, the app whose `+` opened the
   *  conversation-or-project choice, or the app whose selection Move to
   *  files. */
  const [menuTarget, setMenuTarget] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [deletingProject, setDeletingProject] = useState<string | null>(null);

  const menuTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const closeMenus = useCallback(() => {
    setMenu((m) => {
      if (!m || m.closing) return m;
      clearTimeout(menuTimer.current);
      menuTimer.current = setTimeout(() => {
        setMenu(null);
        setMenuTarget(null);
      }, 140);
      return { ...m, closing: true };
    });
  }, []);

  /** Opens the menu of one key on one target, or closes it when the same
   *  menu is open. */
  const openMenu = (key: string, target: string, e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    clearTimeout(menuTimer.current);
    setMenuTarget(target);
    if (menu?.key === key && !menu.closing) {
      closeMenus();
      return;
    }
    setMenu(anchorFrom(key, e));
  };
  return {
    menu,
    menuTarget,
    closeMenus,
    openMenu,
    renaming,
    setRenaming,
    renamingProject,
    setRenamingProject,
    creatingProject,
    setCreatingProject,
    revoking,
    setRevoking,
    instructionsFor,
    setInstructionsFor,
    deleting,
    setDeleting,
    deletingProject,
    setDeletingProject,
  };
}

export type MenusState = ReturnType<typeof useMenus>;

/** The confirmation of deleting the selected sessions. */
export function DeleteSessionsSheet() {
  const shell = useShell();
  const { deleting, setDeleting } = shell.menus;
  const { deleteSelection } = shell.sessions;
  return (
    deleting && (
      <ShellConfirm
        title={
          deleting.length === 1 ? 'Delete this session?' : `Delete ${deleting.length} sessions?`
        }
        body={
          deleting.length === 1
            ? 'It is gone for good, with everything it did.'
            : 'They are gone for good, with everything they did.'
        }
        action={deleting.length === 1 ? 'Delete session' : `Delete ${deleting.length} sessions`}
        onConfirm={() => {
          const ids = deleting;
          setDeleting(null);
          void deleteSelection(ids);
        }}
        onCancel={() => setDeleting(null)}
      />
    )
  );
}

/** The confirmation of deleting a project. */
export function DeleteProjectSheet() {
  const shell = useShell();
  const { deletingProject, setDeletingProject } = shell.menus;
  const { projects } = shell.platform;
  return (
    deletingProject && (
      <ShellConfirm
        title={`Delete ${projects.find((p) => p.id === deletingProject)?.name ?? 'this project'}?`}
        body="Its conversations stay and move to the list without a project. The project's folder stays on this computer."
        action="Delete project"
        onConfirm={() => {
          const id = deletingProject;
          setDeletingProject(null);
          void client.projects.delete(id).catch(() => {});
        }}
        onCancel={() => setDeletingProject(null)}
      />
    )
  );
}

/** The menu of a file in the panel. */
export function FileMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus } = shell.menus;
  const { attachFromPanel } = shell.memory;
  return (
    menu?.key === 'file' &&
    menuTarget && (
      <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
        <MItem
          icon={<AttachPlusGlyph size={14} />}
          label="Add to chat"
          onClick={() => {
            const path = menuTarget;
            closeMenus();
            attachFromPanel(path);
          }}
        />
      </MenuSurface>
    )
  );
}

/** The menu of a session row. */
export function SessionMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus, setRenaming, setDeleting } = shell.menus;
  const { sessions, projects } = shell.platform;
  const { forkSession } = shell.sessions;
  return (
    menu?.key === 'session' &&
    menuTarget && (
      <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
        <MItem
          icon={<PencilGlyph size={14} />}
          label="Rename"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            setRenaming(id);
          }}
        />
        <MItem
          icon={<ArchiveGlyph size={14} />}
          label="Archive"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            void client.sessions.patch(id, { archived: true });
          }}
        />
        <MItem
          icon={<PinGlyph size={14} />}
          label={sessions.find((s) => s.id === menuTarget)?.pinned ? 'Unpin' : 'Pin'}
          onClick={() => {
            const id = menuTarget;
            const pinned = sessions.find((s) => s.id === id)?.pinned ?? false;
            closeMenus();
            void client.sessions.patch(id, { pinned: !pinned });
          }}
        />
        <MItem
          icon={<ForkGlyph size={14} />}
          label="Fork"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            void forkSession(id);
          }}
        />
        {(() => {
          const s = sessions.find((row) => row.id === menuTarget);
          const choices = s ? projects.filter((p) => p.app === s.app) : [];
          if (!s || (choices.length === 0 && !s.project)) return null;
          return (
            <>
              <MDivider />
              {choices
                .filter((p) => p.id !== s.project)
                .map((p) => (
                  <MItem
                    key={p.id}
                    icon={<ProjectGlyph open={false} empty={false} size={14} />}
                    label={`Move to ${p.name}`}
                    onClick={() => {
                      closeMenus();
                      void client.sessions.patch(s.id, { project: p.id });
                    }}
                  />
                ))}
              {s.project && (
                <MItem
                  icon={<FolderGlyph size={14} />}
                  label="Remove from project"
                  onClick={() => {
                    closeMenus();
                    void client.sessions.patch(s.id, { project: null });
                  }}
                />
              )}
            </>
          );
        })()}
        <MDivider />
        <MItem
          danger
          icon={<TrashGlyph size={14} />}
          label="Delete"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            setDeleting([id]);
          }}
        />
      </MenuSurface>
    )
  );
}

/** The menu of an app row. */
export function AppMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus, setRevoking } = shell.menus;
  const { openSettings } = shell.pages;
  return (
    menu?.key === 'app' &&
    menuTarget && (
      <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
        <MItem
          icon={<GearGlyph size={14} />}
          label="App settings"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            openSettings(appPage(id));
          }}
        />
        <MDivider />
        <MItem
          danger
          icon={<TrashGlyph size={14} />}
          label="Revoke permissions"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            setRevoking(id);
          }}
        />
      </MenuSurface>
    )
  );
}

/** The projects the selected rows can move to. */
export function MoveMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus } = shell.menus;
  const { projects } = shell.platform;
  const { moveSelection } = shell.sessions;
  return (
    menu?.key === 'move' &&
    menuTarget && (
      <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
        {projects
          .filter((p) => p.app === menuTarget)
          .map((p) => (
            <MItem
              key={p.id}
              icon={<ProjectGlyph open={false} empty={false} size={14} />}
              label={p.name}
              onClick={() => moveSelection(p.id)}
            />
          ))}
        <MDivider />
        <MItem
          icon={<FolderGlyph size={14} />}
          label="No project"
          onClick={() => moveSelection(null)}
        />
      </MenuSurface>
    )
  );
}

const SPLITS: { direction: Direction; label: string }[] = [
  { direction: 'right', label: 'Split right' },
  { direction: 'left', label: 'Split left' },
  { direction: 'up', label: 'Split up' },
  { direction: 'down', label: 'Split down' },
];

const SWAPS: { direction: Direction; label: string }[] = [
  { direction: 'left', label: 'Swap left' },
  { direction: 'right', label: 'Swap right' },
  { direction: 'up', label: 'Swap up' },
  { direction: 'down', label: 'Swap down' },
];

/** The menu of a tile, from its lane: the four splits, a swap toward each
 *  side where a tile lies, Maximize or Restore, the in-place rename of the
 *  tab in front, and the tile's close. */
export function TileMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus } = shell.menus;
  const { keyChip } = shell.keys;
  const { workspace } = shell;
  const tile =
    menu?.key === 'tile' ? shownTiles(workspace.state).find((t) => t.id === menuTarget) : null;
  if (!menu || !tile) return null;
  const run = (action: () => void) => () => {
    closeMenus();
    action();
  };
  const chip = (command: string) => {
    const keys = keyChip(command);
    return keys ? { chip: keys } : {};
  };
  return (
    <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={220}>
      {SPLITS.map(({ direction, label }) => (
        <MItem
          key={direction}
          icon={<SplitGlyph size={14} />}
          label={label}
          {...(direction === 'right' && chip('tile.split'))}
          onClick={run(() => workspace.split(tile.id, direction))}
        />
      ))}
      {SWAPS.filter(({ direction }) => workspace.neighbour(tile.id, direction)).map(
        ({ direction, label }) => (
          <MItem
            key={direction}
            icon={<SwapGlyph size={14} />}
            label={label}
            onClick={run(() => workspace.swap(tile.id, direction))}
          />
        ),
      )}
      {workspace.maximized ? (
        <MItem
          icon={<RestoreGlyph size={14} />}
          label="Restore"
          {...chip('tile.maximize')}
          onClick={run(workspace.restore)}
        />
      ) : (
        workspace.tileCount > 1 && (
          <MItem
            icon={<MaximizeGlyph size={14} />}
            label="Maximize"
            {...chip('tile.maximize')}
            onClick={run(() => workspace.maximize(tile.id))}
          />
        )
      )}
      <MItem
        icon={<PencilGlyph size={14} />}
        label="Rename tab"
        disabled={!renamable(workspace.state.tabs[tile.active])}
        onClick={run(() => workspace.startRename(tile.active))}
      />
      <MItem
        icon={<CloseGlyph size={14} />}
        label="Close tile"
        onClick={run(() => workspace.closeTile(tile.id))}
      />
    </MenuSurface>
  );
}

/** The confirmation of revoking an app’s permissions. */
export function RevokeSheet() {
  const shell = useShell();
  const { revoking, setRevoking } = shell.menus;
  const { apps } = shell.platform;
  return (
    revoking && (
      <ShellConfirm
        title={`Revoke ${apps.find((a) => a.id === revoking)?.manifest.name ?? 'this app'}’s permissions?`}
        body="Every folder, file and right you gave it is taken back. It asks again when it needs one."
        action="Revoke permissions"
        onConfirm={() => {
          const id = revoking;
          setRevoking(null);
          void client.apps.revoke(id).catch(() => {});
        }}
        onCancel={() => setRevoking(null)}
      />
    )
  );
}

/** The choice between a new conversation and a new project. */
export function NewMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus, setCreatingProject } = shell.menus;
  const { newSession, setOpenLists } = shell.sessions;
  return (
    menu?.key === 'new' &&
    menuTarget && (
      <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
        <MItem
          icon={<PencilGlyph size={14} />}
          label="New conversation"
          onClick={() => {
            const app = menuTarget;
            closeMenus();
            newSession(app, null);
          }}
        />
        <MItem
          icon={<ProjectGlyph open={false} empty size={14} />}
          label="New project"
          onClick={() => {
            const app = menuTarget;
            closeMenus();
            setOpenLists((m) => ({ ...m, [app]: true }));
            setCreatingProject(app);
          }}
        />
      </MenuSurface>
    )
  );
}

/** The menu of a project row. */
export function ProjectMenu() {
  const shell = useShell();
  const {
    menu,
    menuTarget,
    closeMenus,
    setRenamingProject,
    setInstructionsFor,
    setDeletingProject,
  } = shell.menus;
  const { projects } = shell.platform;
  return (
    menu?.key === 'project' &&
    menuTarget && (
      <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
        <MItem
          icon={<PencilGlyph size={14} />}
          label="Rename"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            setRenamingProject(id);
          }}
        />
        <MItem
          icon={<DocGlyph size={14} />}
          label="Instructions"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            setInstructionsFor(id);
          }}
        />
        <MItem
          icon={<FolderGlyph size={14} />}
          label="Open folder"
          onClick={() => {
            const folder = projects.find((p) => p.id === menuTarget)?.folder;
            closeMenus();
            if (folder) void window.hearthscale.openPath(folder);
          }}
        />
        <MDivider />
        <MItem
          danger
          icon={<TrashGlyph size={14} />}
          label="Delete project"
          onClick={() => {
            const id = menuTarget;
            closeMenus();
            setDeletingProject(id);
          }}
        />
      </MenuSurface>
    )
  );
}

/** The sheet that edits a project’s instructions. */
export function InstructionsSheet() {
  const shell = useShell();
  const { instructionsFor, setInstructionsFor } = shell.menus;
  const { projects } = shell.platform;
  return (
    instructionsFor &&
    (() => {
      const project = projects.find((p) => p.id === instructionsFor);
      return project ? (
        <ShellTextSheet
          title={`Instructions for ${project.name}`}
          hint="Every conversation in this project reads this before it starts."
          placeholder="What the assistant should know or do in this project…"
          initial={project.instructions}
          onSave={(text) => {
            setInstructionsFor(null);
            void client.projects.patch(project.id, { instructions: text }).catch(() => {});
          }}
          onCancel={() => setInstructionsFor(null)}
        />
      ) : null;
    })()
  );
}
