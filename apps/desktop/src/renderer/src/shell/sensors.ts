/**
 * The window's part of the sensors: it reports this computer when it
 * attaches, when it comes to the front and when a device comes or goes;
 * runs each request the platform sends it, the microphone, the camera,
 * the sound the computer plays, the pictures of a window (`captures.ts`)
 * and the apps' views over other programs (`viewWindows.tsx`) here and
 * the rest in the main process; and keeps what runs now, which the rail's
 * indicator and Settings read. It tells the main process what runs, for
 * the tray, and the stop of all sensors, which ends what the main process
 * runs; and whether the window shows a request or a sheet that asks the
 * person, during which the apps' notes and views over other programs stay
 * out of sight.
 */
import { useEffect, useState } from 'react';
import { usePersonAsked } from '@hearthscale/ui';
import type {
  CaptureStarted,
  OverlayView,
  PlatformEvent,
  SensorRequest,
  SensorsState,
} from '@hearthscale/contract';
import { client } from '../platform.ts';
import { capturesInPage, devicesOf, listsInPage, openCapture, refined } from './captures.ts';
import type { PlatformState } from './platform.ts';
import { currentRegion } from './region.ts';
import { remoteMessage } from './remote-error.ts';
import { closeViewWindow, showOverlay } from './viewWindows.tsx';
import { sensingWords } from './words.ts';

export interface SensorsWindow {
  /** What runs now, the switch and the computers; null before the first
   *  reading. */
  state: SensorsState | null;
}

export function useSensors({ platform }: { platform: PlatformState }): SensorsWindow {
  const [state, setState] = useState<SensorsState | null>(null);
  const { subscribeTurn, daemon, apps, asks } = platform;
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;
  const personAsked = usePersonAsked();
  const asking = asks.length > 0 || personAsked;

  useEffect(() => {
    if (!state) return;
    const nameOf = (id: string) => apps.find((a) => a.id === id)?.manifest.name ?? id;
    window.hearthscale.sensors.shown({
      stopped: state.stopped,
      uses: sensingWords(state.active, nameOf),
    });
  }, [state, apps]);

  useEffect(() => window.hearthscale.coverOverlays(asking), [asking]);

  useEffect(() => {
    if (!instance) return;
    const captures = new Map<string, () => void | Promise<void>>();
    const refresh = () => void client.sensors.get().then(setState, () => {});
    const report = async () => {
      const base = await window.hearthscale.sensors.report();
      await client.sensors.report({
        ...base,
        abilities: await refined(base.abilities),
        region: await currentRegion(),
      });
    };
    const perform = async (request: SensorRequest): Promise<unknown> => {
      const capture = String(request.args.capture);
      const source = request.args.source;
      if (request.op === 'capture.devices' && listsInPage(source)) return devicesOf(source);
      if (request.op === 'capture.start' && capturesInPage(source)) {
        const opened = await openCapture(request);
        captures.set(capture, opened.stop);
        return { startedAt: opened.startedAt } satisfies CaptureStarted;
      }
      if (request.op === 'overlay.view') {
        await showOverlay(request.app, request.args as unknown as OverlayView);
        return null;
      }
      if (request.op === 'overlay.close') {
        closeViewWindow(String(request.args.overlay), null);
        return null;
      }
      const stop = captures.get(capture);
      if (request.op === 'capture.stop' && stop) {
        captures.delete(capture);
        await stop();
        return null;
      }
      return window.hearthscale.sensors.perform(request);
    };
    const off = subscribeTurn((event: PlatformEvent) => {
      if (event.type === 'sensors.request') {
        const request = event.request;
        void perform(request)
          .then(
            (value) => client.sensors.answer(request.id, { value: value ?? null }),
            (e: unknown) => client.sensors.answer(request.id, { error: remoteMessage(e) }),
          )
          .catch(() => {
            // The platform times the request out and reports for us.
          });
      } else if (event.type === 'sensors.changed' || event.type === 'resync') {
        refresh();
      }
    });
    const again = () => void report().catch(() => {});
    again();
    refresh();
    window.addEventListener('focus', again);
    navigator.mediaDevices.addEventListener('devicechange', again);
    return () => {
      off();
      window.removeEventListener('focus', again);
      navigator.mediaDevices.removeEventListener('devicechange', again);
      for (const stop of captures.values()) void stop();
    };
  }, [subscribeTurn, instance]);

  return { state };
}
