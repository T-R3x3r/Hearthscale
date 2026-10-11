---
title: Add settings and @ mentions
description: Declare settings that Hearthscale stores and shows on your app's settings page, and add your app's items to the composer's @ list.
---

Declare settings and mention search in your manifest. Hearthscale renders the settings on your app's settings page and includes your app's search results in the composer's `@` list, using the same controls across apps.

## Declare settings {#settings}

Each setting is a property of a JSON Schema object, with the value it has until the user changes it.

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

- A setting is a `boolean`, a `string`, a `number` or an `integer`, with a `title`, a `default`, and an optional `description`. The description shows in a tooltip on the setting's row.
- A string can take `enum`, `minLength`, `maxLength` and `pattern`.
- A number can take `minimum`, `maximum` and `multipleOf`.
- A setting's name starts with a letter and has only letters, digits and `_`.
- Each default must be valid for its setting, or the manifest is refused.

### Settings controls and layout

The settings are on the app's page in **Settings**. **App settings** in the rail button's menu opens the same page. Hearthscale draws each setting with one of these controls:

- a switch for a boolean;
- a picker for a string with `enum`;
- a field for any other setting.

The page shows the settings in the groups of `layout`, and each setting must be in exactly one group. Without `layout`, the settings show in one group titled **Settings**, in the order the schema declares them.

Hearthscale stores each change as the user makes it: a switch or a pick at once, and a field when it loses focus or on Enter. A value the schema refuses is not stored. The page shows the error, such as `The value of "limit" must be <= 50.`, and the field goes back to its earlier value.

Hearthscale stores the values on this computer. It keeps them when the app is removed, until the user deletes what the app left behind.

### Add a button that runs a tool

A `tool` item in a group is a button that calls one of the app's tools with `{}`. The tool can be one the app's views may call, or a tool of the app's MCP server. A tool only for the app's views, `"visibility": ["app"]`, is the usual choice.

- If the tool's result names a view, the view opens in a modal over the settings.
- Otherwise the button's tooltip shows the result's text, or the error if the tool failed.

A click on the button follows the same rules as a [quick action](/docs/developers/apps/surfaces#quick-actions). A tool only for the app's views, or a tool of the app's bundled MCP server, runs at every level, because the user accepted it with the app. A tool with a lasting grant also runs at every level. Without such a grant, an app with no agent cannot run any other tool that modifies data or makes outbound requests. In an app with an agent, such a tool runs with no card at Auto and above. At Supervised, a tool without a lasting grant shows a card naming the button on each click.

### Read the settings {#read-them}

```javascript
let { units, limit } = await ctx.settings.get();
ctx.settings.on('changed', (values) => {
  ({ units, limit } = values);
});
```

The backend reads every value with `ctx.settings.get()`, and gets each change with `ctx.settings.on('changed', fn)`. Neither needs an entry in `uses`.

```javascript
const settings = app.getHostContext()?.['hearthscale/settings'];
app.onhostcontextchanged = (changed) => {
  if (changed['hearthscale/settings']) redraw(changed['hearthscale/settings']);
};
```

A view reads the settings from the host context as `hearthscale/settings`, and gets each change as a change of the host context.

For an app that declares no settings, `ctx.settings.get()` rejects with `<app name> declares no settings`, and the host context has no settings.

## Add your app's items to the @ list {#mentions}

```json title="app.json"
"mentions": { "tool": "search_mentions" }
```

When the user types `@` in the composer, the list shows the items of every enabled app that declares `mentions`, such as a note, a part or a contact. The selected item is attached to the message. The model reads the app, the item's name, its title and media type if you give them, and its address. It reaches the item through the app's tools.

```javascript
tools: {
  async search_mentions({ query }) {
    const notes = await findNotes(query);
    return { items: notes.map((n) => ({ uri: `notes://${n.id}`, name: n.file, title: n.title })) };
  },
},
```

The tool receives `{ query }`, where `query` is the text typed after `@`, or an empty string if nothing has been typed. It returns `{ items }` as its structured result. Each item is an MCP resource link:

- `uri`: the address your app finds the item by.
- `name`: the item's name.
- `title`: optional. The list shows it in place of the name.
- `mimeType`: optional.

The tool can be a tool of the app's MCP server. `hearthscale import` turns the tool that OpenAI's `mentions/search` extension marks into this field. Declare the tool with `"visibility": ["app"]` if no agent needs it.

The enable card lists the `@` list's tool under **Would allow**. Once the user enables the app, the tool runs as they type, at every permission level, so make it read only. If the search fails, or returns no `{ items }`, the list shows no items from your app. Your app's log then has a line that starts with `the mention search failed:` and gives the reason.
