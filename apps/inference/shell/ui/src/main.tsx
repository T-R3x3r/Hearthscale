import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from './dashboard.tsx';
import { setHost } from './host.ts';
import { tauriHost } from './tauri-host.ts';

void (async () => {
  setHost(await tauriHost());
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Dashboard />
    </StrictMode>,
  );
})();
