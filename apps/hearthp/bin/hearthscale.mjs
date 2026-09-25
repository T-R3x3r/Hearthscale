#!/usr/bin/env node
/** The `hearthscale` command inside the workspace: the TypeScript source,
 *  run through tsx, which is resolved from this package so the command
 *  works from any directory. A console interrupt reaches the child through
 *  the shared console; this wrapper only waits for the child to finish its
 *  close and answers with its exit code. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tsx = createRequire(join(root, 'package.json')).resolve('tsx/cli');
// tsx starts the program in a child of its own, which reads the option
// from the environment; `node:sqlite` is what the warning names.
const child = spawn(
  process.execPath,
  [tsx, join(root, 'src', 'main.ts'), ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    cwd: process.cwd(),
    env: { ...process.env, NODE_OPTIONS: '--disable-warning=ExperimentalWarning' },
  },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {});
child.on('exit', (code) => process.exit(code ?? 1));
