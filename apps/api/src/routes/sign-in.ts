import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { signInMail, signInRequest, verification } from '@hearthscale/db';
import { and, count, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { config, hasMail, socialProviders } from '../config.js';
import { auth } from '../auth/auth.js';
import { authHash, returnTarget, unseal, withCodeLock } from '../auth/code-security.js';
import { getDb } from '../db/client.js';

export const signInRouter: Router = Router();
const MINUTE = 60_000;
const DAY = 86400_000;
const emailSchema = z.email().max(254);

function emailOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return emailSchema.safeParse(email).success ? email : null;
}

function readLink(value: unknown): { email: string; otp: string; returnTo: string | null } | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const data = unseal(value, 'link') as Record<string, unknown>;
    const email = emailOf(data.email);
    if (
      !email ||
      typeof data.otp !== 'string' ||
      !/^\d{6}$/.test(data.otp) ||
      typeof data.expiresAt !== 'number' ||
      data.expiresAt <= Date.now()
    )
      return null;
    return { email, otp: data.otp, returnTo: returnTarget(data.returnTo) };
  } catch {
    return null;
  }
}

signInRouter.use('/sign-in', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (
    req.method !== 'GET' &&
    (!req.is('application/json') || !config.trustedOrigins.includes(req.get('origin') ?? ''))
  ) {
    return res.status(403).json({ ok: false, message: 'Open the account page to sign in.' });
  }
  return next();
});

signInRouter.get('/sign-in/methods', (_req, res) => {
  res.json({
    ok: true,
    social: auth ? socialProviders() : [],
    emailOtp: auth !== null && hasMail(),
    passkey: auth !== null,
  });
});

signInRouter.post('/sign-in/link', (req, res) => {
  const link = readLink(req.body?.link);
  return link
    ? res.json({ ok: true, email: link.email })
    : res.status(400).json({ ok: false, message: 'This link has expired. Request a new code.' });
});

signInRouter.post('/sign-in/name', async (req, res) => {
  if (!auth) return res.status(503).json({ ok: false, message: 'Sign-in is unavailable.' });
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    return res.status(400).json({ ok: false, message: 'Enter a name of 1 to 80 characters.' });
  }
  try {
    const result = await auth.api.updateUser({
      body: { name },
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
    });
    if (!result.ok)
      return res.status(result.status === 401 ? 401 : 400).json({
        ok: false,
        message:
          result.status === 401
            ? 'Sign in again to save your name.'
            : 'Your name could not be saved. Try again.',
      });
    const cookies = result.headers.getSetCookie();
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    return res.json({ ok: true });
  } catch {
    return res.status(503).json({ ok: false, message: 'Your name could not be saved. Try again.' });
  }
});

signInRouter.post('/sign-in/code', async (req, res) => {
  const instance = auth;
  const db = getDb();
  if (!instance || !db || !hasMail())
    return res
      .status(503)
      .json({ ok: false, message: 'Email sign-in is unavailable. Try again later.' });
  const email = emailOf(req.body?.email);
  if (!email) return res.status(400).json({ ok: false, message: 'Enter a valid email address.' });
  const emailHash = authHash(`email:${email}`);
  const ipHash = authHash(`ip:${req.ip}`);
  try {
    const limited = await withCodeLock(async () => {
      const now = Date.now();
      const [ip] = await db
        .select({ count: count() })
        .from(signInRequest)
        .where(
          and(
            eq(signInRequest.ipHash, ipHash),
            eq(signInRequest.kind, 'send'),
            gte(signInRequest.createdAt, new Date(now - 15 * MINUTE)),
          ),
        );
      if (ip!.count >= 10) return 'ip';
      const today = new Date(new Date(now).toISOString().slice(0, 10));
      const month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      const [totals] = await db
        .select({
          minute: sql<number>`count(*) filter (where ${signInRequest.emailHash} = ${emailHash} and ${signInRequest.createdAt} >= ${new Date(now - MINUTE)})::int`,
          hour: sql<number>`count(*) filter (where ${signInRequest.emailHash} = ${emailHash} and ${signInRequest.createdAt} >= ${new Date(now - 60 * MINUTE)})::int`,
          day: sql<number>`count(*) filter (where ${signInRequest.emailHash} = ${emailHash} and ${signInRequest.createdAt} >= ${new Date(now - DAY)})::int`,
          ipDay: sql<number>`count(*) filter (where ${signInRequest.ipHash} = ${ipHash} and ${signInRequest.createdAt} >= ${new Date(now - DAY)})::int`,
          daily: sql<number>`count(*) filter (where ${signInRequest.createdAt} >= ${today})::int`,
          monthly: sql<number>`count(*) filter (where ${signInRequest.createdAt} >= ${month})::int`,
        })
        .from(signInRequest)
        .where(
          and(
            eq(signInRequest.sent, true),
            gte(signInRequest.createdAt, new Date(Math.min(month.getTime(), now - DAY))),
          ),
        );
      const allowed =
        totals!.minute < 1 &&
        totals!.hour < 5 &&
        totals!.day < 10 &&
        totals!.ipDay < 10 &&
        totals!.daily < 90 &&
        totals!.monthly < 2700;
      await db
        .insert(signInRequest)
        .values({ id: randomUUID(), emailHash, ipHash, kind: 'send', sent: allowed });
      if (!allowed) return 'mail';
      await db.delete(verification).where(eq(verification.identifier, `sign-in-otp-${email}`));
      const headers = new Headers({
        'x-hearthscale-return-to': returnTarget(req.body?.returnTo) ?? '',
      });
      await instance.api.sendVerificationOTP({ body: { email, type: 'sign-in' }, headers });
      return null;
    });
    if (limited === 'ip') {
      res.setHeader('Retry-After', '900');
      return res
        .status(429)
        .json({ ok: false, message: 'Too many requests. Try again in 15 minutes.' });
    }
    if (limited === 'mail') {
      return res.status(429).json({
        ok: false,
        message: 'Too many sign-in emails requested. Please try again later.',
      });
    }
    return res.json({ ok: true });
  } catch {
    console.error('[api] sign-in code could not be queued');
    return res
      .status(503)
      .json({ ok: false, message: 'Email sign-in is unavailable. Try again later.' });
  }
});

signInRouter.post('/sign-in/verify', async (req, res) => {
  const instance = auth;
  const db = getDb();
  if (!instance || !db)
    return res.status(503).json({ ok: false, message: 'Sign-in is unavailable. Try again later.' });
  const link = req.body?.link === undefined ? null : readLink(req.body.link);
  const email = link?.email ?? emailOf(req.body?.email);
  const otp = link?.otp ?? req.body?.code;
  if (
    (req.body?.link !== undefined && !link) ||
    !email ||
    typeof otp !== 'string' ||
    !/^\d{6}$/.test(otp)
  ) {
    return res
      .status(400)
      .json({ ok: false, message: 'This code or link is invalid or expired. Request a new code.' });
  }
  try {
    const response = await withCodeLock(async () => {
      const ipHash = authHash(`ip:${req.ip}`);
      const [attempts] = await db
        .select({ count: count() })
        .from(signInRequest)
        .where(
          and(
            eq(signInRequest.ipHash, ipHash),
            eq(signInRequest.kind, 'verify'),
            gte(signInRequest.createdAt, new Date(Date.now() - 15 * MINUTE)),
          ),
        );
      if (attempts!.count >= 30) return null;
      await db.insert(signInRequest).values({
        id: randomUUID(),
        emailHash: authHash(`email:${email}`),
        ipHash,
        kind: 'verify',
      });
      const result = await instance.api.signInEmailOTP({
        body: { email, otp },
        headers: fromNodeHeaders(req.headers),
        asResponse: true,
      });
      if (result.ok)
        await db.delete(signInMail).where(eq(signInMail.emailHash, authHash(`email:${email}`)));
      return result;
    });
    if (!response) {
      res.setHeader('Retry-After', '900');
      return res
        .status(429)
        .json({ ok: false, message: 'Too many attempts. Try again in 15 minutes.' });
    }
    if (!response.ok)
      return res.status(400).json({
        ok: false,
        message: 'This code or link is invalid or expired. Try again or request a new code.',
      });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    return res.json({ ok: true, returnTo: link?.returnTo ?? returnTarget(req.body?.returnTo) });
  } catch {
    console.error('[api] sign-in verification failed');
    return res.status(503).json({ ok: false, message: 'Sign-in could not finish. Try again.' });
  }
});
