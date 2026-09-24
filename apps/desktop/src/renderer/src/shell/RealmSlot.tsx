/**
 * Where an app's realm draws: an empty box in the shell's layout whose
 * place on screen the main process is told, so the shell-owned view over
 * it lands, clips and hides with it. A card over the slot hides the realm,
 * which also takes its input away.
 */
import { useEffect, useRef } from 'react';
import type { RealmSlot as Slot } from '@hearthscale/contract';

export function RealmSlot({
  realmKey,
  app,
  slot,
  covered,
}: {
  /** One realm per key in the window; a many-instance panel keys by instance. */
  realmKey: string;
  app: string;
  slot: Slot;
  /** True while a card stands over the slot. */
  covered: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ slot, covered });
  latest.current = { slot, covered };

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const place = () => {
      const rect = box.getBoundingClientRect();
      const zoom = window.hearthscale.zoomFactor();
      const shown = rect.width > 0 && rect.height > 0 && box.offsetParent !== null;
      window.hearthscale.realm.place({
        key: realmKey,
        app,
        slot: latest.current.slot,
        bounds: shown
          ? {
              x: rect.left * zoom,
              y: rect.top * zoom,
              width: rect.width * zoom,
              height: rect.height * zoom,
            }
          : null,
        visible: !latest.current.covered,
      });
    };
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(box);
    sizes.observe(document.documentElement);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const timer = setInterval(place, 500);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      clearInterval(timer);
      window.hearthscale.realm.drop(realmKey);
    };
  }, [realmKey, app]);

  // A slot or cover change places again at once.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const zoom = window.hearthscale.zoomFactor();
    window.hearthscale.realm.place({
      key: realmKey,
      app,
      slot,
      bounds:
        rect.width > 0 && rect.height > 0
          ? {
              x: rect.left * zoom,
              y: rect.top * zoom,
              width: rect.width * zoom,
              height: rect.height * zoom,
            }
          : null,
      visible: !covered,
    });
  }, [realmKey, app, slot.kind, slot.id, slot.key, covered]);

  return <div ref={ref} className="hs-realm-slot" />;
}
