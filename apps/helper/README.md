# hearthscale-helper — the client's native helper

The system hooks the apps' triggers need, which the desktop client's Node
event loop cannot hold: a hook needs a thread of its own with a message
loop. It also captures the sound of one program for the apps' captures, and
reads the game controllers, also while another program has the focus.
The client's main process (`apps/desktop/src/main/helper.ts`) starts
the helper, from `target/release` in a development run and from the
client's `resources/helper` once installed, and starts it again when it
ends. The helper ends when its stdin closes. The platform and a paired
Server never reach it.

## Protocol

One JSON object per line. The helper's first line names its protocol, and
a client of another protocol refuses it; `src/protocol.rs` and the client's
`helper.ts` are mirrored by hand, so a change to a shape raises `PROTOCOL`
on both sides.

```
helper  {"event":"hello","protocol":9}
client  {"id":1,"request":"own","own":["<a program or a folder of Hearthscale>"]}
helper  {"id":1,"ok":true}
client  {"id":2,"request":"watch","watches":[
          {"kind":"hotkey","watch":"<app>/<trigger>","keys":"Control+Alt+Shift+F9"},
          {"kind":"program","watch":"…","events":["start","end","front"],"programs":["zoom.exe"]},
          {"kind":"device-in-use","watch":"…","devices":["microphone","camera"]},
          {"kind":"device","watch":"…","filters":[{"vendorId":"046d","productId":"c52b"}]}]}
helper  {"id":2,"refused":{"<watch>":"<reason>"}}
helper  {"event":"fired","watch":"<watch>","data":{"phase":"pressed"}}
client  {"id":3,"request":"sound-programs"}
helper  {"id":3,"programs":[{"process":1234,"program":"zoom.exe"}]}
client  {"id":4,"request":"sound-start","capture":"<capture>","process":1234}
helper  {"id":4,"ok":true,"startedAt":1761800000000.5}
helper  {"event":"sound","capture":"<capture>","pcm":"<base64>"}
helper  {"event":"sound-ended","capture":"<capture>","reason":"The program ended."}
client  {"id":5,"request":"sound-stop","capture":"<capture>"}
helper  {"id":5,"ok":true}
client  {"id":6,"request":"input-devices"}
helper  {"id":6,"devices":[{"vendorId":"1532","productId":"025d"}]}
client  {"id":7,"request":"controllers"}
helper  {"id":7,"controllers":[{"id":"0","name":"Xbox Controller","rumble":true,
          "buttons":{"south":0,"leftTrigger":0.42},"axes":{"leftStickX":-0.13}}]}
client  {"id":8,"request":"controllers-watch","on":true}
helper  {"id":8,"ok":true}
helper  {"event":"controller","change":{"event":"input","controller":{…}}}
client  {"id":9,"request":"rumble","controller":"0","strong":0.6,"weak":0.2,"ms":300}
helper  {"id":9,"ok":true}
client  {"id":10,"request":"rumble-stop"}
helper  {"id":10,"ok":true}
client  {"id":11,"request":"media-keys","on":true}
helper  {"id":11,"ok":true}
helper  {"event":"media-key","key":"play-pause"}
client  {"id":12,"request":"type","text":"<text>","front":<window>}
helper  {"id":12,"ok":true}
client  {"id":13,"request":"type-stop"}
helper  {"id":13,"ok":true}
client  {"id":14,"request":"press","modifiers":["ctrl"],"key":"a","front":<window>}
helper  {"id":14,"ok":true}
client  {"id":15,"request":"paste","text":"<text>","front":<window>}
helper  {"id":15,"ok":true}
client  {"id":16,"request":"around"}
helper  {"id":16,"around":{"before":"…","selected":"…","after":"…"}}
client  {"id":17,"request":"selections"}
helper  {"id":17,"selections":{"clipboard":{"text":"…","html":"…","rtf":"…","png":"<base64>"},"primary":"…"}}
client  {"id":18,"request":"texts"}
helper  {"id":18,"texts":{"clipboard":"…","primary":"…"}}
helper  {"id":19,"error":"<why the request does not fit, or why it cannot be done>"}
```

`own` names Hearthscale's programs by their paths: the client, the helper,
and the folders of the platform and its workers and of the Server. The
client sends it first, after each start of the helper. No event names their
windows or processes, and no capture takes their sound. The shell a command
runs through is in the platform's folder, so it is among them.

A `watch` request replaces every watch of the last one. `data` is the body
the client posts to the platform's fire route for that trigger. A held
hotkey that goes while down fires nothing here: the client fires its
`released`, and so when the helper ends. `keys` with no `+` is one key alone,
such as `RightControl`, and fires `cancelled` once another key goes down with
it.

`type`, `press` and `paste` run one at a time in the order they were asked, on a
thread of their own, and are answered when they end, so the helper keeps reading
its requests. Each names the window that takes the keys, by its handle, and
refuses any other in front, at the moment its turn comes; typing also stops once
another comes to the front. The answer to a `paste` comes at the first read of
the clipboard, and what the clipboard held comes back later. A helper whose stdin
closes lets go of its hotkeys at once, drops the actions that wait, and ends once
the action that runs has ended, so what the clipboard held comes back first.

`around` answers the text around the cursor of the focused field, or null where
the field is a password or the program tells nothing within 400 ms.

`sound-programs` names the processes that hold an audio session, one entry
each, by program and then process. `sound-start` takes only a process
`sound-programs` lists, and refuses one whose tree, the process and the
processes it started, holds one of Hearthscale's programs: the loopback
hears a whole tree or everything but it, never one process. It answers `ok`
once the capture runs, with `startedAt`, the moment its first sample was
taken in milliseconds since the Unix epoch, and an error in words
otherwise; a capture ends,
read once a second, once one of Hearthscale's programs runs in the tree. Each `sound` part is half a
second: 8000 samples of 16 kHz mono 16-bit little-endian PCM, at the pace
of the clock also while the program plays nothing; the samples after the
last whole part are not sent. `sound-ended` comes when the program ends or
the capture fails, never after a `sound-stop`, and no part follows the
answer to a `sound-stop`. Every capture stops when the helper ends.

`input-devices` names the ids of every keyboard and mouse present, which
the client's device card for a view leaves out.

`controllers` lists the controllers connected now, each with its state:
every button it has from 0 to 1, a trigger between, and every axis of its
sticks from -1 to 1, up as 1. While `controllers-watch` is on, a
`controller` event carries a controller after each change, `connected`,
`disconnected` or `input`, in their order for each controller: a
connection and a disconnection at once, after the movement that waited
before it, and a movement at most once a tick of 16 ms; a movement within
a tick shows in the line after it. `rumble` runs a controller's two motors
for `ms` milliseconds in place of its last rumble, and `rumble-stop` stops
every rumble. While `media-keys` is on, a `media-key` event names each of
play/pause, next track, previous track and stop that goes down, once per
press. A helper that starts again hears no watch: the client turns the
watches on again.

## Windows

- **Held hotkeys**: each combination is a system hotkey of the helper, so
  the program in front never gets it and a combination another program
  holds is refused. A low-level keyboard hook, set only while a
  combination is held or the media keys are watched, receives every key,
  passes every key on unchanged, and acts only on the main keys and the
  modifiers of the held combinations; an auto-repeat presses nothing. A
  combination fires when its last key goes down, so fingers that land in any
  order make one press: a modifier may follow the main key by up to 150 ms.
  While a main key or a combination is down, the keys' state is read ten
  times a second, which lets go of a combination whose key-up the hook
  never received, as when an elevated window or the secure desktop has
  the keyboard.
- **Keys alone**: the same hook, for the system holds no hotkey of a modifier
  alone. A modifier passes on, so a second key cancels and still does what it
  does: AltGr+Q types @. A neutral key (`vkE8`) follows a modifier down, so Alt
  or Win let go alone opens no menu, and Shift switches no input method. The
  auto-repeat of a key held from before cancels nothing. Any other key alone is
  kept from the program, and so from the keys' state, so only the hook tells when
  it comes up: a tick must not read its state. A tick lets go of it while the
  secure desktop or a window above the helper has the keyboard, for the hook does
  not hear its release there. The left Ctrl the
  system sends ahead of AltGr, scan code `0x21d`, is no press. A program that
  sends keys cannot produce that scan code, for `SendInput` drops the high bits,
  so a test reaches it by sending Right Alt on a layout with AltGr.
- **Typing**: Unicode key events, which follow no keyboard layout, sent one
  character at a time after the person's modifiers come up, with the window in
  front read before each one. A program above the helper's integrity level drops
  the keys and does not say so, so the helper reads the window's elevation first
  and refuses in words.
- **Paste**: after Handy's `paste_tx` (MIT, `LICENSE-Handy`). The text is a
  delayed-render promise on a thread with a message loop, so `WM_RENDERFORMAT`
  tells when the program reads it. What the clipboard held comes back after 200
  ms of quiet, at the latest 8 s after the keys, and only while the clipboard's
  sequence number is still this paste's. A program that listens to the clipboard
  may read first, and the read of the program pasted into then goes unseen, so the
  text stays the 8 s. An action asked meanwhile gets its turn 1 s after the keys. A
  program that takes the clipboard
  before the keys go calls them off, and the paste answers an error. The text
  carries the formats that keep it out of the clipboard's history and its cloud
  copy.
- **The text around the cursor**: UI Automation's text pattern of the focused
  element, on a thread of its own, for a program can take long to answer.
- **The helper's own keys** carry a mark, `dwExtraInfo` `OWN_KEY`, that its hook
  passes over. A key another program sends counts as pressed, as a remapper's
  and a macro pad's do.
- **Media keys**: the same hook, while they are watched, reports
  play/pause, next track, previous track and stop going down and acts on
  no other key; the key still reaches the program it is meant for.
- **Program in front**: the foreground event of the window hook, read as
  the file name of the window's process, once per change of process.
- **Program start and end**: the process list, read once a second.
- **Microphone in use**: the active audio sessions of every capture device,
  read once a second while a watch hears the microphone.
- **Camera in use**: Media Foundation's reports of sensor activity.
- **Devices**: the configuration manager's notices of USB device and HID
  interfaces, with the ids from the interface's path, once per device by
  its container.
- **Keyboards and mice**: the present devices of the Keyboard and Mouse
  setup classes, by the ids in their instance ids.
- **Game controllers**: gilrs on XInput, which reads up to four Xbox and
  Xbox-compatible controllers while no window of the helper has the focus;
  gilrs's default, Windows.Gaming.Input, hears a controller only while a
  window of the process is in front. One thread owns them from the first
  request on.
- **The sound of one program**: the processes of the audio sessions of
  every active render device, and the system's process loopback
  (Windows 10 version 2004 and later), which hears a process and the
  processes it started, converted by the audio engine to 16 kHz mono.
  Each capture has a thread of its own. The packets' positions on the
  performance counter place them on a timeline: silence fills a gap, and
  while no packet comes, silence fills it up to 200 ms behind the clock.

## Linux

One path for X11 and Wayland. The client asks for the access first: one udev rule
gives the person at the seat the keyboards, the mice and `uinput`, and goes in with
`pkexec` the first time a hotkey or a key action needs it.

- **Hotkeys**: `/dev/input/event*`, with the same rules as on Windows: a combination
  fires when its last key goes down, a modifier following the main key by up to
  150 ms; one key alone, modifiers of one side together and a mouse button fire
  `pressed`, `released` and `cancelled`. Devices are open only while a hotkey is
  watched. They are looked for again each second, so a keyboard plugged in later
  counts, and one pulled out lets go of its keys. A device whose access went, as when
  another session takes the seat, is closed at once, and opened again when the access
  comes back. While a key counts as down its state is read ten times a second, which
  lets go of a key whose key-up a suspend took. A hotkey starts nothing while logind
  says the session is locked. GNOME and KDE tell logind; on X11 a locker that does not,
  such as i3lock, slock or xsecurelock, leaves the session unlocked to logind, and a
  hotkey fires under it.
- **A reader takes nothing from the program in front.** The program hears each key
  of a hotkey once. A tap of `KEY_PROG3` on the virtual keyboard ends the key's
  auto-repeat there, for a program repeats the key pressed last, or a held
  Ctrl+Space would fill a terminal with `^@`. A held key alone reaches the program
  too, so the docs name no key that types.
- **Keys**: a virtual keyboard made with `uinput`, named `Hearthscale keys`, whose
  keys no hotkey hears. A key goes by its place on the keyboard, so `press` sends the
  place that carries a character on the session's layout, which XWayland holds, with
  Shift or AltGr where its level needs them. XWayland learns the group in use only
  while one of its windows has the focus, so the group comes from GNOME's
  `mru-sources` or from KDE's keyboard service. A character the group in use does not
  carry is refused, except with Ctrl, Alt or Super, for programs match a shortcut in
  every group. It sends nothing while another session has the seat. The client types and pastes through the clipboard itself, for a key's
  place says nothing of the character it types, and `type` and `paste` answer an error
  here.
- **Selections**: `selections` reads them through the data control protocol of
  wlroots or of `ext`, which a program with no window may use, and answers null where
  the compositor has neither, as GNOME. `texts` reads the text alone, for the context
  the client reads twice a second while an app watches it. KWin shows an XWayland program the clipboard
  only while an XWayland window has the focus, so the client could not tell what to
  put back after a paste.
- **Program in front**: `_NET_ACTIVE_WINDOW` on the root window on X11, read as the
  file name of `_NET_WM_PID`, once per change of program. Wayland names no window, so
  the watch is refused in words, as is every start and end of a program.
- **Microphone in use**: `pactl subscribe`, which PulseAudio and PipeWire both serve,
  and the list of recording streams on each change. It starts again when the sound
  server restarts. A monitor source, which records
  what the device plays, and Hearthscale's own programs do not count. A camera is
  refused in words.

The sound of one program, game controllers, media keys, connected devices, the
keyboards and mice and the text around the cursor answer that they are not built
here.

## macOS

Each watch, each start of a program's sound, the keyboards and mice, the media keys
and each request of the controllers answer with the reason it is not built there.

## Traps

- **The consent store no longer records use.** The registry keys under
  `CapabilityAccessManager\ConsentStore` keep `LastUsedTimeStart` and
  `LastUsedTimeStop` per program, but Windows 11 26H2 writes them no more
  (it keeps the history in a database only the system reads), and an old
  entry can keep a stop time of 0 for good. The audio sessions and the
  sensor reports are read instead.
- **A hook runs on the thread that set it**, and only while that thread
  waits for messages; the keyboard hook must answer fast, or Windows drops
  it. Lines reach stdout through a channel, so a hook never waits on the
  client.
- **The sandbox's processes cannot be opened.** The jshost worker and every
  fenced command run in a container, and the user cannot open them to read
  their paths. `NtQuerySystemInformation` with
  `SystemProcessIdInformation` names any process's image file without a
  handle, as a device path (`\Device\HarddiskVolume3\…`), so the own
  paths are written in that form too.
- **Modern Notepad is two processes**: `notepad.exe` with a file path starts
  a second `Notepad.exe`, so one launch fires `start` twice.
- **The process loopback client is not a device's client.** `GetMixFormat`
  and `GetDevicePeriod` answer "not implemented", and its device position
  stays 0; it takes 16 kHz mono PCM as asked. Its buffer is one 10 ms
  period whatever `Initialize` asks, and about three packets wait at most,
  so a thread that polls loses most of the sound: the thread takes each
  packet at its event.
- **The loopback client drops sound when the program starts or stops a
  stream**: 30 to 50 ms go missing with no discontinuity flag. Only the
  packets' performance counter positions show the gap. While the program
  plays nothing, packets still come, with samples near zero (-97 dBFS)
  that are not marked silent.
- **A `PROPVARIANT` frees its blob when it drops**: `PropVariantClear`
  would free the activation parameters on the stack, so the value is
  never dropped.
- **A process that ended keeps its id** while another program holds a
  handle to it, and `NtQuerySystemInformation` still names its image
  file. A start waits on the process's handle to tell.
