---
title: Build views and panels
description: Add a custom interface with the design system and AppClient.
---

Use Hearthscale's `core-session` view when the app is mainly a conversation. Add a panel for a supporting view beside it, or use an `own` main view for an app like Schedules. The interface runs in the app's own web view: Hearthscale loads `ui.js` there and calls its default export with an `AppClient`.

This guide adds a **Greetings** panel to the [first app](/docs/developers/start/first-app). It lists every greeting, and a new one appears the moment the tool makes it.

:::figure{caption="The Greetings panel beside a conversation. The backend stores each greeting and tells the panel about it."}
![The Hello app with a conversation greeting Ada and Grace, and a Greetings panel listing Hello, Ada! and Hello, Grace!](/docs/images/dev-panel.jpg)
:::

## Set up the folder

An interface built with React and `@hearthscale/ui` needs those packages installed beside it. Keep the app inside your checkout and make it part of the workspace:

::::steps
:::step

### Move the app into the checkout

Put the folder at `my-apps/hello-hearthscale` in your Hearthscale checkout, and add its parent to `pnpm-workspace.yaml`:

```yaml title="pnpm-workspace.yaml"
packages:
  # …the entries already there…
  - my-apps/*
```

:::
:::step

### Add the package files

```json title="package.json"
{
  "name": "hello-hearthscale",
  "version": "0.1.0",
  "private": true,
  "dependencies": {
    "@hearthscale/app": "workspace:*",
    "@hearthscale/ui": "workspace:*",
    "react": "^19.3.0",
    "react-dom": "^19.3.0"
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

Then run `pnpm install` in the checkout.
:::
::::

## Declare the panel

Add the panel to `contributes` in `app.json`:

```json
"contributes": {
  "main": { "title": "Hello", "kind": "core-session" },
  "panels": [{ "id": "greetings", "title": "Greetings" }]
}
```

## Remember and announce greetings

In `backend.js`, make the tool store each greeting and announce it, and answer the panel when it asks for the list:

```javascript title="backend.js"
execute: async (args) => {
  const text = 'Hello, ' + args.name + '!';
  const greetings = (await ctx.store.get('greetings')) ?? [];
  await ctx.store.set('greetings', [...greetings, text]);
  await ctx.events.emit({ type: 'greeted', data: text, durable: false });
  return text;
},
```

```javascript title="backend.js, in activate"
await ctx.call(async (name) => {
  if (name === 'greetings') return (await ctx.store.get('greetings')) ?? [];
  throw new Error('unknown call: ' + name);
});
```

## Draw it with the design system

Save this as `ui.tsx` beside `app.json`. `hearthscale dev` bundles it into `ui.js`.

```tsx title="ui.tsx"
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { AppClient } from '@hearthscale/app';
import { InfoRow, SettingsCard, SettingsSection } from '@hearthscale/ui';

function Greetings({ client }: { client: AppClient }) {
  const [greetings, setGreetings] = useState<string[]>([]);

  useEffect(() => {
    void client.call('greetings').then((list) => setGreetings(list as string[]));
    return client.events('greeted', (text) => setGreetings((list) => [...list, text as string]));
  }, [client]);

  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-settings-content">
        <SettingsSection first>Greetings</SettingsSection>
        <SettingsCard>
          {greetings.length === 0 && <InfoRow title="No greetings yet" value="" />}
          {greetings.map((text, i) => (
            <InfoRow key={i} title={text} value={`#${i + 1}`} />
          ))}
        </SettingsCard>
      </div>
    </div>
  );
}

export default function activate(client: AppClient) {
  client.panel('greetings', (element) => {
    const root = createRoot(element);
    root.render(<Greetings client={client} />);
    return () => root.unmount();
  });
}
```

And this as `ui.css`, so the page scrolls inside the panel:

```css title="ui.css"
.hs-realm .hs-settings-scroll {
  position: absolute;
  inset: 0;
}
```

Run `hearthscale dev .` in the app folder, open a Hello conversation and choose the panel button at the top right, or press **Ctrl+.**. Ask Hello to greet someone and watch the list grow.

The web view already has Hearthscale's theme and stylesheet, so light and dark mode, fonts and sizes reach your page. Do not mount a `ThemeRoot` of your own. Use the components and `hs-*` classes of `@hearthscale/ui` rather than styling controls yourself.

## Register renderers at once

Hearthscale draws one surface at a time in the web view: the main view, or one panel. Register a renderer for each surface in `activate`, before it returns, with `client.view(renderer)` for an `own` main view or `client.panel(id, renderer)` for a panel. The renderer receives the element to draw into and the slot, and returns a function that undoes it. Stop listeners and unmount React there, so reopening a panel does not multiply subscriptions.

A panel with `instances: "many"` opens one tab per key:

```typescript
await client.panels.open({ id: 'report', key: 'weekly-summary', title: 'Weekly summary' });
```

The renderer finds the key in `slot.key`. Opening a key that is already open focuses its tab.

A `markdown` main view needs no interface at all: Hearthscale calls your `ctx.call` handler with the name `main.markdown` and shows the Markdown it returns.

## Talk to the backend

`client.call(name, body)` reaches the one handler the backend registered with `ctx.call`; a second registration replaces the first. The handler receives the name, the body and who is calling, and may take 30 seconds. An error it throws rejects the call with the same message.

`client.events(type, listener)` hears what the backend sends with `ctx.events.emit({ type, data, durable: false })`, or every event with `'*'`. A durable event with a session is written into that conversation instead. Keep every value JSON.

## What a page may load

The web view is locked down:

- Scripts come only from your `ui.js`. There is no `eval` and no remote script.
- The page can connect only to the hosts in `disclosures.network`.
- Images and fonts come from the app's files or `data:` addresses.
- Hearthscale serves only `ui.js`, `ui.css`, `icon.svg`, `icon.png` and files under `assets/`. Bundle everything else into `ui.js`.
- Links open in the person's browser through `client.open({ url })`, and a conversation through `client.open({ session })`.

## A larger interface

For a bigger interface, give it a `ui/` folder with its own Vite build that writes one `ui.js` and one `ui.css` beside the manifest. `bundled/schedules/ui` in the checkout is a working example. `hearthscale dev` does not run that build: run it yourself, and the new `ui.js` is linked like any other change.

A panel can be offered to other apps with `offersTo`. It shows inside another app only after the person places it there on that app's settings page.
