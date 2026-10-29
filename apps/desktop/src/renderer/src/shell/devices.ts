/**
 * The window's part of the devices the person picks for the apps' views:
 * the main process answers whether a view may open a device from the
 * grants, so the window tells it when it attaches and at each change of
 * the grants.
 */
import { useEffect } from 'react';
import type { PlatformEvent } from '@hearthscale/contract';
import type { PlatformState } from './platform.ts';

export function useDeviceGrants({ platform }: { platform: PlatformState }): void {
  const { subscribeTurn, daemon } = platform;
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;
  useEffect(() => {
    if (!instance) return;
    window.hearthscale.devices.grantsChanged();
    return subscribeTurn((event: PlatformEvent) => {
      if (event.type === 'grant.changed' || event.type === 'resync') {
        window.hearthscale.devices.grantsChanged();
      }
    });
  }, [subscribeTurn, instance]);
}
