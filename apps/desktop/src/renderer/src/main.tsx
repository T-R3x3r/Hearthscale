import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { useAppearance } from './appearance.tsx';
import { bootPlugins } from './plugins.tsx';
import { Shell } from './shell/Shell.tsx';

void bootPlugins();

function App() {
  const appearance = useAppearance();
  return (
    <ThemeRoot
      theme={appearance.scheme}
      themeCss={appearance.theme?.css}
      themeBase={appearance.theme?.base}
      style={{ height: '100vh' }}
    >
      <Shell />
    </ThemeRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
