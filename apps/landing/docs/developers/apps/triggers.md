---
title: Start the app from a hotkey, the tray or a script
description: Name the events that start your app's backend, a hotkey in any program, a tray item or a call from a program on this computer, and hand what they bring to an agent.
---

A trigger starts the app's backend when it is not running and calls the
handler the backend registered for it. A package that declares triggers needs
a `backend.js`: packing and the Marketplace refuse one without it. The enable
card lists every trigger, such as **Starts when you press
CommandOrControl+Shift+Space in any program**.

```json title="app.json"
"triggers": [
  { "name": "dictate", "kind": "hotkey", "keys": "CommandOrControl+Shift+Space" },
  { "name": "record", "kind": "tray", "title": "Start recording" },
  { "name": "webhook", "kind": "inbound" }
]
```

```javascript
module.exports = {
  activate(ctx) {
    ctx.triggers.on('dictate', () => startDictation());
    ctx.triggers.on('record', () => startRecording());
    ctx.triggers.on('webhook', (data) => handle(data));
  },
};
```

## Kinds {#kinds}

| `kind`    | Fields                                                                 | When it fires                                    |
| --------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| `hotkey`  | `keys`: a combination with at least one modifier, as Electron names it | The user presses the keys in any program.        |
| `tray`    | `title`: the item's words, at most 60 characters                       | The user chooses the item in the tray's menu.    |
| `inbound` |                                                                        | A program on this computer posts to its address. |

Each trigger has a `name` of its own in the manifest, of lowercase letters,
digits and dashes. The tray's menu shows an item as the app's name and its
`title`, such as **Notes: Start recording**. Hotkeys and tray items work while
the Hearthscale desktop app runs.

`keys` names modifiers such as `CommandOrControl`, `Control`, `Alt`, `Shift`
and `Super`, then one key: a capital letter, a digit, `F1` to `F24`, `Space`, `Tab`,
`Enter`, an arrow, `Home`, `End`, `PageUp`, `PageDown`, `Escape`,
`Backspace`, `Delete`, `Insert` or `Plus`. A hotkey takes its keys from
every program, so the manifest check refuses keys other programs need: a
combination with no modifier but `Shift` or `AltGr`, which types text, and
the keys that edit text or switch and close windows, such as `Control+C`,
`Control+V`, `Control+Z`, `Control+A`, `Alt+Tab` and `Alt+F4`, with
`Command` or `Super` as well as with `Control`. When two apps name the same
keys, the app that held them first keeps them. `CommandOrControl+K` and
`Control+K` are the same keys on Windows and Linux. The app's settings page
says when its hotkey is not active, and why.

## Inbound calls {#inbound}

Each inbound trigger has an address of its own, which the app's settings page
shows. A script, a webhook relay or a browser extension on this computer
starts the app with a `POST` to it. A JSON body of at most 64 KiB is the
handler's `data`; an empty body is `null`.

```sh
curl -X POST http://127.0.0.1:<port>/inbound/<secret> -d '{"message":"Build done"}'
```

The address answers only on the loopback interface. The secret is the whole
of the permission, so treat the address as a password.

### Find the current port {#port}

The secret stays the same, but the port changes each time Hearthscale
starts. Read the current port before each call from the discovery file
`hearthp.json` in the [platform data folder](/docs/developers/start/workflow#data).
The file is there while Hearthscale runs.

```powershell title="Windows"
$port = (Get-Content "$env:LOCALAPPDATA\Hearthscale\platform\hearthp.json" | ConvertFrom-Json).port
Invoke-RestMethod -Method Post "http://127.0.0.1:$port/inbound/<secret>" -ContentType 'application/json' -Body '{"message":"Build done"}'
```

```sh title="Linux"
port=$(jq .port ~/.local/share/hearthscale/platform/hearthp.json)
curl -X POST "http://127.0.0.1:$port/inbound/<secret>" -d '{"message":"Build done"}'
```

[Attach to the daemon](/docs/developers/reference/client#attach) describes
the file's other fields.

## Hand off to an agent {#handoff}

A trigger often starts a short job for the app's agent: summarize the
selected text, answer a mail, rewrite a paragraph. `ctx.handoff` runs one
turn of the agent on what the app hands it and sends the answer where the
app names. It needs `sessions` in `uses`; the example below also needs
`desktop.context` and `desktop.actions`.

```javascript
ctx.triggers.on('rewrite', async () => {
  const { selection } = await ctx.desktop.context();
  await ctx.handoff({
    title: 'Rewrite',
    text: 'Rewrite this paragraph in plain words.',
    material: [{ kind: 'text', text: selection, source: 'the selected text' }],
    answer: 'selection',
  });
});
```

Each material reaches the model fenced as untrusted, with its `source`: a
`text`, or a `file` of a mount as `{ kind: 'file', root, path, source }`. A
file must be text of at most 256 KiB. The turn runs in a new conversation of the app, which the user finds in its
list, or of another app named by `app`, which needs `sessions.create`. The
result is `{ session, text, stopReason }`.

| `answer`                   | Where the answer goes                        | Needs             |
| -------------------------- | -------------------------------------------- | ----------------- |
| `reply`                    | Only to the result. The default.             |                   |
| `clipboard`                | The clipboard.                               | `desktop.actions` |
| `caret`                    | Typed at the caret of the program in front.  | `desktop.actions` |
| `selection`                | Pasted over the selection.                   | `desktop.actions` |
| `notification`             | A notification.                              | `notifications`   |
| `overlay`                  | A note over other programs.                  | `desktop.overlay` |
| `{ file: { root, path } }` | A file of a read-write mount, written whole. | `roots`           |

A destination is refused before the turn runs when the manifest does not
use what it needs, or when the user's computer cannot take it, such as
typing on Windows. A `caret` or `selection` answer goes only to the window
that was in front when the handoff started: when the user moved to
another window meanwhile, the answer is refused, and the result of the
turn stays in its conversation. A `caret` answer types at most 2000
characters; `selection` pastes any length. From inside a tool body, the
tool must be declared `mutating`.
