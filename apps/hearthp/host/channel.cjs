/**
 * The channel a host opens to the core: a named pipe on Windows, a socket
 * in the given folder elsewhere. The core connects and proves the host's
 * token first; a second connection is refused, every message after the
 * token is one JSON line, and the host ends when the core's connection
 * closes. The host says `READY` on its stdout once the channel listens.
 *
 * Plain CommonJS with no imports beyond Node core.
 */
'use strict';
const net = require('node:net');
const path = require('node:path');
const readline = require('node:readline');

/** Opens the channel and answers its `rpc`, its `onEvent`, and the
 *  `handlers` the host fills in, by method, for the core's requests.
 *  `callOf` names the call a request is made for, when one is. */
function open({ name, dir, token, callOf }) {
  const channelPath =
    process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(dir, `${name}.sock`);
  let socket = null;
  let nextId = 1;
  const pending = new Map();
  const handlers = new Map();
  const eventHooks = new Map();

  function send(message) {
    if (!socket || socket.destroyed) return;
    socket.write(`${JSON.stringify(message)}\n`);
  }

  /** One request to the core. */
  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      const call = callOf();
      send({ hs: 'req', id, method, params, ...(call && { call }) });
    });
  }

  function onEvent(eventName, fn) {
    const set = eventHooks.get(eventName) ?? new Set();
    set.add(fn);
    eventHooks.set(eventName, set);
    return () => set.delete(fn);
  }

  function onMessage(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    if (message.hs === 'res') {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.ok) waiter.resolve(message.value);
      else waiter.reject(new Error(message.error || 'the core refused the call'));
      return;
    }
    if (message.hs === 'event') {
      for (const fn of eventHooks.get(message.name) ?? []) {
        try {
          fn(message.data);
        } catch {
          // A hook that throws stops no other hook; the event stands.
        }
      }
      return;
    }
    if (message.hs === 'req') {
      const handler = handlers.get(message.method);
      Promise.resolve()
        .then(() => {
          if (!handler) throw new Error(`capability.denied: no method ${message.method}`);
          return handler(message.params);
        })
        .then(
          (value) => send({ hs: 'res', id: message.id, ok: true, value: value ?? null }),
          (e) =>
            send({
              hs: 'res',
              id: message.id,
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            }),
        );
    }
  }

  const server = net.createServer((connection) => {
    if (socket) {
      connection.destroy();
      return;
    }
    const lines = readline.createInterface({ input: connection });
    let proven = false;
    lines.on('line', (line) => {
      if (!proven) {
        if (line !== token) {
          connection.destroy();
          lines.close();
          return;
        }
        proven = true;
        socket = connection;
        return;
      }
      onMessage(line);
    });
    connection.on('close', () => {
      if (socket === connection) process.exit(0);
    });
    connection.on('error', () => {});
  });
  server.on('error', (e) => {
    process.stderr.write(`the channel could not open: ${e.message}\n`);
    process.exit(65);
  });
  server.listen(
    process.platform === 'win32'
      ? { path: channelPath, readableAll: true, writableAll: true }
      : { path: channelPath },
    () => process.stdout.write('READY\n'),
  );

  return { rpc, onEvent, handlers };
}

module.exports = { open };
