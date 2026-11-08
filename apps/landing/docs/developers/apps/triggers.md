---
title: Start the app from a hotkey, a time, a folder or an event
description: Name the events that start your app's backend, a hotkey, a tray item, an alarm, a folder change, a program, a device, another app's event or a call from a script, offer the next step in a notification, and hand what they bring to an agent.
---

A trigger starts the app's backend when it is not running and calls the
handler the backend registered for it, with the data of the trigger's kind.
A package that declares triggers needs a `backend.js`: packing and the
Marketplace refuse one without it. The enable card lists every trigger, such
as **Starts when you press Ctrl+Shift+Space in any program**.

```json title="app.json"
"triggers": [
  { "name": "dictate", "kind": "hotkey", "keys": "CommandOrControl+Shift+Space", "hold": true },
  { "name": "record", "kind": "tray", "title": "Start recording" },
  { "name": "reminder", "kind": "time" },
  { "name": "inbox", "kind": "folder" },
  { "name": "meeting", "kind": "device-in-use", "devices": ["microphone"] },
  { "name": "saved", "kind": "event", "app": "notes", "event": "note-saved" },
  { "name": "webhook", "kind": "inbound" }
]
```

```javascript
export default {
  activate(ctx) {
    ctx.triggers.on('dictate', ({ phase }) => {
      if (phase === 'pressed') startDictation();
      else if (phase === 'released') stopDictation();
      else dropDictation();
    });
    ctx.triggers.on('record', () => startRecording());
    ctx.triggers.on('reminder', ({ alarm, data }) => remind(data));
    ctx.triggers.on('inbox', ({ root, path, change }) => file(root, path, change));
    ctx.triggers.on('meeting', ({ inUse }) => (inUse ? offerNotes() : null));
    ctx.triggers.on('saved', ({ data }) => index(data.id));
    ctx.triggers.on('webhook', (data) => handle(data));
  },
};
```

The handler's second argument is `{ kind }`. Each trigger has a `name` of its
own in the manifest, of lowercase letters, digits and dashes. While a
stopped backend starts, it holds at most 256 of the events that start it;
each one after those is dropped, and the app's log counts them once the
backend runs.

## Kinds {#kinds}

| `kind`          | Fields                                                  | When it fires                                                                 | Data                                                                     |
| --------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `hotkey`        | `keys`, `hold`, `armed`: all optional                   | The user presses the keys in any program.                                     | `{ phase: 'pressed' }`; with `hold`, also `'released'` and `'cancelled'` |
| `tray`          | `title`: the item's words, at most 60 characters        | The user chooses the item in the tray's menu.                                 | `null`                                                                   |
| `time`          |                                                         | An alarm the backend set comes due. See [Alarms](#alarms).                    | `{ alarm, data? }`                                                       |
| `folder`        |                                                         | A file changes in a place the backend watches. See [Watch a folder](#folder). | `{ root, path, change, many? }`                                          |
| `device-in-use` | `devices`: `microphone`, `camera`                       | Another program starts or stops using the device.                             | `{ device, inUse }`                                                      |
| `program`       | `events`: `start`, `end`, `front`; `programs`: optional | A program starts, ends or comes to the front.                                 | `{ event, program }`                                                     |
| `device`        | `filters`: `{ vendorId, productId? }`                   | A USB or HID device that a filter names is connected or removed.              | `{ event: 'connected' \| 'removed', vendorId, productId, name? }`        |
| `system`        | `events`; `idleSeconds` with `idle` or `active`         | The device goes idle, locks, sleeps, changes power or network.                | `{ event, power?, online? }`                                             |
| `event`         | `app`, `event`: an event that app offers                | That app publishes the event. See [Another app's events](#event).             | `{ app, event, data }`                                                   |
| `inbound`       |                                                         | A program on this device posts to its address. See [Inbound calls](#inbound). | The JSON body, or `null`                                                 |

Hotkeys, tray items, devices in use, programs, devices and system events
work while the Hearthscale desktop app runs on the user's device, as far
as [its system lets it](#systems). Alarms, folder changes, other apps'
events and inbound calls need only the platform. The app's settings page lists each trigger and says
when one is not active, and why.

### Hotkeys {#hotkeys}

`keys` names the keys the hotkey starts with: modifiers such as
`CommandOrControl`, `Control`, `Alt`, `Shift` and `Super`, then one key: a
capital letter, a digit, `F1` to `F24`, `Space`, `Tab`, `Enter`, an arrow,
`Home`, `End`, `PageUp`, `PageDown`, `Escape`, `Backspace`, `Delete`,
`Insert` or `Plus`. The user can record other keys for the hotkey on the
app's settings page, and reset them to yours. A hotkey without `keys` has
none until the user sets some.

A hotkey takes its keys from every program, so the manifest check and the
settings page refuse keys other programs need: a combination with no
modifier but `Shift` or `AltGr`, which types text, and the keys that edit
text or switch and close windows, such as `Control+C`, `Control+V`,
`Control+Z`, `Control+A`, `Alt+Tab` and `Alt+F4`, with `Command` or `Super`
as well as with `Control`. When two hotkeys hold the same keys, the one that
held them first keeps them. `CommandOrControl+K` and `Control+K` are the
same keys on Windows and Linux.

The user can change the keys on your app's settings page and in **Settings →
Keybindings**, where each hotkey shows under your app's name. On Windows and Linux, the user can also record these. In a manifest, only
a hotkey with `"armed": false` can name them.

- One key: a left or right modifier, such as `RightControl` or `LeftShift`, or
  `CapsLock`, `NumLock`, `ScrollLock`, `Pause`, `Menu`, `Insert` or `F1` to `F24`.
- Modifiers of one side together, such as `LeftControl+LeftAlt`.
- A mouse button, `Mouse3`, `Mouse4` or `Mouse5`, with or without modifiers, such as
  `Control+Mouse4`.

A modifier still reaches the program in front, so `Control+C` copies and `AltGr+Q`
types as usual. Pressing another key with it cancels the hotkey. Any other single key
and a mouse button do not reach the program in front.

A hotkey with `"hold": true` fires `pressed` when the keys go down and
`released` when they come up, for push-to-talk. On the keys above, it fires
`cancelled` instead of `released` if another key goes down: drop what `pressed`
started. Any other hotkey fires only `pressed`. On the keys above, that happens when
the keys come up with no other key pressed.

#### Hold a key only while you need it {#armed}

With `"armed": false`, a hotkey holds its keys only while your backend arms it.
Otherwise the keys reach the program in front. On Windows, such a hotkey can name
`Escape` alone, to cancel what is running, or any key a user can record:

```json title="app.json"
{ "name": "cancel", "kind": "hotkey", "keys": "Escape", "armed": false }
```

```javascript
await ctx.triggers.hotkeys.arm('cancel', true);
ctx.triggers.on('cancel', () => stopWhatRuns());
await ctx.triggers.hotkeys.arm('cancel', false);
```

The keys are released when your backend stops. A hotkey that is not armed holds no
keys, so another app can declare the same ones. If another hotkey holds them, arming
does nothing, and `hotkeys.list()` names that app in `takenBy`. The enable card lists
such a hotkey as **Hears Escape in any program during a task**.

#### Show the keys of a hotkey {#hotkey-keys}

The user can change a hotkey's keys at any time, so read them before you
show them. A backend with a hotkey trigger has `ctx.triggers.hotkeys`.
Views cannot read triggers, so give the view an app-only tool, and tell it
of a change with an event:

```json title="app.json"
"uses": ["events"],
"triggers": [{ "name": "new-note", "kind": "hotkey", "keys": "CommandOrControl+Shift+N" }],
"tools": [
  {
    "name": "hotkey_keys",
    "title": "Hotkey keys",
    "description": "The keys of the app's hotkeys now.",
    "input": { "type": "object", "properties": {} },
    "mutating": false,
    "outbound": false,
    "visibility": ["app"]
  }
]
```

```javascript title="backend.js"
let ctx;

export default {
  activate(context) {
    ctx = context;
    ctx.triggers.hotkeys.on('change', (hotkeys) => {
      void ctx.events.emit({ name: 'hotkeys', data: hotkeys, durable: false });
    });
  },
  tools: {
    async hotkey_keys() {
      return { hotkeys: await ctx.triggers.hotkeys.list() };
    },
  },
};
```

The view's `app` is connected as in [Build a view](/docs/developers/views#connect):

```javascript title="views/notes.js"
const hint = document.querySelector('.hint');
const isMac = navigator.userAgent.includes('Mac');

function show(hotkeys) {
  const hotkey = hotkeys.find((h) => h.name === 'new-note');
  hint.textContent = hotkey?.keys
    ? `Press ${hotkey.keys.replace('CommandOrControl', isMac ? 'Cmd' : 'Ctrl')} for a new note`
    : 'Set the keys for a new note in Settings → Apps, on this app’s page';
}

const { structuredContent } = await app.callServerTool({ name: 'hotkey_keys', arguments: {} });
show(structuredContent.hotkeys);
app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/events/event' && params.name === 'hotkeys') show(params.data);
};
```

`list()` answers each hotkey trigger as `{ name, keys?, takenBy? }`.
`keys` are the keys that fire it now: the user's, or else the ones the
manifest names. `keys` is absent when no keys are set, or when another
app's hotkey holds them; then `takenBy` names that app.
`ctx.triggers.hotkeys.on('change', fn)` calls `fn` with the whole list
each time the keys of any of your app's hotkeys move, while the backend
runs. A stopped backend hears no change, so the view reads the keys again
each time it opens. The user records keys on the app's page in
**Settings → Apps**, under the app's triggers. A view opens that page with
[`hearthscale/ui/open-settings`](/docs/developers/apps/settings#open).

### Programs, devices and system state {#events}

A `program` trigger names program file names in `programs`, such as
`zoom.exe`, compared without case; without `programs` it hears every
program. `front` fires when a window of the program comes to the front.

A `device` trigger's filters name USB and HID ids as four lowercase hex
digits, such as `{ "vendorId": "046d", "productId": "c52b" }`; a filter
without `productId` names every device of the vendor.

A `system` trigger hears these `events`: `idle` after `idleSeconds` with no
input, and `active` when input comes back, both of which need
`idleSeconds` (1 to 86400); `lock` and `unlock`; `sleep` and `wake`;
`power`, with `power: 'ac' | 'battery'`; and `network`, with `online`.

### What works on which system {#systems}

| `kind`                                                 | Windows | macOS | Linux                                    |
| ------------------------------------------------------ | ------- | ----- | ---------------------------------------- |
| `hotkey` without `hold`                                | Yes     | Yes   | Yes                                      |
| `hotkey` with `hold`                                   | Yes     | No    | Yes                                      |
| `hotkey` on one key, modifiers alone or a mouse button | Yes     | No    | Yes                                      |
| `tray`                                                 | Yes     | Yes   | Yes                                      |
| `device-in-use`                                        | Yes     | No    | The microphone                           |
| `program`                                              | Yes     | No    | The program in front, on X11             |
| `device`                                               | Yes     | No    | No                                       |
| `system`                                               | Yes     | Yes   | Yes, but not `lock`, `unlock` or `power` |
| `time`, `folder`, `event`, `inbound`                   | Yes     | Yes   | Yes                                      |

On Linux, a hotkey needs the user's password once, to read the keyboard, and it works
the same on X11 and Wayland. The program in front also hears the keys of a hotkey, so a
key that types nothing, such as Right Ctrl, suits a program that reads each key. A hotkey
starts nothing while the screen is locked, except under a screen locker on X11 that does
not tell the system, such as i3lock, slock or xsecurelock.

Where a trigger does not work, the app's settings page shows it as not
active, with the reason. A `system` trigger that names an event the system
does not tell is not active at all.

On Windows:

- A held hotkey takes its keys from every program, as a hotkey without
  `hold` does. Keys that another program already holds make it not active.
- `start` and `end` are read once a second, so a program that runs for less
  than a second can go unseen. One launch can start more than one process
  of a program, and each fires `start`.
- `front` fires when a window of another program than the last one comes
  to the front.
- Hearthscale's own programs, the desktop app, the platform and the
  platform workers, the native helper and the Server, fire no `program` trigger,
  and their use of the microphone or the camera fires no `device-in-use`
  trigger. A command an app runs fires like any other program.
- The microphone is in use while another program records from any
  microphone. The camera is in use while another program streams from any
  camera.
- A `device` trigger hears USB devices, and HID devices that are not on
  USB, such as Bluetooth keyboards. `name` is the product name the device
  reports, when it reports one.
- `idle`, `active`, `power` and `network` are read once a second.

## Alarms {#alarms}

With a `time` trigger, the backend sets alarms with `ctx.alarms`. The
platform keeps them across restarts and fires each at its time, starting
the backend when it is stopped. A time that passed while the device slept
or Hearthscale was stopped fires once, soon after the device wakes or
Hearthscale starts.

```javascript
const alarm = await ctx.alarms.set({
  trigger: 'reminder',
  at: new Date(Date.now() + 60 * 60 * 1000),
  data: { note: 'Stand up' },
});
await ctx.alarms.set({ trigger: 'reminder', every: 30, data: { note: 'Drink water' } });
const alarms = await ctx.alarms.list();
await ctx.alarms.clear(alarm.id);
```

| Field     | Value                                                                                    |
| --------- | ---------------------------------------------------------------------------------------- |
| `trigger` | A `time` trigger of the manifest.                                                        |
| `at`      | The first time: a `Date`, or an ISO time with its offset. In the past, it fires at once. |
| `every`   | Minutes, a whole number from 1 to 527040. The alarm repeats on a fixed schedule.         |
| `data`    | Any JSON of at most 4 KiB, which the alarm fires with.                                   |

An alarm needs `at`, `every` or both; with `every` alone it first fires
`every` minutes from now. An alarm with `every` comes due at its first time
plus whole multiples of `every` minutes: after a time missed while the
device slept or Hearthscale was stopped, it fires once and goes on at the
next time of the same schedule. An alarm without `every` goes once it
fired.
`set` returns the alarm, `{ id, trigger, at, every?, data? }`, with `at` the
next time it fires, in UTC; `list` returns the app's alarms, the soonest
first; `clear` returns whether there was such an alarm. An app keeps at most
1000 alarms. Its alarms go when the user disables or removes it. While the
app cannot run, as while an update waits for the user's review, its alarms
wait and fire once it can.

## Watch a folder {#folder}

With a `folder` trigger, the backend names the places it watches, a folder
or a file inside one of its mounts: the app's `data` folder, or a folder or
file the user granted.

```javascript
await ctx.triggers.watch('inbox', { root: 'data', path: 'incoming' });
ctx.triggers.on('inbox', async ({ root, path, change }) => {
  if (change !== 'removed') await importFile({ root, path });
});
// later
await ctx.triggers.unwatch('inbox', { root: 'data', path: 'incoming' });
```

Changes are gathered until they stand still for 300 ms, or for at most
3 seconds, and then each path that changed fires once. `path` is the path
inside the mount, and `change` is `created` (made or moved in), `changed` or
`removed` (removed or moved out); a file made and removed again fires
nothing. When more than 100 paths changed in one gathering, as during a
large copy, one change stands for them all: `{ root, path, change:
'changed', many: true }`, with `path` the watched place; read the folder
again to find what changed.

A folder is watched with everything in it, but a watch follows no link or
junction: a link's own entry fires like any other path when it is made,
changed or removed, and a change beneath a link that leads out of the
watched place does not fire.

The platform keeps a watch while the backend is stopped and across
restarts, so a change starts the backend; asking again for a place already
watched changes nothing. A watch ends when the backend calls `unwatch`, when
the user takes back the folder, when the app is disabled or removed, or when
a link or junction now leads the watched place out of its mount. While the
app cannot run, as while an update waits for the user's review, changes do
not fire. `unwatch` with no place ends every watch of the trigger. An app
keeps at most 64 watches.

Writes the backend makes to a watched place fire the trigger too.

## Another app's events {#event}

An `event` trigger hears an event another app offers in
[`capabilities.events`](/docs/developers/apps/capabilities#offer-events).
`app` names that app by its id and `event` names the event. When the app
publishes the event, the trigger starts your backend when it is stopped,
and the handler gets `{ app, event, data }`, with `data` as the offer's
schema describes it.

The enable card lists the trigger, such as **Starts when Notes reports
“note-saved”**. The trigger hears nothing while that app is not
installed, not switched on or cannot run; the app's settings page shows
it as not active then. Find the events apps offer with
[`ctx.capabilities.search`](/docs/developers/apps/capabilities#backend)
or the agent's `tool_search`.

## Inbound calls {#inbound}

Each inbound trigger has an address of its own, which the app's settings page
shows. A script, a webhook relay or a browser extension on this device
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

The file also holds the daemon's `pid`, `instanceId` and `api`. If the
daemon stops abruptly, the file can stay behind with no daemon running.

## Offer a step in a notification {#notify}

A trigger that fires while the user works elsewhere can offer the next step
in a system notification. It needs `notifications` in `uses`.

```javascript
ctx.triggers.on('meeting', async ({ inUse }) => {
  if (!inUse) return;
  await ctx.notify({
    title: 'A call started',
    body: 'Take notes of this call?',
    open: { surface: 'notes', path: '/new' },
    actions: [{ title: 'Take notes', id: 'start' }],
  });
});
ctx.notifications.on('action', ({ id }) => {
  if (id === 'start') void startNotes();
});
```

A press on the notification opens `open`: a surface your app places in the
rail or a tab, at `path` inside a view, which starts with `/` and reaches the
view as its [deep link](/docs/developers/apps/files#links). It can open
`session`, a conversation of your app, instead, but not both. `actions` adds
up to two buttons, each with a title of 1 to 40 characters: `{ title, id }`
calls `notifications.on('action')` with the `id`, and starts the backend when
it is stopped; `{ title, url }` opens an `https:` address. Buttons show on
Windows and macOS. On Linux the notification has none, and a press opens
`open` or `session` as before, so name the place of the main step there too.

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
file must be text of at most 256 KiB. The turn runs in a new conversation of the app, which the user finds in the app's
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
use what it needs, or when the user's device cannot take it, such as
typing on macOS. A `caret` or `selection` answer goes only to the window
that was in front when the handoff started: when the user moved to
another window meanwhile, the answer is refused, and the result of the
turn stays in its conversation. A `caret` answer types at most 2000
characters; `selection` pastes any length. From inside a tool body, the
tool must be declared `mutating`.
