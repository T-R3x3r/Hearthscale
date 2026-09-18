#!/usr/bin/env node
/**
 * `create-hearthscale-app <name>` writes the smallest app that runs: a
 * manifest, a backend with one tool, and a page in React on the design
 * system that Vite builds into the `ui.js` and `ui.css` the app window
 * loads. `hearthscale dev` inside the folder links it into a running
 * daemon.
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
  categories: ['utilities'],
  payment: 'free',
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

const uiPackage = {
  name: `${id}-ui`,
  private: true,
  type: 'module',
  scripts: { build: 'tsc --noEmit && vite build' },
  dependencies: {
    '@hearthscale/app': '^0.1.0',
    '@hearthscale/ui': '^0.1.0',
    react: '^18.3.1',
    'react-dom': '^18.3.1',
  },
  devDependencies: {
    '@types/react': '^18.3.12',
    '@types/react-dom': '^18.3.1',
    '@vitejs/plugin-react': '^4.3.3',
    typescript: '^5.6.3',
    vite: '^5.4.10',
  },
};

const uiTsconfig = {
  compilerOptions: {
    target: 'ES2022',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    module: 'ESNext',
    moduleResolution: 'bundler',
    allowImportingTsExtensions: true,
    jsx: 'react-jsx',
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  },
  include: ['src', 'vite.config.ts'],
};

const uiVite = `import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The app window loads exactly \`ui.js\` and \`ui.css\` from the app's folder,
// so the build lands both there as single files and touches nothing else.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '..',
    emptyOutDir: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/index.tsx',
      // The entry's default export is what the window calls.
      preserveEntrySignatures: 'strict',
      output: {
        format: 'es',
        inlineDynamicImports: true,
        entryFileNames: 'ui.js',
        assetFileNames: 'ui.css',
      },
    },
  },
});
`;

const uiEntry = `import { createRoot } from 'react-dom/client';
import type { AppClient } from '@hearthscale/app';
import { InfoRow, SettingsCard, SettingsSection } from '@hearthscale/ui';
import './ui.css';

function Hello({ client }: { client: AppClient }) {
  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-settings-content">
        <SettingsSection first>Hello</SettingsSection>
        <SettingsCard>
          <InfoRow title={\`\${client.app.name} says hello from its own window.\`} value={null} />
        </SettingsCard>
      </div>
    </div>
  );
}

export default function activate(client: AppClient) {
  client.panel('hello', (element) => {
    const root = createRoot(element);
    root.render(<Hello client={client} />);
    return () => root.unmount();
  });
}
`;

const uiCss = `/* The app's own rules, over the design system the window serves. */
.hs-realm .hs-settings-scroll {
  position: absolute;
  inset: 0;
}
`;

const readme = `# ${id}

A Hearthscale app. Build its page, then develop it against a running daemon:

\`\`\`
cd ui && npm install && npm run build && cd ..
hearthscale dev
\`\`\`

The manifest is \`app.json\`; every capability the app wants is declared
there and consented once, at enable. \`backend.js\` runs in a fenced
process beside the platform. \`ui/\` is the page, React on the design
system, and its build writes the \`ui.js\` and \`ui.css\` the app's own
window loads.
`;

await mkdir(join(dir, 'ui', 'src'), { recursive: true });
await writeFile(join(dir, 'app.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(join(dir, 'backend.js'), backend);
await writeFile(join(dir, 'ui', 'package.json'), JSON.stringify(uiPackage, null, 2) + '\n');
await writeFile(join(dir, 'ui', 'tsconfig.json'), JSON.stringify(uiTsconfig, null, 2) + '\n');
await writeFile(join(dir, 'ui', 'vite.config.ts'), uiVite);
await writeFile(join(dir, 'ui', 'src', 'index.tsx'), uiEntry);
await writeFile(join(dir, 'ui', 'src', 'ui.css'), uiCss);
await writeFile(join(dir, 'README.md'), readme);
console.log(`created ${dir} — run \`hearthscale dev\` inside it`);
