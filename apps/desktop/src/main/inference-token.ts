/**
 * The install's one inference token, which the Server supervisor sends
 * when it probes the engine's port: the keychain on Windows and macOS,
 * and an owner-only file on Linux.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { inferenceDataRoot } from './data-root.ts';

export async function readInferenceToken(): Promise<string> {
  if (process.platform === 'linux') {
    return (await readFile(join(inferenceDataRoot(), 'token'), 'utf8')).trim();
  }
  const password = new Entry('hearthscale', 'inference-token').getPassword();
  if (!password) throw new Error('the inference engine has minted no token on this computer');
  return password;
}
