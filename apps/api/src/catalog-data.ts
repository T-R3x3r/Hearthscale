import { catalogSchema, catalogProblems, type Catalog } from '@hearthscale/protocol';

/**
 * The model catalog, and the only copy of it.
 *
 * It lived in `client/core/src/catalog.json` until 2026-07-26, compiled into
 * the binary. Serving it means a new model reaches existing installs without a
 * client release — which was the whole cost of the original decision.
 *
 * A TypeScript module rather than a JSON file on purpose: `tsc` does not copy
 * loose JSON into `dist/`, so a `.json` here would typecheck locally and 404
 * in production.
 *
 * `sha256` values are the Hugging Face LFS oids and are what the client
 * verifies before promoting a download; `sizeBytes` is the exact object size.
 * Both were read from `https://huggingface.co/api/models/<repo>/tree/main` on
 * 2026-07-26 — re-read them if a repo is ever re-uploaded, because a mismatch
 * fails the download rather than degrading it.
 */
/**
 * One model, deliberately. The product picks the model so the user never has
 * to — there is no model picker, and there should never need to be one. The
 * Qwen3 family was removed 2026-08-05: it reasons for minutes before every
 * tool call (even with `/no_think`), which no permission card can make feel
 * alive, while Qwen2.5 answers in seconds.
 */
const catalog = {
  version: 1,
  models: [
    {
      // On llama-server's *native* tool-calling list (06-agent-harness.md
      // §3). From bartowski's repo because the official GGUF is split into
      // two files, which the downloader does not speak; oid and size read
      // from the HF tree API on 2026-08-05.
      id: 'qwen2.5-7b-instruct-q4_k_m',
      name: 'Qwen2.5 7B Instruct',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 4683074240,
      sha256: '65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423',
      url: 'https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf',
      // 12 GiB floor: 4.7 GB of weights plus KV cache plus an OS does not fit
      // an 8 GB machine. Those machines now get "nothing fits" instead of the
      // removed 4B — a smaller-memory model is an open decision, not a
      // regression to quietly paper over.
      minMemoryBytes: 12884901888,
    },
  ],
} satisfies Catalog;

/**
 * Validated once, at import, so a malformed edit takes the API down at boot
 * with a precise message instead of serving something the client will reject
 * halfway through onboarding.
 */
function checked(): Catalog {
  const parsed = catalogSchema.parse(catalog);
  const problems = catalogProblems(parsed);
  if (problems.length > 0) {
    throw new Error(`catalog-data.ts is not coherent:\n  ${problems.join('\n  ')}`);
  }
  return parsed;
}

export const MODEL_CATALOG: Catalog = checked();
