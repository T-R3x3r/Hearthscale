// Writes the notes of a release to a file, from the release's entry in the
// site's changelog, `apps/landing/changelog/<x.y.z>.md`: its headline, then its
// body with every address of the site made whole, as the notes are read on
// another host. A release with no entry stops here. A version with a
// pre-release part has no entry, and its notes say what it is.
//
//   node tools/release/notes.mjs <version> <file>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORIGIN = 'https://hearthscale.com';

const [version, out] = process.argv.slice(2);
if (!version || !out) throw new Error('usage: notes.mjs <version> <file>');

if (version.includes('-')) {
  writeFileSync(out, `Hearthscale ${version}, a pre-release.\n`);
} else {
  const entry = `apps/landing/changelog/${version}.md`;
  const file = fileURLToPath(new URL(`../../${entry}`, import.meta.url));
  if (!existsSync(file)) {
    throw new Error(`${entry} is missing: every release writes its notes there`);
  }
  const [front, body] = readFileSync(file, 'utf8')
    .split(/^---\r?\n([\s\S]*?)\r?\n---\r?\n+/)
    .slice(1);
  const headline = /^headline: (.*)$/m.exec(front)?.[1];
  const notes = body.replaceAll('](/', `](${ORIGIN}/`);
  writeFileSync(out, headline ? `## ${headline}\n\n${notes}` : notes);
}
