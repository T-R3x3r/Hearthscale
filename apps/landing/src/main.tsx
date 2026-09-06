import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import './app/app.css';

/**
 * The marketing site: hearthscale.com only. It links to the product download
 * and never routes to a product page.
 */
const routes: RouteObject[] = [
  {
    path: '/',
    lazy: async () => ({ Component: (await import('./App.tsx')).App }),
  },
  {
    path: '*',
    lazy: async () => ({ Component: (await import('./NotFound.tsx')).NotFound }),
  },
];

const router = createBrowserRouter(routes);

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
