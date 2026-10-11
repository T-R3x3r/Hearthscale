---
title: Add settings and @ mentions
description: Declare settings that Hearthscale stores and shows on your app's settings page, and add your app's items to the composer's @ list.
---

Declare settings and mention search in `app.json`. Hearthscale renders the
settings and adds your search results to the composer's `@` list.

## Declare settings {#settings}

```json title="app.json"
"settings": {
  "schema": {
    "type": "object",
    "properties": {
      "units": { "type": "string", "title": "Units", "enum": ["metric", "imperial"], "default": "metric" },
      "limit": { "type": "integer", "title": "Results per search", "minimum": 5, "maximum": 50, "default": 25 },
      "previews": { "type": "boolean", "title": "Show previews", "description": "Draws a picture of each result.", "default": true }
    }
  },
  "layout": [
    { "title": "Search", "items": [{ "kind": "property", "property": "units" }, { "kind": "property", "property": "limit" }] },
    { "title": "Display", "items": [{ "kind": "property", "property": "previews" }, { "kind": "tool", "tool": "reset", "title": "Reset the index" }] }
  ]
}
```

Settings are JSON Schema properties with a `title`, valid `default` and
optional tooltip `description`. Names start with a letter and contain only
letters, digits and `_`.

- Types: boolean, string, number or integer.
- Strings: `enum`, `minLength`, `maxLength`, `pattern`.
- Numbers: `minimum`, `maximum`, `multipleOf`.

### Settings controls and layout

Booleans become switches, enums become pickers and other values become fields.
Each setting belongs to exactly one `layout` group. Without layout, one
**Settings** group follows schema order.

Switches and pickers save immediately; fields save on blur or Enter.
Invalid input shows an error and restores the previous value. Settings stay
on this computer through uninstall until retained app data is deleted.

### Add a button that runs a tool

A group's `tool` item calls the named tool with `{}`. It must be callable by
views; `visibility: ["app"]` is usual. A result view opens over Settings;
otherwise the tooltip shows text or an error.

Buttons follow [quick-action permissions](/docs/developers/apps/surfaces#quick-actions).

### Read the settings {#read-them}

```javascript
let { units, limit } = await ctx.settings.get();
ctx.settings.on('changed', (values) => {
  ({ units, limit } = values);
});
```

No `uses` entry is needed. Views read host context and its changes:

```javascript
const settings = app.getHostContext()?.['hearthscale/settings'];
app.onhostcontextchanged = (changed) => {
  if (changed['hearthscale/settings']) redraw(changed['hearthscale/settings']);
};
```

Apps without declared settings have no settings host context, and backend
`get()` rejects.

## Add your app's items to the @ list {#mentions}

```json title="app.json"
"mentions": { "tool": "search_mentions" }
```

The tool receives `{ query }` and returns structured `{ items }`:

```javascript
tools: {
  async search_mentions({ query }) {
    const notes = await findNotes(query);
    return { items: notes.map((n) => ({ uri: `notes://${n.id}`, name: n.file, title: n.title })) };
  },
},
```

Items are resource links with required `uri` and `name`, plus optional `title`
and `mimeType`. A title replaces the displayed name. Selected items attach
their metadata and address to the message; agents access them through app tools.

Use a backend or MCP tool. `hearthscale import` maps OpenAI's `mentions/search`
marker here. Make the search read-only: it runs as the user types at every
level after enablement. `visibility: ["app"]` keeps it hidden from agents.

Failures or missing `items` show no results. The app log records the reason
under `the mention search failed:`.
