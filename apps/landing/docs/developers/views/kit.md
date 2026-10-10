---
title: The UI kit
description: Draw a view with Hearthscale's classes, tokens, React parts and the whole Remix Icon set.
---

The UI kit, `@hearthscale/app-ui`, is the part of Hearthscale's design system an app's view may draw with: the tokens, the public `hs-*` classes, React parts built from them, and every icon of [Remix Icon](https://remixicon.com/). A view drawn with it looks like the rest of Hearthscale and follows the person's theme, colourway and colour scheme, with nothing of its own to keep in step.

## What every view already has

Hearthscale loads the kit into every view it builds from your package: the stylesheet with the tokens and the `hs-*` classes, and the Remix Icon font with its `ri-*` classes. The view's document is the theme root, `<html class="hs-shell hs-view" data-theme="dark">`, with `light` in the light scheme, so you bundle no stylesheet of the kit. Write the classes:

```html
<button class="hs-button" data-variant="secondary" data-size="sm">
  <i class="hs-icon ri-add-line"></i>New note
</button>
```

`CLASSES.md` in the package's `dist/` folder, `node_modules/@hearthscale/app-ui/dist/` once you install it, lists every public class, and `TOKENS.md` beside it every token with its dark and light value, as the [classes](/docs/developers/themes/classes) and [tokens](/docs/developers/themes/tokens) pages do. A view may use every class there. Give your own rules tokens for every colour, corner, size and duration, such as `color: var(--mut)` or `border-radius: var(--r-card)`, so a theme and a colourway reach your view as they reach the rest of the window.

A `ui://` view that an MCP server serves gets no kit: it keeps the MCP Apps style variables of the host context instead. See [Wear the host's look](/docs/developers/views#look).

## Icons

Every Remix Icon is there by its name on remixicon.com:

```html
<i class="hs-icon ri-mail-line"></i>
```

The mark takes the colour of the text around it, and the font size around it. `hs-icon` gives it the box of its size and the states of the design system's drawn marks: the dim ink in a picker or a search field, and the press of the control it sits in. Draw no icon by hand. The kit carries Remix Icon 4.8.0, under the Apache License 2.0.

## Draw with React

In a React view, install the kit and import its parts:

```sh
npm install @hearthscale/app-ui react react-dom
npm install --save-dev @modelcontextprotocol/ext-apps@1.7.5 esbuild typescript @types/react @types/react-dom
```

```tsx title="src/notes.tsx"
import { createRoot } from 'react-dom/client';
import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';
import { Button, Card, EmptyState, Icon } from '@hearthscale/app-ui';

function Notes() {
  return (
    <Card>
      <EmptyState icon={<Icon name="sticky-note-line" size={30} />} title="No notes yet">
        <Button icon={<Icon name="add-line" size={14} />}>New note</Button>
      </EmptyState>
    </Card>
  );
}

const app = new App({ name: 'Notes', version: '1.0.0' }, {});
await app.connect(new PostMessageTransport(window.parent, window.parent));
createRoot(document.body.appendChild(document.createElement('div'))).render(<Notes />);
```

Bundle the view into one ES module under `views/`, with React and the kit inside it and the MCP Apps library left out, because Hearthscale gives every view its own copy:

```javascript title="build.mjs"
import { build } from 'esbuild';

await build({
  entryPoints: ['src/notes.tsx'],
  outfile: 'views/notes.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  jsx: 'automatic',
  external: ['@modelcontextprotocol/ext-apps'],
  define: { 'process.env.NODE_ENV': '"production"' },
});
```

Run `node build.mjs` before `hearthscale dev`, or with each change; `hearthscale dev` copies `views/` as it is. Keep `node_modules` and your sources out of `views/`.

esbuild builds the view and checks no types. TypeScript and the React types let your editor and `npx tsc` check the parts and the icon names, with this `tsconfig.json`:

```json title="tsconfig.json"
{
  "compilerOptions": {
    "target": "es2022",
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "lib": ["es2022", "dom", "dom.iterable"]
  },
  "include": ["src"]
}
```

| Kind           | Parts                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------ |
| Actions        | `Button`, `IconButton`                                                                     |
| Surfaces       | `Card`, `SettingsCard`, `SettingsSection`, `EmptyState`, `Notice`                          |
| Rows           | `ListRow`, `InfoRow`, `LinkRow`, `FactRow`, `ToggleRow`                                    |
| Fields         | `TextField`, `TextInput`, `Toggle`, `SegmentedControl`, `SettingsSearch`, `SettingsSelect` |
| Tabs           | `SettingsTabs`                                                                             |
| Status         | `Chip`, `StatusWord`                                                                       |
| Text           | `PageTitle`, `Label`, `Mono`                                                               |
| Menus and tips | `MenuSurface`, `MItem`, `MSub`, `MDivider`, `MSection`, `anchorFrom`, `useFloatingTips`    |
| Dialogs        | `ShellConfirm`                                                                             |
| Icons          | `Icon`                                                                                     |

Each part draws the same `hs-*` classes as the same part in Hearthscale, so a theme reaches it as it reaches the shell. `<Icon name="mail-line" size={16} />` draws the same mark as the class, and its `name` is typed: your editor completes every icon's name and refuses one that does not exist.

Give each action a label that names it. Where a reason is needed, give it in a tooltip with `useFloatingTips`, not in a line of text under the action.

A `MenuSurface` without `keyboard` closes when the pointer leaves both the element it opened from and the menu. On the way between them it stays open: the pointer may cross the triangle from where it left that element to the menu's near edge, so it reaches any row. An `MSub` flyout closes the same way from its row. A `MenuSurface` with `keyboard` takes the focus instead, and closes on a press outside it, Escape or Tab.

## Previews outside Hearthscale

For a preview page or a component story, import the two sheets and give the page the root Hearthscale gives a view, on the plate a view sits on:

```js
import '@hearthscale/app-ui/ui.css';
import '@hearthscale/app-ui/remixicon.css';
```

```html
<html class="hs-shell hs-view" data-theme="dark" style="background: var(--win)"></html>
```

## The rail icon

The rail shows the `icon` of your `app.json` 18 pixels square, beside Hearthscale's own marks. Draw it to sit among them:

- **A 20-pixel grid.** A square `viewBox="0 0 24 24"` with the shape inside the central 20 by 20, with 2 units clear on every side.
- **One colour.** The weight of Remix Icon's line marks, with no gradient, no shadow and no text.
- **`currentColor`.** Draw every shape in `currentColor` and set the ink once, on the root. The rail shows the icon as a picture, which takes no colour from the page, so give one file per scheme, the two differing in that one colour: `#111111` in the light file and `#ffffff` in the dark file.

```json title="app.json"
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

```svg title="assets/icon-light.svg"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="#111111">
  <path fill="currentColor" d="M5 4h14v2H5zM5 9h14v2H5zM5 14h9v2H5z" />
</svg>
```

A Remix Icon makes a good rail icon: take its SVG file from remixicon.com and set the colour on its root.
