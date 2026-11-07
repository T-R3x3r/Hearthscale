// Drives the Arm bootstrapper and the Arm client over the DevTools protocol on the Windows on Arm
// runner, and saves what each window shows.
//   node arm-drive.mjs installer <out folder>
//   node arm-drive.mjs client <out folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [what, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

async function open(port, seconds) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const targets = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .catch(() => []);
    const page = targets.find((t) => t.type === 'page' && !/overlay|about:blank/.test(t.url));
    if (page) {
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((done, fail) => {
        ws.onopen = done;
        ws.onerror = fail;
      });
      let next = 1;
      const waiting = new Map();
      ws.onmessage = (event) => {
        const answer = JSON.parse(event.data);
        waiting.get(answer.id)?.(answer);
      };
      const send = (method, params = {}) =>
        new Promise((done) => {
          const id = next++;
          waiting.set(id, done);
          ws.send(JSON.stringify({ id, method, params }));
        });
      const run = async (expression) => {
        const answer = await send('Runtime.evaluate', {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        return answer.result?.result?.value ?? answer.result?.exceptionDetails?.text;
      };
      const shot = async (name) => {
        const answer = await send('Page.captureScreenshot', { format: 'png' });
        if (answer.result?.data) {
          writeFileSync(join(out, `${name}.png`), Buffer.from(answer.result.data, 'base64'));
        }
      };
      return { page, run, shot, close: () => ws.close() };
    }
    if (Date.now() > end) throw new Error(`nothing answered on port ${port}`);
    await sleep(1000);
  }
}

const textOf = "document.body ? document.body.innerText.replace(/\\s+/g, ' ').slice(0, 500) : ''";
const press = (label) => `(() => {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled);
  if (!button) return false;
  button.click();
  return true;
})()`;

if (what === 'installer') {
  const window = await open(9334, 120);
  console.log('installer page', window.page.url);
  let last = '';
  let pressed = 0;
  const end = Date.now() + 14 * 60 * 1000;
  while (Date.now() < end) {
    const text = await window.run(textOf).catch(() => null);
    if (text === null || text === undefined) break;
    if (text !== last) {
      console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
      last = text;
      await window.shot(`installer-${String(++pressed).padStart(2, '0')}`);
    }
    for (const label of ['Install', 'Skip', 'Finish', 'Open Hearthscale', 'Done']) {
      if (await window.run(press(label)).catch(() => false)) {
        console.log(`pressed ${label}`);
        break;
      }
    }
    await sleep(2000);
  }
  window.close();
}

if (what === 'client') {
  const window = await open(9333, 120);
  console.log('client page', window.page.url);
  await sleep(15000);
  console.log('window shows:', await window.run(textOf));
  console.log(
    'update state:',
    JSON.stringify(await window.run('window.hearthscale.updateState()'), null, 0),
  );
  await window.shot('client');
  window.close();
}
