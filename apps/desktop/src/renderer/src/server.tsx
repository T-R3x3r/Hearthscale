import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from '@hearthscale/inference-ui/dashboard';
import { setHost, type Appearance } from '@hearthscale/inference-ui/host';

const query = new URLSearchParams(location.search);
const server = query.get('server') ?? '';
const name = query.get('name') ?? '';
document.title = name;

const ownComputer = () => Promise.reject(new Error(`Only ${name}'s own computer can do this.`));

const frame = window.serverWindow;
setHost({
  base: `hs-server://${server}`,
  bearer: null,
  remote: name,
  serverStatus: () => Promise.resolve({ phase: 'running', error: null, automatic: false }),
  onServerState: () => Promise.resolve(() => {}),
  setServerRunning: ownComputer,
  takeShown: () => Promise.resolve(null),
  onShow: () => Promise.resolve(() => {}),
  keepOnTop: () => Promise.resolve(),
  pickModelFile: ownComputer,
  pickModelsFolder: ownComputer,
  openExternal: (url) => frame.openExternal(url),
  installUpdate: ownComputer,
  appearance: () => frame.appearance() as Promise<Appearance>,
  window: {
    isMaximized: () => frame.isMaximized(),
    onResized: (fn) => Promise.resolve(frame.onResized(fn)),
    minimize: () => frame.minimize(),
    toggleMaximize: () => frame.toggleMaximize(),
    close: () => frame.close(),
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Dashboard />
  </StrictMode>,
);
