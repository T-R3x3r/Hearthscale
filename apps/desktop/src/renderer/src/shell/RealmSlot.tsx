/**
 * An app's realm in the shell: the app's page in a `<webview>` guest on
 * the app's partition, and above it the views the page's chat hosts, each
 * in a view-host guest the shell draws over the box the chat keeps for it,
 * cut to the slot. The shell sends the page the appearance to wear, the
 * slot to draw, the app's level, a refused change of it and what the
 * views ask of its chat, and hears the page's session and its boxes. It
 * keeps the records of the page's chat, draws the level menu at the
 * page's mark and the request that waits on the page's composer, over the
 * guest in the design system's look. Each guest stays mounted in one
 * place: a `<webview>` moved to another parent loads again.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  PermissionLevel,
  PlatformEvent,
  RealmAppearance,
  RealmSlot as Slot,
  Uses,
  ViewExtensionMethod,
} from '@hearthscale/contract';
import {
  LevelMenu,
  type ViewExtensions,
  type ViewPlacement,
  type ViewSource,
  type ViewTarget,
} from '@hearthscale/ui';
import { VIEW_HOST_PARTITION, VIEW_HOST_URL } from '../../../shared/view-host.ts';
import type { RealmRecord, RealmRecords } from './records.ts';

/** The webview element's own methods the shell drives. */
interface Guest extends HTMLElement {
  send(channel: string, ...args: unknown[]): Promise<void>;
  getWebContentsId(): number;
}

/** What a guest's preload sent the shell. */
interface GuestMessage extends Event {
  channel: string;
  args: unknown[];
}

/** One box the page's chat keeps for a view, as the page last reported
 *  it: in the page's pixels at the page's zoom. */
interface Box {
  target: ViewTarget;
  zoom: number;
  placement: ViewPlacement | null;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const isRect = (raw: unknown): raw is Rect =>
  !!raw &&
  typeof raw === 'object' &&
  ['x', 'y', 'width', 'height'].every((k) => Number.isFinite((raw as Record<string, unknown>)[k]));

/** A well-formed box report from the page, or null. */
function boxOf(raw: unknown): Box | null {
  if (!raw || typeof raw !== 'object') return null;
  const { target, zoom, placement } = raw as Record<string, unknown>;
  const t = target as Record<string, unknown> | null;
  if (
    !t ||
    typeof t !== 'object' ||
    !['app', 'view', 'session', 'call'].every((k) => typeof t[k] === 'string') ||
    typeof zoom !== 'number' ||
    !(zoom > 0)
  ) {
    return null;
  }
  const p = placement as { bounds?: unknown; visible?: unknown } | null;
  if (p !== null && (!p || !isRect(p.bounds) || (p.visible !== null && !isRect(p.visible)))) {
    return null;
  }
  return { target: target as ViewTarget, zoom, placement: p as ViewPlacement | null };
}

const keyOf = (target: { session: string; call: string }) => `${target.session}:${target.call}`;

/** A rectangle the page reported in its pixels at its zoom, in the
 *  shell's pixels. */
function placed(raw: unknown, shellZoom: number): Rect | null {
  const at = raw as { rect?: unknown; zoom?: unknown } | null;
  if (!at || !isRect(at.rect) || typeof at.zoom !== 'number' || !(at.zoom > 0)) return null;
  const scale = at.zoom / shellZoom;
  return {
    x: at.rect.x * scale,
    y: at.rect.y * scale,
    width: at.rect.width * scale,
    height: at.rect.height * scale,
  };
}

const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (!!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

export function RealmSlot({
  url,
  app,
  slot,
  shown,
  appearance,
  onSession,
  onOpenLink,
  records,
  level,
  onLevel,
  subscribe,
  extensions,
  dock,
  answerText,
  onAnchor,
}: {
  /** The daemon's address, which serves the realm document. */
  url: string;
  app: string;
  slot: Slot;
  /** False while the realm is kept for a later return. */
  shown: boolean;
  appearance: RealmAppearance;
  /** The session the page's chat shows, each time that changes. */
  onSession?: (session: string | null) => void;
  /** A web address the page's chat links to. */
  onOpenLink: (url: string) => void;
  records: RealmRecords;
  /** The app's level in force, why Auto cannot be chosen, and the words
   *  of a change the platform refused. */
  level: { inForce: PermissionLevel; autoUnavailable?: string; refused?: string } | null;
  onLevel: (level: Exclude<PermissionLevel, 'bypass'>) => void;
  /** The window's platform events, for the views over the page. */
  subscribe: (fn: (event: PlatformEvent) => void) => () => void;
  /** The window's side of the extensions of the views over the page. */
  extensions: ViewSource['extensions'];
  /** The request that waits in the conversation the page shows, drawn
   *  from when its place last moved; null when none waits. */
  dock?: ((movedAt: number) => ReactNode) | null;
  /** The words a question docked on the page's composer takes as its
   *  answer; absent while no question waits there. */
  answerText?: ((text: string) => void) | undefined;
  /** Whether the page placed its composer, each time that changes. */
  onAnchor?: (placed: boolean) => void;
}) {
  const ref = useRef<Guest | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  /** The page said hello, and later that its renderers are registered. */
  const stage = useRef<'loading' | 'hello' | 'ready'>('loading');
  const [boxes, setBoxes] = useState<Map<string, Box>>(() => new Map());
  /** Where the page placed its composer, and when that last moved. */
  const [anchor, setAnchor] = useState<{ rect: Rect; movedAt: number } | null>(null);
  /** The page's level mark, while the level menu is open on it. */
  const [levelAt, setLevelAt] = useState<Rect | null>(null);
  const [levelMark, setLevelMark] = useState<HTMLDivElement | null>(null);
  const docked = !!dock && anchor !== null ? (answerText ? 'question' : 'request') : null;
  const now = {
    slot,
    appearance,
    onSession,
    onOpenLink,
    records,
    level,
    docked,
    onAnchor,
    answerText,
  };
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    const guest = ref.current;
    if (!guest) return;
    const onMessage = (event: Event) => {
      const { channel, args } = event as GuestMessage;
      switch (channel) {
        case 'hs:realm:hello':
          // Each load of the page starts with no composer and no mark placed.
          stage.current = 'hello';
          setBoxes(new Map());
          setAnchor(null);
          setLevelAt(null);
          latest.current.onAnchor?.(false);
          void guest.send('hs:realm:appearance', latest.current.appearance);
          break;
        case 'hs:realm:ready':
          stage.current = 'ready';
          void guest.send('hs:realm:slot', latest.current.slot);
          if (latest.current.level) void guest.send('hs:realm:level', latest.current.level.inForce);
          void guest.send('hs:realm:level-refused', latest.current.level?.refused ?? null);
          void guest.send('hs:realm:asks-docked', latest.current.docked);
          break;
        case 'hs:realm:record-read':
          if (typeof args[0] === 'number' && typeof args[1] === 'string') {
            const id = args[0];
            void latest.current.records.read(args[1]).then(
              (record) => guest.send('hs:realm:record', id, record),
              () => guest.send('hs:realm:record', id, null),
            );
          }
          break;
        case 'hs:realm:record-write':
          if (typeof args[0] === 'string' && args[1] && typeof args[1] === 'object') {
            void latest.current.records.write(args[0], args[1] as RealmRecord);
          }
          break;
        case 'hs:realm:level-menu':
          setLevelAt(placed(args[0], window.hearthscale.zoomFactor()));
          break;
        case 'hs:realm:asks-anchor': {
          const rect = placed(args[0], window.hearthscale.zoomFactor());
          setAnchor((held) =>
            sameRect(held?.rect ?? null, rect) ? held : rect && { rect, movedAt: Date.now() },
          );
          latest.current.onAnchor?.(rect !== null);
          break;
        }
        case 'hs:realm:asks-answer':
          if (typeof args[0] === 'string') latest.current.answerText?.(args[0]);
          break;
        case 'hs:realm:session':
          if (args[0] === null || typeof args[0] === 'string') latest.current.onSession?.(args[0]);
          break;
        case 'hs:realm:open-link':
          if (typeof args[0] === 'string') latest.current.onOpenLink(args[0]);
          break;
        case 'hs:realm:view-place': {
          const box = boxOf(args[0]);
          if (box) setBoxes((held) => new Map(held).set(keyOf(box.target), box));
          break;
        }
        case 'hs:realm:view-drop': {
          const drop = args[0] as { session?: unknown; call?: unknown } | null;
          if (typeof drop?.session !== 'string' || typeof drop.call !== 'string') break;
          const key = keyOf({ session: drop.session, call: drop.call });
          setBoxes((held) => {
            if (!held.has(key)) return held;
            const next = new Map(held);
            next.delete(key);
            return next;
          });
          break;
        }
      }
    };
    guest.addEventListener('ipc-message', onMessage);
    return () => guest.removeEventListener('ipc-message', onMessage);
  }, []);

  useEffect(() => {
    if (stage.current !== 'loading') void ref.current?.send('hs:realm:appearance', appearance);
  }, [appearance]);

  const slotWords = JSON.stringify(slot);
  useEffect(() => {
    if (stage.current === 'ready') void ref.current?.send('hs:realm:slot', slot);
  }, [slotWords]);

  useEffect(() => {
    if (stage.current === 'ready' && level) void ref.current?.send('hs:realm:level', level.inForce);
  }, [level?.inForce]);

  useEffect(() => {
    if (stage.current === 'ready')
      void ref.current?.send('hs:realm:level-refused', level?.refused ?? null);
  }, [level?.refused]);

  useEffect(() => {
    if (stage.current !== 'loading') void ref.current?.send('hs:realm:asks-docked', docked);
  }, [docked]);

  useEffect(() => () => latest.current.onAnchor?.(false), []);

  // The page's pixels at its zoom, in the shell's pixels.
  const zoom = window.hearthscale.zoomFactor();
  // The request docks on the composer's top edge, kept inside the slot.
  const width = box.current?.clientWidth ?? 0;
  const height = box.current?.clientHeight ?? 0;
  const dockAt = anchor && {
    left: Math.max(0, Math.min(anchor.rect.x, width - anchor.rect.width)),
    width: Math.min(anchor.rect.width, width),
    bottom: height - Math.max(0, Math.min(anchor.rect.y, height)),
  };
  return (
    <div ref={box} className="hs-realm-slot" data-shown={shown ? 'true' : 'false'}>
      <webview
        ref={ref as never}
        className="hs-realm-guest"
        src={`${url}/realm/${app}`}
        partition={`persist:app-${app}`}
      />
      <div className="hs-realm-views">
        {[...boxes.values()].map((box) => (
          <ViewGuest
            key={keyOf(box.target)}
            box={box}
            scale={box.zoom / zoom}
            realm={ref}
            appearance={appearance}
            subscribe={subscribe}
            extensions={extensions}
          />
        ))}
      </div>
      {dock && dockAt && anchor && (
        <div className="hs-realm-dock" style={dockAt}>
          {dock(anchor.movedAt)}
        </div>
      )}
      {levelAt && level && (
        <div
          ref={setLevelMark}
          className="hs-realm-mark"
          style={{
            left: levelAt.x,
            top: levelAt.y,
            width: levelAt.width,
            height: levelAt.height,
          }}
        />
      )}
      {levelAt && level && levelMark && (
        <LevelMenu
          anchor={{ key: 'level', element: levelMark, closing: false }}
          inForce={level.inForce}
          {...(level.autoUnavailable && { autoUnavailable: level.autoUnavailable })}
          dir="up"
          onPick={(next) => {
            setLevelAt(null);
            onLevel(next);
          }}
          onDismiss={() => setLevelAt(null)}
        />
      )}
    </div>
  );
}

const NOWHERE: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** One view-host guest over a box of the page's chat: laid at the part of
 *  the box on screen, with the whole box inside it. */
function ViewGuest({
  box,
  scale,
  realm,
  appearance,
  subscribe,
  extensions,
}: {
  box: Box;
  scale: number;
  realm: { current: Guest | null };
  appearance: RealmAppearance;
  subscribe: (fn: (event: PlatformEvent) => void) => () => void;
  extensions: ViewSource['extensions'];
}) {
  const ref = useRef<Guest | null>(null);
  const hello = useRef(false);
  /** The last place of the whole box, kept while the page does not show it. */
  const whole = useRef<Rect>(NOWHERE);
  const latest = useRef({ target: box.target, appearance, extensions });
  latest.current = { target: box.target, appearance, extensions };

  useEffect(() => {
    const guest = ref.current;
    if (!guest) return;
    /** The extensions the guest's view calls, by the guest's own ids. */
    const served = new Map<string, ViewExtensions>();
    const onMessage = (event: Event) => {
      const { channel, args } = event as GuestMessage;
      const { target } = latest.current;
      switch (channel) {
        case 'hs:view:extensions-open': {
          const [id, view] = args as [string, { instance: string; uses: Uses[] }];
          served.get(id)?.close();
          served.set(
            id,
            latest.current.extensions(
              {
                instance: view.instance,
                app: target.app,
                session: target.session,
                uses: view.uses,
              },
              (method, params) => void guest.send('hs:view:extension', id, method, params),
            ),
          );
          break;
        }
        case 'hs:view:extension-call': {
          const [id, call, method, params] = args as [
            string,
            number,
            ViewExtensionMethod,
            Record<string, unknown>,
          ];
          const view = served.get(id);
          if (!view) break;
          view.call(method, params).then(
            (value) => void guest.send('hs:view:extension-answer', call, { value }),
            (e: unknown) =>
              void guest.send('hs:view:extension-answer', call, {
                error: e instanceof Error ? e.message : String(e),
              }),
          );
          break;
        }
        case 'hs:view:extension-own': {
          const [id, call, name, arg] = args as [
            string,
            number,
            'sample' | 'selectFiles' | 'upload',
            unknown,
          ];
          const view = served.get(id);
          if (!view) break;
          const asked =
            name === 'sample'
              ? view.sample(arg as Parameters<ViewExtensions['sample']>[0])
              : name === 'selectFiles'
                ? view.selectFiles(arg as Parameters<ViewExtensions['selectFiles']>[0])
                : view.upload(arg as Parameters<ViewExtensions['upload']>[0]);
          asked.then(
            (value) => void guest.send('hs:view:extension-answer', call, { value }),
            (e: unknown) =>
              void guest.send('hs:view:extension-answer', call, {
                error: e instanceof Error ? e.message : String(e),
              }),
          );
          break;
        }
        case 'hs:view:extensions-close':
          served.get(args[0] as string)?.close();
          served.delete(args[0] as string);
          break;
        case 'hs:view:hello':
          hello.current = true;
          window.hearthscale.views.bind(guest.getWebContentsId(), target);
          void guest.send('hs:view:appearance', latest.current.appearance);
          break;
        case 'hs:view:size':
          if (Number.isFinite(args[0])) {
            void realm.current?.send('hs:realm:view-size', target.call, args[0]);
          }
          break;
        case 'hs:view:message':
          if (typeof args[0] === 'string') {
            void realm.current?.send('hs:realm:composer-draft', args[0]);
          }
          break;
      }
    };
    guest.addEventListener('ipc-message', onMessage);
    return () => {
      guest.removeEventListener('ipc-message', onMessage);
      for (const view of served.values()) view.close();
    };
  }, [realm]);

  useEffect(() => {
    if (hello.current) void ref.current?.send('hs:view:appearance', appearance);
  }, [appearance]);

  // What the chips of the window's views hold, the settings of every app,
  // and the changes of watched files; the guest keeps the changes of the
  // view it frames.
  useEffect(
    () =>
      subscribe((event) => {
        if (!hello.current) return;
        if (event.type === 'view.context') {
          void ref.current?.send('hs:view:context', event.instance, event.state);
        } else if (event.type === 'settings.changed') {
          void ref.current?.send('hs:view:settings', event.app, event.values);
        } else if (event.type === 'view.resource.updated') {
          void ref.current?.send('hs:view:resource-updated', event.instance, event.uri);
        }
      }),
    [subscribe],
  );

  const scaled = (r: Rect): Rect => ({
    x: r.x * scale,
    y: r.y * scale,
    width: r.width * scale,
    height: r.height * scale,
  });
  if (box.placement) whole.current = scaled(box.placement.bounds);
  const shown = box.placement?.visible ? scaled(box.placement.visible) : NOWHERE;
  const full = whole.current;
  return (
    <div
      className="hs-realm-view"
      style={{ left: shown.x, top: shown.y, width: shown.width, height: shown.height }}
    >
      <webview
        ref={ref as never}
        src={VIEW_HOST_URL}
        partition={VIEW_HOST_PARTITION}
        style={{
          left: full.x - shown.x,
          top: full.y - shown.y,
          width: full.width,
          height: full.height,
        }}
      />
    </div>
  );
}
