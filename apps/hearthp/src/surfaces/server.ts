/**
 * The HTTP layer: one Hono router per area on a loopback listener. Every
 * request passes the `Host` allowlist first, so a page in a browser on this
 * machine cannot reach the daemon through a name it controls.
 */
import { createServer } from 'node:http';
import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import { PLATFORM_API } from '@hearthscale/contract';

export interface ServerOptions {
  instanceId: string;
  /** 0 binds an ephemeral port. */
  port: number;
}

export interface PlatformServer {
  port: number;
  /** Stops listening and drops every open connection, including attached
   *  streams, which would otherwise hold the listener open. */
  close(): Promise<void>;
}

export async function startServer(options: ServerOptions): Promise<PlatformServer> {
  const app = new Hono();

  app.use('*', async (c, next) => {
    const host = c.req.header('host') ?? '';
    const name = host.replace(/:\d+$/, '');
    if (name !== '127.0.0.1' && name !== 'localhost' && name !== '[::1]') {
      return c.json(
        { error: 'refused', message: `the daemon does not answer to the host ${host}` },
        403,
      );
    }
    return next();
  });

  app.get('/hello', (c) => c.json({ api: PLATFORM_API, instanceId: options.instanceId }));

  app.notFound((c) =>
    c.json({ error: 'not-found', message: `${c.req.method} ${c.req.path}` }, 404),
  );

  const server = createServer(getRequestListener(app.fetch));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the listener bound no TCP port');
  }
  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
