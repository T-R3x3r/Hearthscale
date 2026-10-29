---
title: Open devices from a view
description: Open HID, USB, serial, Bluetooth and MIDI devices from a view with the browser's device APIs, after the user picks each device.
---

A view opens the user's devices with the browser's own APIs: WebHID, WebUSB,
Web Serial, Web Bluetooth and Web MIDI. Declare each family in the
manifest's `permissions`, with the filters that name the devices your app
works with. The enable card shows each family and its filters as one line.

```json title="app.json"
"permissions": [
  { "device.hid": [{ "vendorId": "057e", "productId": "2009" }] },
  { "device.usb": [{ "vendorId": "2e8a" }] },
  { "device.serial": [{ "usbVendorId": "2341", "usbProductId": "0043" }] },
  { "device.bluetooth": [{ "services": ["heart_rate"] }, { "namePrefix": "Polar" }] },
  { "device.midi": { "sysex": true } }
]
```

| Permission         | The view calls                            | A filter names                                                        |
| ------------------ | ----------------------------------------- | --------------------------------------------------------------------- |
| `device.hid`       | `navigator.hid.requestDevice(options)`    | `vendorId`, `productId`, `usagePage`, `usage`                         |
| `device.usb`       | `navigator.usb.requestDevice(options)`    | `vendorId`, `productId`, `classCode`                                  |
| `device.serial`    | `navigator.serial.requestPort(options)`   | `usbVendorId`, `usbProductId`                                         |
| `device.bluetooth` | `navigator.bluetooth.requestDevice(opts)` | `services`, `namePrefix`                                              |
| `device.midi`      | `navigator.requestMIDIAccess(options)`    | No filter. `sysex: true` lets the view send system exclusive messages |

Write an id as four lowercase hex digits, such as `057e`, and a USB class as
two, such as `ff`. A `productId` needs its `vendorId`, and a `usage` needs
its `usagePage`. A Bluetooth service is its name in the Bluetooth registry,
such as `heart_rate`, or its whole UUID in lowercase. A device matches a
filter when it matches every field the filter names, and matches the family
when it matches any of its filters.

## Let the user pick a device {#pick}

```javascript
const [device] = await navigator.hid.requestDevice({
  filters: [{ vendorId: 0x057e, productId: 0x2009 }],
});
await device.open();
```

Call `requestDevice` or `requestPort` from a click in the view. Hearthscale
shows a card above every app, at every permission level, that lists the
devices of the family that match your manifest's filters, and the user
picks one or cancels. Your own `filters` narrow the list further. When no
device fits, or the user cancels, the call rejects as it does in a browser.

A HID or USB device, and a serial port that Windows or the device's serial
number tells apart from others, stays your app's once the user picks it:
`navigator.hid.getDevices()`, `navigator.usb.getDevices()` and
`navigator.serial.getPorts()` list it in every view of your app, also after
a restart. The user sees it under **Devices** in your app's settings and
takes it back there. A device taken back can stay open until Hearthscale
restarts. A Bluetooth device holds for the one request: ask again when the
view loads again.

Web MIDI shows no card. With `device.midi`, `requestMIDIAccess()` gives
every MIDI port. `requestMIDIAccess({ sysex: true })` is refused unless the
manifest names `sysex: true`.

## Devices no view opens {#protected}

No filter and no pick reaches these devices, at any permission level,
Bypass all permissions included:

- keyboards, keypads, mice and other pointers, and security keys;
- smart cards;
- USB devices of the audio, video, mass storage and wireless controller
  classes, and devices that have only interfaces of those classes and HID.

The browser's own lists of blocked devices and blocked Bluetooth services
also stay on. Electron tells Hearthscale one interface of each USB
configuration, so a USB device is left out when that interface is of one of
these classes, also where the device has another interface besides it.

## What to know {#limits}

- HID and USB devices are offered on Windows, where Hearthscale reads
  which devices are keyboards and mice. On macOS and Linux it does not
  yet, so a HID or USB request finds no device there.
- Electron tells Hearthscale only the name of a Bluetooth device, so the
  card checks `namePrefix` and your view's own request holds the services.
  Keep your request's `filters` within your manifest's.
- A Bluetooth scan collects devices for about two seconds after the first
  one it finds, then shows the card. A device that needs a PIN to pair
  cannot be paired from a view.
- A request that waits for the card for two minutes rejects.
