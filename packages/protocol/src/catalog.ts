import { z } from 'zod';

/**
 * The model catalog: which models exist, and how big a Mac each one needs.
 *
 * Served by the API at `GET /api/catalog` and fetched by the desktop client at
 * startup. It used to be compiled into the client — see
 * `docs/mvp/04-macos-client.md` decision 1, reversed 2026-07-26 — so that
 * adding a model no longer needs a client release.
 *
 * **Everything here is a security boundary, not just a shape.** The client
 * downloads whatever `url` says and runs it as model weights, so the
 * constraints below are load-bearing: `https` only, and a real SHA-256 that
 * the downloader verifies before the file is promoted. The Rust client
 * re-validates all of it on arrival rather than trusting the server, because
 * "our own API" is not a thing worth staking arbitrary downloads on.
 */
export const catalogModelSchema = z.object({
  /** Wire identifier — what `inference.request.model` carries. */
  id: z
    .string()
    .min(1)
    .regex(/^[a-z0-9._-]+$/, 'ids become filenames, so keep them path-safe'),
  name: z.string().min(1),
  quant: z.string().min(1),
  contextLength: z.int().positive(),
  /** Exact byte length; the downloader treats a mismatch as a failure. */
  sizeBytes: z.int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'lowercase hex, 64 chars — compared as a string'),
  url: z.url().startsWith('https://', 'weights must be fetched over TLS'),
  /**
   * Least unified memory this model is usable on. The weights are roughly half
   * of it — the rest is the KV cache at full context plus whatever macOS and
   * the user's browser are already holding.
   */
  minMemoryBytes: z.int().positive(),
});
export type CatalogModel = z.infer<typeof catalogModelSchema>;

export const catalogSchema = z.object({
  version: z.int().positive(),
  models: z.array(catalogModelSchema),
});
export type Catalog = z.infer<typeof catalogSchema>;

/**
 * Invariants that span the whole catalog rather than one entry.
 *
 * Kept separate from the schema so a caller can parse first and get a shape
 * error, then check coherence and get a specific one. Both the API (at
 * startup) and the client (on arrival) run this.
 */
export function catalogProblems(catalog: Catalog): string[] {
  const problems: string[] = [];

  const seen = new Set<string>();
  for (const model of catalog.models) {
    if (seen.has(model.id)) problems.push(`duplicate model id ${model.id}`);
    seen.add(model.id);

    // A model whose weights do not fit in the memory it claims to need cannot
    // ever load, and the failure would look like a broken GPU rather than a
    // bad catalog row.
    if (model.minMemoryBytes <= model.sizeBytes) {
      problems.push(`${model.id} claims to fit in less memory than its weights occupy`);
    }
  }

  // An empty catalog parses fine and then strands every Mac with "nothing
  // fits", which reads as a hardware problem rather than an empty list.
  if (catalog.models.length === 0) problems.push('catalog contains no models');

  return problems;
}
