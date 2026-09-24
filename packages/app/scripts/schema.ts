/**
 * Writes `app.schema.json` from the manifest parser, so the schema an
 * editor validates `app.json` against is the parser and nothing else.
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
const out = fileURLToPath(new URL('../app.schema.json', import.meta.url));
await writeFile(out, `${JSON.stringify(schema, null, 2)}\n`);
console.log(`wrote ${out}`);
