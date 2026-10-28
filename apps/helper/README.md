# hearthscale-helper — the client's native helper

The system hooks the apps' triggers need, which the desktop client's Node
event loop cannot hold: a hook needs a thread of its own with a message
loop. The client's main process (`apps/desktop/src/main/helper.ts`) starts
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
helper  {"event":"hello","protocol":1}
client  {"id":1,"request":"watch","own":["<a program or a folder of Hearthscale>"],"watches":[
          {"kind":"hotkey","watch":"<app>/<trigger>","keys":"Control+Alt+Shift+F9"},
          {"kind":"program","watch":"…","events":["start","end","front"],"programs":["zoom.exe"]},
          {"kind":"device-in-use","watch":"…","devices":["microphone","camera"]},
          {"kind":"device","watch":"…","filters":[{"vendorId":"046d","productId":"c52b"}]}]}
helper  {"id":1,"refused":{"<watch>":"<reason>"}}
helper  {"event":"fired","watch":"<watch>","data":{"phase":"pressed"}}
helper  {"id":2,"error":"<why the request does not fit>"}
```

A `watch` request replaces every watch of the last one. `data` is the body
the client posts to the platform's fire route for that trigger. `own`
names Hearthscale's programs by their paths: the client, the helper, and
the folders of the platform and its workers and of the Server; the helper
adds the folder of the sandbox helper's copies, which it asks Windows for
as `apps/srt-win` does. No event names their windows or processes; a
command an app runs is not among them. A held hotkey that goes while down
fires nothing here: the client fires its `released`, and so when the
helper ends.

## Windows

- **Held hotkeys**: each combination is a system hotkey of the helper, so
  the program in front never gets it and a combination another program
  holds is refused. A low-level keyboard hook, set only while a
  combination is held, receives every key and acts only on the main keys
  and the modifiers of the held combinations; an auto-repeat presses
  nothing. While a main key or a combination is down, the keys' state is
  read ten times a second, which lets go of a combination whose key-up
  the hook never received, as when an elevated window or the secure
  desktop has the keyboard.
- **Program in front**: the foreground event of the window hook, read as
  the file name of the window's process, once per change of process.
- **Program start and end**: the process list, read once a second.
- **Microphone in use**: the active audio sessions of every capture device,
  read once a second while a watch hears the microphone.
- **Camera in use**: Media Foundation's reports of sensor activity.
- **Devices**: the configuration manager's notices of USB device and HID
  interfaces, with the ids from the interface's path, once per device by
  its container.

macOS and Linux answer each watch with the reason it is not built there.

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
- **The sandbox's processes cannot be opened.** The jshost worker and the
  sandbox helper's runner run as the sandbox account, and the user cannot
  open them to read their paths. `NtQuerySystemInformation` with
  `SystemProcessIdInformation` names any process's image file without a
  handle, as a device path (`\Device\HarddiskVolume3\…`), so the own
  paths are written in that form too.
- **Modern Notepad is two processes**: `notepad.exe` with a file path starts
  a second `Notepad.exe`, so one launch fires `start` twice.
