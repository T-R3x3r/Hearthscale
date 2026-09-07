#!/usr/bin/env node
/**
 * `create-hearthscale-app <name>` writes the smallest app that runs: a
 * manifest, a backend with one tool, and a client half with one panel.
 * `hearthscale dev` inside the folder links it into a running daemon.
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const name = process.argv[2];
if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(basename(name))) {
  console.error('usage: create-hearthscale-app <name>   (lowercase letters, digits, dashes)');
  process.exit(1);
}
const dir = resolve(name);
const id = basename(dir);
if (existsSync(dir)) {
  console.error(`${dir} already exists`);
  process.exit(1);
}
await mkdir(dir, { recursive: true });

const manifest = {
  $schema: 'https://hearthscale.com/app.schema.json',
  id,
  name: id,
  version: '0.1.0',
  api: 1,
  description: `The ${id} app.`,
  disclosures: { network: [], pathsOutsideDataRoot: [] },
  agent: { name: id, model: { kind: 'chat', tools: true, vision: false } },
  sessions: 'many',
  tools: [
    {
      name: 'greet',
      title: 'Greet',
      description: 'Composes a greeting for one name.',
      mutating: false,
      outbound: false,
    },
  ],
  contributes: {
    main: { title: id, kind: 'core-session' },
    panels: [{ id: 'hello', title: 'Hello' }],
  },
};

const backend = `'use strict';
const { defineApp, tool, p } = require('@hearthscale/app');

module.exports = defineApp({
  async activate(ctx) {
    await ctx.tools.register(
      tool({
        name: 'greet',
        title: 'Greet',
        description: 'Composes a greeting for one name.',
        mutating: false,
        outbound: false,
        parameters: p.object({ name: p.string('The name to greet.') }, ['name']),
        async execute(args) {
          return \`Hello, \${String(args.name)}!\`;
        },
      }),
    );

    await ctx.agent((a) => {
      a.prompt.layer('persona', 'You are ${id}, a friendly assistant.', 'static');
      a.tools.add('greet');
    });
  },
});
`;

const ui = `export default function activate(app) {
  app.panel('hello', (element) => {
    element.style.cssText = 'padding:16px;color:var(--text);';
    element.textContent = \`\${app.app.name} says hello from its own realm.\`;
    return () => element.replaceChildren();
  });
}
`;

const readme = `# ${id}

A Hearthscale app. Develop it against a running daemon:

\`\`\`
hearthscale dev
\`\`\`

The manifest is \`app.json\`; every capability the app wants is declared
there and consented once, at enable. \`backend.js\` runs in a fenced
process beside the platform; \`ui.js\` runs in the app's own window.
`;

await writeFile(join(dir, 'app.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(join(dir, 'backend.js'), backend);
await writeFile(join(dir, 'ui.js'), ui);
await writeFile(join(dir, 'README.md'), readme);
console.log(`created ${dir} — run \`hearthscale dev\` inside it`);
