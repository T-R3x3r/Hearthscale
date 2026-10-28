---
title: Capture and act on the desktop
description: Record the microphone, the computer's sound, the screen, a window or the camera, read what other programs show, type into them and show notes over them, with the user's sensors and actions.
---

An app's backend never opens a device itself. It asks the platform, and the
Hearthscale window on the user's computer captures or acts for it. Each
sensor and action is one `uses` entry, which the enable card shows as one
line:

| `uses`                  | Gives the backend                             | Enable card                                                          |
| ----------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| `capture.microphone`    | `ctx.capture.start('microphone')`             | Hears your microphone                                                |
| `capture.system-sound`  | `ctx.capture.start('system-sound')`           | Hears the sound your computer plays                                  |
| `capture.program-sound` | `ctx.capture.start('program-sound', options)` | Hears the sound your other apps play                                 |
| `capture.screen`        | `ctx.capture.start('screen', options)`        | Sees your screen                                                     |
| `capture.window`        | `ctx.capture.start('window', options)`        | Sees the windows of your other apps                                  |
| `capture.camera`        | `ctx.capture.start('camera', options)`        | Sees through your camera                                             |
| `desktop.context`       | `ctx.desktop.context`, `watch`, `unwatch`     | Reads which program is in front, the selected text and the clipboard |
| `desktop.actions`       | `ctx.desktop.type`, `paste`, `keys`           | Types into other apps                                                |
| `desktop.overlay`       | `ctx.overlay.show`, `hide`                    | Shows notes over your other apps                                     |

While an app captures or acts, a mark in the rail and a red dot on the tray
icon name it, and every use goes into a log the user reads in **Settings →
Sensors**. A one-shot `ctx.desktop.context()` and each action show in the
rail and on the tray icon for a few seconds. The user can stop all sensors and actions at once: then
every capture, watch and typing ends, every note hides, and every request is
refused until they switch it off.

## Pick a device {#devices}

```javascript
const microphones = await ctx.capture.devices('microphone');
// [{ id: 'f3a1…', name: 'Headset Microphone (USB Audio)' }, …]
const capture = await ctx.capture.start('microphone', { device: microphones[0].id });
```

`ctx.capture.devices(source)` lists the devices of a source your manifest
uses: microphones and cameras by name, screens, the windows of other
programs with their title as `name` and the program's file name as
`program`, and the programs that play sound. An id holds while the user's
Hearthscale window runs. Without `device`, a capture takes the system's
default microphone or camera, or the primary screen. A window and a
program have no default: name one. A list shows in the rail and the log as
a use, as a read does. Hearthscale's own windows and programs are never
listed or captured.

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
second, from the system's default input or the `device` you name, with no
noise suppression or gain control, and no echo cancellation unless you ask
for it. Each part carries its `seq`, its loudness `level` in dBFS and `voice`,
which is true when a stretch of 20 ms in it is louder than -45 dBFS. A capture
keeps the backend running, also while the user works in other windows, until
the app stops it, the user stops all sensors, or the window that captures
closes. A capture that ends without the app stopping it, also when its device
stops, sends `ended` with the reason.

`echo: true` on the microphone turns on Chromium's echo cancellation for
all sound the computer plays (`echoCancellation: "all"`), so that the other
side of a call from the speakers stays out of the microphone. Noise
suppression and gain control stay off. How much echo it takes out depends
on the system and its sound devices.

`system-sound` captures what the computer plays, such as the other side of a
call. On Windows it is the loopback of the default output, its one device
`default`. On Linux it reads the monitor device of PulseAudio or PipeWire,
one device per output. macOS refuses it with the reason.

`program-sound` captures the sound of one program and the programs it
starts, such as a call program, and nothing else the computer plays. Its
devices are the programs that play sound or played it since they started,
by their process. It needs Windows 10 version 2004 or later; macOS and Linux
refuse it with the reason. The capture ends with `ended` when the program
ends.

For a view or a web page that hears the microphone itself, declare
`microphone` in the manifest's `permissions` instead.

### Keep the whole recording {#keep}

```javascript
const capture = await ctx.capture.start('system-sound', { keep: true });
// later
const asset = await ctx.capture.stop(capture);
const { bytes } = await ctx.assets.get(asset); // a WAV file
```

With `keep: true`, the platform writes the whole sound of the capture to a
16 kHz mono 16-bit WAV file while the parts still reach your backend. When
the capture stops, the file becomes one of your app's assets: `stop` answers
its id, and an `ended` event of a capture you did not stop carries it as
`asset`. A recording holds at most 37 hours, the most a WAV file holds; then
the capture ends. When your backend stops while it captures, the recording
is dropped. `keep` takes sound alone.

## Capture pictures {#screen}

```javascript
const capture = await ctx.capture.start('screen', {
  interval: 2000,
  region: { x: 0, y: 0, width: 800, height: 600 },
});
ctx.capture.on('chunk', (part) => {
  if (part.kind === 'frame') ctx.assets.put(part.image, part.mediaType);
});
```

A frame is a JPEG picture every `interval` ms (1000 unless named, at least
250). `screen` takes the primary screen or the screen `device` names, cut to
`region` in the screen's physical pixels when it is named. `window` takes the
window `device` names, at its own size; the capture ends with `ended` when
the window closes. `camera`
takes the default camera or the one `device` names, at the camera's largest
size. The first picture is taken before `start` answers, so a source that
cannot be captured rejects the start. Linux with Wayland refuses the screen
and windows, and macOS refuses them without the screen recording permission
and the camera without the camera permission, each with the reason.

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
- an option the source does not take, such as `echo` on the screen, or a
  device id that `devices` does not list;
- the user stopped all sensors and actions;
- no Hearthscale window is open on a computer;
- the computer cannot serve it, with the computer's own reason.
