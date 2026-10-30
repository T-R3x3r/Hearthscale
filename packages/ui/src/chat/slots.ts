/**
 * The host slots a view that fills a tab reserves for the shell's trusted
 * parts: the chat, the composer alone, the cards alone, the live terminal,
 * or the tab's web page. The view names them over the bridge; the host
 * checks each report here and draws the parts over the view, anchored to
 * its edges. The view also names its tab, which the host checks here.
 */
import {
  HOST_SLOT_KINDS,
  type ModelKind,
  SLOT_HOLES_MAX,
  TAB_ICON_CHARS,
  TAB_TITLE_CHARS,
  TERMINAL_SLOT_ID,
  type HostSlot,
  type HostSlotKind,
  type HostSlotNotification,
  type SlotHole,
} from '@hearthscale/contract';
import type { ViewMessage } from '../view/ViewFrame.js';

/** The host of the slots of one view that fills a tab: it hears the
 *  view's slots, the slot it hands the keyboard focus to and whether it
 *  covers them, tells the view what changes in them, and takes the view's
 *  messages to the chat of its slots. */
export interface SlotHost {
  /** The view's slots, the whole list on each report, and whether their
   *  parts glide to their new places; none when a new document of the
   *  view starts or the view goes. */
  place(slots: HostSlot[], animate: boolean): void;
  /** Whether the view lays the web page, the chats and the composers of
   *  its tab under itself, for a menu or a tip it draws over them. */
  cover(covered: boolean): void;
  /** The view hands the keyboard focus to one slot's composer. */
  focus(id: string): void;
  /** Hears what the host tells the view; answers how to stop. */
  listen(send: (note: HostSlotNotification) => void): () => void;
  /** Sends the view's `ui/message` to the conversation of its first
   *  `chat` or `composer` slot, or drafts its words there. */
  message(instance: string, message: ViewMessage): Promise<void>;
  /** A new document of the view started and hears the host now; its
   *  instance names it in the chips it aims at its slots. */
  started(instance: string): void;
  /** Answers a `hearthscale/web/*` request on the tab's web page;
   *  `clicked` says whether a click inside the view started it. */
  web(
    method: string,
    params: Record<string, unknown>,
    clicked: boolean,
  ): Promise<Record<string, unknown>>;
}

/** What a view says of its tab: its title and its mark, a picture
 *  address. A field left out stays as it is; null gives back the tab's
 *  own. */
export interface TabName {
  title?: string | null;
  icon?: string | null;
}

/** The name of a `hearthscale/ui/set-tab` request, or the words that
 *  refuse it. */
export function readTabName(params: Record<string, unknown>): TabName | string {
  const { title, icon } = params;
  if (title !== undefined && title !== null && (typeof title !== 'string' || !title.trim()))
    return 'title is words, or null';
  if (typeof title === 'string' && title.length > TAB_TITLE_CHARS)
    return `a title takes at most ${TAB_TITLE_CHARS} characters`;
  if (
    icon !== undefined &&
    icon !== null &&
    (typeof icon !== 'string' || !/^data:image\//.test(icon))
  )
    return 'icon is a picture as a data: address, or null';
  if (typeof icon === 'string' && icon.length > TAB_ICON_CHARS)
    return `an icon takes at most ${TAB_ICON_CHARS} characters`;
  return {
    ...(title !== undefined && { title: typeof title === 'string' ? title.trim() : null }),
    ...(icon !== undefined && { icon: icon as string | null }),
  };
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
    const { id, kind, session, project, modelPicker, cwd, model, insets, holes } = raw as Record<
      string,
      unknown
    >;
    if (typeof id !== 'string' || !id) return `${where} has no id`;
    if (seen.has(id)) return `${where} names the id "${id}" twice`;
    seen.add(id);
    if (!HOST_SLOT_KINDS.includes(kind as HostSlotKind))
      return `${where} is of no kind the host draws: ${String(kind)}`;
    if (session !== undefined && session !== null && typeof session !== 'string')
      return `${where} names its conversation by its id`;
    if (project !== undefined && typeof project !== 'string')
      return `${where} names its project by its id`;
    if (modelPicker !== undefined && typeof modelPicker !== 'boolean')
      return `${where} says with true or false whether its composer shows the model picker`;
    if (modelPicker !== undefined && kind !== 'chat' && kind !== 'composer')
      return `${where} sets modelPicker, which only a chat or a composer slot takes`;
    if (kind === 'terminal' && !TERMINAL_SLOT_ID.test(id))
      return `${where} names its shell with letters, digits, - and _`;
    if (kind === 'terminal' && (typeof cwd !== 'string' || !cwd))
      return `${where} names the folder its shell starts in`;
    if (kind === 'web' && ++pages > 1) return `${where} is a second web slot`;
    if (kind === 'model' && (typeof model !== 'string' || !model))
      return `${where} names the kind of model it chooses`;
    if (kind !== 'model' && model !== undefined)
      return `${where} names a kind of model, which only a model slot chooses`;
    const edges = insets as Record<string, unknown> | null;
    if (!edges || !['left', 'top', 'right', 'bottom'].every((edge) => finite(edges[edge])))
      return `${where} needs its four insets in pixels`;
    if (holes !== undefined && kind !== 'chat')
      return `${where} keeps holes, which only a chat keeps`;
    if (
      holes !== undefined &&
      (!Array.isArray(holes) ||
        holes.length > SLOT_HOLES_MAX ||
        !holes.every(
          (hole: unknown) =>
            !!hole &&
            typeof hole === 'object' &&
            ['left', 'top', 'width', 'height'].every((edge) =>
              finite((hole as Record<string, unknown>)[edge]),
            ) &&
            (hole as { width: number }).width > 0 &&
            (hole as { height: number }).height > 0,
        ))
    )
      return `${where} keeps at most ${SLOT_HOLES_MAX} holes, each a rectangle in pixels`;
    slots.push({
      id,
      kind: kind as HostSlotKind,
      ...(session !== undefined && { session: session as string | null }),
      ...(typeof project === 'string' && { project }),
      ...(modelPicker === false && { modelPicker }),
      ...(kind === 'terminal' && { cwd: cwd as string }),
      ...(kind === 'model' && { model: model as ModelKind }),
      ...(Array.isArray(holes) &&
        holes.length > 0 && {
          holes: (holes as SlotHole[]).map(({ left, top, width, height }) => ({
            left,
            top,
            width,
            height,
          })),
        }),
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
