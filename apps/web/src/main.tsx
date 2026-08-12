import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  useLocation,
  type RouteObject,
} from 'react-router-dom';
import { AppLandingPage } from './app/AppLandingPage.tsx';
import { AppShell } from './app/AppShell.tsx';
import { DevicesPage } from './app/DevicesPage.tsx';
import { PairPage } from './app/PairPage.tsx';
import {
  PRODUCTION_APP_ORIGIN,
  cleanLegacyAppPath,
  webSurface,
  type WebSurface,
} from './surface.ts';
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

/**
 * The operator console. Its own host in production (`admin.hearthscale.com`),
 * and its own shell — no conversation sidebar, no relay. Lazy-loaded, so an
 * account that never opens it never downloads it.
 *
 * `basePath` is `''` on the admin host and `/admin` on a development
 * localhost, which does not resolve `admin.localhost`.
 */
function adminRoute(basePath: '' | '/admin'): RouteObject {
  return {
    path: basePath || '/',
    lazy: async () => {
      const { AdminShell } = await import('./app/admin/AdminShell.tsx');
      return { Component: () => <AdminShell basePath={basePath} /> };
    },
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import('./app/admin/OverviewSection.tsx')).OverviewSection,
        }),
      },
      {
        path: 'accounts',
        lazy: async () => ({
          Component: (await import('./app/admin/UsersSection.tsx')).UsersSection,
        }),
      },
      {
        path: 'devices',
        lazy: async () => ({
          Component: (await import('./app/admin/DevicesSection.tsx')).DevicesSection,
        }),
      },
      {
        path: 'activity',
        lazy: async () => ({
          Component: (await import('./app/admin/ActivitySection.tsx')).ActivitySection,
        }),
      },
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

/**
 * The marketing pages load lazily: they carry the whole landing composition
 * plus the avatar rig, and the product/admin hosts share this entry file —
 * a static import would ship all of that to every signed-in user.
 */
const marketingRoute: RouteObject = {
  path: '/',
  lazy: async () => ({ Component: (await import('./App.tsx')).App }),
};
const roadmapRoute: RouteObject = {
  path: '/roadmap',
  lazy: async () => ({ Component: (await import('./RoadmapPage.tsx')).RoadmapPage }),
};

/** One route table per host. Nothing but the hostname selects between them. */
function routesFor(surface: WebSurface): RouteObject[] {
  const fallback: RouteObject = { path: '*', element: <Navigate to="/" replace /> };
  switch (surface) {
    case 'app':
      return [
        productRoute('/', ''),
        { path: '/app/*', element: <CleanLegacyAppRedirect /> },
        fallback,
      ];
    case 'admin':
      return [adminRoute(''), fallback];
    case 'local':
      // A stock development box resolves neither `app.localhost` nor
      // `admin.localhost`, so both surfaces keep a path mount here.
      return [
        marketingRoute,
        roadmapRoute,
        productRoute('/app', '/app'),
        adminRoute('/admin'),
        fallback,
      ];
    case 'marketing':
      return [
        marketingRoute,
        roadmapRoute,
        { path: '/app/*', element: <ExternalLegacyAppRedirect /> },
        fallback,
      ];
  }
}

const router = createBrowserRouter(routesFor(webSurface(window.location.hostname)));

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
