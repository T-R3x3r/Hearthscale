/**
 * The permission to read the keyboards and to send keys on Linux. One udev rule
 * gives them to the person at the seat, and it goes in with `pkexec` the first
 * time a held hotkey or a key action needs it, so a person who never uses these
 * grants nothing. A person who refuses is not asked again until they record new
 * keys, and the reason shows the commands that do the same by hand.
 */
import { execFile } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RULE_FILE = '/etc/udev/rules.d/70-hearthscale-input.rules';

/** A number below 73, where `uaccess` is applied. */
const RULE = [
  'SUBSYSTEM=="input", ENV{ID_INPUT_KEYBOARD}=="1", TAG+="uaccess"',
  'SUBSYSTEM=="input", ENV{ID_INPUT_MOUSE}=="1", TAG+="uaccess"',
  'SUBSYSTEM=="misc", KERNEL=="uinput", OPTIONS+="static_node=uinput", TAG+="uaccess"',
].join('\\n');

const INSTALL = `printf '%b\\n' '${RULE}' > ${RULE_FILE} || exit 1; modprobe uinput; udevadm control --reload; udevadm trigger --subsystem-match=input --action=change; udevadm trigger --subsystem-match=misc --sysname-match=uinput --action=change`;

/** The command `pkexec` runs. Its prompt shows the first 38 and the last 37
 *  characters of the command line, so what a person reads is the no-op at each end. */
const ASKED = `: Hold keys in Hearthscale; ${INSTALL}; : and send keys to any other program`;

/** The reverse of `INSTALL`. A device keeps the access the rule gave until it is
 *  made again, so the access is taken from each device that no other rule tags. */
const REMOVE = `rm -f ${RULE_FILE} || exit 1; udevadm control --reload; udevadm trigger --subsystem-match=input --action=change; udevadm trigger --subsystem-match=misc --sysname-match=uinput --action=change; udevadm settle; for node in /dev/uinput /dev/input/event*; do udevadm info --query=property --name="$node" | grep -q '^CURRENT_TAGS=.*:uaccess:' || setfacl -b "$node"; done; true`;

const REMOVE_ASKED = `: Remove the keyboard rule; ${REMOVE}; : for programs to read and send keys`;

/** How long the access takes to reach this session once the rule is in. */
const REACH_MS = 5000;

const BY_HAND = `In a terminal, run: sudo sh -c "${INSTALL.replaceAll('"', '\\"')}"`;

const NO_ACCESS = `Your permission is needed to read the keyboard and send keys. ${BY_HAND}`;

const can = (file: string, mode: number) => {
  try {
    accessSync(file, mode);
    return true;
  } catch {
    return false;
  }
};

/** The event files of the keyboards, as the kernel lists its input devices. */
function keyboards(): string[] {
  let listed = '';
  try {
    listed = readFileSync('/proc/bus/input/devices', 'utf8');
  } catch {
    return [];
  }
  return [...listed.matchAll(/^H: Handlers=(.*)$/gm)].flatMap(([, handlers]) => {
    const names = handlers!.split(' ');
    const event = names.find((name) => name.startsWith('event'));
    return names.includes('kbd') && event ? [join('/dev/input', event)] : [];
  });
}

const canReadKeyboards = () => keyboards().some((file) => can(file, constants.R_OK));

const canSendKeys = () => can('/dev/uinput', constants.W_OK);

const hasAccess = () => canReadKeyboards() && canSendKeys();

const SIGN_OUT = 'The permission is set, and takes effect after you sign out and in again.';

/** Why a press cannot reach this computer, where the person refused. */
export class InputAccess {
  private asking: Promise<string | null> | null = null;
  /** The access was here since this process started: its going is another session
   *  taking the seat, and it comes back with the seat. */
  private hadAccess = false;

  constructor(
    /** The mark of a person who refused, kept across starts. */
    private readonly refusedMark: string,
  ) {}

  /** Why the person gave no permission; null where nothing stands in the way. */
  reason(): string | null {
    return existsSync(this.refusedMark) && !existsSync(RULE_FILE) && !hasAccess()
      ? NO_ACCESS
      : null;
  }

  /** Lets the next need ask the person again. */
  askAgain(): void {
    rmSync(this.refusedMark, { force: true });
  }

  /** Whether the rule is in. */
  ruleInstalled(): boolean {
    return existsSync(RULE_FILE);
  }

  /** Takes the rule out with `pkexec`, and the person is not asked again until
   *  they record keys. A person who closes the prompt keeps the rule. */
  async removeRule(): Promise<void> {
    const code = await new Promise<number | string>((done) => {
      execFile('pkexec', ['/bin/sh', '-c', REMOVE_ASKED], (error) => {
        if (!error) done(0);
        else done(error.code ?? 1);
      });
    });
    if (code === 'ENOENT') {
      throw new Error(`In a terminal, run: sudo rm ${RULE_FILE}, then restart the device.`);
    }
    if (code !== 0) return;
    writeFileSync(this.refusedMark, '');
    this.hadAccess = false;
  }

  /** Why the access is not there, after asking the person once where it is the
   *  first need; null once it is. */
  ensure(): Promise<string | null> {
    if (hasAccess()) {
      this.hadAccess = true;
      return Promise.resolve(null);
    }
    if (existsSync(RULE_FILE)) return Promise.resolve(this.hadAccess ? null : SIGN_OUT);
    if (keyboards().length === 0) {
      return Promise.resolve('No keyboard can be read on this device.');
    }
    if (existsSync(this.refusedMark)) return Promise.resolve(NO_ACCESS);
    this.asking ??= this.ask().finally(() => {
      this.asking = null;
    });
    return this.asking;
  }

  private async ask(): Promise<string | null> {
    const code = await new Promise<number | string>((done) => {
      execFile('pkexec', ['/bin/sh', '-c', ASKED], (error) => {
        if (!error) done(0);
        else done(error.code ?? 1);
      });
    });
    if (code === 'ENOENT') return NO_ACCESS;
    if (code !== 0) {
      writeFileSync(this.refusedMark, '');
      return NO_ACCESS;
    }
    const since = Date.now();
    while (Date.now() - since < REACH_MS) {
      if (hasAccess()) {
        this.hadAccess = true;
        return null;
      }
      await new Promise((done) => setTimeout(done, 100));
    }
    return SIGN_OUT;
  }
}
