import { Router } from 'express';
import { hasMail, socialProviders } from '../config.js';
import { auth } from '../auth/auth.js';

/**
 * What the sign-in page may offer: whether sign-in runs at all, which
 * social providers have credentials, and whether a forgotten password can
 * be reset, which needs mail. Email and password come with sign-in itself.
 */
export const signInRouter: Router = Router();

signInRouter.get('/sign-in/methods', (_req, res) => {
  res.json({
    ok: true,
    enabled: auth !== null,
    social: auth ? socialProviders() : [],
    passwordReset: auth !== null && hasMail(),
  });
});
