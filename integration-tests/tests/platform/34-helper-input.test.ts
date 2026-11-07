/**
 * The native helper's keys. On Windows: text typed and pasted into the window
 * in front, and hotkeys held. A scratch window of another program takes the
 * text and presses keys with no mark, as a keyboard or a remapper does, so
 * this file sends real keys to the system: nobody uses the keyboard meanwhile.
 * Keys alone fire `pressed` and `released`, and `cancelled` once another key
 * goes down with them. A spare key is kept from the program in front, and the
 * helper's own keys start no hotkey. What the clipboard held never reaches a
 * program, whatever comes behind a paste, and comes back before the helper ends.
 *
 * On Linux: hotkeys read from the kernel's input devices, whose keys a device of
 * `uinput` presses, on X11 and on Wayland alike. A keyboard plugged in later counts,
 * and one pulled out lets go of its keys. The microphone another program uses fires,
 * and the program in front is heard on X11 and refused in words on Wayland. A system
 * with no input devices skips these cases.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { startHelper, type HelperRun } from '../../lib/helper.ts';
import { CODE, noKeysReason, openLinuxKeys, type LinuxKeys } from '../../lib/linux-keys.ts';
import {
  ALT,
  F20,
  F24,
  KEY_Q,
  ESCAPE,
  LEFT_CONTROL,
  LEFT_SHIFT,
  RIGHT_ALT,
  RIGHT_CONTROL,
  SPACE,
  openScratchWindow,
  openTextField,
  type Key,
  type ScratchWindow,
} from '../../lib/scratch-window.ts';
import { until } from '../../lib/extensions.ts';

const windows = process.platform === 'win32';

let helper: HelperRun;
let box: ScratchWindow;
let other: ScratchWindow;
let keys: LinuxKeys;

const noKeys = noKeysReason();

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Holds the keys down in order for a while, and lets go in reverse. */
async function hold(keys: Key[], ms = 300): Promise<void> {
  for (const key of keys) await box.key(key, false);
  await sleep(ms);
  for (const key of [...keys].reverse()) await box.key(key, true);
  await sleep(150);
}

/** The phases fired since `from` for one watch. */
const phases = (watch: string, from: number) =>
  helper.fired
    .slice(from)
    .filter((fire) => fire.watch === watch)
    .map((fire) => fire.data.phase);

async function watching(hotkeys: Record<string, string>): Promise<void> {
  const watches = Object.entries(hotkeys).map(([watch, keys]) => ({ kind: 'hotkey', watch, keys }));
  const answer = await helper.ask({ request: 'watch', watches });
  assert.deepEqual(answer.refused ?? {}, {}, 'every hotkey is held');
}

const typing = (text: string, front: number) => helper.ask({ request: 'type', text, front });
const pasting = (text: string, front: number) => helper.ask({ request: 'paste', text, front });

before(async () => {
  if (windows) {
    helper = await startHelper();
    box = await openScratchWindow();
    other = await openScratchWindow();
  } else if (!noKeys) {
    helper = await startHelper();
    keys = await openLinuxKeys();
  }
});

after(async () => {
  await box?.close();
  await other?.close();
  await keys?.close();
  await helper?.stop();
});

const onWindows = { skip: !windows && 'these keys are Windows’s' };
const onLinux = { skip: noKeys ?? false };

test('the helper speaks protocol 7', { skip: !windows && noKeys ? noKeys : false }, () => {
  assert.equal(helper.protocol, 7);
});

// ---- The text around the cursor ---------------------------------------------

/** What the helper reads around the cursor of a field in front. */
async function aroundIn(field: Parameters<typeof openTextField>[0]) {
  const opened = await openTextField(field);
  try {
    await box.giveFront(opened.window);
    // The field gets the focus a moment after its window comes to the front.
    const by = Date.now() + 5_000;
    let around = null;
    while (around === null && Date.now() < by) {
      await sleep(300);
      around = (await helper.ask({ request: 'around' })).around;
    }
    return around;
  } finally {
    await opened.close();
  }
}

test('the text around the cursor of the focused field is read', onWindows, async () => {
  const text = 'Words before and after';
  assert.deepEqual(await aroundIn({ text, start: 12, length: 0 }), {
    before: 'Words before',
    selected: '',
    after: ' and after',
  });
  assert.deepEqual(await aroundIn({ text, start: 6, length: 6 }), {
    before: 'Words ',
    selected: 'before',
    after: ' and after',
  });
});

test(
  'a password field says so and gives no text, and a field that gives no text answers nothing',
  onWindows,
  async () => {
    assert.deepEqual(await aroundIn({ text: 'hunter2', start: 0, length: 0, password: true }), {
      before: '',
      selected: '',
      after: '',
      password: true,
    });
    await box.front();
    await box.clear();
    await typing('A box of another kind', box.window);
    await box.holds('A box of another kind');
    assert.equal((await helper.ask({ request: 'around' })).around, null);
  },
);

test(
  'a combination fires whichever of its keys lands last, and a key held longer is typing',
  onWindows,
  async () => {
    await box.front();
    await watching({ 'a/combo': 'Control+Alt+F20' });
    for (const order of [
      [LEFT_CONTROL, ALT, F20],
      [ALT, LEFT_CONTROL, F20],
      [F20, LEFT_CONTROL, ALT],
      [LEFT_CONTROL, F20, ALT],
    ]) {
      const from = helper.fired.length;
      await hold(order, 200);
      assert.deepEqual(phases('a/combo', from), ['pressed', 'released'], `in the order ${order}`);
    }
    const from = helper.fired.length;
    await box.key(F20, false);
    await sleep(400);
    await hold([LEFT_CONTROL, ALT], 100);
    await box.key(F20, true);
    await sleep(150);
    assert.deepEqual(phases('a/combo', from), [], 'a main key held from before starts nothing');
    await watching({});
  },
);

test(
  'modifiers of one side held together fire, and another key cancels them',
  onWindows,
  async () => {
    await box.front();
    await watching({ 'a/chord': 'LeftControl+LeftAlt' });
    let from = helper.fired.length;
    await hold([LEFT_CONTROL], 200);
    await hold([ALT], 200);
    assert.deepEqual(phases('a/chord', from), [], 'one of the keys alone does not fire');
    from = helper.fired.length;
    await hold([LEFT_CONTROL, ALT], 200);
    assert.deepEqual(phases('a/chord', from), ['pressed', 'released']);
    from = helper.fired.length;
    await hold([ALT, LEFT_CONTROL], 200);
    assert.deepEqual(phases('a/chord', from), ['pressed', 'released'], 'in either order');
    from = helper.fired.length;
    await hold([LEFT_CONTROL, ALT, F20], 200);
    assert.deepEqual(phases('a/chord', from), ['pressed', 'cancelled']);
    await watching({});
  },
);

test('a mouse button fires, and with its modifiers only', onWindows, async () => {
  const press = async (button: 4 | 5) => {
    await box.mouse(button, false);
    await sleep(100);
    await box.mouse(button, true);
    await sleep(150);
  };
  await box.front();
  const { x, y } = await box.middle();
  const was = await box.point(x, y);
  try {
    await watching({ 'a/mouse': 'Mouse4', 'a/held': 'Control+Mouse5' });
    let from = helper.fired.length;
    await press(4);
    assert.deepEqual(phases('a/mouse', from), ['pressed', 'released']);
    from = helper.fired.length;
    await box.key(LEFT_CONTROL, false);
    await press(5);
    await box.key(LEFT_CONTROL, true);
    await sleep(150);
    assert.deepEqual(phases('a/held', from), ['pressed', 'released']);
    from = helper.fired.length;
    await press(5);
    assert.deepEqual(phases('a/held', from), [], 'without its modifier it does not fire');
    from = helper.fired.length;
    await box.key(LEFT_CONTROL, false);
    await press(4);
    await box.key(LEFT_CONTROL, true);
    await sleep(150);
    assert.deepEqual(phases('a/mouse', from), [], 'with another modifier it does not fire');
  } finally {
    await watching({});
    await box.point(was.x, was.y);
  }
});

test(
  'the auto-repeat of a held modifier does not cancel a mouse button, and a new key does',
  onWindows,
  async () => {
    await box.front();
    await watching({ 'a/held': 'Control+Mouse5' });
    let from = helper.fired.length;
    await box.key(LEFT_CONTROL, false);
    await box.mouse(5, false);
    await sleep(100);
    await box.key(LEFT_CONTROL, false);
    await box.key(LEFT_CONTROL, false);
    await sleep(100);
    await box.mouse(5, true);
    await box.key(LEFT_CONTROL, true);
    await sleep(150);
    assert.deepEqual(phases('a/held', from), ['pressed', 'released']);
    from = helper.fired.length;
    await box.key(LEFT_CONTROL, false);
    await box.mouse(5, false);
    await sleep(100);
    await box.key(F20, false);
    await box.key(F20, true);
    await sleep(100);
    await box.mouse(5, true);
    await box.key(LEFT_CONTROL, true);
    await sleep(150);
    assert.deepEqual(phases('a/held', from), ['pressed', 'cancelled']);
    await watching({});
  },
);

test('Escape held as a key alone stays from the program, and fires', onWindows, async () => {
  await box.front();
  await watching({ 'a/escape': 'Escape' });
  const from = helper.fired.length;
  box.keys.length = 0;
  await hold([ESCAPE], 200);
  assert.deepEqual(phases('a/escape', from), ['pressed', 'released']);
  assert.ok(!box.keys.includes(0x1b), 'the program does not hear it');
  await watching({});
  box.keys.length = 0;
  await hold([ESCAPE], 200);
  assert.ok(box.keys.includes(0x1b), 'once let go, the program hears it again');
});

// ---- Typing ----------------------------------------------------------------

test(
  'typing reaches the window in front in any script, with line breaks and tabs',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    const text = 'Grüße, ça va? 你好 こんにちは 🔥\nzweite Zeile\tEnde';
    assert.deepEqual(await typing(text, box.window), { ok: true });
    await box.holds(text.replace('\n', '\r\n'));
  },
);

test(
  'typing is refused when the named window is not in front, and types nothing',
  onWindows,
  async () => {
    await other.front();
    await other.clear();
    await box.clear();
    assert.deepEqual(await typing('nothing', box.window), {
      error: 'The window in front changed, so nothing was typed.',
    });
    await sleep(200);
    assert.equal(other.text(), '');
    assert.equal(box.text(), '');
    assert.deepEqual(await typing('nothing', 0), { error: 'No window is in front to type into.' });
  },
);

test('typing ends once another window comes to the front', onWindows, async () => {
  await box.front();
  await box.clear();
  await other.clear();
  const text = 'long '.repeat(4000);
  const answer = typing(text, box.window);
  await box.changed();
  await other.front();
  assert.deepEqual(await answer, { error: 'The window in front changed, so the typing stopped.' });
  assert.ok(box.text().length < text.length, 'the typing stopped short');
  await sleep(200);
  assert.ok(other.text().length <= 1, `no text followed the front: ${other.text().length}`);
});

test('a stop ends the typing', onWindows, async () => {
  await box.front();
  await box.clear();
  const text = 'long '.repeat(4000);
  const answer = typing(text, box.window);
  await box.changed();
  assert.deepEqual(await helper.ask({ request: 'type-stop' }), { ok: true });
  assert.deepEqual(await answer, { error: 'The typing stopped.' });
  assert.ok(box.text().length < text.length, 'the typing stopped short');
});

test(
  'a combination acts on the window in front, in the keyboard’s own letters',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    await typing('to go', box.window);
    await box.holds('to go');
    const press = (modifiers: string[], key: string, front: number) =>
      helper.ask({ request: 'press', modifiers, key, front });
    assert.deepEqual(await press(['ctrl'], 'a', box.window), { ok: true });
    assert.deepEqual(await press([], 'backspace', box.window), { ok: true });
    await box.holds('');

    await typing('stays', box.window);
    await box.holds('stays');
    assert.deepEqual(await press([], 'backspace', other.window), {
      error: 'The window in front changed, so nothing was typed.',
    });
    await box.holds('stays');
  },
);

// ---- Pasting ---------------------------------------------------------------

test('a paste reaches the window and the clipboard comes back whole', onWindows, async () => {
  await box.front();
  await box.clear();
  await box.copy('what the person copied');
  const text = 'Pasted: Grüße 你好 🔥';
  assert.deepEqual(await pasting(text, box.window), { ok: true });
  await box.holds(text);
  await until(
    'the clipboard to come back',
    async () => (await box.clipboard()).text === 'what the person copied',
    12_000,
  );
  assert.deepEqual(await box.clipboard(), {
    text: 'what the person copied',
    custom: 'kept beside the text',
  });
});

test(
  'a paste waits while a program that listens to the clipboard holds it',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    await box.copy('what the person copied');
    await other.holdOnChange(200);
    assert.deepEqual(await pasting('Held a moment', box.window), { ok: true });
    await box.holds('Held a moment');
    await until(
      'the clipboard to come back',
      async () => (await box.clipboard()).text === 'what the person copied',
      12_000,
    );
  },
);

test('a copy the person makes while a paste waits stays on the clipboard', onWindows, async () => {
  await box.front();
  await box.clear();
  await box.copy('the old copy');
  await box.copyOnChange('the newer copy');
  assert.deepEqual(await pasting('Pasted', box.window), { ok: true });
  await box.holds('Pasted');
  await sleep(600);
  assert.equal((await box.clipboard()).text, 'the newer copy');
});

test(
  'a window that never reads the clipboard gets its clipboard back in the end',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    await box.readOnly(true);
    try {
      await box.copy('still here');
      const started = Date.now();
      assert.deepEqual(await pasting('unread', box.window), { ok: true });
      assert.ok(Date.now() - started < 2_000, 'the answer does not wait for a read');
      assert.equal(box.text(), '');
      await until(
        'the clipboard to come back',
        async () => (await box.clipboard()).text === 'still here',
        12_000,
      );
    } finally {
      await box.readOnly(false);
    }
  },
);

test(
  'a paste is refused when the named window is not in front, and the clipboard stays',
  onWindows,
  async () => {
    await other.front();
    await box.copy('untouched');
    assert.deepEqual(await pasting('nothing', box.window), {
      error: 'The window in front changed, so nothing was typed.',
    });
    assert.equal((await box.clipboard()).text, 'untouched');
  },
);

test(
  'actions asked behind a paste before its keys go leave the paste whole, in their order',
  onWindows,
  async () => {
    const comesBack = () =>
      until(
        'the clipboard to come back',
        async () => (await box.clipboard()).text === 'what the person copied',
        12_000,
      );
    await box.front();
    await box.clear();
    await box.copy('what the person copied');
    assert.deepEqual(
      await Promise.all([pasting('Pasted', box.window), typing(' and typed', box.window)]),
      [{ ok: true }, { ok: true }],
    );
    await box.holds('Pasted and typed');
    await comesBack();

    await box.clear();
    assert.deepEqual(
      await Promise.all([
        pasting('First', box.window),
        pasting(' second', box.window),
        pasting(' third', box.window),
      ]),
      [{ ok: true }, { ok: true }, { ok: true }],
    );
    await box.holds('First second third');
    await comesBack();
  },
);

test(
  'a program that takes the clipboard before the keys go keeps it, and nothing is pasted',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    await box.copy('the old copy');
    await other.copyOnClipboard('the newer copy');
    assert.deepEqual(await pasting('Pasted', box.window), {
      error: 'Another program took the clipboard, so nothing was pasted.',
    });
    await sleep(600);
    assert.equal(box.text(), '', 'the keys did not go');
    assert.equal((await box.clipboard()).text, 'the newer copy');
  },
);

test(
  'a helper that ends while a paste waits lets go of its keys and gives the clipboard back first',
  onWindows,
  async () => {
    await box.front();
    await box.clear();
    await box.readOnly(true);
    const ending = await startHelper();
    try {
      await ending.ask({
        request: 'watch',
        watches: [{ kind: 'hotkey', watch: 'a/ending', keys: 'Control+Shift+F19' }],
      });
      await box.copy('still here');
      assert.deepEqual(await ending.ask({ request: 'paste', text: 'unread', front: box.window }), {
        ok: true,
      });
      const ended = ending.stop();
      await sleep(500);
      await watching({ 'a/next': 'Control+Shift+F19' });
      await ended;
      assert.equal((await box.clipboard()).text, 'still here');
    } finally {
      await watching({});
      await box.readOnly(false);
    }
  },
);

// ---- Hotkeys ---------------------------------------------------------------

test(
  'a combination held fires pressed and released once, whatever the auto-repeat',
  onWindows,
  async () => {
    await box.front();
    await watching({ 'a/held': 'Control+Shift+F20' });
    const from = helper.fired.length;
    await hold([LEFT_CONTROL, LEFT_SHIFT, F20], 800);
    assert.deepEqual(phases('a/held', from), ['pressed', 'released']);
  },
);

test(
  'a modifier alone fires pressed and released, and reaches the program',
  onWindows,
  async () => {
    await box.front();
    await watching({ 'a/right': 'RightControl' });
    const from = helper.fired.length;
    box.keys.length = 0;
    await hold([RIGHT_CONTROL], 700);
    assert.deepEqual(phases('a/right', from), ['pressed', 'released']);
    assert.ok(box.keys.includes(0x11), 'the program hears the modifier');
  },
);

test('a second key cancels a key alone, and does what it does anyway', onWindows, async () => {
  await box.front();
  await box.clear();
  await typing('selected', box.window);
  await box.holds('selected');
  await watching({ 'a/left': 'LeftControl' });
  const from = helper.fired.length;
  await hold([LEFT_CONTROL, { vk: 0x41, scan: 0x1e }], 200);
  assert.deepEqual(phases('a/left', from), ['pressed', 'cancelled']);

  await typing('replaced', box.window);
  await box.holds('replaced');
});

test(
  'a spare key alone stays held past the ticks and is kept from the program',
  onWindows,
  async () => {
    await box.front();
    await watching({ 'a/spare': 'F24' });
    const from = helper.fired.length;
    box.keys.length = 0;
    await box.key(F24, false);
    await sleep(600);
    assert.deepEqual(phases('a/spare', from), ['pressed'], 'it stays down between the ticks');
    await box.key(F24, true);
    await sleep(150);
    assert.deepEqual(phases('a/spare', from), ['pressed', 'released']);
    assert.ok(!box.keys.includes(F24.vk), 'the program does not hear it');
  },
);

test(
  'AltGr is one key: its false left Ctrl presses nothing, and a letter with it cancels',
  onWindows,
  async (t) => {
    await box.front();
    await watching({ 'a/alt-gr': 'RightAlt', 'a/left': 'LeftControl' });
    let from = helper.fired.length;
    box.keys.length = 0;
    await hold([RIGHT_ALT], 400);
    assert.deepEqual(phases('a/alt-gr', from), ['pressed', 'released']);
    assert.deepEqual(phases('a/left', from), [], 'the left Ctrl of AltGr is no person’s press');
    t.diagnostic(
      box.keys.includes(0x11)
        ? 'this keyboard layout sends the false left Ctrl of AltGr'
        : 'this keyboard layout has no AltGr',
    );

    from = helper.fired.length;
    await hold([RIGHT_ALT, KEY_Q], 200);
    assert.deepEqual(phases('a/alt-gr', from), ['pressed', 'cancelled']);
    assert.deepEqual(phases('a/left', from), []);
  },
);

test('a key alone that is an accelerator’s word still is a combination', onWindows, async () => {
  await watching({ 'a/space': 'Control+Shift+Space' });
  await box.front();
  const from = helper.fired.length;
  await hold([LEFT_CONTROL, LEFT_SHIFT, SPACE], 300);
  assert.deepEqual(phases('a/space', from), ['pressed', 'released']);
});

test('the helper’s own keys start no hotkey', onWindows, async () => {
  await box.front();
  await box.clear();
  await watching({ 'a/left': 'LeftControl', 'a/alt': 'LeftAlt' });
  const from = helper.fired.length;
  await typing('typed', box.window);
  await box.holds('typed');
  await helper.ask({ request: 'press', modifiers: ['ctrl'], key: 'a', front: box.window });
  await box.copy('kept');
  await pasting('pasted', box.window);
  await box.holds('pasted');
  await sleep(300);
  assert.deepEqual(helper.fired.slice(from), []);
});

test('a key another program sends counts, as a remapper’s does', onWindows, async () => {
  await box.front();
  await watching({ 'a/alt': 'LeftAlt' });
  const from = helper.fired.length;
  await hold([ALT], 200);
  assert.deepEqual(phases('a/alt', from), ['pressed', 'released']);
});

// ---- Linux -----------------------------------------------------------------

/** Holds the codes down in order for a while, and lets go in reverse. */
async function holdCodes(codes: number[], ms = 200): Promise<void> {
  for (const code of codes) await keys.down(code);
  await sleep(ms);
  for (const code of [...codes].reverse()) await keys.up(code);
  await sleep(150);
}

test('a combination fires whichever of its keys lands last on Linux', onLinux, async () => {
  const { LEFT_CONTROL, LEFT_ALT, F20 } = CODE;
  await watching({ 'a/combo': 'Control+Alt+F20' });
  await sleep(1_500);
  for (const order of [
    [LEFT_CONTROL, LEFT_ALT, F20],
    [LEFT_ALT, LEFT_CONTROL, F20],
    [F20, LEFT_CONTROL, LEFT_ALT],
    [LEFT_CONTROL, F20, LEFT_ALT],
  ]) {
    const from = helper.fired.length;
    await holdCodes(order);
    assert.deepEqual(phases('a/combo', from), ['pressed', 'released'], `in the order ${order}`);
  }
  const from = helper.fired.length;
  await keys.down(F20);
  await sleep(400);
  await holdCodes([LEFT_CONTROL, LEFT_ALT], 100);
  await keys.up(F20);
  await sleep(150);
  assert.deepEqual(phases('a/combo', from), [], 'a main key held from before starts nothing');
  await watching({});
});

test('modifiers of one side fire together, and another key cancels them', onLinux, async () => {
  const { LEFT_CONTROL, LEFT_ALT, F20 } = CODE;
  await watching({ 'a/chord': 'LeftControl+LeftAlt' });
  await sleep(1_500);
  let from = helper.fired.length;
  await holdCodes([LEFT_CONTROL]);
  await holdCodes([LEFT_ALT]);
  assert.deepEqual(phases('a/chord', from), [], 'one of the keys alone does not fire');
  from = helper.fired.length;
  await holdCodes([LEFT_ALT, LEFT_CONTROL]);
  assert.deepEqual(phases('a/chord', from), ['pressed', 'released']);
  from = helper.fired.length;
  await holdCodes([LEFT_CONTROL, LEFT_ALT, F20]);
  assert.deepEqual(phases('a/chord', from), ['pressed', 'cancelled']);
  await watching({});
});

test(
  'one key alone fires, a second key cancels it, and a repeat does nothing',
  onLinux,
  async () => {
    const { RIGHT_CONTROL, Q } = CODE;
    await watching({ 'a/right': 'RightControl' });
    await sleep(1_500);
    let from = helper.fired.length;
    await keys.down(RIGHT_CONTROL);
    await keys.repeat(RIGHT_CONTROL);
    await keys.repeat(RIGHT_CONTROL);
    await sleep(150);
    await keys.up(RIGHT_CONTROL);
    await sleep(150);
    assert.deepEqual(phases('a/right', from), ['pressed', 'released']);
    from = helper.fired.length;
    await holdCodes([RIGHT_CONTROL, Q]);
    assert.deepEqual(phases('a/right', from), ['pressed', 'cancelled']);
    await watching({});
  },
);

test('a mouse button fires on Linux, and with its modifiers only', onLinux, async () => {
  const { LEFT_CONTROL, MOUSE_SIDE, MOUSE_EXTRA } = CODE;
  await watching({ 'a/mouse': 'Mouse4', 'a/held': 'Control+Mouse5' });
  await sleep(1_500);
  let from = helper.fired.length;
  await holdCodes([MOUSE_SIDE]);
  assert.deepEqual(phases('a/mouse', from), ['pressed', 'released']);
  from = helper.fired.length;
  await holdCodes([LEFT_CONTROL, MOUSE_EXTRA]);
  assert.deepEqual(phases('a/held', from), ['pressed', 'released']);
  from = helper.fired.length;
  await holdCodes([MOUSE_EXTRA]);
  assert.deepEqual(phases('a/held', from), [], 'without its modifier it does not fire');
  from = helper.fired.length;
  await holdCodes([LEFT_CONTROL, MOUSE_SIDE]);
  assert.deepEqual(phases('a/mouse', from), [], 'with another modifier it does not fire');
  await watching({});
});

test('a keyboard plugged in later counts, and one pulled out lets go', onLinux, async () => {
  await watching({ 'a/spare': 'F24' });
  await sleep(500);
  await keys.plug('hs-test-later');
  await sleep(1_500);
  const from = helper.fired.length;
  await keys.down(CODE.F24, 'hs-test-later');
  await until('the key to fire', async () => phases('a/spare', from).length === 1, 3_000);
  assert.deepEqual(phases('a/spare', from), ['pressed']);
  await keys.unplug('hs-test-later');
  await until('the key to let go', async () => phases('a/spare', from).length === 2, 3_000);
  assert.deepEqual(phases('a/spare', from), ['pressed', 'released']);
  await watching({});
});

test('the helper’s own keys start no hotkey on Linux', onLinux, async () => {
  await watching({ 'a/left': 'LeftControl', 'a/a': 'Control+F20' });
  await sleep(1_500);
  const from = helper.fired.length;
  const press = (modifiers: string[], key: string) =>
    helper.ask({ request: 'press', modifiers, key, front: 0 });
  assert.deepEqual(await press(['ctrl'], 'f12'), { ok: true });
  await sleep(300);
  assert.deepEqual(helper.fired.slice(from), []);
  assert.deepEqual(await press([], 'no-such-key'), { error: 'There is no key no-such-key.' });
  await watching({});
});

/** The first source of the sound server that records something real. */
function realSource(): string | null {
  const listed = spawnSync('pactl', ['list', 'short', 'sources'], { encoding: 'utf8' });
  if (listed.status !== 0) return null;
  const names = listed.stdout.split('\n').map((line) => line.split('\t')[1] ?? '');
  return names.find((name) => name !== '' && !name.endsWith('.monitor')) ?? null;
}

test(
  'the microphone another program uses fires, and what the computer plays does not',
  { skip: noKeys ?? (!realSource() && 'this session has no microphone') },
  async () => {
    const answer = await helper.ask({
      request: 'watch',
      watches: [{ kind: 'device-in-use', watch: 'a/mic', devices: ['microphone'] }],
    });
    assert.deepEqual(answer.refused ?? {}, {});
    await sleep(1_000);
    const usedBy = (source: string) => spawn('parecord', [`--device=${source}`, '/dev/null']);
    const from = helper.fired.length;
    const sink = spawnSync('pactl', ['get-default-sink'], { encoding: 'utf8' }).stdout.trim();
    const monitor = usedBy(`${sink}.monitor`);
    await sleep(1_500);
    monitor.kill();
    await sleep(1_000);
    assert.deepEqual(helper.fired.slice(from), [], 'a recording of what the computer plays');
    const recorder = usedBy(realSource()!);
    await until(
      'the microphone to be in use',
      async () => helper.fired.slice(from).some((fire) => fire.data.inUse === true),
      5_000,
    );
    recorder.kill();
    await until(
      'the microphone to be free',
      async () => helper.fired.slice(from).some((fire) => fire.data.inUse === false),
      5_000,
    );
    await helper.ask({ request: 'watch', watches: [] });
  },
);

test('the program in front is heard on X11 only', onLinux, async () => {
  const onWayland = process.env.XDG_SESSION_TYPE === 'wayland';
  const answer = await helper.ask({
    request: 'watch',
    watches: [
      { kind: 'program', watch: 'a/front', events: ['front'] },
      { kind: 'program', watch: 'a/start', events: ['start', 'end'] },
    ],
  });
  const refused = answer.refused as Record<string, string>;
  const noName = 'Wayland does not name the program in front.';
  assert.equal(
    refused['a/start'],
    onWayland ? noName : 'On Linux, only a program coming to the front is heard.',
  );
  assert.equal(refused['a/front'], onWayland ? noName : undefined);
  if (!onWayland && spawnSync('which', ['xterm']).status === 0) {
    const from = helper.fired.length;
    const window = spawn('xterm');
    await until(
      'the new window to count as in front',
      async () => helper.fired.slice(from).some((fire) => fire.data.program === 'xterm'),
      10_000,
    );
    window.kill();
  }
  await helper.ask({ request: 'watch', watches: [] });
});
