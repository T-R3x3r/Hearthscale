---
title: Build with the UI kit
description: Build views with Hearthscale's CSS classes, tokens, React components and Remix Icons.
---

The UI kit, `@hearthscale/app-ui`, provides Hearthscale's design tokens, public `hs-*` CSS classes, React components and the full [Remix Icon](https://remixicon.com/) set. Views built with the kit match Hearthscale and follow the user's theme, colourway and colour scheme automatically.

## Use the classes and tokens {#what-every-view-already-has}

```html
<button class="hs-button" data-variant="secondary" data-size="sm">
  <i class="hs-icon ri-add-line"></i>New note
</button>
```

Hearthscale loads the kit into every view it builds from your package: the stylesheet with the tokens and the `hs-*` classes, and the Remix Icon font with its `ri-*` classes. The view's document is the theme root, `<html class="hs-shell hs-view" data-theme="dark">`, with `light` in the light scheme. Use the classes directly; you don't need to bundle the kit's stylesheet.

`CLASSES.md` in the package's `dist/` folder lists every public class, and `TOKENS.md` beside it lists every token with its dark and light value. After you install the package, they are in `node_modules/@hearthscale/app-ui/dist/`. The [classes](/docs/developers/themes/classes) and [tokens](/docs/developers/themes/tokens) pages contain the same references. A view may use every class there.

In your own CSS rules, use tokens for every colour, corner, size and duration, such as `color: var(--mut)` or `border-radius: var(--r-card)`. This lets themes and colourways apply to your view as they do to the rest of the window.

A `ui://` view that an MCP server serves gets no kit. It uses the MCP Apps style variables of the host context instead. See [Match Hearthscale's appearance](/docs/developers/views#look).

## Add an icon {#icons}

```html
<i class="hs-icon ri-mail-line"></i>
```

Use any Remix Icon by its name on remixicon.com.

The icon inherits the surrounding text's colour and font size. `hs-icon` sets its box size and applies the design system's icon states, including the dim colour in pickers and search fields and the pressed state of its control. Do not draw an icon by hand. The kit carries Remix Icon 4.8.0, under the Apache License 2.0.

For a button that opens or folds a sidebar, use Hearthscale's own sidebar icons, as Hearthscale's sidebars do. Show the shape the sidebar will take: `hs-glyph-side-narrow` while the sidebar is open, `hs-glyph-side-wide` while it is folded.

```html
<i class="hs-icon hs-glyph-side-narrow"></i>
```

## Use React components {#draw-with-react}

For a React view, install the kit and import its components:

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

Bundle the view into one ES module under `views/`. Include React and the kit in your bundle. Leave the MCP Apps library external because Hearthscale supplies it:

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

esbuild bundles the view without type-checking it. Install TypeScript and the React types so your editor and `npx tsc` can check component props and icon names. Use this `tsconfig.json`:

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

| Kind           | Components                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------ |
| Actions        | `Button`, `IconButton`                                                                     |
| Surfaces       | `Card`, `SettingsCard`, `SettingsSection`, `EmptyState`, `Notice`                          |
| Scrolling      | `OverlayScroll`                                                                            |
| Rows           | `ListRow`, `InfoRow`, `LinkRow`, `FactRow`, `ToggleRow`                                    |
| Fields         | `TextField`, `TextInput`, `Toggle`, `SegmentedControl`, `SettingsSearch`, `SettingsSelect` |
| Tabs           | `SettingsTabs`                                                                             |
| Status         | `Chip`, `StatusWord`                                                                       |
| Text           | `PageTitle`, `Label`, `Mono`                                                               |
| Menus and tips | `MenuSurface`, `MItem`, `MSub`, `MDivider`, `MSection`, `anchorFrom`, `useFloatingTips`    |
| Dialogs        | `ShellConfirm`                                                                             |
| Icons          | `Icon`                                                                                     |

Each component uses the same `hs-*` classes as its Hearthscale counterpart, so the same theme rules apply. `<Icon name="mail-line" size={16} />` draws the same icon as the class. Its `name` is typed: your editor completes every icon name, `side-wide` and `side-narrow` included, and refuses one that does not exist.

Give each action a label that names it. If you need to give a reason, put it in a tooltip with `useFloatingTips`, not in a line of text under the action.

### How menus close {#menus}

A `MenuSurface` without `keyboard` closes when the pointer leaves its safe area. This area includes the trigger element, the menu, the band directly between them, and a triangle from the point where the pointer left the trigger to the menu's near edge. The triangle lets the user move toward any menu row without closing it.

- If the menu opens while the pointer is elsewhere, for example from a key press, it stays open until the pointer has been on the element or on the menu.
- Escape closes the menu.
- An `MSub` submenu uses the same rule, with its row as the trigger. Its parent menu stays open while the pointer is in the submenu or on the safe path to it.
- A row opens its submenu only when no other row in that menu has one open.

A `MenuSurface` with `keyboard` takes keyboard focus. Use the arrow keys, Home and End to move between rows. It closes on Escape or Tab, when the window loses focus, or when the user clicks outside both the menu and its trigger.

## Preview a view outside Hearthscale {#previews-outside-hearthscale}

For a standalone preview or component story, import both stylesheets. Use the same root classes and background as a hosted view:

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
