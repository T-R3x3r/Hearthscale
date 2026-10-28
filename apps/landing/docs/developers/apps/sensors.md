---
title: Capture and act on the desktop
description: Record the microphone or the screen, read what other programs show, type into them and show notes over them, with the user's sensors and actions.
---

An app's backend never opens a device itself. It asks the platform, and the
Hearthscale window on the user's computer captures or acts for it. Each
sensor and action is one `uses` entry, which the enable card shows as one
line:

| `uses`                 | Gives the backend                         | Enable card                                                          |
| ---------------------- | ----------------------------------------- | -------------------------------------------------------------------- |
| `capture.microphone`   | `ctx.capture.start('microphone')`         | Hears your microphone                                                |
| `capture.system-sound` | `ctx.capture.start('system-sound')`       | Hears the sound your computer plays                                  |
| `capture.screen`       | `ctx.capture.start('screen', options)`    | Sees your screen                                                     |
| `desktop.context`      | `ctx.desktop.context`, `watch`, `unwatch` | Reads which program is in front, the selected text and the clipboard |
| `desktop.actions`      | `ctx.desktop.type`, `paste`, `keys`       | Types into other apps                                                |
| `desktop.overlay`      | `ctx.overlay.show`, `hide`                | Shows notes over your other apps                                     |

While an app captures or acts, a mark in the rail and a red dot on the tray
icon name it, and every use goes into a log the user reads in **Settings →
Sensors**. A one-shot `ctx.desktop.context()` and each action show in the
rail and on the tray icon for a few seconds. The user can stop all sensors and actions at once: then
every capture, watch and typing ends, every note hides, and every request is
refused until they switch it off.

## Capture sound {#sound}

```javascript
const capture = await ctx.capture.start('microphone');
ctx.capture.on('chunk', (part) => {
  if (part.kind === 'audio' && part.voice) transcriber.push(part.pcm);
});
ctx.capture.on('ended', ({ capture, reason }) => ctx.log('warn', reason));
// later
await ctx.capture.stop(capture);
```

Sound comes as 16 kHz mono 16-bit little-endian PCM, in parts of about half a
second, from the system's default input, with no echo cancellation, noise
suppression or gain control. Each part carries its `seq`, its loudness `level` in dBFS and `voice`,
which is true when a stretch of 20 ms in it is louder than -45 dBFS. A capture
keeps the backend running, also while the user works in other windows, until
the app stops it, the user stops all sensors, or the window that captures
closes. A capture that ends without the app stopping it, also when its device
stops, sends `ended` with the reason.

`system-sound` captures what the computer plays, such as the other side of a
call. On Linux it reads the monitor device of PulseAudio or PipeWire. Windows
and macOS refuse it with the reason.

For a view or a web page that hears the microphone itself, declare
`microphone` in the manifest's `permissions` instead.

## Capture the screen {#screen}

```javascript
const capture = await ctx.capture.start('screen', {
  interval: 2000,
  region: { x: 0, y: 0, width: 800, height: 600 },
});
ctx.capture.on('chunk', (part) => {
  if (part.kind === 'frame') ctx.assets.put(part.image, part.mediaType);
});
```

A frame is a JPEG picture of the primary screen, every `interval` ms (1000
unless named, at least 250), cut to `region` in the screen's physical pixels
when it is named. The first picture is taken before `start` answers, so a
screen that cannot be captured rejects the start. Linux with Wayland, and
macOS without the screen recording permission, refuse it with the reason.

## Read what other programs show {#context}

```javascript
const now = await ctx.desktop.context();
// { program: 'firefox', window: 'Inbox', selection: '…', clipboard: '…', pointer: { x, y } }
await ctx.desktop.watch();
ctx.desktop.on('change', (context) => update(context));
```

A field is missing where the computer cannot read it. The selected text and
the program in front are read on Linux with X11; on Windows and macOS the
user's **Settings → Sensors** shows what other programs show as partly
available, with the reason. The selection and the clipboard are cut to
32,768 characters. `watch` sends each change, read twice a second, and keeps
the backend running until `unwatch`. A watch that ends without `unwatch`, when
the user stops all sensors or the window closes, sends `ended` with the
reason.

## Type into other programs {#actions}

```javascript
await ctx.desktop.type('Meeting moved to 3 pm');
await ctx.desktop.paste(longText);
await ctx.desktop.keys(['ctrl+a', 'backspace']);
```

`type` sends each character as a key press to the focused field of the
program in front. `paste` puts the text on the clipboard, presses the paste
keys, and puts back what the clipboard held. `keys` presses each
combination in turn: a key, with `ctrl`, `shift`, `alt` or `meta` before it,
such as `ctrl+shift+t`. A key is one character or `enter`, `tab`, `escape`,
`backspace`, `delete`, `insert`, `space`, `up`, `down`, `left`, `right`,
`home`, `end`, `pageup`, `pagedown` or `f1` to `f12`.

`type` takes at most 2000 characters; `paste` a longer text. Typing stops
when the user stops all sensors and actions. An action inside a tool body
needs the tool to be declared `mutating`. `type`, `paste` and `keys` work on
Linux with X11; elsewhere the request is refused with the reason.

## Show a note over other programs {#overlay}

```javascript
await ctx.overlay.show({ title: 'Dictation', text: 'Listening…', at: 'cursor' });
await ctx.overlay.show({ text: 'Copied the summary.', at: 'tray', hideAfter: 4000 });
await ctx.overlay.hide();
```

A note floats on top of every other window and never takes the focus, so the
user keeps typing where they were. It sits by the pointer unless `at` names
`top` or `bottom` of the screen the pointer is on, or `tray`; where the system
gives no tray position, as on Linux, `tray` is the top right corner. An app
has one note: `show` replaces the last one. The note hides after `hideAfter`
milliseconds when that is named, when the app calls `hide`, when the user
presses it, or when the app's backend stops. The note shows the app's name
before its `title`, and it stays out of sight while Hearthscale shows the
user a request. Notes need X11 on Linux; on Wayland the request is refused
with the reason.

## When a request is refused {#refusals}

A request rejects with `capability.denied:` and the reason, such as:

- the manifest does not use the sensor;
- the user stopped all sensors and actions;
- no Hearthscale window is open on a computer;
- the computer cannot serve it, with the computer's own reason.
