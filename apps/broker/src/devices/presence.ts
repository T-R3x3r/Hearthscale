import type { Logger } from '../logger.js';
import type { Store } from '../store/index.js';
import type { InferenceRouter } from '../relay/router.js';
import type { ConnectedDevice, DisconnectReason } from './registry.js';

/**
 * Keeps Postgres in step with the live presence map, so the web app can render
 * the device dashboard from its own database without ever asking the broker
 * what is online.
 *
 * Every way a device can leave — clean close, heartbeat timeout, replaced by a
 * reconnect, shutdown — funnels through `onOffline`, which is also where
 * in-flight requests are failed. One path, so no disconnect can leave a
 * browser waiting on a stream that will never arrive.
 */
export function createPresenceMirror(deps: {
  store: Store;
  router: InferenceRouter;
  logger: Logger;
}): {
  onOnline: (device: ConnectedDevice) => void;
  onOffline: (device: ConnectedDevice, reason: DisconnectReason) => void;
} {
  const log = deps.logger.child({ component: 'presence' });

  return {
    onOnline(device) {
      void deps.store
        .updateDevicePresence(device.deviceId, {
          online: true,
          lastSeenAt: new Date(),
          hardware: device.hardware,
          models: device.models,
          agentFolders: device.agentFolders,
          mcpServers: device.mcpServers,
          agentSkills: device.agentSkills,
          agentMemoryNotes: device.agentMemoryNotes,
          name: device.name,
        })
        .catch((err: unknown) =>
          log.error({ err, deviceId: device.deviceId }, 'failed to mirror online'),
        );
    },

    onOffline(device, reason) {
      log.info({ deviceId: device.deviceId, reason }, 'device link lost');

      // Whatever the reason, the socket carrying these requests is gone and the
      // protocol has no way to resume them — a reconnecting device is a fresh
      // process that has never heard of them. Fail them now rather than let the
      // caller wait out the request timeout.
      deps.router.failDevice(device.deviceId);

      // ...but a *replaced* link means a newer socket is already registered and
      // serving, so the device is not offline. Flipping the mirror here would
      // show a healthy device as offline until its next heartbeat.
      if (reason === 'replaced') return;

      void deps.store
        .updateDevicePresence(device.deviceId, { online: false, lastSeenAt: new Date() })
        .catch((err: unknown) =>
          log.error({ err, deviceId: device.deviceId }, 'failed to mirror offline'),
        );
    },
  };
}
