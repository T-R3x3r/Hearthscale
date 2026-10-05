// The second part of a program's prelude: the globals one `exec` program
// gets in a bare engine, and nothing else. `tools` holds one async
// function per tool the program may call, and a name beyond them still
// reaches the daemon, whose answer says why no such tool can be called;
// `text` and `picture` add to the answer, `store` and `load` keep values
// between the programs of a conversation. The program is the ES module
// `hearthscale:program`. It ends once the module has settled and no answer
// of the daemon is awaited, so work it started without awaiting it runs
// to its end; a module that throws ends it at once.
delete globalThis.console;

let ended = false;
let settled = false;
let waiting = 0;

function end(outcome, error) {
  if (ended) return;
  ended = true;
  tell('end', { outcome, ...(error && { error }) });
}

/** Ends the program once nothing is left to run: checked after the
 *  microtasks an answer starts have run. */
function check() {
  if (!ended && settled && waiting === 0) end('finished');
}

function ask(method, params) {
  waiting += 1;
  return rpc(method, params).finally(() => {
    waiting -= 1;
    core.createTimer(check, 1, undefined, false, true);
  });
}

/** The error a program ended with, in words. */
function failure(e) {
  if (e instanceof Error) {
    const where = typeof e.stack === 'string' ? e.stack.split('\n').find((l) => l.trim().startsWith('at ')) : undefined;
    return `${e.name}: ${e.message}${where ? ` (${where.trim()})` : ''}`;
  }
  return String(e);
}

const call = (name, input) => ask('call', { name: String(name), input: input ?? {} });
const known = {};
for (const name of JSON.parse(core.ops.op_hs_tools())) known[name] = (input) => call(name, input);
globalThis.tools = new Proxy(known, {
  get: (held, name) =>
    typeof name !== 'string' || name === 'then' || name in held ? held[name] : (input) => call(name, input),
});
globalThis.text = (value) => {
  const shown = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  tell('text', { text: shown === undefined ? String(value) : shown });
};
globalThis.picture = (asset) => tell('picture', { asset: String(asset) });
globalThis.store = (key, value) => ask('store', { key: String(key), value: value ?? null });
globalThis.load = (key) => ask('load', { key: String(key) });

core.setUnhandledPromiseRejectionHandler(() => true);
core.setReportExceptionCallback((e) => end('failed', failure(e)));

import('hearthscale:program').then(
  () => {
    settled = true;
    core.createTimer(check, 1, undefined, false, true);
  },
  (e) => end('failed', failure(e)),
);

return { receive, failed: (text) => end('failed', text) };
