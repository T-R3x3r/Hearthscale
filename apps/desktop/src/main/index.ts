/**
 * Electron main-process entry. The harness host: owns the agent loop
 * (@hearthscale/harness), the inference provider selection, credentials via
 * the platform seam, and the app windows. Grows from here.
 */
import { loadPlatform } from './platform/platform.ts';

export async function main(): Promise<void> {
  const platform = await loadPlatform();
  void platform;
  // Electron app bootstrap lands here with the first window.
}
