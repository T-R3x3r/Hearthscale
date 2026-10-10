---
title: Settings and mentions
description: Declare settings that Hearthscale stores and shows on the app's settings page, and answer the composer's @ list with your app's items.
---

Two parts of an app are drawn by Hearthscale from its manifest, so they look and work the same in every app: its settings, on its page in **Settings**, and its items in the composer's `@` list.

## Settings

Declare each setting as a property of a JSON Schema object, with the value it has until the person changes it:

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

A setting is a `boolean`, a `string`, a `number` or an `integer`, with a `title`, a `default`, and an optional `description`, which shows in a tooltip of its row. A string may take `enum`, `minLength`, `maxLength` and `pattern`; a number `minimum`, `maximum` and `multipleOf`. A setting's name starts with a letter and holds letters, digits and `_`. Each default must fit its own setting, or the manifest is refused.

The person finds them on the app's page in **Settings**, which the **App settings** entry of the rail button's menu opens too. The page draws each one with Hearthscale's own controls, in the groups of `layout`, where every setting sits in exactly one group: a switch for a boolean, a picker for a string with `enum`, and a field for any other. Without `layout`, the settings show in one group, in the order the schema declares them. Each change is stored as the person makes it: a switch or a pick at once, a field when it loses the focus or on Enter. A value the schema refuses is not stored: the page says why, such as `The value of "limit" must be <= 50.`, and the field goes back to the value before. Hearthscale stores the values on this computer, and keeps them when the app is removed, until the person deletes what it left behind.

A `tool` item of a group is a button that calls one of the app's tools with `{}`: one its views may call, or a tool of its MCP server. A tool whose result names a view opens that view in a modal over the settings; any other shows its text, or the words of its failure, in a tooltip of the button. A tool for the app's views alone, `"visibility": ["app"]`, is the usual choice. A press is the person's own act, as a [quick action](/docs/developers/apps/surfaces#quick-actions) is: a tool for the app's views alone, or a tool of its bundled MCP server, runs at every level, because the person accepted it with the app. Any other tool that changes something or sends data out runs with no card at Auto and above, and Supervised asks once, with a card that names the button.

### Read them

The backend reads every value with `ctx.settings.get()` and hears each change with `ctx.settings.on('changed', fn)`, which needs no entry in `uses`:

```javascript
let { units, limit } = await ctx.settings.get();
ctx.settings.on('changed', (values) => {
  ({ units, limit } = values);
});
```

A view reads them from the host context as `hearthscale/settings`, and hears each change with the host context's change:

```javascript
const settings = app.getHostContext()?.['hearthscale/settings'];
app.onhostcontextchanged = (changed) => {
  if (changed['hearthscale/settings']) redraw(changed['hearthscale/settings']);
};
```

`ctx.settings.get()` rejects, and the host context holds no settings, for an app that declares none.

## Mentions {#mentions}

When the person types `@` in the composer, the list shows the items of every enabled app that declares `mentions`: a note, a part, a contact. A picked item rides the message, and the model reads the app, the item's name, its title and media type when you give them, and its address, and reaches it through the app's tools.

```json title="app.json"
"mentions": { "tool": "search_mentions" }
```

The tool takes `{ query }`, the words typed after `@`, empty for none, and answers `{ items }` as its structured result. Each item is an MCP resource link: the `uri` your app resolves it by, its `name`, and optionally the `title` the list shows in place of the name and a `mimeType`.

```javascript
tools: {
  async search_mentions({ query }) {
    const notes = await findNotes(query);
    return { items: notes.map((n) => ({ uri: `notes://${n.id}`, name: n.file, title: n.title })) };
  },
},
```

The tool may be a tool of the app's MCP server; `hearthscale import` turns the tool that OpenAI's `mentions/search` extension marks into this field. Declare it with `"visibility": ["app"]` when no agent needs it. The `@` list is a consent fact: once the person enables the app, it runs as they type, at every permission level, so keep the tool to reading. An app whose search fails, or answers no `{ items }`, shows no items, and your app's log says why.
