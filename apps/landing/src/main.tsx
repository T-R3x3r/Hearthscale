import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@hearthscale/ui/ui.css';
import './site.css';
import { Site } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Site />
  </StrictMode>,
);
