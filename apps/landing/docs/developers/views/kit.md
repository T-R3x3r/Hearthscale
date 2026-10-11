---
title: Draw a view with the UI kit
description: Draw a view with Hearthscale's classes, tokens, React parts and the whole Remix Icon set.
---

The UI kit, `@hearthscale/app-ui`, is the part of Hearthscale's design system that a view can draw with: the tokens, the public `hs-*` classes, React parts built from them, and every icon of [Remix Icon](https://remixicon.com/). A view drawn with it looks like the rest of Hearthscale and follows the user's theme, colourway and colour scheme, and you have nothing to keep in sync.

## Use the classes and tokens {#what-every-view-already-has}

```html
<button class="hs-button" data-variant="secondary" data-size="sm">
  <i class="hs-icon ri-add-line"></i>New note
</button>
```

Hearthscale loads the kit into every view it builds from your package: the stylesheet with the tokens and the `hs-*` classes, and the Remix Icon font with its `ri-*` classes. The view's document is the theme root, `<html class="hs-shell hs-view" data-theme="dark">`, with `light` in the light scheme. So you bundle no stylesheet of the kit, and you write the classes.

`CLASSES.md` in the package's `dist/` folder lists every public class, and `TOKENS.md` beside it lists every token with its dark and light value. After you install the package, they are in `node_modules/@hearthscale/app-ui/dist/`. The [classes](/docs/developers/themes/classes) and [tokens](/docs/developers/themes/tokens) pages list the same. A view may use every class there.

In your own CSS rules, use tokens for every colour, corner, size and duration, such as `color: var(--mut)` or `border-radius: var(--r-card)`. Then a theme and a colourway reach your view as they reach the rest of the window.

A `ui://` view that an MCP server serves gets no kit. It uses the MCP Apps style variables of the host context instead. See [Match Hearthscale's look](/docs/developers/views#look).

## Add an icon {#icons}

```html
<i class="hs-icon ri-mail-line"></i>
```

Every Remix Icon is there, by its name on remixicon.com.

The icon takes the colour and the font size of the text around it. `hs-icon` gives it a box of its size and the states of the design system's icons: the dim colour in a picker or a search field, and the pressed look of the control it sits in. Do not draw an icon by hand. The kit carries Remix Icon 4.8.0, under the Apache License 2.0.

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

Bundle the view into one ES module under `views/`. Put React and the kit inside it, and leave the MCP Apps library out, because Hearthscale gives every view a copy:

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

Run `node build.mjs` before `hearthscale dev`, and after each change. `hearthscale dev` copies `views/` without changes. Keep `node_modules` and your sources out of `views/`.

esbuild builds the view but checks no types. With TypeScript and the React types, your editor and `npx tsc` check the parts and the icon names. Use this `tsconfig.json`:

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

Each part draws the same `hs-*` classes as the same part in Hearthscale, so a theme reaches it as it reaches the rest of the window. `<Icon name="mail-line" size={16} />` draws the same icon as the class. Its `name` is typed: your editor completes every icon name and refuses one that does not exist.

Give each action a label that names it. If you need to give a reason, put it in a tooltip with `useFloatingTips`, not in a line of text under the action.

### How menus close {#menus}

A `MenuSurface` without `keyboard` closes when the pointer leaves it. It stays open while the pointer is on the element it opened from, on the menu, or on the way between the two. The way is the band straight between them, and the triangle from the point where the pointer left the element to the menu's near edge, so the pointer can reach any row.

- If the menu opens while the pointer is elsewhere, for example from a key press, it stays open until the pointer has been on the element or on the menu.
- Escape closes the menu.
- An `MSub` flyout closes the same way, with its row as the element it opened from. While the pointer is on a flyout or on the way to it, the menu under it stays open too.
- A row opens its flyout only while no other row of the menu has one open.

A `MenuSurface` with `keyboard` takes the focus instead. The arrow keys, Home and End move between rows. It closes on a click outside it and the element it opened from, on Escape or Tab, and when the window loses the focus.

## Preview a view outside Hearthscale {#previews-outside-hearthscale}

For a preview page or a component story, import the two stylesheets. Give the page the root that Hearthscale gives a view, on the background a view sits on:

```js
import '@hearthscale/app-ui/ui.css';
import '@hearthscale/app-ui/remixicon.css';
```

```html
<html class="hs-shell hs-view" data-theme="dark" style="background: var(--win)"></html>
```

## Draw the rail icon {#the-rail-icon}

```json title="app.json"
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

The rail shows the `icon` of your `app.json` at 18 pixels square, beside Hearthscale's icons. Draw it to match them:

- **A 20-pixel grid.** A square `viewBox="0 0 24 24"`, with the shape inside the central 20 by 20 and 2 units clear on every side.
- **One colour.** The line weight of Remix Icon's line icons, with no gradient, no shadow and no text.
- **`currentColor`.** Draw every shape in `currentColor` and set the colour once, on the root. The rail shows the icon as a picture, which takes no colour from the page. So give one file per scheme, with only that colour different: `#111111` in the light file and `#ffffff` in the dark file.

```svg title="assets/icon-light.svg"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="#111111">
  <path fill="currentColor" d="M5 4h14v2H5zM5 9h14v2H5zM5 14h9v2H5z" />
</svg>
```

A Remix Icon makes a good rail icon: take its SVG file from remixicon.com and set the colour on its root.
