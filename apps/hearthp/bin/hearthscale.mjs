#!/usr/bin/env node
/** The `hearthscale` CLI entry: the TypeScript source runs through tsx
 *  until Slice 6 packages the daemon and the CLI as one binary. tsx is
 *  resolved from this package so the command works from any directory. */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tsx = createRequire(join(root, 'package.json')).resolve('tsx/cli');
const result = spawnSync(
  process.execPath,
  [tsx, join(root, 'src', 'cli.ts'), ...process.argv.slice(2)],
  { stdio: 'inherit', cwd: process.cwd() },
);
process.exit(result.status ?? 1);
