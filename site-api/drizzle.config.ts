import { defineConfig } from 'drizzle-kit';

/**
 * schemaFilter pins drizzle-kit to the `hearthscale` schema so introspection
 * never sees — or offers to drop — a co-tenant project's tables on the shared
 * PlanetScale instance. Generated SQL lands in ./drizzle (committed).
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  schemaFilter: ['hearthscale'],
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
