---
title: Build views and panels
description: Add a custom interface using the shared design system and AppClient.
---

Use Hearthscale's **core-session** view when the app is mainly a conversation. Add a custom panel for a supporting view, or use an **own** main view for an app like Schedules.

The interface runs in the app's own realm. The host calls the default export of **ui.js** with an **AppClient**.

## Declare a panel

Add the panel to **contributes** in the manifest:

```json
{
  "contributes": {
    "main": { "title": "Hello", "kind": "core-session" },
    "panels": [{ "id": "hello", "title": "Hello" }]
  }
}
```

This is a fragment to merge into the [first app's manifest](/docs/developers/first-app), not a complete replacement manifest.

## Draw it with the design system

Use **@hearthscale/ui** for product controls. The realm already supplies the theme root and stylesheet; do not mount another ThemeRoot inside it.

```tsx title="ui.tsx"
import { createRoot } from 'react-dom/client';
import type { AppClient } from '@hearthscale/app';
import { InfoRow, SettingsCard, SettingsSection } from '@hearthscale/ui';

export default function activate(client: AppClient) {
  client.panel('hello', (element) => {
    const root = createRoot(element);
    root.render(
      <div className="hs-scroll hs-settings-scroll">
        <div className="hs-settings-content">
          <SettingsSection first>Hello</SettingsSection>
          <SettingsCard>
            <InfoRow title={client.app.name} value="Ready" />
          </SettingsCard>
        </div>
      </div>,
    );
    return () => root.unmount();
  });
}
```

Place the first app's folder at **tools/hello-hearthscale** in the source checkout. The repository already includes **tools/** packages in its workspace. Put **ui.tsx** beside **app.json**, then add these two files:

```json title="package.json"
{
  "name": "hello-hearthscale",
  "version": "0.1.0",
  "private": true,
  "dependencies": {
    "@hearthscale/app": "workspace:*",
    "@hearthscale/ui": "workspace:*",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  }
}
```

```json title="tsconfig.json"
{
  "compilerOptions": {
    "jsx": "react-jsx"
  }
}
```

From the repository root, install the workspace links and build the shared UI:

```sh
pnpm install
pnpm --filter @hearthscale/ui build
pnpm --filter hearthp cli dev tools/hello-hearthscale
```

Keep the desktop running and confirm the development link as in the first-app guide. The development command bundles the root-level **ui.tsx**; its TypeScript configuration selects React's automatic JSX runtime. Open the app's panel launcher and choose **Hello**.

The generated **ui.js** is an ES module. The backend remains CommonJS.

## Use a separate UI build

For a larger app, the source scaffolder provides a **ui/** folder with React and Vite. Run it from the repository root:

```sh
node tools/create-hearthscale-app/index.mjs my-app
```

The generated **ui/package.json** names SDK dependencies with package versions. To develop it inside this repository, add that UI folder to **pnpm-workspace.yaml**, change its **@hearthscale/app** and **@hearthscale/ui** dependencies to **workspace:***, then run **pnpm install** from the repository root. Build the UI with its **build** script before linking the app. Those SDK packages are private workspace packages; these instructions do not depend on an npm release.

**bundled/schedules/ui** is the working in-repository example. Its Vite build emits one **ui.js** and **ui.css** beside the manifest, preserves the entry's default export and leaves the manifest and backend in place. When using a separate UI build, rebuild that UI after edits; the app watcher does not run its nested Vite build for you.

## Main views and panel instances

Use **client.view(renderer)** for a main view declared as **kind: "own"**. Use **client.panel(id, renderer)** for a declared panel.

A panel with **instances: "many"** can open once per key:

```typescript
await client.panels.open({
  id: 'report',
  key: 'weekly-summary',
  title: 'Weekly summary',
});
```

This requires a **report** panel declaration. The renderer receives the key in its slot. Opening the same key focuses the existing instance.

## Talk to the backend

Use **client.call(name, body)** to reach the handler registered by **ctx.call**. Subscribe with **client.events(type, listener)** to receive app events. Keep messages JSON-shaped.

Use the returned cleanup functions when disposing a renderer. Stop listeners and unmount React roots so reopening a panel does not multiply subscriptions.

## Follow appearance and access

Use the supplied components and tokens so light mode, dark mode, fonts and sizing reach your view. Keep authentication and platform tokens out of the page.

A panel offered to another app requires a user-approved placement. Declaring **offersTo** makes it eligible; it does not grant placement automatically.
