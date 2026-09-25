/**
 * The account routes: the local link state, starting and cancelling a
 * link, unlinking, and the account's device directory. The keychain
 * stays behind the account client; a route never sees the token.
 */
import { Hono } from 'hono';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { AccountClient } from '../identity/account.ts';

export function accountRoutes(account: AccountClient): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.get('/', (c) => c.json(account.state()));

  app.post('/link', async (c) => {
    const started = await account.link();
    if (started.ok) return c.json({ linking: started.linking }, 201);
    if (started.error === 'already-linked')
      throw new Refusal('busy', 'this computer is already linked');
    if (started.error === 'start-failed')
      throw new Refusal('unavailable', `the account service did not answer: ${started.detail}`);
    throw new Refusal('unavailable', 'this computer has no keychain to keep the account token in');
  });

  app.delete('/link', (c) => {
    if (!account.cancel()) throw new Refusal('not-found', 'no link is in flight');
    return c.json({ cancelled: true });
  });

  app.post('/unlink', async (c) => {
    const unlinked = await account.unlink();
    if (unlinked.ok) return c.json({ unlinked: true });
    if (unlinked.error === 'not-linked')
      throw new Refusal('not-found', 'this computer is not linked');
    throw new Refusal('unavailable', `the account service refused the unlink: ${unlinked.detail}`);
  });

  // 401 says the row was revoked elsewhere and the record is already
  // gone, so the surface re-reads `GET /account`.
  app.get('/directory', async (c) => {
    const listing = await account.directory();
    if (listing.ok) return c.json(listing.directory);
    if (listing.error === 'revoked')
      throw new Refusal('unauthorized', 'this computer is not linked');
    throw new Refusal('unavailable', 'the account service did not answer');
  });

  return app;
}
