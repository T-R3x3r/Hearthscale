/**
 * The host slots a view that fills a tab reserves for the shell's trusted
 * parts: the chat, the composer alone, the cards alone, the live terminal,
 * or the tab's web page. The view names them over the bridge; the host
 * checks each report here and draws the parts over the view, anchored to
 * its edges.
 */
import {
  HOST_SLOT_KINDS,
  TERMINAL_SLOT_ID,
  type HostSlot,
  type HostSlotKind,
  type HostSlotNotification,
} from '@hearthscale/contract';

/** The host of the slots of one view: it hears the view's slots and the
 *  slot it hands the keyboard focus to, and tells the view what changes
 *  in them. */
export interface SlotHost {
  /** The view's slots, the whole list on each report; none when a new
   *  document of the view starts or the view goes. */
  place(slots: HostSlot[]): void;
  /** The view hands the keyboard focus to one slot's composer. */
  focus(id: string): void;
  /** Hears what the host tells the view; answers how to stop. */
  listen(send: (note: HostSlotNotification) => void): () => void;
  /** A new document of the view started and hears the host now. */
  started(): void;
  /** Answers a `hearthscale/web/*` request on the tab's web page;
   *  `clicked` says whether a click inside the view started it. */
  web(
    method: string,
    params: Record<string, unknown>,
    clicked: boolean,
  ): Promise<Record<string, unknown>>;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** The slots of a `hearthscale/ui/slots` request, or the words that refuse
 *  it. A distance below zero is cut to the view's edge. */
export function readSlots(params: Record<string, unknown>): HostSlot[] | string {
  const list = params.slots;
  if (!Array.isArray(list)) return 'slots is a list of slots';
  const seen = new Set<string>();
  let pages = 0;
  const slots: HostSlot[] = [];
  for (const [at, raw] of list.entries()) {
    const where = `slot ${at + 1}`;
    if (!raw || typeof raw !== 'object') return `${where} is not an object`;
    const { id, kind, session, project, cwd, insets } = raw as Record<string, unknown>;
    if (typeof id !== 'string' || !id) return `${where} has no id`;
    if (seen.has(id)) return `${where} names the id "${id}" twice`;
    seen.add(id);
    if (!HOST_SLOT_KINDS.includes(kind as HostSlotKind))
      return `${where} is of no kind the host draws: ${String(kind)}`;
    if (session !== undefined && session !== null && typeof session !== 'string')
      return `${where} names its conversation by its id`;
    if (project !== undefined && typeof project !== 'string')
      return `${where} names its project by its id`;
    if (kind === 'terminal' && !TERMINAL_SLOT_ID.test(id))
      return `${where} names its shell with letters, digits, - and _`;
    if (kind === 'terminal' && (typeof cwd !== 'string' || !cwd))
      return `${where} names the folder its shell starts in`;
    if (kind === 'web' && ++pages > 1) return `${where} is a second web slot`;
    const edges = insets as Record<string, unknown> | null;
    if (!edges || !['left', 'top', 'right', 'bottom'].every((edge) => finite(edges[edge])))
      return `${where} needs its four insets in pixels`;
    slots.push({
      id,
      kind: kind as HostSlotKind,
      ...(typeof session === 'string' && { session }),
      ...(typeof project === 'string' && { project }),
      ...(kind === 'terminal' && { cwd: cwd as string }),
      insets: {
        left: Math.max(0, edges.left as number),
        top: Math.max(0, edges.top as number),
        right: Math.max(0, edges.right as number),
        bottom: Math.max(0, edges.bottom as number),
      },
    });
  }
  return slots;
}
