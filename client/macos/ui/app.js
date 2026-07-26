// Hearth onboarding.
//
// Deliberately small and framework-free. The interesting behaviour — pairing,
// downloading, supervising, reconnecting — all lives in `hearth-core` and is
// tested there. This file moves between four screens and renders what the Rust
// side emits.

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const el = (name) => document.querySelector(`[data-el="${name}"]`);
const screens = () => document.querySelectorAll('[data-screen]');

let pairingUrl = null;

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

/** Ask the Rust side what this Mac is and whether it is already set up. */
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
    pairingUrl = payload.url;
    el('pairing-status').textContent = `Waiting — enter it at ${payload.url}`;
  } else if (payload.kind === 'throttled') {
    el('pairing-status').textContent = 'Slowing down at the server’s request…';
  }
});

listen('download', ({ payload }) => {
  const percent = Math.round(payload.fraction * 100);
  el('meter').style.width = `${percent}%`;
  el('progress-title').textContent = 'Downloading the model';
  el('progress-note').textContent =
    payload.attempt > 0
      ? `${percent}% · connection dropped, resuming`
      : `${percent}% of ${payload.model}`;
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
  } else if (payload === 'signedOut') {
    fail('This device was removed from your account. Set it up again to reconnect.');
    show('welcome');
  } else if (payload === 'replaced') {
    fail('Another copy of Hearth took this device over. This one has stopped.');
  }
});

// ---------- Start ----------

loadSetup()
  .then((info) => {
    // Already set up: the daemon is starting on its own, so land on progress
    // rather than asking the user to set up a Mac that is already set up.
    show(info.paired ? 'progress' : 'welcome');
  })
  .catch((error) => fail(String(error)));
