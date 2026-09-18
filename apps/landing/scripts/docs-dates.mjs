/**
 * Writes `docs/last-updated.json`: the date each documentation page was
 * last committed, by its path under `docs/`, from the git history. The
 * docs plugin reads this file, so it runs before every build — on the
 * machine that holds the history, since the image build has none.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../docs/', import.meta.url));

function* pages(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* pages(full);
    else if (name.endsWith('.md')) yield full;
  }
}

const dates = {};
for (const file of pages(root)) {
  const date = execFileSync('git', ['log', '-1', '--format=%cI', '--', file], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  // A page not yet committed is dated today: it is being written now.
  dates[relative(root, file).split(sep).join('/')] = date || new Date().toISOString();
}
writeFileSync(join(root, 'last-updated.json'), `${JSON.stringify(dates, null, 2)}\n`);
console.log(`dated ${Object.keys(dates).length} docs pages`);
