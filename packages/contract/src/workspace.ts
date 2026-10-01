/**
 * The workspace: what one window shows in its tiles, as its client reports
 * it with `PUT /workspace`, and the open the platform asks of a window
 * when an agent calls `workspace_open`.
 *
 * The client reports its whole workspace each time it changes, for the
 * attachment that sends it; the platform keeps the last report of each
 * attachment until the attachment ends, and frames each one as a
 * `workspace.changed` event. A report names installed apps and surfaces
 * their manifests place in the rail or in a tab, and a conversation only
 * on a tab of its own app. The harness tells an agent what the window that
 * shows its conversation holds, the one that reported it last when
 * several do: one fenced block in the turn block, with the source
 * `workspace`, that names each tile in report order, the app, surface
 * title and ids of each app tab in it, which tab is in front, which tile
 * has focus, and which tab is the conversation itself.
 */

/** One tab of a tile that shows an app: the app, the surface by the id
 *  its manifest declares, and the conversation it shows, if any. */
export interface WorkspaceTab {
  app: string;
  surface: string;
  session?: string;
}

/** One tile: its app tabs in strip order, and the index of the one in
 *  front, or null while a shell page (Settings, Marketplace, Help, the
 *  launcher) is in front. Shell pages are not reported. */
export interface WorkspaceTile {
  tabs: WorkspaceTab[];
  active: number | null;
}

/** The body of `PUT /workspace`: the one to four tiles as the window shows
 *  them, in layout order (left to right, then top to bottom), and the
 *  index of the tile with focus. A maximized tile is the one tile on
 *  screen. */
export interface WorkspaceReport {
  tiles: WorkspaceTile[];
  focus: number;
}

/** An app surface the platform asks a window to open for an agent, beside
 *  the tile that shows the conversation `from`; the window's split rule
 *  makes it a new tile or a tab of a neighbouring one. */
export interface WorkspaceOpen {
  app: string;
  surface: string;
  from: string;
}
