/**
 * A window of another program for a test on Linux, run by Electron: one text box.
 * On a Wayland desktop it is a Wayland window, whose clipboard is the desktop's.
 * One JSON object per line on stdin, each answered on stdout as `hs-window <json>`.
 */
const { app, BrowserWindow, clipboard } = require('electron');
const { createInterface } = require('node:readline');

const PAGE =
  'data:text/html,<!doctype html><title>Scratch</title><textarea id=box style="width:100%25;height:100%25" autofocus></textarea>';

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 500,
    height: 300,
    webPreferences: { contextIsolation: true },
  });
  await window.loadURL(PAGE);
  const page = (script) => window.webContents.executeJavaScript(script);
  const box = "document.getElementById('box')";
  const acts = {
    text: () => page(`${box}.value`),
    clear: () => page(`${box}.value = ''`),
    focused: () => window.isFocused(),
    copy: ({ text }) => clipboard.writeText(text),
    clipboard: () => clipboard.readText(),
  };
  createInterface({ input: process.stdin }).on('line', async (line) => {
    const { id, act, ...args } = JSON.parse(line);
    const value = await acts[act](args);
    process.stdout.write(`hs-window ${JSON.stringify({ id, value: value ?? null })}\n`);
  });
  process.stdin.on('end', () => app.exit(0));
  process.stdout.write('hs-window {"ready":true}\n');
});
