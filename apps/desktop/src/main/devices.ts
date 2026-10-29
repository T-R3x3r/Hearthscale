/**
 * The devices the apps' views open through WebHID, WebUSB, Web Serial and
 * Web Bluetooth. Chromium asks this process for a device at each request
 * of a view, and the person picks it on a card the platform raises at
 * every level, among the devices of the family that match the filters of
 * the view's app and are not protected: no device the system names a
 * keyboard or a mouse, which the native helper reads, so HID and USB
 * devices are offered only where it does; no HID device with a pointer,
 * a mouse, a keyboard, a keypad or a security key among its usages; and
 * no USB device with a boot keyboard or mouse, of a class no view opens,
 * or with only interfaces of those classes (audio, HID, mass storage,
 * smart cards, video, wireless). Chromium's blocklists and Electron's
 * protected USB classes stay on. A HID or USB device, and a serial port the system
 * tells apart from the others, stays the app's once picked, as a `device`
 * grant the device permission handler answers from; a Bluetooth device
 * is the view's for its request alone, since Electron keeps no Bluetooth
 * permission. The device permission handler answers each view's own
 * app: Electron names the origin of the frame that asks. The frame that
 * asks names the app of a HID or USB request too. The events of a serial
 * port and a Bluetooth device name no frame, so the frame with the focus
 * names the app: the frame of the person's press, which a request needs
 * and which no other frame can take from it; for a serial port the
 * serial check that same app's view passed just before must agree. A
 * port the person picks is granted by Chromium to the frame that asked,
 * and its opening is checked against that frame's app's grants. A
 * Bluetooth scan gathers the
 * devices it finds for a moment after the first, and a device's name is
 * all Electron tells of it, so a Bluetooth filter's `namePrefix` is held
 * here and its `services` by the view's own request.
 */
import {
  webContents,
  type BluetoothDevice,
  type DevicePermissionHandlerHandlerDetails,
  type HIDDevice,
  type SerialPort,
  type Session,
  type USBDevice,
  type WebContents,
  type WebFrameMain,
} from 'electron';
import type { Client } from '@hearthscale/client';
import type { Helper } from './helper.ts';
import {
  factValue,
  type BluetoothFilter,
  type DeviceFamily,
  type HidFilter,
  type OfferedDevice,
  type SerialFilter,
  type UsbFilter,
  type ViewPermission,
} from '@hearthscale/contract';
import { viewAppOf } from './view-network.ts';

/** How long a view's passed serial check stands for the pick after it. */
const SERIAL_ASKED_MS = 5000;
/** How long a Bluetooth scan gathers devices after it finds the first,
 *  and how long it waits for the first. */
const BLUETOOTH_GATHER_MS = 2000;
const BLUETOOTH_WAIT_MS = 20_000;

/** The Generic Desktop page's usages of a pointer, a mouse, a keyboard
 *  and a keypad, the Keyboard page and the FIDO page of security keys,
 *  which no view opens. */
const GENERIC_DESKTOP = 0x01;
const PROTECTED_DESKTOP = new Set([0x01, 0x02, 0x06, 0x07]);
const KEYBOARD_PAGE = 0x07;
const FIDO_PAGE = 0xf1d0;

/** The USB classes of audio, HID, mass storage, smart cards, video, audio
 *  and video, and wireless controllers, which no view opens. */
const PROTECTED_USB = new Set([0x01, 0x03, 0x08, 0x0b, 0x0e, 0x10, 0xe0]);
/** The HID class's boot subclass, whose protocols 1 and 2 are a keyboard
 *  and a mouse. */
const HID_CLASS = 0x03;
const BOOT_SUBCLASS = 0x01;

/** The filters of each family of devices. */
interface Filters {
  hid: HidFilter[];
  usb: UsbFilter[];
  serial: SerialFilter[];
  bluetooth: BluetoothFilter[];
}

/** A device offered on the card, with the grant's subject where its pick
 *  lasts. */
interface Offer {
  id: string;
  name: string;
  subject: string | null;
}

/** A Bluetooth request while its scan runs: its app, the devices found,
 *  and the answer of the request it started with, which alone the pick
 *  reaches. */
interface BluetoothScan {
  app: string;
  devices: BluetoothDevice[];
  answer: (deviceId: string) => void;
  gather: NodeJS.Timeout | null;
  wait: NodeJS.Timeout;
  raised: boolean;
}

/** An interface's alternate setting as Electron gives a USB device's. */
interface UsbAlternate {
  interfaceClass?: number;
  interfaceSubclass?: number;
  interfaceProtocol?: number;
}

const hex = (n: number, digits: number) => n.toString(16).padStart(digits, '0');

/** A number Electron gives as a number or as decimal digits. */
function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null;
}

/** A device's vendor and product as four hex digits each. */
function idsOf(device: { vendorId: number; productId: number }): string {
  return `${hex(device.vendorId, 4)}:${hex(device.productId, 4)}`;
}

/** What a `device` grant names for a HID or USB device: its family, its
 *  ids and its serial number, empty where it has none. */
function idsSubject(family: 'hid' | 'usb', device: Record<string, unknown>): string | null {
  const vendor = numberOf(device.vendorId);
  const product = numberOf(device.productId);
  if (vendor === null || product === null) return null;
  const serial = typeof device.serialNumber === 'string' ? device.serialNumber : '';
  return `${family}:${hex(vendor, 4)}:${hex(product, 4)}:${factValue(serial)}`;
}

/** What a `device` grant names for a serial port the system tells apart
 *  from the others: its device instance on Windows, elsewhere its USB ids
 *  and serial number; none for any other port, which Electron keeps for
 *  one run. */
function serialSubject(port: Record<string, unknown>): string | null {
  if (typeof port.deviceInstanceId === 'string' && port.deviceInstanceId) {
    return `serial:${factValue(port.deviceInstanceId)}`;
  }
  const vendor = numberOf(port.vendorId);
  const product = numberOf(port.productId);
  const serial = port.serialNumber;
  if (vendor === null || product === null || typeof serial !== 'string' || !serial) return null;
  return `serial:${hex(vendor, 4)}:${hex(product, 4)}:${factValue(serial)}`;
}

function protectedHid(device: HIDDevice): boolean {
  return device.collections.some(
    (c) =>
      (c.usagePage === GENERIC_DESKTOP && PROTECTED_DESKTOP.has(c.usage)) ||
      c.usagePage === KEYBOARD_PAGE ||
      c.usagePage === FIDO_PAGE,
  );
}

function hidMatches(filter: HidFilter, device: HIDDevice): boolean {
  if (filter.vendorId !== undefined && hex(device.vendorId, 4) !== filter.vendorId) return false;
  if (filter.productId !== undefined && hex(device.productId, 4) !== filter.productId) return false;
  if (filter.usagePage === undefined) return true;
  return device.collections.some(
    (c) =>
      hex(c.usagePage, 4) === filter.usagePage &&
      (filter.usage === undefined || hex(c.usage, 4) === filter.usage),
  );
}

/** Every alternate setting of the interfaces Electron gives of a USB
 *  device: its `interfaces` of a configuration are one interface. */
function usbAlternates(device: USBDevice): UsbAlternate[] {
  const configurations = device.configurations as unknown as {
    interfaces?: { alternates?: UsbAlternate[] };
  }[];
  return configurations.flatMap((c) => c.interfaces?.alternates ?? []);
}

function protectedUsb(device: USBDevice): boolean {
  const alternates = usbAlternates(device);
  const pointing = alternates.some(
    (a) =>
      a.interfaceClass === HID_CLASS &&
      a.interfaceSubclass === BOOT_SUBCLASS &&
      (a.interfaceProtocol === 1 || a.interfaceProtocol === 2),
  );
  const open = alternates.some(
    (a) => a.interfaceClass !== undefined && !PROTECTED_USB.has(a.interfaceClass),
  );
  return PROTECTED_USB.has(device.deviceClass) || pointing || !open;
}

function usbMatches(filter: UsbFilter, device: USBDevice): boolean {
  if (filter.vendorId !== undefined && hex(device.vendorId, 4) !== filter.vendorId) return false;
  if (filter.productId !== undefined && hex(device.productId, 4) !== filter.productId) return false;
  if (filter.classCode === undefined) return true;
  const classes = [device.deviceClass, ...usbAlternates(device).map((a) => a.interfaceClass)];
  return classes.some((c) => c !== undefined && hex(c, 2) === filter.classCode);
}

function serialMatches(filter: SerialFilter, port: SerialPort): boolean {
  const vendor = numberOf(port.vendorId);
  const product = numberOf(port.productId);
  return (
    vendor !== null &&
    hex(vendor, 4) === filter.usbVendorId &&
    (filter.usbProductId === undefined ||
      (product !== null && hex(product, 4) === filter.usbProductId))
  );
}

/** A serial port as the card names it: the name the system shows, with
 *  the port where that name leaves it out. */
function portName(port: SerialPort): string {
  const shown = port.displayName;
  if (!shown) return port.portName;
  return shown.includes(port.portName) ? shown : `${shown} (${port.portName})`;
}

export class ViewDevices {
  /** The devices the person picked for each app, by their grants'
   *  subjects. */
  private picked = new Map<string, Set<string>>();
  /** The app whose view passed the serial check last, and when. */
  private serialAsked: { app: string; at: number } | null = null;
  private scan: BluetoothScan | null = null;

  constructor(
    private readonly options: {
      /** The session of the shell's page and the views it frames. */
      session: Session;
      shell: WebContents;
      client: () => Client | null;
      helper: Helper;
      /** What an app's manifest declares for its views. */
      declared: (app: string) => readonly ViewPermission[];
    },
  ) {
    const { session, shell } = options;
    /** The app of a view in the shell's own page that asks for a device;
     *  null for any other frame, a view in a window of its own among
     *  them. */
    const asking = (frame: WebFrameMain | null) =>
      frame && webContents.fromFrame(frame) === shell ? viewAppOf(frame.origin) : null;
    session.on('select-hid-device', (event, details, callback) => {
      event.preventDefault();
      const app = asking(details.frame);
      void this.choose(app, 'hid', (filters, inputs) =>
        details.deviceList
          .filter((d) => !inputs.has(idsOf(d)) && !protectedHid(d))
          .filter((d) => filters.some((f) => hidMatches(f, d)))
          .map((d) => ({
            id: d.deviceId,
            name: d.name || idsOf(d),
            subject: idsSubject('hid', { ...d }),
          })),
      ).then((id) => callback(id));
    });
    session.on('select-usb-device', (event, details, callback) => {
      event.preventDefault();
      const app = asking(details.frame);
      void this.choose(app, 'usb', (filters, inputs) =>
        details.deviceList
          .filter((d) => !inputs.has(idsOf(d)) && !protectedUsb(d))
          .filter((d) => filters.some((f) => usbMatches(f, d)))
          .map((d) => ({
            id: d.deviceId,
            name: d.productName || d.manufacturerName || idsOf(d),
            subject: idsSubject('usb', { ...d }),
          })),
      ).then((id) => callback(id ?? undefined));
    });
    session.on('select-serial-port', (event, ports, contents, callback) => {
      event.preventDefault();
      const asked = this.serialAsked;
      this.serialAsked = null;
      const app = contents === shell ? this.focusedApp() : null;
      const agrees = asked !== null && asked.app === app && Date.now() - asked.at < SERIAL_ASKED_MS;
      void this.choose(agrees ? app : null, 'serial', (filters) =>
        ports
          .filter((p) => filters.some((f) => serialMatches(f, p)))
          .map((p) => ({ id: p.portId, name: portName(p), subject: serialSubject({ ...p }) })),
      ).then((id) => callback(id ?? ''));
    });
    shell.on('select-bluetooth-device', (event, devices, callback) => {
      event.preventDefault();
      this.bluetooth(devices, callback);
    });
    session.setDevicePermissionHandler((details) => this.allowed(details));
  }

  /** A view's permission check passed: a serial one names the app of the
   *  pick that follows. */
  heard(permission: string, app: string): void {
    if (permission === 'serial') this.serialAsked = { app, at: Date.now() };
  }

  /** Reads the `device` grants again. */
  async reload(): Promise<void> {
    const grants = await this.options
      .client()
      ?.grants.list()
      .catch(() => null);
    if (!grants) return;
    const picked = new Map<string, Set<string>>();
    for (const grant of grants) {
      if (grant.right !== 'device' || grant.principal.kind !== 'app') continue;
      const held = picked.get(grant.principal.id) ?? new Set<string>();
      held.add(grant.subject);
      picked.set(grant.principal.id, held);
    }
    this.picked = picked;
  }

  /** The filters an app declares for a family; null where it declares
   *  none. */
  private filters<K extends DeviceFamily>(app: string, family: K): Filters[K] | null {
    for (const p of this.options.declared(app)) {
      if (typeof p === 'string') continue;
      if (family === 'hid' && 'device.hid' in p) return p['device.hid'] as Filters[K];
      if (family === 'usb' && 'device.usb' in p) return p['device.usb'] as Filters[K];
      if (family === 'serial' && 'device.serial' in p) return p['device.serial'] as Filters[K];
      if (family === 'bluetooth' && 'device.bluetooth' in p) {
        return p['device.bluetooth'] as Filters[K];
      }
    }
    return null;
  }

  /** The app of the frame with the keyboard focus, where a view has it. */
  private focusedApp(): string | null {
    const frame = this.options.shell.focusedFrame;
    return frame ? viewAppOf(frame.origin) : null;
  }

  /** The ids of the keyboards and mice present, `vvvv:pppp`; why not,
   *  where the helper cannot read them. */
  private async inputs(): Promise<Set<string> | string> {
    try {
      const devices = await this.options.helper.inputDevices();
      return new Set(devices.map((d) => `${d.vendorId}:${d.productId}`));
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  /** The device the person picks for a request of an app's view among
   *  the ones `offered` gives with the app's filters and the keyboards
   *  and mice present; null when the app declares none of the family, no
   *  device fits or the person picks none, for a HID or USB request
   *  where the keyboards and mice cannot be read, and when the pick
   *  fails, which the request then hears as no pick. */
  private choose<K extends DeviceFamily>(
    app: string | null,
    family: K,
    offered: (filters: Filters[K], inputs: Set<string>) => Offer[],
  ): Promise<string | null> {
    return this.picking(app, family, offered).catch((e: unknown) => {
      console.error(`devices: the pick of a ${family} device failed`, e);
      return null;
    });
  }

  /** The pick of `choose`. A lasting pick is read back before it
   *  answers, so the device's first check after it finds the grant. */
  private async picking<K extends DeviceFamily>(
    app: string | null,
    family: K,
    offered: (filters: Filters[K], inputs: Set<string>) => Offer[],
  ): Promise<string | null> {
    const filters = app === null ? null : this.filters(app, family);
    const client = this.options.client();
    if (app === null || filters === null || !client) return null;
    const inputs = family === 'hid' || family === 'usb' ? await this.inputs() : new Set<string>();
    if (typeof inputs === 'string') {
      console.error(`devices: no ${family} device is offered: ${inputs}`);
      return null;
    }
    const offers = offered(filters, inputs);
    if (offers.length === 0) return null;
    const devices: OfferedDevice[] = offers.map((o) => ({
      id: o.id,
      name: o.name,
      ...(o.subject !== null && { subject: o.subject }),
    }));
    const picked = await client.apps.pickDevice(app, { family, devices });
    const device = picked.device ?? null;
    if (device !== null && offers.some((o) => o.id === device && o.subject !== null)) {
      await this.reload();
    }
    return device;
  }

  /** One report of a Bluetooth scan. Electron's reports name no request,
   *  so the first one starts a scan for the app of the view with the
   *  focus, and the scan answers that request alone. A later report while
   *  a view of another app has the focus is another request, which is
   *  refused; any other later report adds the devices found since, until
   *  the card shows. */
  private bluetooth(devices: BluetoothDevice[], callback: (deviceId: string) => void): void {
    const app = this.focusedApp();
    const running = this.scan;
    if (running) {
      if (app !== null && app !== running.app) {
        callback('');
      } else if (!running.raised) {
        running.devices = devices;
        this.gatherLater(running);
      }
      return;
    }
    if (app === null || this.filters(app, 'bluetooth') === null) {
      callback('');
      return;
    }
    const scan: BluetoothScan = {
      app,
      devices,
      answer: callback,
      gather: null,
      wait: setTimeout(() => this.endScan(scan, null), BLUETOOTH_WAIT_MS),
      raised: false,
    };
    this.scan = scan;
    this.gatherLater(scan);
  }

  private gatherLater(scan: BluetoothScan): void {
    if (scan.gather || scan.devices.length === 0) return;
    scan.gather = setTimeout(() => void this.raise(scan), BLUETOOTH_GATHER_MS);
  }

  private async raise(scan: BluetoothScan): Promise<void> {
    scan.raised = true;
    clearTimeout(scan.wait);
    const picked = await this.choose(scan.app, 'bluetooth', (filters) =>
      scan.devices
        .filter((d) =>
          filters.some((f) => f.namePrefix === undefined || d.deviceName.startsWith(f.namePrefix)),
        )
        .map((d) => ({ id: d.deviceId, name: d.deviceName || d.deviceId, subject: null })),
    );
    this.endScan(scan, picked);
  }

  private endScan(scan: BluetoothScan, device: string | null): void {
    if (this.scan !== scan) return;
    clearTimeout(scan.wait);
    if (scan.gather) clearTimeout(scan.gather);
    this.scan = null;
    scan.answer(device ?? '');
  }

  /** Whether a view may open a device without a pick: its app declares
   *  the device's family, and the person picked the device for it. */
  private allowed(details: DevicePermissionHandlerHandlerDetails): boolean {
    const app = viewAppOf(details.origin);
    if (app === null || this.filters(app, details.deviceType) === null) return false;
    const device = { ...details.device } as Record<string, unknown>;
    const subject =
      details.deviceType === 'serial'
        ? serialSubject(device)
        : idsSubject(details.deviceType, device);
    return subject !== null && (this.picked.get(app)?.has(subject) ?? false);
  }
}
