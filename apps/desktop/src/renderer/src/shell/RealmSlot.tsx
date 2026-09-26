/**
 * An app's realm in the shell: the app's page in a `<webview>` guest on
 * the app's partition, and above it the views the page's chat hosts, each
 * in a view-host guest the shell draws over the box the chat keeps for it,
 * cut to the slot. The shell sends the page the appearance to wear, the
 * slot to draw and what the views ask of its chat, and hears the page's
 * session and its boxes. Each guest stays mounted in one place: a
 * `<webview>` moved to another parent loads again.
 */
import { useEffect, useRef, useState } from 'react';
import type { RealmAppearance, RealmSlot as Slot } from '@hearthscale/contract';
import type { ViewMode, ViewPlacement, ViewTarget } from '@hearthscale/ui';
import { VIEW_HOST_PARTITION, VIEW_HOST_URL } from '../../../shared/view-host.ts';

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
    !['app', 'view', 'session', 'call', 'toolName'].every((k) => typeof t[k] === 'string') ||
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

export function RealmSlot({
  url,
  app,
  slot,
  shown,
  appearance,
  onSession,
  onOpenView,
  onOpenLink,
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
  /** A hosted view asks for another placement its app declares. */
  onOpenView: (target: ViewTarget, mode: ViewMode) => void;
  /** A web address the page's chat links to. */
  onOpenLink: (url: string) => void;
}) {
  const ref = useRef<Guest | null>(null);
  /** The page said hello, and later that its renderers are registered. */
  const stage = useRef<'loading' | 'hello' | 'ready'>('loading');
  const [boxes, setBoxes] = useState<Map<string, Box>>(() => new Map());
  const latest = useRef({ slot, appearance, onSession, onOpenLink });
  latest.current = { slot, appearance, onSession, onOpenLink };

  useEffect(() => {
    const guest = ref.current;
    if (!guest) return;
    const onMessage = (event: Event) => {
      const { channel, args } = event as GuestMessage;
      switch (channel) {
        case 'hs:realm:hello':
          stage.current = 'hello';
          setBoxes(new Map());
          void guest.send('hs:realm:appearance', latest.current.appearance);
          break;
        case 'hs:realm:ready':
          stage.current = 'ready';
          void guest.send('hs:realm:slot', latest.current.slot);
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

  // The page's pixels at its zoom, in the shell's pixels.
  const zoom = window.hearthscale.zoomFactor();
  return (
    <div className="hs-realm-slot" data-shown={shown ? 'true' : 'false'}>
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
            onOpenView={onOpenView}
          />
        ))}
      </div>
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
  onOpenView,
}: {
  box: Box;
  scale: number;
  realm: { current: Guest | null };
  appearance: RealmAppearance;
  onOpenView: (target: ViewTarget, mode: ViewMode) => void;
}) {
  const ref = useRef<Guest | null>(null);
  const hello = useRef(false);
  /** The last place of the whole box, kept while the page does not show it. */
  const whole = useRef<Rect>(NOWHERE);
  const latest = useRef({ target: box.target, appearance, onOpenView });
  latest.current = { target: box.target, appearance, onOpenView };

  useEffect(() => {
    const guest = ref.current;
    if (!guest) return;
    const onMessage = (event: Event) => {
      const { channel, args } = event as GuestMessage;
      const { target } = latest.current;
      switch (channel) {
        case 'hs:view:hello':
          hello.current = true;
          window.hearthscale.views.bind(guest.getWebContentsId(), target, 'inline');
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
        case 'hs:view:open':
          if (args[0] === 'panel' || args[0] === 'fullscreen') {
            latest.current.onOpenView(target, args[0]);
          }
          break;
      }
    };
    guest.addEventListener('ipc-message', onMessage);
    return () => guest.removeEventListener('ipc-message', onMessage);
  }, [realm]);

  useEffect(() => {
    if (hello.current) void ref.current?.send('hs:view:appearance', appearance);
  }, [appearance]);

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
