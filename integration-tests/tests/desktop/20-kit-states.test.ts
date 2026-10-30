/**
 * The kit's controls as a view draws them, read from their computed
 * styles: the options of a segmented control each as wide as the longest
 * label, a hover plate that shows on a settings card inside a page's
 * column, the keyboard focus ring of a button and an icon button, and the
 * pressed plate of a button under the pointer.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Frame } from 'playwright-core';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { railViewApp } from '../../lib/fixtures.ts';
import { launchDesktop, until, viewFrame, type Desktop } from '../../lib/desktop.ts';

let daemon: Daemon;
let desktop: Desktop;
let frame: Frame;

/** A page of the kit's classes: a settings card with an icon button in a
 *  page's column, a segmented control as wide as its content, and two
 *  buttons. */
const KIT_PAGE = `import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Kit page', version: '1.0.0' }, {}, { autoResize: false });
document.body.innerHTML =
  '<main class="hs-settings-content">' +
  '<div class="hs-settings-card" id="card">' +
  '<button type="button" id="icon" class="hs-icon-button" data-size="md">+</button>' +
  '</div>' +
  '<div class="kit-row">' +
  '<div class="hs-segmented" role="radiogroup" aria-label="Show">' +
  '<button type="button" role="radio" aria-checked="true" class="hs-segmented-option">Transcript</button>' +
  '<button type="button" role="radio" aria-checked="false" class="hs-segmented-option">Ask</button>' +
  '</div>' +
  '</div>' +
  '<button type="button" id="ghost" class="hs-button" data-variant="ghost" data-size="sm">Ghost</button>' +
  '<button type="button" id="secondary" class="hs-button" data-variant="secondary" data-size="sm">Secondary</button>' +
  '</main>';
const row = document.createElement('style');
row.textContent = '.kit-row { display: flex; }';
document.head.append(row);
await app.connect(new PostMessageTransport(window.parent, window.parent));
window.ready = true;
`;

/** The red, green and blue of a computed colour, from 0 to 255: an
 *  `rgb()` colour, or a mix's `color(srgb …)` of fractions. */
function channels(colour: string): number[] {
  const scale = colour.startsWith('color(') ? 255 : 1;
  return (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((c) => Number(c) * scale);
}

/** The largest step between two colours on one channel. */
const step = (a: string, b: string) =>
  Math.max(...channels(a).map((c, i) => Math.abs(c - channels(b)[i]!)));

/** A computed style of the element an id names in the view. */
const styleOf = (id: string, property: 'backgroundColor' | 'boxShadow' | 'outlineStyle') =>
  frame.evaluate(({ id, property }) => getComputedStyle(document.getElementById(id)!)[property], {
    id,
    property,
  });

/** The background of an element once its transition has ended: two
 *  reads a moment apart that agree. */
async function settled(id: string): Promise<string> {
  let last = await styleOf(id, 'backgroundColor');
  for (;;) {
    await new Promise((r) => setTimeout(r, 100));
    const now = await styleOf(id, 'backgroundColor');
    if (now === last) return now;
    last = now;
  }
}

before(async () => {
  daemon = await startDaemon();
  await railViewApp(daemon, 'kit', {}, { 'views/main.js': KIT_PAGE });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  const page = desktop.page;
  const plate = page.locator('.hs-rail-plate[aria-label="kit"]');
  await until(page, 'the kit plate', async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  frame = await viewFrame(page, 'kit');
  await frame.waitForFunction(() => (window as { ready?: boolean }).ready === true);
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('every option of a segmented control is as wide as the longest label, which fits', async () => {
  const options = await frame.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.hs-segmented-option')].map((o) => ({
      width: o.getBoundingClientRect().width,
      fits: o.scrollWidth <= o.clientWidth,
    })),
  );
  assert.equal(options.length, 2);
  assert.ok(Math.abs(options[0]!.width - options[1]!.width) < 1, JSON.stringify(options));
  assert.ok(
    options.every((o) => o.fits),
    'no label runs out of its option',
  );
});

test('an icon button’s hover plate shows on a settings card in a page’s column', async () => {
  await frame.hover('#icon');
  const hovered = await styleOf('icon', 'backgroundColor');
  const card = await styleOf('card', 'backgroundColor');
  assert.ok(step(hovered, card) >= 6, `the plate ${hovered} shows on the card ${card}`);
});

test('a button and an icon button show the focus ring from the keyboard, and a button its pressed plate', async () => {
  const page = desktop.page;
  // A press in the view gives it the activation its frame's focus waits
  // for, and a key then makes the focus a keyboard focus.
  await frame.click('#ghost');
  await page.keyboard.press('Tab');
  for (const id of ['icon', 'secondary']) {
    await frame.locator(`#${id}`).focus();
    assert.equal(
      await frame.evaluate((id) => document.getElementById(id)!.matches(':focus-visible'), id),
      true,
      `${id} holds the keyboard focus`,
    );
    assert.equal(await styleOf(id, 'outlineStyle'), 'none', `${id} draws no outline`);
    assert.match(await styleOf(id, 'boxShadow'), /0px 0px 0px 2px/, `${id} shows the focus ring`);
  }

  await frame.hover('#ghost');
  const hovered = await settled('ghost');
  await page.mouse.down();
  try {
    const pressed = await settled('ghost');
    assert.notEqual(pressed, hovered, 'a press shows its own plate');
  } finally {
    await page.mouse.up();
  }
});
