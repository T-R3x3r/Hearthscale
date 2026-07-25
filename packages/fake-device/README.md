# `@hearthscale/fake-device`

A device that speaks the full device side of the [wire
protocol](../../docs/mvp/protocol.md) without doing any inference: it pairs,
reports plausible hardware and models, and answers requests with paced token
streams.

This is the key derisking move in the build order — the broker and web app
reach demo quality without waiting on the Rust client — and it stays on
afterwards as the permanent integration-test fixture.

## CLI

```sh
node packages/fake-device/dist/cli.js --broker http://127.0.0.1:8080
```

With no `--token` it runs the pairing flow and prints the code to enter on the
website, then connects once the code is confirmed and prints the device token
so the next run can skip pairing.

| Flag              | Default                 | Notes                                                 |
| ----------------- | ----------------------- | ----------------------------------------------------- |
| `--broker <url>`  | `http://127.0.0.1:8080` | broker base URL                                       |
| `--token <tok_…>` | —                       | skip pairing, connect with an existing token          |
| `--name <name>`   | `Fake Mac mini`         | reported on `device.hello`                            |
| `--model <id>`    | `qwen3-8b-q4_k_m`       | model id to advertise                                 |
| `--tps <n>`       | `25`                    | tokens per second; `0` streams instantly              |
| `--reply <text>`  | —                       | always answer with this instead of the default filler |
| `--quiet`         | off                     | only the pairing code and errors                      |

## As a library

```ts
import { FakeDevice, pairDevice, scriptedResponder } from '@hearthscale/fake-device';

const { deviceId, deviceToken } = await pairDevice({
  brokerUrl: 'http://127.0.0.1:8080',
  onCode: (init) => console.log(init.code),
});

const device = new FakeDevice({
  url: 'ws://127.0.0.1:8080/ws/device',
  deviceToken,
  tokensPerSecond: 0, // instant, for tests
  responder: scriptedResponder('Hello.'), // deterministic output
});
await device.connect();
```

A `Responder` returns the tokens for one request, so tests can script exact
output, simulate a wedged engine (return a promise that never resolves), or
throw to exercise the error path. Requests for a model the device didn't
advertise are answered with `MODEL_NOT_LOADED`, and `inference.cancel` stops a
stream and replies `inference.done` with `finishReason: "cancelled"` — both
real behaviours the web app needs to handle.
