import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NewChatIcon, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { Workspace, registerView } from './workspace.tsx';

registerView({ id: 'chat', title: 'Chat', icon: <NewChatIcon />, component: App });

const { appearance } = window.hearthscale;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot
      theme={appearance.scheme}
      themeCss={appearance.theme?.css}
      themeBase={appearance.theme?.base}
      style={{ minHeight: '100vh' }}
    >
      <Workspace />
    </ThemeRoot>
  </StrictMode>,
);
