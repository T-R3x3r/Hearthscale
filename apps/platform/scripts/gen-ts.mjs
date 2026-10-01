// Writes the TypeScript types of each JSON Schema document the contract
// emits: target/contract/<name>.schema.json to target/contract/<name>.ts.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { compile } from 'json-schema-to-typescript';

const out = new URL('../target/contract/', import.meta.url);
const options = {
  additionalProperties: false,
  bannerComment: '/* Generated from the Rust contract. Do not edit. */',
  unknownAny: true,
  ignoreMinAndMaxItems: true,
};

for (const file of await readdir(out)) {
  if (!file.endsWith('.schema.json')) continue;
  const schema = JSON.parse(await readFile(new URL(file, out), 'utf8'));
  const ts = await compile(schema, schema.title, options);
  await writeFile(new URL(file.replace('.schema.json', '.ts'), out), ts);
}
