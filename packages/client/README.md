# @hearthscale/client — the client of the session API

The typed client every surface talks to the platform daemon through: the
desktop's main process, the integration tests and scripts such as
`apps/landing/scripts/seed-demo.ts` by URL and token, the desktop's renderer
over the IPC transport its main process provides, so a window's attachment
token and its one event stream never reach a renderer.

- `hello(url)` — the public handshake: the api major, the instance id and,
  with a nonce, the HMAC proof that the daemon holds the bootstrap token.
- `register(url, bootstrapToken, { commands })` — mints one attachment with
  the bootstrap token from the keychain, after checking the proof.
- `connect({ url, token })` or `connect({ transport })` — one method per
  route, and `events(after, signal)`, an async iterator that follows the
  daemon across drops with exponential backoff and yields a `resync` frame
  once the reopened stream is live, so the consumer re-reads state on it.
- `Transport` — `request` for a JSON answer, `upload` for a body of bytes
  and `stream` for a streamed answer; `connect({ url, token })` builds the
  loopback one. A refusal is a `ClientError` carrying the daemon's error
  code, its status and the rest of the body.
- `viewTransport(transport, instance)` — a window's transport for one view
  it hosts: every path goes under `/view/<instance>`, where the daemon
  answers as the view's app on the routes its `uses` opens.

The types come from `@hearthscale/contract` and are re-exported here.

## Traps

- A transport's `stream` must reject when the daemon refuses the stream, and
  the iterator's backoff then covers a daemon that is down; the desktop's
  IPC transport turns a `refused` answer into that rejection.
