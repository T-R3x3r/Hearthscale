// The tray popover: a glanceable status panel, per the design study.
//
// State flows exactly like the onboarding window's: `setup` on every open (a
// hidden webview goes stale), `status` events while visible. The Rust side
// shows the window and sends `popover-open` with the tray icon's rectangle;
// this file renders, sizes the window to its content, and anchors it to the
// icon — above on Windows (taskbar at the bottom), below on macOS.

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const { getCurrentWindow, LogicalPosition, LogicalSize } = window.__TAURI__.window;

const el = (name) => document.querySelector(`[data-el="${name}"]`);

// macOS runs the popover as an opaque window (no transparency without the
// private API), so the panel renders edge-to-edge there.
if (location.search.includes('flat')) document.body.classList.add('flat');

const MACHINE = { macos: 'Mac', windows: 'PC', linux: 'PC' };

const STATUS_TEXT = {
  unpaired: 'Not set up',
  preparing: 'Getting ready…',
  connecting: 'Connecting…',
  online: 'Online',
  serving: 'Answering a request',
  paused: 'Paused',
  signedOut: 'Signed out',
  replaced: 'Taken over',
};

let current = {
  status: 'preparing',
  machine: null,
};

function machineNoun() {
  return MACHINE[current.machine?.platform] ?? 'Mac';
}

function render() {
  const status = current.status;
  const online = status === 'online' || status === 'serving';
  const running = online || status === 'preparing' || status === 'connecting';
  const attention = status === 'unpaired' || status === 'signedOut' || status === 'replaced';

  el('dot').classList.toggle('on', online);
  el('status').textContent = STATUS_TEXT[status] ?? 'Starting…';
  el('tag').hidden = !online;

  const device = current.machine?.deviceName;
  el('line').textContent = online
    ? `${device ? `${device} · ` : ''}reachable from any browser`
    : attention
      ? `This ${machineNoun()} is not serving.`
      : status === 'paused'
        ? `Paused — this ${machineNoun()} is not answering chats.`
        : 'Starting the engine…';

  const serving = Boolean(current.machine?.modelName) && !attention;
  el('serving').hidden = !serving;
  if (serving) {
    el('model').textContent = current.machine.modelName;
    const memory = current.machine.memoryGb ? `${current.machine.memoryGb} GB` : '';
    const state = status === 'serving' ? 'answering' : online ? 'idle' : STATUS_TEXT[status] ?? '';
    el('meta').textContent = [state, memory].filter(Boolean).join(' · ').toLowerCase();
  }

  el('attention').hidden = !attention;
  if (attention) {
    el('attention-copy').textContent =
      status === 'unpaired'
        ? `Set up this ${machineNoun()} to bring your local AI online.`
        : status === 'signedOut'
          ? `This ${machineNoun()} was removed from your account. Pair it again to bring it back.`
          : 'Another copy of Hearthscale took this device over.';
    el('attention-cta').textContent =
      status === 'unpaired' ? `Set up this ${machineNoun()}…` : `Pair this ${machineNoun()} again…`;
  }

  el('toggle').hidden = attention;
  el('toggle-label').textContent = running
    ? `Pause this ${machineNoun()}`
    : `Resume this ${machineNoun()}`;
}

async function refresh() {
  try {
    const info = await invoke('setup');
    current.status = info.status;
    if (info.machine) current.machine = info.machine;
  } catch {
    // Leave the last known state on screen; the tray tooltip still works.
  }
  render();
}

/** Size the window to the rendered panel, then pin it to the tray icon. */
async function place(anchor) {
  const height = Math.ceil(document.body.scrollHeight);
  const width = 320;
  const appWindow = getCurrentWindow();
  await appWindow.setSize(new LogicalSize(width, height));

  if (anchor) {
    const scale = window.devicePixelRatio || 1;
    const iconCenterX = (anchor.x + anchor.width / 2) / scale;
    const iconTop = anchor.y / scale;
    const iconBottom = (anchor.y + anchor.height) / scale;
    const x = Math.max(8, Math.round(iconCenterX - width / 2));
    const y = anchor.below ? Math.round(iconBottom + 6) : Math.round(iconTop - height - 6);
    await appWindow.setPosition(new LogicalPosition(x, y));
  }
}

const actions = {
  dashboard() {
    void invoke('open_dashboard');
    void getCurrentWindow().hide();
  },
  async toggle() {
    await invoke('toggle_serving');
    await refresh();
  },
  settings() {
    // In place per the design; the settings surface itself is not built yet.
  },
  'open-window'() {
    void invoke('open_onboarding');
    void getCurrentWindow().hide();
  },
  quit() {
    void invoke('quit');
  },
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = actions[button.dataset.action];
  if (action) action();
});

// Rust passes the tray icon's rect (physical pixels); the window stays hidden
// until it has been sized and anchored, so it never flashes at a stale spot.
listen('popover-open', async ({ payload }) => {
  await refresh();
  await place(payload);
  const appWindow = getCurrentWindow();
  await appWindow.show();
  await appWindow.setFocus();
});

// Keep the panel honest while it is visible.
listen('status', ({ payload }) => {
  current.status = payload;
  render();
  void place(null);
});

void refresh();
