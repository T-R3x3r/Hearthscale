/**
 * An app's hands on the desktop, through the client, on Windows. Text reaches
 * another program's window through the native helper, and a hotkey of one key
 * reaches the app's backend. A window of Hearthscale's own takes text only in
 * a field, with no key event, so a line break sends nothing, no button is
 * pressed, and the clipboard stays as it was; keys are refused there, and the
 * text around the cursor there answers only a view of the app that asks, with
 * no text from a password field. The stop of all sensors ends keys that run, and
 * a list past the limit presses none. A scratch window of another program takes
 * the text and presses the keys, so this file sends real keys to the system:
 * nobody uses the keyboard meanwhile.
 *
 * On Linux, a window of another program takes the text and a device of `uinput`
 * presses the keys: text and keys reach the window, the clipboard comes back, Wayland
 * names no window and the text still goes in, and a key alone reaches the backend. A
 * system with no input devices or no desktop skips these cases.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { linkApp, railChatApp, railViewApp, writeApp } from '../../lib/fixtures.ts';
import { composer, launchDesktop, viewFrame, visible, type Desktop } from '../../lib/desktop.ts';
import { until } from '../../lib/extensions.ts';
import { heard, heardAfter, hearing } from '../../lib/triggers.ts';
import {
  KEY_Q,
  RIGHT_CONTROL,
  openScratchWindow,
  type ScratchWindow,
} from '../../lib/scratch-window.ts';
import {
  CODE,
  noKeysReason,
  openLinuxKeys,
  openLinuxWindow,
  type LinuxKeys,
  type LinuxWindow,
} from '../../lib/linux-keys.ts';

const windows = process.platform === 'win32';
const onWindows = { skip: !windows && 'these keys are Windows’s' };
const onLinux = {
  skip:
    noKeysReason() ??
    (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY && 'this system has no desktop'),
};
const onWayland = process.env.XDG_SESSION_TYPE === 'wayland';

/** A backend that acts from its hotkey, as an app does when a person presses
 *  one: `plan` names the action, and the outcome stays for `outcome` to read. */
const BACKEND = `'use strict';
let ctx;
let plan = null;
let outcome = null;
module.exports = {
  activate(context) {
    ctx = context;
    let held;
    ctx.triggers.on('go', () => {
      const act =
        plan.action === 'hold'
          ? ctx.desktop.front().then((front) => { held = front; })
          : ctx.desktop[plan.action](plan.value, plan.held ? { front: held } : undefined);
      act.then(
        (value) => { outcome = plan.action === 'around' ? { around: value } : { ok: true }; },
        (e) => { outcome = { error: e.message }; },
      );
    });
    ${hearing(['talk', 'tap'])}
  },
  tools: {
    plan(input) {
      plan = input;
      outcome = null;
      return { planned: true };
    },
    outcome: () => ({ outcome }),
  },
};
`;

/** The view of an app: a text field and a password field. */
const FIELDS_PAGE = `import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Fields', version: '1.0.0' }, {}, { autoResize: false });
const text = document.createElement('input');
text.id = 'text';
text.value = 'Own words';
const secret = document.createElement('input');
secret.id = 'secret';
secret.type = 'password';
secret.value = 'hunter2';
document.body.append(text, secret);
await app.connect(new PostMessageTransport(window.parent, window.parent));
`;

const tool = (name: string, properties: Record<string, unknown>) => ({
  name,
  title: name,
  description: `Does ${name}.`,
  input: { type: 'object', properties },
  mutating: false,
  outbound: false,
});

let daemon: Daemon;
let desktop: Desktop;
let box: ScratchWindow;
let keys: LinuxKeys;
let other: LinuxWindow;

interface Outcome {
  ok?: boolean;
  error?: string;
  around?: unknown;
}

/** Runs one action from the app's hotkey and answers how it ended. */
async function call(
  action: 'hold' | 'type' | 'paste' | 'keys' | 'around',
  value?: string | string[],
  held = false,
): Promise<Outcome> {
  await daemon.client.capabilities.call('typer', 'typer_plan', { action, value, held });
  await daemon.client.triggers.fire('typer', 'go', { phase: 'pressed' });
  return until(
    `the ${action} to end`,
    async () =>
      (
        (await daemon.client.capabilities.call('typer', 'typer_outcome', {}))
          .structured as unknown as { outcome: Outcome | null }
      ).outcome,
    30_000,
    50,
  );
}

/** Opens an app from its rail button, with the client's window in front, and
 *  answers its view's frame. */
async function openView(app: string) {
  await bringClientFront();
  const plate = desktop.page.locator(`.hs-rail-plate[aria-label="${app}"]`);
  await visible(desktop.page, plate, `the rail button of ${app}`);
  await plate.click();
  return viewFrame(desktop.page, app);
}

/** Brings the client's window to the front and the focus into the composer. */
async function focusComposer(): Promise<void> {
  await bringClientFront();
  const field = composer(desktop.page);
  if (!(await field.isVisible())) {
    await desktop.page.locator('.hs-rail-plate[aria-label="writer"]').click();
  }
  await visible(desktop.page, field, 'the composer');
  await field.click();
  await field.press('Control+A');
  await field.press('Backspace');
}

async function bringClientFront(): Promise<void> {
  const shell = await desktop.app.browserWindow(desktop.page);
  const handle = await shell.evaluate((window) =>
    Number(window.getNativeWindowHandle().readBigUInt64LE()),
  );
  await box.giveFront(handle);
  await shell.evaluate((window) => window.focus());
}

before(async () => {
  if (!windows && onLinux.skip) return;
  ({ daemon } = await startWithModel());
  await railChatApp(daemon, 'writer');
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'typer',
        name: 'Typer',
        version: '1.0.0',
        description: 'Types into the program in front.',
        environment: { kind: 'process', lifetime: 'service' },
        uses: ['desktop.actions', 'desktop.around'],
        surfaces: [
          {
            id: 'page',
            kind: 'view',
            title: 'typer',
            entry: 'views/page.js',
            placements: ['rail'],
          },
        ],
        triggers: [
          { name: 'go', kind: 'hotkey', keys: 'Control+Alt+Shift+F20' },
          { name: 'talk', kind: 'hotkey', hold: true },
          { name: 'tap', kind: 'hotkey' },
        ],
        tools: [
          tool('plan', { action: { type: 'string' }, value: {}, held: { type: 'boolean' } }),
          tool('outcome', {}),
        ],
        capabilities: { tools: ['plan', 'outcome'] },
      },
      { 'backend.js': BACKEND, 'views/page.js': FIELDS_PAGE },
    ),
  );
  await railViewApp(daemon, 'neighbour', {}, { 'views/main.js': FIELDS_PAGE });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await until(
    'the window to report the computer that serves the sensors',
    async () => ((await daemon.client.sensors.get()).computers.length > 0 ? true : undefined),
    30_000,
  );
  if (windows) {
    box = await openScratchWindow();
    return;
  }
  keys = await openLinuxKeys();
  await desktop.app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) window.hide();
  });
  other = await openLinuxWindow();
  await other.focused();
});

after(async () => {
  await box?.close();
  await other?.close();
  await keys?.close();
  await desktop?.close();
  await daemon?.stop();
});

// ---- Another program -------------------------------------------------------

test('text and keys reach the program in front', onWindows, async () => {
  await box.front();
  await box.clear();
  assert.deepEqual(await call('type', 'Grüße 🔥\nzweite'), { ok: true });
  await box.holds('Grüße 🔥\r\nzweite');
  assert.deepEqual(await call('keys', ['ctrl+a', 'backspace']), { ok: true });
  await box.holds('');
  await box.copy('the person’s copy');
  assert.deepEqual(await call('paste', 'Eingefügt'), { ok: true });
  await box.holds('Eingefügt');
  await until(
    'the clipboard to come back',
    async () => (await box.clipboard()).text === 'the person’s copy',
    12_000,
  );
});

test(
  'text held to one window never reaches another that came to the front later',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    assert.deepEqual(await call('hold'), { ok: true });
    assert.deepEqual(await call('type', 'kept here', true), { ok: true });
    await box.holds('kept here');

    await bringClientFront();
    await box.clear();
    const refused = {
      error: 'capability.denied: The window in front changed, so nothing was typed.',
    };
    assert.deepEqual(await call('type', 'gone', true), refused);
    assert.deepEqual(await call('paste', 'gone', true), refused);
    assert.equal(box.text(), '');
  },
);

// ---- Hearthscale's own window ----------------------------------------------

test('text reaches the composer, and a line break sends nothing', onWindows, async () => {
  await focusComposer();
  const clipboard = 'kept through the insert';
  await desktop.app.evaluate(({ clipboard: board }, text) => board.writeText(text), clipboard);

  assert.deepEqual(await call('type', 'first line\nsecond line'), { ok: true });
  await until(
    'the text in the composer',
    async () => (await composer(desktop.page).innerText()).includes('second line'),
    5_000,
  );
  assert.match(await composer(desktop.page).innerText(), /first line\s+second line/);

  assert.deepEqual(await call('paste', ' and pasted'), { ok: true });
  await until(
    'the pasted text in the composer',
    async () => (await composer(desktop.page).innerText()).includes('and pasted'),
    5_000,
  );
  assert.equal(
    await desktop.app.evaluate(({ clipboard: board }) => board.readText()),
    clipboard,
    'the clipboard is not used in a window of Hearthscale’s own',
  );
  assert.deepEqual(await daemon.client.sessions.list({ app: 'writer' }), [], 'nothing was sent');
});

test(
  'a terminal takes the text as one line, so no line break or control character runs anything',
  onWindows,
  async () => {
    await bringClientFront();
    await desktop.page.evaluate(() => {
      const terminal = document.createElement('div');
      terminal.className = 'xterm';
      terminal.id = 'test-terminal';
      const field = document.createElement('textarea');
      terminal.append(field);
      document.body.append(terminal);
      field.focus();
    });
    assert.deepEqual(await call('type', 'first line\nsecond line\rthird\tfourth\u0003'), {
      ok: true,
    });
    const value = await desktop.page.evaluate(() => {
      const terminal = document.getElementById('test-terminal')!;
      const typed = terminal.querySelector('textarea')!.value;
      terminal.remove();
      return typed;
    });
    assert.equal(value, 'first line second line third fourth');
  },
);

test('a button that has the focus takes nothing', onWindows, async () => {
  await bringClientFront();
  await desktop.page.evaluate(() => {
    const button = document.querySelector('button');
    if (!button) throw new Error('no button on the page');
    button.focus();
  });
  const outcome = await call('type', 'typed at a button\n');
  assert.deepEqual(outcome, {
    error: 'capability.denied: No text field has the focus in Hearthscale.',
  });
  assert.deepEqual(await call('paste', 'pasted at a button\n'), {
    error: 'capability.denied: No text field has the focus in Hearthscale.',
  });
});

test('keys are refused in a window of Hearthscale’s own', onWindows, async () => {
  await focusComposer();
  assert.deepEqual(await call('keys', ['enter']), {
    error: 'capability.denied: A Hearthscale window is in front, and no app presses keys in it.',
  });
});

test(
  'the text around the cursor in a Hearthscale window answers only a view of the app that asks',
  onWindows,
  async () => {
    await focusComposer();
    await composer(desktop.page).pressSequentially('words for another app');
    assert.deepEqual(await call('around'), { around: null }, 'the composer stays closed');

    const neighbour = await openView('neighbour');
    await neighbour.locator('#text').click();
    assert.deepEqual(await call('around'), { around: null }, 'another app’s view stays closed');

    const own = await openView('typer');
    const text = own.locator('#text');
    await text.click();
    await text.evaluate((field: HTMLInputElement) => field.setSelectionRange(3, 3));
    assert.deepEqual(await call('around'), {
      around: { before: 'Own', selected: '', after: ' words' },
    });

    await own.locator('#secret').click();
    assert.deepEqual(await call('around'), {
      around: { before: '', selected: '', after: '', password: true },
    });
  },
);

// ---- The limits of keys ----------------------------------------------------

test(
  'a list of keys past the limit presses none, and the stop of all sensors ends keys that run',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    const tooMany = await call(
      'keys',
      Array.from({ length: 201 }, () => 'a'),
    );
    assert.match(tooMany.error ?? '', /press at most 200 at once/);
    assert.equal(box.text(), '');

    await daemon.client.capabilities.call('typer', 'typer_plan', {
      action: 'keys',
      value: Array.from({ length: 200 }, () => 'shift+a'),
    });
    await daemon.client.triggers.fire('typer', 'go', { phase: 'pressed' });
    await until('the first keys', async () => box.text().length > 0, 10_000, 20);
    await daemon.client.sensors.setStopped(true);
    try {
      const stopped = await until(
        'the keys to end',
        async () =>
          (
            (await daemon.client.capabilities.call('typer', 'typer_outcome', {}))
              .structured as unknown as { outcome: Outcome | null }
          ).outcome,
        10_000,
        50,
      );
      assert.match(stopped.error ?? '', /stopped all sensors/);
      await new Promise((done) => setTimeout(done, 1_000));
      const pressed = box.text().length;
      assert.ok(pressed < 200, `${pressed} keys went out of 200`);
      await new Promise((done) => setTimeout(done, 1_000));
      assert.equal(box.text().length, pressed, 'no key goes out after the stop');
    } finally {
      await daemon.client.sensors.setStopped(false);
    }
  },
);

// ---- A hotkey of one key ---------------------------------------------------

test('a held key alone reaches the backend, and a second key cancels it', onWindows, async () => {
  await box.front();
  await daemon.client.triggers.setKeys('typer', 'talk', 'RightControl');
  await new Promise((done) => setTimeout(done, 1_000));

  let from = heard(daemon, 'typer', 'talk').length;
  await box.key(RIGHT_CONTROL, false);
  await new Promise((done) => setTimeout(done, 300));
  await box.key(RIGHT_CONTROL, true);
  assert.deepEqual(
    (await heardAfter(daemon, 'typer', 'talk', from, 2)).map((fire) => fire.data),
    [{ phase: 'pressed' }, { phase: 'released' }],
  );

  from = heard(daemon, 'typer', 'talk').length;
  await box.key(RIGHT_CONTROL, false);
  await box.key(KEY_Q, false);
  await box.key(KEY_Q, true);
  await box.key(RIGHT_CONTROL, true);
  assert.deepEqual(
    (await heardAfter(daemon, 'typer', 'talk', from, 2)).map((fire) => fire.data),
    [{ phase: 'pressed' }, { phase: 'cancelled' }],
  );
  await daemon.client.triggers.setKeys('typer', 'talk', null);
});

test(
  'a key alone that is not held fires pressed when it comes up, unless a second key came',
  onWindows,
  async () => {
    await box.front();
    await daemon.client.triggers.setKeys('typer', 'tap', 'RightControl');
    await new Promise((done) => setTimeout(done, 1_000));

    const from = heard(daemon, 'typer', 'tap').length;
    await box.key(RIGHT_CONTROL, false);
    await box.key(KEY_Q, false);
    await box.key(KEY_Q, true);
    await box.key(RIGHT_CONTROL, true);
    await box.key(RIGHT_CONTROL, false);
    await box.key(RIGHT_CONTROL, true);
    assert.deepEqual(
      (await heardAfter(daemon, 'typer', 'tap', from, 1)).map((fire) => fire.data),
      [{ phase: 'pressed' }],
    );
  },
);

// ---- Linux -----------------------------------------------------------------

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('text and keys reach the program in front on Linux', onLinux, async () => {
  await other.clear();
  assert.deepEqual(await call('paste', 'Eingefügt'), { ok: true });
  await other.holds('Eingefügt');
  assert.deepEqual(await call('type', ' Grüße 🔥'), { ok: true });
  await other.holds('Eingefügt Grüße 🔥');
  assert.deepEqual(await call('keys', ['ctrl+a', 'backspace']), { ok: true });
  await other.holds('');
});

test('the clipboard comes back after a paste on Linux', onLinux, async () => {
  await other.clear();
  await other.copy('the person’s copy');
  assert.deepEqual(await call('paste', 'Eingefügt'), { ok: true });
  await other.holds('Eingefügt');
  await pause(1_500);
  await keys.down(CODE.LEFT_CONTROL);
  await keys.down(CODE.V);
  await keys.up(CODE.V);
  await keys.up(CODE.LEFT_CONTROL);
  await other.holds('Eingefügtthe person’s copy');
});

test(
  'text held to the window in front goes in, whether or not the system names one',
  onLinux,
  async () => {
    await other.clear();
    assert.deepEqual(await call('hold'), { ok: true });
    assert.deepEqual(await call('type', 'kept here', true), { ok: true });
    await other.holds('kept here');
    assert.deepEqual(await call('paste', ' and there', true), { ok: true });
    await other.holds('kept here and there');
  },
);

test('a key alone reaches the backend on Linux, and a second key cancels', onLinux, async () => {
  await daemon.client.triggers.setKeys('typer', 'talk', 'RightControl');
  await pause(1_500);

  let from = heard(daemon, 'typer', 'talk').length;
  await keys.down(CODE.RIGHT_CONTROL);
  await pause(300);
  await keys.up(CODE.RIGHT_CONTROL);
  assert.deepEqual(
    (await heardAfter(daemon, 'typer', 'talk', from, 2)).map((fire) => fire.data),
    [{ phase: 'pressed' }, { phase: 'released' }],
  );

  from = heard(daemon, 'typer', 'talk').length;
  await keys.down(CODE.RIGHT_CONTROL);
  await pause(100);
  await keys.down(CODE.Q);
  await keys.up(CODE.Q);
  await keys.up(CODE.RIGHT_CONTROL);
  assert.deepEqual(
    (await heardAfter(daemon, 'typer', 'talk', from, 2)).map((fire) => fire.data),
    [{ phase: 'pressed' }, { phase: 'cancelled' }],
  );
  await daemon.client.triggers.setKeys('typer', 'talk', null);
});

test(
  'a combination fires through the helper on Wayland',
  { skip: !onWayland || onLinux.skip },
  async () => {
    await daemon.client.triggers.setKeys('typer', 'talk', 'Control+Shift+F20');
    await pause(1_500);
    const from = heard(daemon, 'typer', 'talk').length;
    await keys.down(CODE.LEFT_CONTROL);
    await keys.down(CODE.LEFT_SHIFT);
    await keys.down(CODE.F20);
    await pause(200);
    await keys.up(CODE.F20);
    await keys.up(CODE.LEFT_SHIFT);
    await keys.up(CODE.LEFT_CONTROL);
    assert.deepEqual(
      (await heardAfter(daemon, 'typer', 'talk', from, 2)).map((fire) => fire.data),
      [{ phase: 'pressed' }, { phase: 'released' }],
    );
    await daemon.client.triggers.setKeys('typer', 'talk', null);
  },
);
