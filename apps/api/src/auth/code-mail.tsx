import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { signInMail, signInRequest } from '@hearthscale/db';
import { renderToStaticMarkup, SignInEmail } from '@hearthscale/ui/server';
import { and, eq, lt, lte } from 'drizzle-orm';
import { config, hasAuth, hasMail } from '../config.js';
import { getDb } from '../db/client.js';
import { sendMail } from '../mail.js';
import {
  authHash,
  CODE_SECONDS,
  returnTarget,
  seal,
  unseal,
  withCodeLock,
} from './code-security.js';

interface CodeMail {
  email: string;
  otp: string;
  url: string;
}

let wakeMail: (() => void) | undefined;

export async function queueCodeMail(email: string, otp: string, returnTo: unknown): Promise<void> {
  const db = getDb();
  if (!db || !hasMail()) throw new Error('Sign-in mail is unavailable');
  const expiresAt = Date.now() + CODE_SECONDS * 1000;
  const emailHash = authHash(`email:${email}`);
  const details = { email, otp, expiresAt, returnTo: returnTarget(returnTo) };
  const url = `${config.publicUrl}/account#login=${seal(details, 'link')}`;
  await db.delete(signInMail).where(eq(signInMail.emailHash, emailHash));
  await db.insert(signInMail).values({
    id: randomUUID(),
    emailHash,
    payload: seal({ email, otp, url } satisfies CodeMail, 'mail'),
    expiresAt: new Date(expiresAt),
  });
  wakeMail?.();
}

export function startCodeMail(): () => void {
  if (!getDb()) return () => {};
  let stopped = false;
  let running = false;
  let idle = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cleanedAt = 0;
  const tick = async () => {
    running = true;
    let delay = 5000;
    let delivering = false;
    try {
      const job = await withCodeLock(async (tx) => {
        const now = new Date();
        await tx.delete(signInMail).where(lte(signInMail.expiresAt, now));
        if (Date.now() - cleanedAt >= 60_000) {
          await tx
            .delete(signInRequest)
            .where(lt(signInRequest.createdAt, new Date(Date.now() - 32 * 86400_000)));
          cleanedAt = Date.now();
        }
        if (!hasMail() || !hasAuth()) return undefined;
        const [row] = await tx
          .select()
          .from(signInMail)
          .where(lte(signInMail.attemptAt, now))
          .orderBy(signInMail.attemptAt)
          .limit(1);
        if (row)
          await tx
            .update(signInMail)
            .set({ attemptAt: new Date(Date.now() + 30_000) })
            .where(eq(signInMail.id, row.id));
        return row;
      });
      idle = !job;
      if (job) {
        delay = 500;
        delivering = true;
        const payload = unseal(job.payload, 'mail') as CodeMail;
        const { url } = payload;
        await sendMail(
          payload.email,
          'Your Hearthscale sign-in code',
          `Your Hearthscale sign-in code is ${payload.otp}.\n\nEnter it in the browser where you started signing in. It expires in 10 minutes and works once.\n\nOr continue on this device:\n${url}\n\nIf you did not request this email, ignore it. Never share this code.`,
          undefined,
          {
            html: `<!doctype html>${renderToStaticMarkup(<SignInEmail code={payload.otp} url={url} origin={config.publicUrl} logoUrl="cid:hearthscale-logo" />)}`,
            idempotencyKey: `sign-in/${job.id}`,
            attachments: [
              {
                filename: 'hearthscale.png',
                content_id: 'hearthscale-logo',
                content: (
                  await readFile(
                    join(
                      dirname(createRequire(import.meta.url).resolve('@hearthscale/ui/ui.css')),
                      'email/mark.png',
                    ),
                  )
                ).toString('base64'),
              },
            ],
          },
        );
        delivering = false;
        await getDb()!
          .delete(signInMail)
          .where(and(eq(signInMail.id, job.id), eq(signInMail.payload, job.payload)));
      }
    } catch {
      console.error(
        delivering
          ? '[api] sign-in mail delivery failed; queued messages retry until expiry'
          : '[api] the sign-in mail queue could not be read or updated in the database; it is tried again',
      );
    } finally {
      running = false;
      if (!stopped) {
        timer = setTimeout(() => void tick(), delay);
        timer.unref();
      }
    }
  };
  wakeMail = () => {
    if (running || stopped || !idle) return;
    clearTimeout(timer);
    void tick();
  };
  void tick();
  return () => {
    stopped = true;
    wakeMail = undefined;
    clearTimeout(timer);
  };
}
