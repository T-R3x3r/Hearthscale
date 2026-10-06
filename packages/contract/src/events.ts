/**
 * What `GET /events` carries: every durable entry as it is appended, and
 * the transient frames that never enter a log.
 */
import type { CatalogModelState, DownloadProgressBytes } from './control.ts';
import type { SettingValues } from './manifest.ts';
import type { Room } from './peers.ts';
import type { AppState, Entry, Job, SurfaceCommand } from './session.ts';
import type { ModelContextState } from './view.ts';
import type { WorkspaceOpen, WorkspaceReport } from './workspace.ts';

export type PlatformEvent =
  | { type: 'entry'; entry: Entry }
  /** A tab command for the one attachment `to` names: the session's
   *  executor. */
  | { type: 'surface.command'; command: SurfaceCommand; to: string }
  | {
      type: 'text.delta';
      session: string;
      turn: string;
      partId: string;
      delta: string;
      reasoning?: true;
    }
  /** How far the model has read a turn's prompt before its first words,
   *  in tokens of the part the engine did not find in its cache. */
  | { type: 'prompt.progress'; session: string; turn: string; processed: number; total: number }
  | { type: 'session.changed'; session: string }
  | { type: 'session.deleted'; id: string }
  | { type: 'app.changed'; id: string; state: AppState; available: boolean; reason?: string }
  /** A transient event an app's backend emitted for its views. */
  | { type: 'app.event'; app: string; name: string; session?: string; data: unknown }
  /** An OS notification an app asked for, through the surfaces. */
  | { type: 'notify'; app: string; title: string; body: string; session?: string }
  /** A snapshot of a running tool call's output. */
  | { type: 'run.output'; session: string; callId: string; output: string }
  | { type: 'grant.changed' }
  /** The authority log holds a new act, numbered `seq`. */
  | { type: 'authority.appended'; seq: number }
  | { type: 'level.changed' }
  | { type: 'project.changed' }
  | { type: 'reader.changed' }
  /** A connector's state, tools or attachments moved; a page re-reads
   *  `GET /connectors`. */
  | { type: 'connector.changed'; connector: string }
  /** How far a catalogue install has got; `error` carries the refusal. */
  | {
      type: 'market.install';
      id: string;
      phase: 'downloading' | 'verifying' | 'unpacking' | 'installed' | 'failed';
      error?: string;
    }
  /** An agent proposed a Marketplace entry that is not installed: the
   *  shell draws a chip beside the turn, never a card. */
  | { type: 'suggestion'; session: string; turn: string; entry: string; name: string }
  /** A file under a memory root changed, by an agent or the person. */
  | { type: 'root.changed'; app: string; path: string }
  /** An ask outside any session opened or closed; a window re-reads
   *  `GET /asks`. */
  | { type: 'ask.changed' }
  | { type: 'provider.changed'; provider: string }
  /** A job moved: queued, running with its fraction, or ended. */
  | { type: 'job.progress'; job: Job }
  /** An attachment reported what its window shows. */
  | { type: 'workspace.changed'; attachment: string; workspace: WorkspaceReport }
  /** An agent's `workspace_open`, for the one attachment `to` names: the
   *  one whose window shows the conversation that called it. */
  | { type: 'workspace.open'; to: string; open: WorkspaceOpen }
  /** The chips of one view moved, for the one attachment `to` names: the
   *  window that hosts it. `state` is what the view's
   *  `openai/modelContext` holds now. */
  | { type: 'view.context'; to: string; instance: string; state: ModelContextState }
  /** The bytes of an opened file a view subscribed to changed, for the
   *  one attachment `to` names: the window that hosts the view. */
  | { type: 'view.resource.updated'; to: string; instance: string; uri: string }
  /** An app's settings changed; `values` holds every setting. */
  | { type: 'settings.changed'; app: string; values: SettingValues }
  /** An app opened or joined a room, or a member came to it or left it. */
  | { type: 'peers.changed'; room: Room }
  /** An app is out of a room: it left, its opener left, or the room was
   *  lost. */
  | { type: 'peers.ended'; app: string; room: string }
  /** A message another member of an app's room sent. */
  | { type: 'peers.message'; app: string; room: string; from: string; data: unknown }
  | {
      type: 'model.residency';
      model: string;
      state: CatalogModelState;
      progress?: DownloadProgressBytes;
      /** How much of the load is done, 0 to 1, while `loading` and the
       *  Server reports it. */
      load?: number;
      /** Why the load has not started, while it waits for memory that busy
       *  models hold. */
      waiting?: string;
    }
  /** The stream is behind the writer or overflowed: the client re-reads
   *  state and opens the stream again from its last `seq`. */
  | { type: 'resync' };
