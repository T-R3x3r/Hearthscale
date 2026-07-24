# Web App Architecture — Handoff Spec

**For the coding agent building the new website + web app.**

This describes the complete stack, conventions, and patterns to replicate. It is the
companion to **`HOSTING-HANDOFF.md`** (containers, Cloudflare tunnel, Lightsail deploy) —
read that one for how it ships; read this one for how it's built.

Everything here is extracted from a working, deployed reference project. Follow the
conventions exactly unless a section says "optional / your call." The guiding principles:

> **Strictly typed end to end. One container, one Node process serves the API *and* the
> built SPA. The database is optional — the app degrades gracefully to a static site with
> zero backend. All writes are validated + sanitized server-side. No secret ever reaches
> the browser.**

---

## 1. Stack at a glance

| Layer            | Choice                                                             |
|------------------|-------------------------------------------------------------------|
| Language         | **TypeScript 5.6**, strict everywhere, ES modules (`"type":"module"`) |
| Runtime          | **Node ≥ 20** (containers run node 22-alpine)                      |
| Monorepo         | **npm workspaces** — `site-frontend` + `site-api`                  |
| Backend          | **Express 4**                                                     |
| ORM / DB         | **Drizzle ORM** + **node-postgres (`pg`)** → **Postgres** (PlanetScale in prod) |
| Migrations       | **drizzle-kit** (generate SQL) + Drizzle migrator (apply on startup) |
| Frontend build   | **Vite 5** + **React 18** (`@vitejs/plugin-react`)                |
| Dev server       | **tsx watch** (API) + **vite** (frontend), run in parallel        |
| Lint / format    | **ESLint 9** flat config + **typescript-eslint** + **Prettier**   |
| Auth (users)     | **Google OAuth** — hand-rolled (no passport) → signed cookie → `users` table |
| Auth (privileged)| owner/admin gate via `ADMIN_EMAILS` allowlist checked against the signed-in user |

Deliberately **no** heavy framework (no Next.js/Nest) and **no** state library — few,
boring dependencies. Add libraries only when a real need appears. (The view/component and
styling layer is entirely the new product's own — out of scope for this handoff, which
covers architecture only.)

---

## 2. Monorepo layout

```
repo/
├─ package.json            # root: workspaces + top-level scripts (dev, build, lint, typecheck)
├─ tsconfig.base.json      # the strict compiler baseline both packages extend
├─ eslint.config.js        # flat config, applies to the whole repo
├─ Dockerfile              # builds BOTH workspaces into one image (see HOSTING-HANDOFF.md)
├─ docker-compose.yml      # local mirror: caddy → app → postgres
├─ infra/caddy/            # public router container
├─ .github/workflows/      # ci.yml (typecheck+lint+build) + deploy.yml
├─ site-frontend/          # Vite + React SPA  (@app/frontend)
│  ├─ tsconfig.json
│  ├─ vite.config.ts
│  └─ src/
└─ site-api/               # Express + Drizzle  (@app/api)  — ALSO serves the built SPA
   ├─ tsconfig.json
   ├─ drizzle.config.ts
   ├─ drizzle/             # GENERATED migration SQL (committed)
   └─ src/
```

**Root `package.json`** (adapt names):

```json
{
  "name": "APP",
  "private": true,
  "type": "module",
  "workspaces": ["site-frontend", "site-api"],
  "engines": { "node": ">=20" },
  "scripts": {
    "dev": "npm-run-all --parallel dev:api dev:frontend",
    "dev:frontend": "npm run dev --workspace site-frontend",
    "dev:api": "npm run dev --workspace site-api",
    "build": "npm run build --workspace site-frontend",
    "build:api": "npm run build --workspace site-api",
    "build:all": "npm run build && npm run build:api",
    "start": "node site-api/dist/server.js",
    "typecheck": "npm run typecheck --workspace site-frontend && npm run typecheck --workspace site-api",
    "lint": "eslint .",
    "format": "prettier --write .",
    "db:generate": "npm run db:generate --workspace site-api",
    "db:migrate": "npm run db:migrate --workspace site-api"
  }
}
```

---

## 3. TypeScript — strict, and these exact flags

Both packages extend one base. **Do not loosen these.** This is the "everything strictly
typed" contract.

**`tsconfig.base.json`:**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": [],
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,

    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "exactOptionalPropertyTypes": true
  }
}
```

What these buy you (and the gotchas to code around):

- **`strict`** — no implicit `any`, strict null checks, etc. Baseline.
- **`noUncheckedIndexedAccess`** — `arr[i]` is `T | undefined`, `obj[key]` too. You must
  narrow before use (`const x = arr[0]; if (!x) return;`). This is why reference code does
  `rows[0]?.data ?? null`.
- **`exactOptionalPropertyTypes`** — `{ x?: string }` is NOT assignable from `{ x: undefined }`.
  Build optional props conditionally (`if (href) out.href = href;`) instead of assigning
  `undefined`. See the validator templates below — they do exactly this.
- **`noUnusedLocals` / `noUnusedParameters`** — unused vars are **errors**. Prefix
  intentionally-unused params with `_` (`(_req, res) => …`); the ESLint rule matches.
- **`verbatimModuleSyntax`** — you must use `import type { X }` for type-only imports.
  (The API package overrides this to `false`; see below.)

**Backend `site-api/tsconfig.json`** overrides for a real Node emit:

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "verbatimModuleSyntax": false,
    "types": ["node"],
    "outDir": "dist",
    "rootDir": "src",
    "sourceMap": true
  },
  "include": ["src/**/*.ts"]
}
```

> **CRITICAL Node/ESM rule:** with `NodeNext`, relative imports in `.ts` source must use a
> **`.js`** extension — you import the *output* name. E.g. `import { getDb } from './db/client.js'`
> even though the file is `client.ts`. Get this wrong and the compiled container crashes at
> runtime with `ERR_MODULE_NOT_FOUND`. This is the #1 mistake to avoid on the backend.

**Frontend `site-frontend/tsconfig.json`** overrides for the browser + Vite:

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "types": ["vite/client", "node"],
    "jsx": "react-jsx",
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "useDefineForClassFields": true
  },
  "include": ["src", "vite.config.ts"]
}
```

> On the frontend, `moduleResolution: bundler` + `allowImportingTsExtensions` means you
> import with the **`.ts`/`.tsx`** extension (`import { getContent } from '../api.ts'`).
> Opposite convention from the backend — Vite handles it, tsc only type-checks (`noEmit`).

---

## 4. Lint & format

**Flat ESLint config** (`eslint.config.js`) — recommended JS + typescript-eslint +
Prettier-off, with unused-vars downgraded to allow `_`-prefixed:

```js
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', 'site-api/drizzle/**', '**/*.timestamp-*.mjs'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022, sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  prettier,
);
```

Prettier with defaults (a `.prettierrc` is optional). Run `npm run format` before commits.

---

## 5. Backend architecture (`site-api`)

### 5.1 App factory + middleware order

One `createApp()` builds the Express app; `server.ts` is the process entry point. The
**middleware order is load-bearing** — copy it:

```ts
export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);                 // behind the load balancer (secure cookies / X-Forwarded-Proto)
  app.use(express.json({ limit: '1mb' }));   // bounded body — a hard cap on any write
  app.use(cookieParser(config.sessionSecret));

  app.use((_req, res, next) => {             // minimal security headers on everything
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', healthRouter);             // all API under /api
  app.use('/api', contentRouter);
  // …more routers…

  app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' })); // /api 404 BEFORE SPA
  const distDir = resolveFrontendDist();     // container only: serve built SPA + fallback
  if (distDir) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }
  app.use((err, _req, res, _next) => {       // error handler LAST
    console.error('[api] unhandled error:', err);
    res.status(500).json({ ok: false, error: 'Internal server error' });
  });
  return app;
}
```

Key points:
- **`/api` catch-all 404 comes before the SPA fallback** so an unknown API route returns
  JSON, never HTML.
- The **same process serves the static frontend** (`site-frontend/dist`) in the container;
  in dev, Vite serves it and this returns null.
- **JSON response envelope convention:** success = the data (`{ id, data }`), failure =
  `{ ok: false, error: string }`. Stay consistent.

### 5.2 `server.ts` — migrate, then listen, then graceful shutdown

```ts
async function main(): Promise<void> {
  await ensureMigrations();                  // apply pending migrations BEFORE accepting traffic
  const app = createApp();
  const server = app.listen(config.port, () => console.log(`[api] listening on ${config.port}`));
  const shutdown = (sig: string) => {
    server.close(() => void closeDb().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();   // hard-exit if close hangs
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
main().catch((err) => { console.error('[api] failed to start:', err); process.exit(1); });
```

### 5.3 Central typed config (`config.ts`)

All `process.env` access happens **here**, once, into a typed frozen object. Nothing else
reads `process.env` directly (except the DB client). Provide safe defaults so the app boots
without every var set.

```ts
const port = Number(process.env.PORT ?? 3001);
export const config = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
  sessionSecret: process.env.SESSION_SECRET ?? '',
  siteDomain: process.env.SITE_DOMAIN ?? '',
  // …app-specific config…
} as const;
```

### 5.4 Database: Drizzle + pg, lazy and fail-soft

The DB client is **memoised and lazy**, and returns `null` when `DATABASE_URL` is unset so
the site still serves statically. Copy `client.ts` closely — including the PlanetScale SSL
handling:

```ts
export type Database = NodePgDatabase<typeof schema>;
export function isDbConfigured(): boolean { return Boolean(process.env.DATABASE_URL); }

// PlanetScale (Vitess) rejects libpq-only params as startup params — strip them from the
// URL and pass ssl as a client option instead. Remote → TLS (relaxed verify); local → none.
function parseConnection(raw: string) {
  const url = new URL(raw);
  const sslmode = url.searchParams.get('sslmode') ?? '';
  for (const p of ['sslmode','sslrootcert','sslcert','sslkey']) url.searchParams.delete(p);
  const needsSsl = !['localhost','127.0.0.1'].includes(url.hostname) && sslmode !== 'disable';
  return { connectionString: url.toString(), ssl: needsSsl ? { rejectUnauthorized: false } : false };
}

let pool: pg.Pool | null = null, cached: Database | null = null;
export function getDb(): Database | null {
  if (cached) return cached;
  if (!isDbConfigured()) return null;
  const { connectionString, ssl } = parseConnection(process.env.DATABASE_URL!);
  pool = new pg.Pool({ connectionString, ssl, max: 5 });   // persistent pool for the long-lived container
  cached = drizzle(pool, { schema });
  return cached;
}
```

**Schema** (`db/schema.ts`) — `pgTable` definitions, and always export the inferred types:

```ts
export const contentItems = pgTable('content_items', {
  id: text('id').primaryKey(),
  data: jsonb('data').notNull().$type<Record<string, unknown>>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
export type ContentItem = typeof contentItems.$inferSelect;
export type NewContentItem = typeof contentItems.$inferInsert;
```

### 5.5 Migrations workflow

- **`drizzle.config.ts`**: `dialect: 'postgresql'`, `schema: './src/db/schema.ts'`,
  `out: './drizzle'`, `strict: true`, `verbose: true`.
- **Generate** SQL from schema changes: `npm run db:generate` → writes versioned SQL into
  `site-api/drizzle/` (committed to git).
- **Apply**: `ensureMigrations()` runs on container startup — memoised (once per process),
  idempotent (Drizzle's journal), and a no-op when there's no DB. There's also a standalone
  `npm run db:migrate` runner for manual use.
- **Never** hand-write SQL or mutate a generated migration after it's shipped. Change the
  schema, regenerate, commit the new migration. Forward-only.

### 5.6 The content API — the core reusable pattern

This is the pattern that makes the app easy to extend. **Learn it; you'll use it for most
features.**

- One generic table `content_items` (`id` text PK → `jsonb` payload).
- A **validator registry**: `Record<id, (data: unknown) => Validated>`. **This map is the
  entire write policy.** An id with no validator is rejected — storage is not open.
- `GET /api/content/:id` — public, cached at the edge; returns `{ id, data }` (`data: null`
  when unset or no DB).
- `PUT /api/content/:id` — privilege-gated (`requireUser, requireAdmin`, §5.8); runs the
  validator, then upserts.
- A new dynamic feature usually needs **no schema change** — just a new id + validator +
  frontend consumer of the payload.

**Validator contract** (note how it satisfies `exactOptionalPropertyTypes` and sanitizes):

```ts
type Validated = { ok: true; value: Record<string, unknown> } | { ok: false; error: string };

function validateThing(data: unknown): Validated {
  if (typeof data !== 'object' || data === null) return { ok: false, error: 'expected an object' };
  const src = data as Record<string, unknown>;
  const str = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');
  const safeHref = (raw: unknown): string => {           // never allow javascript: URLs
    if (typeof raw !== 'string') return '#';
    const v = raw.trim().slice(0, 500);
    if (!v) return '#';
    if (v.startsWith('#') || v.startsWith('/')) return v;
    if (/^(https?:|mailto:)/i.test(v)) return v;
    return '#';
  };
  // …bound every array length, cap every string, build optional props conditionally…
  return { ok: true, value: { /* clean shape */ } };
}

const VALIDATORS: Record<string, (data: unknown) => Validated> = { thing: validateThing };
```

**Router:**

```ts
contentRouter.get('/content/:id', async (req, res) => {
  const id = req.params.id;
  if (!id || !(id in VALIDATORS)) return void res.status(404).json({ ok: false, error: 'Unknown content id' });
  const isAdmin = req.headers.cookie?.includes('admin=') ?? false;
  res.setHeader('Cache-Control', isAdmin ? 'private, no-cache'
    : 'public, max-age=30, stale-while-revalidate=300');  // public reads cache at the edge
  const db = getDb();
  if (!db) return void res.json({ id, data: null });        // no DB → frontend uses baseline
  const rows = await db.select().from(contentItems).where(eq(contentItems.id, id)).limit(1);
  res.json({ id, data: rows[0]?.data ?? null });
});

contentRouter.put('/content/:id', requireUser, requireAdmin, async (req, res) => {  // §5.8
  const id = req.params.id;
  const validate = id ? VALIDATORS[id] : undefined;
  if (!validate) return void res.status(404).json({ ok: false, error: 'Unknown content id' });
  const result = validate(req.body);
  if (!result.ok) return void res.status(400).json({ ok: false, error: result.error });
  const db = getDb();
  if (!db) return void res.status(503).json({ ok: false, error: 'Database not configured' });
  const now = new Date();
  await db.insert(contentItems).values({ id, data: result.value, updatedAt: now })
    .onConflictDoUpdate({ target: contentItems.id, set: { data: result.value, updatedAt: now } });
  res.json({ id, data: result.value });
});
```

> If the new app is more relational than "documents behind a page" (e.g. real user records,
> orders, many-to-many), add **dedicated Drizzle tables** for those instead of forcing them
> into `content_items`. Use the generic content store for editable page/CMS-like content;
> use real tables for real entities. Both live behind the same Drizzle client.

### 5.7 User authentication — Google OAuth (this app has real users)

The reference implements Google OAuth **by hand with `fetch`** — no `passport`, no auth SDK,
no extra dependency. It's ~120 lines (`auth/google.ts`) and worth replicating verbatim; it's
the primary auth for this app. The flow (Authorization Code):

```
Browser → GET /api/auth/google
            ├─ set a random `oauth_state` (signed, HttpOnly, 10-min) cookie   ← CSRF guard
            └─ 302 to accounts.google.com  (scope: openid email profile)
Google  → GET /api/auth/google/callback?code=…&state=…
            ├─ verify state == the signed cookie   (reject if mismatch)
            ├─ POST oauth2.googleapis.com/token   → access_token   (exchangeCode)
            ├─ GET  openidconnect…/userinfo       → { sub, email, name, picture }
            ├─ upsert users row keyed on googleId (sub); returning() the row
            ├─ set `uid` = user.id  (signed, HttpOnly cookie, 30 days)
            └─ 302 to /
```

Endpoints (`authRouter`, mounted under `/api`):
- `GET  /api/auth/google` — start the flow (503 if OAuth isn't configured).
- `GET  /api/auth/google/callback` — the steps above; errors → JSON, never a broken page.
- `GET  /api/auth/me` — `{ user: { id, email, name, picture } | null }`. The frontend calls
  this on load to know who's signed in.
- `POST /api/auth/logout` — clears the `uid` cookie.

Session mechanics (copy exactly):
- **The session is just a signed cookie holding the user id** — no server session store, no
  JWT. `cookie-parser` is initialized with `SESSION_SECRET`, so `res.cookie(…, { signed: true })`
  and `req.signedCookies` verify integrity. `sessionUserId(req)` reads + validates it.
- **CSRF** is handled by the `state` param round-tripped through a signed cookie.
- Cookies are `httpOnly`, `sameSite:'lax'` (must survive Google's top-level GET redirect),
  and `secure` in prod. If `SITE_DOMAIN` is set, they're scoped to `.<siteDomain>` so the
  session is valid across subdomains; otherwise host-only.
- `redirect_uri` is derived from `PUBLIC_URL`: **`${PUBLIC_URL}/api/auth/google/callback`**.
  This exact URL must be registered in the Google Cloud console (see below).

**`users` table** (`db/schema.ts`) — `googleId` (the Google `sub`) is the natural key:

```ts
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  googleId: text('google_id').notNull().unique(),
  email: text('email').notNull(),
  name: text('name'),
  picture: text('picture'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }).notNull().defaultNow(),
});
export type User = typeof users.$inferSelect;
```

Sign-in **upserts** (`onConflictDoUpdate` on `googleId`) so the same Google account maps to
one row and refreshes name/picture/`lastLoginAt` on every login. Add your app's own
per-user columns/tables (profile, roles, ownership FKs) around this.

**Guarding user-only routes** — read the session, load the user, 401 if absent:

```ts
async function requireUser(req, res, next) {
  const id = sessionUserId(req);
  const db = getDb();
  if (id === null || !db) return void res.status(401).json({ ok: false, error: 'Sign in required' });
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  const user = rows[0];
  if (!user) return void res.status(401).json({ ok: false, error: 'Sign in required' });
  (req as Request & { user: User }).user = user;   // attach for the handler
  next();
}
```

**Google Cloud setup** (one-time, the human does this):
1. Google Cloud console → APIs & Services → **OAuth consent screen** (External; add the
   scopes `openid`, `email`, `profile`; add test users or publish).
2. **Credentials → Create OAuth client ID → Web application.**
3. **Authorized redirect URI:** `https://NEW_DOMAIN/api/auth/google/callback` (add a
   `http://localhost:5173/...` or your dev origin too if you test OAuth locally — but note
   the redirect is built from `PUBLIC_URL`, so match that).
4. Copy the **Client ID** and **Client secret** → the `GOOGLE_CLIENT_ID` /
   `GOOGLE_CLIENT_SECRET` GitHub secrets. Also set a strong random **`SESSION_SECRET`**
   (signs the cookies) and **`PUBLIC_URL`** = `https://NEW_DOMAIN`.

Add these to `config.ts` (the reference already has them) and to the deploy env — see
`HOSTING-HANDOFF.md`:

```ts
sessionSecret: process.env.SESSION_SECRET ?? '',
google: { clientId: process.env.GOOGLE_CLIENT_ID ?? '', clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '' },
// isAuthConfigured() = clientId && clientSecret && sessionSecret are all set.
```

### 5.8 Privileged / admin actions (allowlist over the signed-in user)

With real users, gate privileged actions by checking the **signed-in user's email against an
`ADMIN_EMAILS` allowlist** rather than a separate login. The reference's `config.ts` exposes
`isAdminEmail(email)`; combine it with `requireUser`:

```ts
function requireAdmin(req, res, next) {
  const user = (req as Request & { user?: User }).user;   // set by requireUser upstream
  if (user && isAdminEmail(user.email)) return next();
  res.status(403).json({ ok: false, error: 'Forbidden' });
}
// route: app.get('/api/admin/thing', requireUser, requireAdmin, handler)
```

The reference also gates private **subdomains** (e.g. `admin.NEW_DOMAIN`) at the router with
Caddy's `forward_auth` → `GET /api/internal/verify`: it 200s (echoing `X-User-Email`) for an
allowlisted signed-in user, 403s a signed-in non-admin, and redirects an anonymous visitor
into the Google flow. Use that if you want an admin area behind its own hostname; otherwise
the `requireUser`+`requireAdmin` middleware pair is enough.

> The reference *also* ships a separate owner **password** login (`auth/admin.ts`, an
> HMAC-signed `sow_admin` cookie via `ADMIN_PASSWORD`) used purely for its no-accounts
> content-edit mode. **For this app you don't need it** — you have real users, so fold
> "admin" into the `ADMIN_EMAILS` allowlist above. Skip the password system unless you want
> a separate break-glass editor login.

### 5.9 Health endpoint (required)

`GET /api/health` must return 200 — it's the container + Lightsail health check. Report
subsystem status so a glance tells you what's wired:

```ts
res.json({ ok: true, service: 'APP-api',
           db:   isDbConfigured()   ? 'configured' : 'not-configured',
           auth: isAuthConfigured() ? 'configured' : 'not-configured',  // Google OAuth fully set up?
           time: new Date().toISOString() });
```

(`isAuthConfigured()` = `GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && SESSION_SECRET` all set.)

---

## 6. Frontend architecture (`site-frontend`)

> **Scope:** this section covers only the frontend's *architecture* — build tooling, how it's
> served, the API client, client-side session state, and the data-flow (model) pattern. The
> component/view layer, styling, and design are entirely the new product's own and are not
> addressed here. The build/serve architecture is framework-agnostic; the reference happens
> to use React, but any SPA framework fits the same container-served, same-origin `/api`
> setup.

### 6.1 Vite + dev proxy

`vite.config.ts` proxies `/api` to the API in dev so the same-origin fetch code works
identically in dev and in the container:

```ts
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', sourcemap: false },
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:3001', changeOrigin: true } } },
});
```

Frontend `build` script runs `tsc --noEmit && vite build` — **type errors fail the build.**

### 6.2 Thin, fail-soft API client (`src/api.ts`)

All backend access goes through one small module. **Every call fails soft** — a missing
backend returns `null`/`false`, never throws, so the UI always has a fallback:

```ts
export async function getContent<T>(id: string): Promise<T | null> {
  try {
    const res = await fetch(`/api/content/${id}`, { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const body = (await res.json()) as { data: T | null };
    return body?.data ?? null;
  } catch { return null; }
}
export async function putContent(id: string, data: unknown): Promise<boolean> {
  try {
    const res = await fetch(`/api/content/${id}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
    });
    return res.ok;
  } catch { return false; }
}
```

### 6.3 The per-feature model pattern (the frontend half of the content API)

Each dynamic feature gets a small **model module** that: holds a bundled `DEFAULTS`
baseline, loads the stored payload once, exposes `get()` + `subscribe()`, and offers a
`mutate()` that optimistically updates in memory, notifies subscribers, and persists via
`putContent`. Any number of views subscribe to one model, so derived values (counts,
summaries, totals) are always computed from the single payload and can never drift from
their source.

```ts
const CONTENT_ID = 'thing';
export const DEFAULTS: ThingData = { /* baseline shown with no backend */ };
let data: ThingData | null = null;
const subs = new Set<() => void>();
export const subscribe = (cb: () => void) => (subs.add(cb), () => subs.delete(cb));
export const get = (): ThingData => data ?? DEFAULTS;

export async function load(): Promise<void> {
  const stored = await getContent<unknown>(CONTENT_ID);
  if (stored) data = cleanData(stored);         // mirror the server validator defensively
  subs.forEach((f) => f());
}
export function mutate(fn: (d: ThingData) => void): Promise<boolean> {
  const next = structuredClone(get());          // clone baseline on first edit → seeds full payload
  fn(next);
  data = next;
  subs.forEach((f) => f());                      // optimistic
  return putContent(CONTENT_ID, get());          // persist (privileged session required)
}
```

> **Mirror each server validator on the client** (`cleanData`) so a bad/stale stored payload
> can't break rendering. The server is the security boundary; the client copy is resilience.

### 6.4 Client-side session state

Keep a small reactive store for the **current user**, mirroring `GET /api/auth/me`. It fetches
once on load, caches `{ id, email, name, picture } | null`, and exposes `getUser()`,
`isSignedIn()`, `isPrivileged()` (email in the client's copy of the allowlist, or just derived
from a server-provided flag), and `subscribe()`. This is the client's source of truth for who's
signed in; the server session cookie is the actual authority. Same subscribe/notify shape as the
data models in §6.3 — no state library needed. Sign-in/out are plain navigations/fetches
(`window.location = '/api/auth/google'` to start; `POST /api/auth/logout` to end).

---

## 7. Security model (non-negotiable)

The reference is public-internet facing with authenticated users and a privileged admin
allowlist. These invariants keep it safe — carry them over:

1. **`DATABASE_URL` is server-only.** It lives in the API container env and a GitHub secret.
   It must **never** be bundled into the frontend or sent to the browser. The browser talks
   only to `/api/*`.
2. **All writes are validated + sanitized server-side** by the per-id validator: bound every
   array length, cap every string, coerce enums to a known set, and restrict any URL to safe
   schemes (`http(s):`, `mailto:`, `#`, `/`) — never `javascript:`.
3. **Store structured data, render as text.** The reference stores article bodies as
   structured blocks/spans and builds DOM via `textContent`, **never** raw HTML/`innerHTML`.
   Do the same — never persist or inject HTML from user input.
4. **Inline images are bounded** — a stored `data:image/*` is capped (≤200 KB) and format-
   checked; otherwise only `https:` URLs. Combined with the **1 MB JSON body limit**, a write
   can't bloat the DB or smuggle a bad `src`.
5. **The session is a signed, HttpOnly cookie** holding the user id (`SESSION_SECRET`-signed
   via `cookie-parser`); the OAuth `state` is CSRF-protected the same way. Privileged writes
   require a signed-in user whose email is on `ADMIN_EMAILS`. Public reads never require auth.
6. **Security headers on every response** (`nosniff`, `X-Frame-Options: DENY`, referrer
   policy) and `x-powered-by` disabled.
7. **`/api` never returns HTML** (404 handler sits before the SPA fallback).

---

## 8. Conventions & idioms (match these)

- **Result objects, not exceptions**, for expected failures: `{ ok: true, value } | { ok: false, error }`.
  Throwing is for truly unexpected states (caught by the Express error handler).
- **Fail soft on reads**: no backend / no DB ⇒ return `null` and fall back to a bundled
  baseline. The static site must always work.
- **Comment the *why*.** The reference leans on thorough header comments explaining intent
  and trade-offs. Match that density — future agents rely on it.
- **Backend imports use `.js`; frontend imports use `.ts`/`.tsx`** (see §3). Don't mix.
- **Type-only imports** use `import type` (base config's `verbatimModuleSyntax`).
- **Prefix unused params with `_`.** Unused non-prefixed locals/params are build errors.
- **Env access is centralized** in `config.ts` (API) — don't scatter `process.env` reads.
- **Forward-only migrations**; regenerate, never edit shipped SQL.

---

## 9. Dev workflow & quality gates

**Local dev:**
```bash
npm install
npm run dev          # API (tsx watch, :3001) + frontend (vite, :5173) in parallel
# or the full container mirror:
docker compose up --build   # → http://localhost:8080
```

**Before every commit / in CI:**
```bash
npm run typecheck    # both workspaces, tsc --noEmit — must pass
npm run lint         # eslint . — must pass
npm run format:check # prettier
npm run build:all    # frontend (tsc + vite) + api (tsc) — must succeed
```

**CI (`.github/workflows/ci.yml`)** runs typecheck + lint + build on every push/PR.
**Deploy (`deploy.yml`)** additionally runs a **migration smoke test** against an ephemeral
Postgres — it applies all migrations, then asserts every required table/column exists, and
**blocks the deploy** on any mismatch. **Whenever you add a column, add it to the smoke
test's `REQUIRED_COLUMNS` list.** (Full deploy details: `HOSTING-HANDOFF.md`.)

---

## 10. Recipe: add a new dynamic feature end to end

For CMS-like editable content (the common case — no schema change needed):

1. **Backend** — write a `validateX(data): Validated` in the content route and register it
   in `VALIDATORS` under a new id `'x'`. Bound/sanitize everything.
2. **Frontend model** — new `x-model.ts`: `DEFAULTS`, `load()`, `get()`, `subscribe()`,
   `mutate()`, and a `cleanData()` mirroring the validator.
3. **Frontend** — read from `get()`, re-render on `subscribe()`, and commit changes through
   `mutate()`. Gate write actions on the current user's privileges (§6.4 / §5.8).
4. Done. `GET/PUT /api/content/x` already exist generically.

For real relational entities (users, orders, …):

1. Add a Drizzle **table** to `schema.ts` (+ exported `$inferSelect`/`$inferInsert` types).
2. `npm run db:generate` → commit the migration. Add its columns to the smoke test.
3. Add a dedicated router under `/api/...` with its own validation, gating writes with
   `requireUser` (any signed-in user) and/or `requireAdmin` (allowlisted) as appropriate.
4. Add typed client functions in `src/api.ts` and consume them in the UI.

---

## 11. Summary — what to copy vs. decide

**Copy verbatim (load-bearing):** the workspace layout, `tsconfig.base.json` strict flags,
the `.js`/`.ts` import conventions, `config.ts` centralization, the Drizzle `client.ts`
(incl. PlanetScale SSL handling), migrate-on-startup + smoke test, the content-API +
validator-registry pattern, the hand-rolled **Google OAuth flow + signed-cookie session +
`users` table**, the fail-soft API client, the model/`mutate` data flow, and the whole §7
security model.

**Decide per app:** your per-user data model (profiles, roles, ownership FKs) around the
`users` table, and which data belongs in the generic content store vs. dedicated Drizzle
tables. The entire view/component/styling/design layer is the new product's own and is out
of scope for this handoff.

**See also:** `HOSTING-HANDOFF.md` for the Dockerfile, Caddy router, `deploy.yml`, the
Cloudflare tunnel setup, and the whole-service-replacement deploy gotcha.
