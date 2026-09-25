/**
 * Writes `app.schema.json` from the manifest parser, so the schema an
 * editor validates `app.json` against is the parser and nothing else:
 * one copy beside this package, and one into the site's public files, so
 * the schema answers at its own `$id`.
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { manifestSchema } from '@hearthscale/contract';
import { z } from 'zod';

const schema = {
  $id: 'https://hearthscale.com/app.schema.json',
  title: 'Hearthscale app manifest',
  ...z.toJSONSchema(manifestSchema, { target: 'draft-7', unrepresentable: 'any' }),
};
const text = `${JSON.stringify(schema, null, 2)}\n`;
for (const target of ['../app.schema.json', '../../../apps/landing/public/app.schema.json']) {
  const out = fileURLToPath(new URL(target, import.meta.url));
  await writeFile(out, text);
  console.log(`wrote ${out}`);
}
