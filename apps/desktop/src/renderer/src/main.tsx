import { StrictMode, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { NewChatIcon, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { Workspace, registerView } from './workspace.tsx';

registerView({ id: 'chat', title: 'Chat', icon: <NewChatIcon />, component: App });

const { appearance } = window.hearthscale;

/** The window has no OS title bar; this strip is the grab area for moving
 *  it, sized to the native caption buttons that overlay its right end. */
function TitleStrip() {
  return <div style={{ height: 32, flexShrink: 0, WebkitAppRegion: 'drag' } as CSSProperties} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot
      theme={appearance.scheme}
      themeCss={appearance.theme?.css}
      themeBase={appearance.theme?.base}
      style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}
    >
      <TitleStrip />
      <div style={{ flex: 1, minHeight: 0 }}>
        <Workspace />
      </div>
    </ThemeRoot>
  </StrictMode>,
);
