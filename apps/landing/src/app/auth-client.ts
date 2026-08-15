import { createAuthClient } from 'better-auth/react';

/**
 * Auth routes are served by the same origin under `/api/auth`, both through
 * Vite's dev proxy and in the production app container.
 */
export const authClient = createAuthClient();
