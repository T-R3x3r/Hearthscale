#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { FakeDevice, DEFAULT_MODELS } from './device.js';
import { pairDevice } from './pair.js';
import { loremResponder, scriptedResponder } from './responder.js';

const USAGE = `
fake-device — emulate a Hearthscale device against a broker

Usage:
  fake-device [options]

Options:
  --broker <url>    Broker base URL              (default http://127.0.0.1:8080)
  --token <tok_…>   Skip pairing and connect with an existing device token
  --name <name>     Device name reported on hello (default "Fake Mac mini")
  --model <id>      Model id to advertise         (default ${DEFAULT_MODELS[0]?.id ?? ''})
  --tps <n>         Tokens per second to stream   (default 25)
  --reply <text>    Always answer with this text instead of the default filler
  --quiet           Only print the pairing code and errors
  --help            Show this message

With no --token the device runs the pairing flow and prints the code to enter
on the website.
`.trim();

const { values } = parseArgs({
  options: {
    broker: { type: 'string', default: 'http://127.0.0.1:8080' },
    token: { type: 'string' },
    name: { type: 'string', default: 'Fake Mac mini' },
    model: { type: 'string' },
    tps: { type: 'string', default: '25' },
    reply: { type: 'string' },
    quiet: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const brokerUrl = values.broker.replace(/\/+$/, '');
const tokensPerSecond = Number(values.tps);
if (!Number.isFinite(tokensPerSecond) || tokensPerSecond < 0) {
  console.error(`--tps must be a non-negative number, got "${values.tps}"`);
  process.exit(1);
}

const log = (message: string) => {
  if (!values.quiet) console.log(message);
};

let deviceToken = values.token;
if (!deviceToken) {
  log(`Pairing with ${brokerUrl}…`);
  const paired = await pairDevice({
    brokerUrl,
    onCode: (init) => {
      console.log('');
      console.log(`  Enter this code on the website:   ${init.code}`);
      console.log(`  Expires:                          ${init.expiresAt}`);
      console.log('');
    },
  });
  deviceToken = paired.deviceToken;
  log(`Paired. Device id ${paired.deviceId}`);
  log(`Device token (reuse with --token): ${deviceToken}`);
}

const models = values.model
  ? [
      {
        id: values.model,
        name: values.model,
        toolSupport: 'native' as const,
        contextLength: 32_768,
      },
    ]
  : DEFAULT_MODELS;

const device = new FakeDevice({
  url: `${toWsUrl(brokerUrl)}/ws/device`,
  deviceToken,
  deviceName: values.name,
  models,
  tokensPerSecond,
  responder: values.reply ? scriptedResponder(values.reply) : loremResponder(),
  ...(values.quiet
    ? {}
    : { onLog: (event, detail) => console.log(`[device] ${event}`, detail ?? '') }),
});

await device.connect();
log(`Connected as "${values.name}" serving ${models.map((m) => m.id).join(', ')}. Ctrl-C to stop.`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void device.close().then(() => process.exit(0));
  });
}

function toWsUrl(httpUrl: string): string {
  return httpUrl.replace(/^http/, 'ws');
}
