import { createContext, useCallback, useContext, type ReactNode } from 'react';

const AppBasePathContext = createContext('');

export function AppPathProvider({
  basePath,
  children,
}: {
  basePath: '' | '/app';
  children: ReactNode;
}) {
  return <AppBasePathContext.Provider value={basePath}>{children}</AppBasePathContext.Provider>;
}

export function appPath(basePath: '' | '/app', path: string): string {
  if (path === '/') return basePath || '/';
  return `${basePath}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Resolve a product route for either the canonical app host or localhost's
 * backwards-compatible `/app/*` mount. */
export function useAppPath(): (path: string) => string {
  const basePath = useContext(AppBasePathContext) as '' | '/app';
  return useCallback((path: string) => appPath(basePath, path), [basePath]);
}
