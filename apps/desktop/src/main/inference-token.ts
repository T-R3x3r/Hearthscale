/**
 * The install's one inference token, which the Server supervisor sends
 * when it probes the engine's port: in the keychain, or in an owner-only
 * file in the Server's data root on a system where the Server keeps it
 * there.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import {
  INFERENCE_TOKEN_ACCOUNT,
  INFERENCE_TOKEN_FILE,
  INFERENCE_TOKEN_SERVICE,
} from '@hearthscale/contract';
import { inferenceDataRoot } from './data-root.ts';
import { platform } from './platform/index.ts';

export async function readInferenceToken(): Promise<string> {
  if (platform.serverTokenInFile) {
    return (await readFile(join(inferenceDataRoot(), INFERENCE_TOKEN_FILE), 'utf8')).trim();
  }
  const password = new Entry(INFERENCE_TOKEN_SERVICE, INFERENCE_TOKEN_ACCOUNT).getPassword();
  if (!password) throw new Error('the inference engine has minted no token on this computer');
  return password;
}
