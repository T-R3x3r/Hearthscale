// Hearth onboarding.
//
// Deliberately small and framework-free. The interesting behaviour — pairing,
// downloading, supervising, reconnecting — all lives in `hearth-core` and is
// tested there. This file moves between four screens and renders what the Rust
// side emits.

const { invoke } = window.__TAURI__.core;
const { listen: tauriListen } = window.__TAURI__.event;

/**
 * `listen` with its failure made visible.
 *
 * Registration is a `core:event` call, so it needs a capability — and when one
 * is missing the promise **rejects silently**. Every listener in this file
 * failed that way once, which looked exactly like a broken backend: commands
 * worked, the daemon ran, and nothing the daemon emitted ever arrived. A bare
 * `listen(...)` gives no hint. This one says so.
 */
function listen(event, handler) {
  tauriListen(event, handler).catch((error) => {
    fail(`Hearth cannot receive "${event}" updates from the daemon: ${error}`);
  });
}

const el = (name) => document.querySelector(`[data-el="${name}"]`);
const screens = () => document.querySelectorAll('[data-screen]');

function show(name) {
  for (const screen of screens()) {
    screen.hidden = screen.dataset.screen !== name;
  }
}

function fail(message) {
  const box = el('error');
  box.textContent = message;
  box.hidden = false;
}

function clearError() {
  el('error').hidden = true;
}

/** Ask the Rust side what this Mac is and what state it is in. */
async function loadSetup() {
  const info = await invoke('setup');

  if (info.error) {
    // A Mac we cannot size is one we must not recommend a 9 GB model to.
    fail(`Hearth could not read this Mac's hardware: ${info.error}`);
    return info;
  }

  const machine = info.machine;
  el('chip').textContent = machine.chip;
  el('memory').textContent = `${machine.memoryGb} GB of unified memory${
    machine.deviceName ? ` · ${machine.deviceName}` : ''
  }`;
  el('model-name').textContent = machine.modelName;
  el('model-size').textContent = `${machine.modelDownloadGb} GB download, once`;
  return info;
}

/**
 * Decide which screen to show from live state.
 *
 * Called on load and every time the window is opened — never only once. The
 * window is long-lived and usually hidden, so its contents go stale, and an
 * event that fires before the webview finishes loading is lost with no way to
 * recover it. Deriving the screen from `setup` is what makes a revoked Mac
 * offer pairing again instead of sitting on a dead progress bar.
 */
async function render() {
  const info = await loadSetup();

  if (info.status === 'signedOut') {
    clearError();
    fail('This Mac was removed from your account. Pair it again to bring it back.');
    resetProgress();
    show('welcome');
    return;
  }

  if (info.status === 'replaced') {
    fail('Another copy of Hearth took this device over. This one has stopped.');
    resetProgress();
    show('welcome');
    return;
  }

  if (!info.paired || info.status === 'unpaired') {
    resetProgress();
    show('welcome');
    return;
  }

  show('progress');
}

/** Put the progress screen back to its starting state before reusing it. */
function resetProgress() {
  el('meter').style.width = '0%';
  el('progress-step').textContent = 'Step 3 of 3 · Getting ready';
  el('progress-title').textContent = 'Downloading the model';
  el('progress-detail').textContent = 'This happens once.';
  el('progress-note').textContent = '';
  el('done-actions').hidden = true;
  el('tray-hint').hidden = true;
  // The welcome button disables itself on click; re-enable it so a second
  // attempt is possible.
  const begin = document.querySelector('[data-action="begin"]');
  if (begin) begin.disabled = false;
  const start = document.querySelector('[data-action="start"]');
  if (start) start.disabled = false;
}

// ---------- Actions ----------

const actions = {
  async begin(button) {
    clearError();
    button.disabled = true;
    show('pairing');

    try {
      // Resolves only once the user has entered the code, so the await is the
      // whole waiting period.
      await invoke('pair');
      await loadSetup();
      show('machine');
    } catch (error) {
      show('welcome');
      button.disabled = false;
      fail(String(error));
    }
  },

  'open-pairing-url'() {
    // The Rust side knows the URL from config; the window never chooses a host.
    invoke('open_pairing_page');
  },

  async start(button) {
    clearError();
    button.disabled = true;
    show('progress');

    try {
      await invoke('start');
    } catch (error) {
      button.disabled = false;
      show('machine');
      fail(String(error));
    }
  },

  'open-dashboard'() {
    invoke('open_dashboard');
  },

  close() {
    window.__TAURI__.window.getCurrentWindow().hide();
  },
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = actions[button.dataset.action];
  if (action) action(button);
});

// ---------- Events from the daemon ----------

listen('pairing', ({ payload }) => {
  if (payload.kind === 'code') {
    el('code').textContent = payload.code;
    el('pairing-status').textContent = `Waiting — enter it at ${payload.url}`;
  } else if (payload.kind === 'throttled') {
    el('pairing-status').textContent = 'Slowing down at the server’s request…';
  }
});

/**
 * Bytes as a person would say them.
 *
 * Decimal units, not binary: macOS reports storage and every browser reports
 * downloads in GB-as-10^9, so matching Finder matters more here than matching
 * the GiB the memory tiers are written in. One decimal place at GB and MB
 * scale — "2.4 GB" reads; "2.44 GB" and "2 GB" both read worse.
 */
function formatBytes(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} B`;
}

listen('download', ({ payload }) => {
  const percent = Math.round(payload.fraction * 100);
  el('meter').style.width = `${percent}%`;
  el('progress-title').textContent = 'Downloading the model';

  // "0.1 / 2.4 GB" is the line that answers "how long is this going to take",
  // which a bare percentage never does on a first run.
  const size = `${formatBytes(payload.downloadedBytes)} / ${formatBytes(payload.totalBytes)}`;
  // Withheld until the meter has a real sample, so the first half-second
  // shows a size rather than a rate of zero.
  const speed = payload.bytesPerSecond > 0 ? ` · ${formatBytes(payload.bytesPerSecond)}/s` : '';

  el('progress-note').textContent =
    payload.attempt > 0
      ? `${percent}% · ${size} · connection dropped, resuming`
      : `${percent}% · ${size}${speed}`;
});

listen('notice', ({ payload }) => {
  el('progress-note').textContent = payload;
});

listen('status', ({ payload }) => {
  // The window only cares about the end of the journey; the tray carries the
  // rest.
  if (payload === 'preparing') {
    el('progress-title').textContent = 'Getting ready';
  } else if (payload === 'connecting') {
    el('meter').style.width = '100%';
    el('progress-title').textContent = 'Connecting';
    el('progress-detail').textContent = 'Bringing this Mac online.';
  } else if (payload === 'online' || payload === 'serving') {
    el('progress-step').textContent = 'Done';
    el('progress-title').textContent = 'This Mac is online';
    el('progress-detail').textContent =
      'It now appears in your account and can answer from any browser.';
    el('meter').style.width = '100%';
    el('progress-note').textContent = '';
    el('done-actions').hidden = false;
    el('tray-hint').hidden = false;
  } else if (payload === 'signedOut' || payload === 'replaced') {
    // Re-derive rather than patch: these end the session, and the window has
    // to go all the way back to a state the user can act from.
    render();
  }
});

// Emitted when the tray opens the window.
listen('refresh', () => render());

// ---------- Start ----------

render().catch((error) => fail(String(error)));
