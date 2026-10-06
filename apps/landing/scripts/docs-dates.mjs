/**
 * Writes `docs/last-updated.json`: the date each documentation page or a
 * file it includes was last committed, by the page's path under `docs/`,
 * from the git history. The docs plugin reads this file, so it runs
 * before every build — on the machine that holds the history, since the
 * image build has none.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { includedFiles } from '@hearthscale/ui/docs';

const root = fileURLToPath(new URL('../docs/', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));

function* pages(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* pages(full);
    else if (name.endsWith('.md')) yield full;
  }
}

const dates = {};
for (const file of pages(root)) {
  const sources = [
    file,
    ...includedFiles(readFileSync(file, 'utf8')).map((name) => join(repo, name)),
  ];
  const date = execFileSync('git', ['log', '-1', '--format=%cI', '--', ...sources], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  // A page not yet committed is dated today: it is being written now.
  dates[relative(root, file).split(sep).join('/')] = date || new Date().toISOString();
}
writeFileSync(join(root, 'last-updated.json'), `${JSON.stringify(dates, null, 2)}\n`);
console.log(`dated ${Object.keys(dates).length} docs pages`);
