---
title: Capture and act on the desktop
description: Record the microphone, the device's sound, the screen, a window or the camera, read what other programs show, type into them, show notes and views over them, and read game controllers and the state of the device, with the user's sensors and actions.
---

An app's backend never opens a device itself. It asks the platform, and the
Hearthscale window on the user's device captures or acts for it. Each
sensor and action is one `uses` entry, which the enable card shows as one
line:

| `uses`                  | Gives the backend                             | Enable card                                                                                                  |
| ----------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `capture.microphone`    | `ctx.capture.start('microphone')`             | Uses your microphone                                                                                         |
| `capture.system-sound`  | `ctx.capture.start('system-sound')`           | Listens to the sound your device plays                                                                       |
| `capture.program-sound` | `ctx.capture.start('program-sound', options)` | Listens to the sound your other programs play                                                                |
| `capture.screen`        | `ctx.capture.start('screen', options)`        | Sees your screen                                                                                             |
| `capture.window`        | `ctx.capture.start('window', options)`        | Sees the windows of your other programs                                                                      |
| `capture.camera`        | `ctx.capture.start('camera', options)`        | Uses your camera                                                                                             |
| `desktop.context`       | `ctx.desktop.context`, `watch`, `unwatch`     | Reads which program you are using, the text you select and your clipboard                                    |
| `desktop.around`        | `ctx.desktop.around`                          | Reads the text around the cursor in your programs                                                            |
| `desktop.actions`       | `ctx.desktop.type`, `paste`, `keys`           | Types into your programs                                                                                     |
| `desktop.overlay`       | `ctx.overlay.show`, `hide`, `view`, `close`   | Shows notes and panels over your other programs                                                              |
| `input.controller`      | `ctx.controllers.list`, `on`, `rumble`        | Reads your game controllers, even while you use other programs, and makes them rumble                        |
| `system.state`          | `ctx.system.state`, `on`                      | Reads when you are away, and your device’s lock, power, network, displays, light or dark mode and media keys |

While an app captures or acts, a red dot on the tray icon shows it, as does
one on the taskbar button on Windows and a badge on the Dock icon on macOS.
The tray icon names the app and what it uses, and every use
goes into a log the user reads in **Settings → Sensors**. A one-shot
`ctx.desktop.context()` and each action show on the tray icon for a few
seconds. The user can stop all sensors and actions at once: then
every capture, watch and typing ends, every note hides, every view over other
programs closes, and every request is refused until they switch it off.

## Pick a device {#devices}

```javascript
const microphones = await ctx.capture.devices('microphone');
// [{ id: 'f3a1…', name: 'Headset Microphone (USB Audio)' }, …]
const { capture } = await ctx.capture.start('microphone', { device: microphones[0].id });
```

`ctx.capture.devices(source)` lists the devices of a source your manifest
uses: microphones and cameras by name, screens, the windows of other
programs with their title as `name` and the program's file name as
`program`, and the programs that play sound. An id holds while the user's
Hearthscale window runs. Without `device`, a capture takes the system's
default microphone or camera, or the primary screen. A window and a
program have no default: name one. A start refuses an id its source's list
does not hold. A list shows on the tray icon and in the log as a use, as
a read does. To let the user choose a device on your app's settings page, list
it with [`optionsFrom`](/docs/developers/apps/settings#options-from). Hearthscale's own windows and programs are never listed or captured,
and neither is a window whose program the system does not name: on macOS,
`window` is not built for this reason.

## Capture sound {#sound}

```javascript
const { capture } = await ctx.capture.start('microphone');
ctx.capture.on('chunk', (part) => {
  if (part.kind === 'audio' && part.voice) transcriber.push(part.pcm);
});
ctx.capture.on('ended', ({ capture, reason }) => ctx.log('warn', reason));
// later
await ctx.capture.stop(capture);
```

Sound comes as 16 kHz mono 16-bit little-endian PCM from every source, in
parts of half a second one after another with no gap, silence included,
from the system's default input or the `device` you name, with no
noise suppression or gain control, and no echo cancellation unless you ask
for it. Each part carries its `seq`, its time `at`, its loudness `level` in
dBFS and `voice`, which is true when a stretch of 20 ms in it is louder than
-45 dBFS. For shorter parts of a microphone or the sound your device plays, set
`part` in milliseconds, from 50 to 500: `ctx.capture.start('microphone', { part: 100 })`.
`ctx.capture.stop` answers after the last part, so the last word before a stop is
kept. A capture
keeps the backend running, also while the user works in other windows, until
the app stops it, the user stops all sensors, or the window that captures
closes. A capture that ends without the app stopping it, also when its device
stops, sends `ended` with the reason.

A backend can run several captures at once, such as the microphone and the
sound of a call, each with its own id. Each part names its `capture`, so
keep the two apart, such as one [transcription
stream](/docs/developers/apps/models#listen) for each.

### Line up two captures {#timing}

`start` answers `{ capture, startedAt }`. `startedAt` is when the first
sample or picture was taken, in milliseconds since the Unix epoch on the
device that captures, and every capture on that device shares the
clock. Each part's `at` is its time from the capture's start, in
milliseconds: for sound, `seq` times the length of a part. A part's moment is
`startedAt + at`, so the parts of two captures line up:

```javascript
const notes = [];
const streams = {};
async function follow(source, options, who) {
  const stream = await ctx.models.listen({ language: 'en' });
  const { capture, startedAt } = await ctx.capture.start(source, options);
  streams[capture] = stream;
  stream.on('segment', ({ text, start }) =>
    notes.push({ who, text, at: startedAt + start * 1000 }),
  );
}
ctx.capture.on('chunk', (part) => {
  if (part.kind === 'audio') void streams[part.capture]?.write(part.pcm);
});
await follow('microphone', { echo: true }, 'me');
await follow('system-sound', {}, 'call');
// once both end: notes.sort((a, b) => a.at - b.at)
```

Open each stream before its capture, so the stream gets every part from
the first. Such a stream counts its segments' `start` and `end`, in
seconds, from the capture's first sample, so a segment's moment is the
capture's `startedAt` plus `start` in milliseconds.
For a diarization job on the whole meeting, mix the two in one recording:
keep both with `keep: true`, and add their samples into one 16 kHz mono
WAV, the later one shifted by the difference of the two `startedAt`.

`echo: true` on the microphone turns on Chromium's echo cancellation for
all sound the device plays (`echoCancellation: "all"`), so that the other
side of a call from the speakers stays out of the microphone. Noise
suppression and gain control stay off. How much echo it takes out depends
on the system and its sound devices.

`system-sound` captures what the device plays, such as the other side of a
call. It is the loopback of the default output, its one device `default`. macOS
refuses it with the reason.

`program-sound` captures the sound of one program and the programs it
starts, such as a call program, and nothing else the device plays. Its
devices are the programs that play sound or played it since they started,
by their process, and a start names one of them: any other process is
refused. Windows hears a program only with the programs it started, so a
program is refused, and its capture ends, while one of Hearthscale's own
programs runs among them: a program that starts other programs, such as
the desktop's Explorer, cannot be captured. It needs Windows 10 version
2004 or later; macOS and Linux refuse it with the reason. The capture ends
with `ended` when the program ends.

A view or a web page that hears the microphone itself, with
`getUserMedia`, gets the device's own sound, at the rate and channels the
browser gives, such as for music. Declare `microphone` in the manifest's
`permissions` for it instead; see [Use devices](/docs/developers/views/context#devices).

### Keep the whole recording {#keep}

```javascript
const { capture } = await ctx.capture.start('system-sound', { keep: true });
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
const { capture } = await ctx.capture.start('screen', {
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
and windows. macOS refuses windows, the screen without the screen recording
permission and the camera without the camera permission, each with the
reason.

## Read what other programs show {#context}

```javascript
const now = await ctx.desktop.context();
// { program: 'firefox', window: 'Inbox', selection: '…', clipboard: '…', pointer: { x, y } }
await ctx.desktop.watch();
ctx.desktop.on('change', (context) => update(context));
```

A field is missing where the device cannot read it. The program in front is
read on Windows and on Linux with X11, and the selected text on Linux with X11.
Elsewhere, the user's **Settings → Sensors** shows what other programs show as
partly available, with the reason. The selection and the clipboard are cut to
32,768 characters. `watch` sends each change, read twice a second, and keeps
the backend running until `unwatch`. A watch that ends without `unwatch`, when
the user stops all sensors or the window closes, sends `ended` with the
reason.

## Read the text around the cursor {#around}

`ctx.desktop.around()` reads the focused field of the program in front:

```javascript
const around = await ctx.desktop.around();
// { before, selected, after }, up to 1024 characters each way, or null
```

In a password field, `before`, `selected` and `after` are empty and `password` is
`true`. Do not keep what the user types there. The answer is `null` if the program
does not share the text, and in a Hearthscale window unless the focus is in a view of
your app. A read waits at most 400 ms. A browser answers only after the first request,
so ask once when the user starts and again when you need the text. Each read appears
in the user's **Settings → Sensors**.

## Type into other programs {#actions}

```javascript
await ctx.desktop.type('Meeting moved to 3 pm');
await ctx.desktop.paste(longText);
await ctx.desktop.keys(['ctrl+a', 'backspace']);
```

`type` sends each character as a key press to the focused field of the
program in front, in any script and on any keyboard layout. A line break
presses Enter, so in a terminal it runs the line.

`paste` puts the text on the clipboard, presses the paste keys and restores the
clipboard. On Windows, the clipboard is restored once the program has read the text,
at most 8 seconds later, or 1 second later if another action is waiting. On Linux,
the text goes on both the clipboard and the primary selection, and the paste keys are
Shift+Insert, which also work in a terminal. What they held comes back 1 second later:
text, HTML, RTF and an image, not copied files. A copy the
user makes meanwhile stays. If another program takes the clipboard before the paste
keys go, nothing is pasted and the request is refused with the reason.

`keys` presses each combination in turn: a key, with `ctrl`, `shift`, `alt` or `meta` before it,
such as `ctrl+shift+t`. A key is one character or `enter`, `tab`, `escape`,
`backspace`, `delete`, `insert`, `space`, `up`, `down`, `left`, `right`,
`home`, `end`, `pageup`, `pagedown` or `f1` to `f12`.

`type` takes at most 2000 characters; `paste` a longer text. `keys` takes at most
200 combinations. Typing and keys stop when the user stops all sensors and
actions. An action inside a tool body
needs the tool to be declared `mutating`. `type`, `paste` and `keys` work on
Windows and on Linux; macOS refuses them with the reason. On Linux, the first action
asks the user for their password once, to read the keyboard and send keys. If the user
refuses, the request is refused with the reason, which names the commands that do the
same by hand. Wayland lets no program type into another: `type` goes through the
clipboard as `paste` does, a line break included, and `keys` presses the key that
carries each character on the keyboard layout in use. A character that layout does not
have is refused, except in a combination with `ctrl`, `alt` or `meta`.
Each stops once another window comes to the front. On Windows, a program that
runs as administrator takes no keys from Hearthscale, and the request is refused
with the reason.

To keep a slow answer out of a window the user moved to, read the window first
and name it. The request is refused once another window is in front:

```javascript
const front = await ctx.desktop.front();
const answer = await writeAnswer();
await ctx.desktop.type(answer, { front });
```

On Wayland, no window is named: `front()` answers null, `type` and `paste` take it, and
the text goes to the window that has the focus.

A Hearthscale window takes `type` and `paste` only in a text field, as inserted
text with no key press: a line break sends nothing, no button is pressed, and
the clipboard stays as it was. With no text field in focus, the request is
refused. `keys` is refused in a Hearthscale window.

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
user a request, a sheet that asks them something or a system dialog. On
Wayland, notes need XWayland, which Hearthscale uses where the desktop has it; with no
XWayland the request is refused with the reason. To show one of your app's own views over other programs,
see [Views over other programs](/docs/developers/views/display#overlay).

## Read game controllers {#controllers}

```javascript
const pads = await ctx.controllers.list();
// [{ id: '0', name: 'Xbox Controller', rumble: true,
//    buttons: { south: 0, east: 0, …, leftTrigger: 0.42 }, axes: { leftStickX: -0.13, … } }]
const off = ctx.controllers.on('change', ({ event, controller }) => {
  if (event === 'input' && controller.buttons.south === 1) jump(controller.id);
});
await ctx.controllers.rumble(pads[0].id, { strong: 0.6, weak: 0.2, ms: 300 });
```

Hearthscale reads the controllers natively, so your backend hears them also
while the user plays in another program and no Hearthscale window has the
focus. A button is a value from 0, up, to 1, fully down; a trigger
(`leftTrigger`, `rightTrigger`) takes the values between. A stick's axis
goes from -1 to 1, with up as 1. The buttons are `south`, `east`, `north`,
`west`, `leftShoulder`, `rightShoulder`, `leftTrigger`, `rightTrigger`,
`select`, `start`, `mode`, `leftStick`, `rightStick`, `dpadUp`, `dpadDown`,
`dpadLeft` and `dpadRight`; a controller lists the ones it has. An id holds
while the user's Hearthscale window runs.

The first `on('change')` watches the controllers and keeps the backend
running; calling the function it answers, for the last hook, ends the watch.
A watch that ends, as when the user stops all sensors, which also stops
every rumble, calls `on('ended')`, and the next hook starts it again.
Each change carries the controller after it and `event`: `connected`,
`disconnected` or `input`. Movement comes at most about 60 times a second
for each controller. A watch that ends, or cannot start, calls
`on('ended')` with the reason.

`rumble` runs the strong and the weak motor, each from 0 to 1, for `ms`
milliseconds, at most 10,000, in place of the controller's last rumble. A
motor you do not name stays still. Controllers are read through XInput on
Windows, which serves up to four Xbox and Xbox-compatible controllers; macOS
and Linux refuse with the reason. A view that is on screen can also use the
browser's Gamepad API.

## Read the state of the device {#system}

```javascript
const now = await ctx.system.state();
// { idleSeconds: 12, locked: false, power: 'battery', battery: 0.81, online: true,
//   displays: [{ width: 1920, height: 1080, scale: 1.5 }], theme: 'dark' }
ctx.system.on('change', (state) => (state.locked ? pause() : resume()));
```

`idleSeconds` is how long the user has given no input. `locked` and `power`
(`ac` or `battery`) are missing where the system does not tell Hearthscale,
as on Linux, and `battery`, from 0 to 1, where the device has no battery.
Each display gives its size in points and `scale`, the pixels one point
takes. `theme` is the scheme Hearthscale shows, `dark` or `light`, which
follows the system's unless the user chose one.

```javascript
ctx.system.on('mediaKey', ({ key }) => {
  if (key === 'play-pause') toggleRecording();
});
```

`on('mediaKey')` hears the media keys the user presses on the keyboard:
`play-pause`, `next`, `previous` and `stop`, once each time a key goes
down. A key still reaches the program it is meant for: Hearthscale's
keyboard hook observes these four keys, passes every key on unchanged, and
runs only while an app watches the state of the device. The volume keys
are not heard. Media keys are heard on Windows; macOS and Linux leave them
out, and **Settings → Sensors** says why.

The first `on('change')` or `on('mediaKey')` watches the state, reads it
every second and keeps the backend running; the idle time alone, which
grows each second, is no change. A watch that ends, as when the user stops
all sensors, calls `on('ended')` with the reason, and the next hook starts
it again. To start when the user goes idle or comes back, use a
[system trigger](/docs/developers/apps/triggers#events).

## When a request is refused {#refusals}

A request rejects with `capability.denied:` and the reason, such as:

- the manifest does not use the sensor;
- an option the source does not take, such as `echo` on the screen, or a
  device id that the source's `devices` does not list;
- a program whose programs include one of Hearthscale's, for
  `program-sound`;
- the user stopped all sensors and actions;
- no Hearthscale window is open on a device;
- the device cannot serve it, with the device's own reason.
