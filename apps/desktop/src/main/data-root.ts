/**
 * Where the platform daemon keeps its state, as the client needs it: the
 * discovery file to find a running daemon, the keychain service the
 * bootstrap token lives under, and the inference Server's root beside it.
 * The daemons own these folders. The client writes only one file there:
 * the usage-data switch it leaves for the Server (`telemetry.ts`).
 */
import { join, resolve } from 'node:path';
import { INFERENCE_FOLDER, PLATFORM_NAMES } from '@hearthscale/contract';
import { platform } from './platform/index.ts';

export function platformDataRoot(): string {
  const moved = process.env[PLATFORM_NAMES.dataRootVariable];
  if (moved) return resolve(moved);
  return join(platform.productRoot(), PLATFORM_NAMES.platformFolder);
}

/** The inference Server's data root, which `HEARTHSCALE_DATA_ROOT` never
 *  moves: the Server reads no such variable. */
export function inferenceDataRoot(): string {
  return join(platform.productRoot(), INFERENCE_FOLDER);
}
