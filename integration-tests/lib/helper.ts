/**
 * The native helper over its standard streams, as the desktop client drives
 * it: requests by id, and each fired watch handed to the test.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { exited } from './attach.ts';
import { assertBuilt, endTree, repo } from './repo.ts';

/** One fire of a watch. */
export interface HelperFired {
  watch: string;
  data: Record<string, unknown>;
}

export interface HelperRun {
  protocol: unknown;
  ask(request: Record<string, unknown>): Promise<Record<string, unknown>>;
  fired: HelperFired[];
  stop(): Promise<void>;
}

/** Starts the helper of this checkout; `heard` hears each fire as it comes. */
export async function startHelper(
  heard: (fire: HelperFired) => void = () => {},
): Promise<HelperRun> {
  const program = join(
    repo,
    'apps',
    'helper',
    'target',
    'release',
    process.platform === 'win32' ? 'hearthscale-helper.exe' : 'hearthscale-helper',
  );
  assertBuilt(program, 'cargo build --release in apps/helper');
  const child: ChildProcess = spawn(program, [], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  });
  const answers = new Map<number, (line: Record<string, unknown>) => void>();
  const fired: HelperFired[] = [];
  let hello: (line: Record<string, unknown>) => void = () => {};
  const said = new Promise<Record<string, unknown>>((resolve) => (hello = resolve));
  createInterface({ input: child.stdout! }).on('line', (text) => {
    const line = JSON.parse(text) as Record<string, unknown>;
    if (line.event === 'hello') return hello(line);
    if (line.event === 'fired') {
      const fire = { watch: String(line.watch), data: line.data as Record<string, unknown> };
      fired.push(fire);
      heard(fire);
      return;
    }
    if (typeof line.id === 'number') answers.get(line.id)?.(line);
  });
  let next = 1;
  const ask = (request: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const id = next++;
      answers.set(id, ({ id: _id, ...answer }) => resolve(answer));
      child.stdin!.write(`${JSON.stringify({ id, ...request })}\n`);
    });
  const stop = async () => {
    child.stdin!.end();
    await exited(child, 10_000).catch(() => endTree(child));
  };
  try {
    const first = await Promise.race([
      said,
      new Promise<never>((_, refuse) =>
        setTimeout(() => refuse(new Error('the helper said no hello in 15 s')), 15_000).unref(),
      ),
    ]);
    return { protocol: first.protocol, ask, fired, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}
