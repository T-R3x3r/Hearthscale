import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { App } from './App.tsx';
import { AppShell } from './app/AppShell.tsx';
import { DevicesPage } from './app/DevicesPage.tsx';
import { PairPage } from './app/PairPage.tsx';
import './styles.css';
import './app/app.css';

/**
 * One SPA serves both surfaces (docs/ARCHITECTURE.md §7): the marketing site at
 * `/`, the product under `/app/*`. In production Caddy points
 * app.hearthscale.com at this same container.
 */
const router = createBrowserRouter([
  { path: '/', element: <App /> },
  {
    path: '/app',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="devices" replace /> },
      {
        path: 'chat',
        lazy: async () => {
          const { ChatPage } = await import('./app/chat/ChatPage.tsx');
          return { Component: ChatPage };
        },
      },
      {
        path: 'chat/:conversationId',
        lazy: async () => {
          const { ChatPage } = await import('./app/chat/ChatPage.tsx');
          return { Component: ChatPage };
        },
      },
      { path: 'devices', element: <DevicesPage /> },
      { path: 'pair', element: <PairPage /> },
    ],
  },
]);

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
