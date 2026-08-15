import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider, type RouteObject } from 'react-router-dom';
import './app/app.css';

/**
 * The marketing site: hearthscale.com only. The product lives in
 * `apps/webapp` and is linked, never routed, from here — `appHomeHref()`
 * in `surface.ts` builds the cross-origin link.
 */
const routes: RouteObject[] = [
  {
    path: '/',
    lazy: async () => ({ Component: (await import('./App.tsx')).App }),
  },
  {
    path: '/roadmap',
    lazy: async () => ({ Component: (await import('./RoadmapPage.tsx')).RoadmapPage }),
  },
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
