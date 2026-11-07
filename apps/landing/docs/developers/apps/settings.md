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
    { "title": "Display", "items": [{ "kind": "property", "property": "previews", "action": { "tool": "reset", "title": "Reset" } }] }
  ]
}
```

Settings are JSON Schema properties with a `title`, valid `default` and
optional tooltip `description`. Names start with a letter and contain only
letters, digits and `_`.

- Types: boolean, string, number, integer or [array](#lists).
- Strings: `enum`, [`optionsFrom`](#options-from), `minLength`, `maxLength`, `pattern`,
  and `multiline` and `placeholder` for a field.
- Numbers: `minimum`, `maximum`, `multipleOf`.

### Settings controls and layout

Booleans become switches, `enum` and `optionsFrom` become pickers and other values become fields.
Each setting belongs to exactly one `layout` group. Without layout, one
**Settings** group follows schema order.

Switches and pickers save immediately; fields save on blur or Enter.
Invalid input shows an error and restores the previous value. Settings stay
on this computer through uninstall until retained app data is deleted.

### Pick from a list only the computer knows {#options-from}

`enum` states its choices in the manifest. For a list that depends on the
computer, such as its microphones, cameras or windows, name a tool with
`optionsFrom` in place of `enum`:

```json title="app.json"
"microphone": { "type": "string", "title": "Microphone", "optionsFrom": "microphones", "default": "" }
```

```javascript
tools: {
  async microphones() {
    const found = await ctx.capture.devices('microphone');
    return {
      options: [
        { value: '', label: 'System default' },
        ...found.map(({ name }) => ({ value: name, label: name })),
      ],
    };
  },
},
```

The tool is called with `{}` and answers `{ options: [{ value, label }] }`. The
settings page calls it when the page opens, and again each time the pointer or
the focus reaches the picker, so a device connected a moment ago is there. No
press starts these calls. Declare the tool in `tools` with `mutating: false` and
`outbound: false`, and let views call it: `visibility: ["app"]` is usual. A
manifest that names any other tool is refused. Inside the tool, a request that
needs a press, such as an install or an account, is refused.

A saved value the list no longer holds shows as
**Not available**. Check the value when you use it, and refuse in words:
the platform does not know the list. A device keeps its `id` only while the
user's window runs, so save its name, and find its `id` when you start a capture.

### Keep a list {#lists}

A setting of type `array` holds a list of strings. It shows as a field that adds
an entry, and a chip for each entry that takes it away when pressed.

```json title="app.json"
"words": {
  "type": "array",
  "title": "Dictionary",
  "items": { "type": "string", "maxLength": 200 },
  "maxItems": 100,
  "placeholder": "Add a word or name",
  "default": []
}
```

### Show a row by another setting {#when}

Add `when` to a layout item to show its row only while another setting holds a
value:

```json title="app.json"
{
  "kind": "property",
  "property": "instructions",
  "when": { "property": "instructionsKind", "is": "Your own" }
}
```

The setting keeps its value while its row is hidden.

### Add a button that runs a tool

Add `action` to a setting's layout item to place a button beside its control:

```json title="app.json"
{
  "kind": "property",
  "property": "microphone",
  "action": { "tool": "test_microphone", "title": "Test" }
}
```

Use this for a button that acts on what the row names. A list or a field of
several lines fills its row and takes no `action`. For a button that belongs to
no setting, use an item of its own:

```json title="app.json"
{ "kind": "tool", "tool": "reset", "title": "Reset the index" }
```

Either calls the named tool with `{}`. The tool must be callable by views;
`visibility: ["app"]` is usual. A result view opens over Settings; otherwise the
tooltip shows text or an error.

For a press that cannot be undone, add `confirm`. The button shows in red with a trash icon
and asks first, and the answer that goes ahead carries the button's title:

```json title="app.json"
{
  "tool": "forget_all",
  "title": "Clear",
  "confirm": { "title": "Clear the history?", "body": "Every entry goes. This cannot be undone." }
}
```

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

## Open your app's settings page {#open}

Your app's page in **Settings → Apps** shows its settings, its models, its
triggers and its permission level. To send the user there from a view, call
`hearthscale/ui/open-settings` on a click, with the `call` helper from
[Connect to Hearthscale](/docs/developers/views#connect):

```javascript title="views/main.js"
document.querySelector('.settings').addEventListener('click', () => {
  void call('hearthscale/ui/open-settings');
});
```

Settings opens in the window at your app's page, as it does when the user
opens it. The request takes no params and opens only your app's page; a
request with params is refused. It needs no `uses` entry, and it is refused
without a recent click or key press inside the view.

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
