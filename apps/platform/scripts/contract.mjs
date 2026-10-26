// The contract pipeline. `emit` writes the Rust contract's JSON Schema
// documents and its names into target/contract/; this script turns them
// into the files the repository commits: the TypeScript of the platform's
// types, each definition of the contract's document one exported type of
// the same name, and the TypeScript of the names, both formatted by the
// repository's own prettier; the manifest's schema the site publishes; and
// the Marketplace entry's schemas the api's OpenAPI document serves. With
// --check it writes nothing, names each committed file that differs from
// what it would write, and exits 1.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compile } from 'json-schema-to-typescript';

const check = process.argv.includes('--check');
const repository = new URL('../../../', import.meta.url);
const emitted = new URL('../target/contract/', import.meta.url);
const typesFile = new URL('packages/contract/src/platform.ts', repository);
const namesFile = new URL('packages/contract/src/names.ts', repository);
const manifestFile = new URL('apps/landing/public/app.schema.json', repository);
const marketFile = new URL('apps/api/src/routes/market.components.json', repository);

execFileSync(
  'cargo',
  [
    'run',
    '--quiet',
    '--manifest-path',
    fileURLToPath(new URL('../Cargo.toml', import.meta.url)),
    '-p',
    'contract',
    '--bin',
    'emit',
    '--',
    fileURLToPath(emitted),
  ],
  { stdio: 'inherit' },
);

const document = JSON.parse(await readFile(new URL('contract.schema.json', emitted), 'utf8'));
const names = Object.keys(document.definitions);

// The root names every definition as a property, so each is declared
// once under its own name; the root's own declaration is removed.
const ROOT = 'ContractDocument';
const compiled = await compile(
  {
    ...document,
    title: ROOT,
    type: 'object',
    properties: Object.fromEntries(names.map((name) => [name, { $ref: `#/definitions/${name}` }])),
    additionalProperties: false,
  },
  ROOT,
  {
    additionalProperties: false,
    bannerComment: [
      '/**',
      ' * The platform half of the contract, generated from the Rust types of',
      ' * the `contract` crate by `npm run contract` in `apps/platform/scripts`.',
      ' * Do not edit: change the Rust types and run the command again.',
      ' */',
    ].join('\n'),
    format: false,
    ignoreMinAndMaxItems: true,
    unknownAny: true,
  },
);
const rootDeclaration = new RegExp(`^export interface ${ROOT} \\{\\n(?:.*\\n)*?\\}\\n`, 'gm');
if (compiled.match(rootDeclaration)?.length !== 1) {
  throw new Error(`the compiled document does not declare ${ROOT} once`);
}
// A Rust type that mirrors a type of the inference half names it with
// `tsType`; the file imports each such name from that half.
const inference = new Set();
JSON.stringify(document, (key, value) => {
  if (key === 'tsType' && /^[A-Z]\w*$/.test(value)) inference.add(value);
  return value;
});
const [banner, ...rest] = compiled.replace(rootDeclaration, '').split('*/\n');
const types = [
  `${banner}*/\n`,
  inference.size > 0
    ? `import type { ${[...inference].sort().join(', ')} } from './control.ts';\n`
    : '',
  rest.join('*/\n'),
].join('');

const declared = [...types.matchAll(/^export (?:type|interface) (\w+)/gm)].map((m) => m[1]);
const invented = declared.filter((name) => !names.includes(name));
const missing = names.filter((name) => !declared.includes(name));
if (invented.length > 0 || missing.length > 0) {
  throw new Error(
    `the TypeScript names differ from the contract's: ${[
      ...invented.map((name) => `${name} (TypeScript only)`),
      ...missing.map((name) => `${name} (Rust only)`),
    ].join(', ')}`,
  );
}

const prettier = createRequire(new URL('package.json', repository))('prettier');
const config = await prettier.resolveConfig(fileURLToPath(typesFile));
const agreed = JSON.parse(await readFile(new URL('names.json', emitted), 'utf8'));
const namesSource = [
  '/**',
  ' * The names the platform and its clients agree on outside the session API,',
  ' * generated from the `names` module of the `contract` crate by `npm run',
  ' * contract` in `apps/platform/scripts`. Do not edit: change the Rust',
  ' * constants and run the command again.',
  ' */',
  `export const PLATFORM_NAMES = ${JSON.stringify(agreed)} as const;`,
  '',
].join('\n');
const outputs = [
  [typesFile, await prettier.format(types, { ...config, filepath: fileURLToPath(typesFile) })],
  [
    namesFile,
    await prettier.format(namesSource, { ...config, filepath: fileURLToPath(namesFile) }),
  ],
  [manifestFile, await readFile(new URL('app.schema.json', emitted), 'utf8')],
  [marketFile, await readFile(new URL('market.components.json', emitted), 'utf8')],
];

const stale = [];
for (const [file, text] of outputs) {
  const committed = await readFile(file, 'utf8').catch(() => null);
  if (committed === text) continue;
  if (check) stale.push(fileURLToPath(file));
  else await writeFile(file, text);
}
if (stale.length > 0) {
  console.error(`stale, run npm run contract in apps/platform/scripts:\n${stale.join('\n')}`);
  process.exitCode = 1;
}
