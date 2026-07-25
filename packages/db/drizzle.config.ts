import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  // Without this, drizzle-kit inspects every schema in the database and will
  // happily offer to drop a co-tenant project's tables. Non-negotiable here.
  schemaFilter: ['hearthscale'],
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale',
  },
});
