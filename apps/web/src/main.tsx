import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  useLocation,
  type RouteObject,
} from 'react-router-dom';
import { App } from './App.tsx';
import { AppLandingPage } from './app/AppLandingPage.tsx';
import { AppShell } from './app/AppShell.tsx';
import { DevicesPage } from './app/DevicesPage.tsx';
import { PairPage } from './app/PairPage.tsx';
import { PRODUCTION_APP_ORIGIN, cleanLegacyAppPath, webSurface } from './surface.ts';
import './styles.css';
import './app/app.css';

/**
 * One SPA serves both host-based surfaces (docs/ARCHITECTURE.md §7):
 * `hearthscale.com/` is marketing, while `app.hearthscale.com/` is the product.
 * Localhost retains `/app/*` so the existing one-origin dev setup still works.
 */
function productRoute(path: '/' | '/app', basePath: '' | '/app'): RouteObject {
  return {
    path,
    element: <AppShell basePath={basePath} />,
    children: [
      { index: true, element: <AppLandingPage /> },
      { path: 'login', element: <></> },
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
  };
}

function CleanLegacyAppRedirect() {
  const location = useLocation();
  return (
    <Navigate
      to={{
        pathname: cleanLegacyAppPath(location.pathname),
        search: location.search,
        hash: location.hash,
      }}
      replace
    />
  );
}

function ExternalLegacyAppRedirect() {
  const location = useLocation();
  const destination = `${PRODUCTION_APP_ORIGIN}${cleanLegacyAppPath(location.pathname)}${location.search}${location.hash}`;

  useEffect(() => {
    window.location.replace(destination);
  }, [destination]);

  return null;
}

const surface = webSurface(window.location.hostname);
const routes: RouteObject[] =
  surface === 'app'
    ? [
        productRoute('/', ''),
        { path: '/app/*', element: <CleanLegacyAppRedirect /> },
        { path: '*', element: <Navigate to="/" replace /> },
      ]
    : surface === 'local'
      ? [
          { path: '/', element: <App /> },
          productRoute('/app', '/app'),
          { path: '*', element: <Navigate to="/" replace /> },
        ]
      : [
          { path: '/', element: <App /> },
          { path: '/app/*', element: <ExternalLegacyAppRedirect /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ];

const router = createBrowserRouter(routes);

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
