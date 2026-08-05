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
const catalog = {
  version: 1,
  models: [
    {
      id: 'qwen3-4b-q4_k_m',
      name: 'Qwen3 4B',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 2497280256,
      sha256: '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5',
      url: 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf',
      minMemoryBytes: 8589934592,
    },
    {
      // The agent-mode workhorse: Qwen 2.5 is on llama-server's *native*
      // tool-calling list (06-agent-harness.md §3) and answers instead of
      // thinking, so tool turns run in seconds where Qwen3 spends minutes in
      // reasoning. From bartowski's repo because the official GGUF is split
      // into two files, which the downloader does not speak; oid and size
      // read from the HF tree API on 2026-08-05.
      id: 'qwen2.5-7b-instruct-q4_k_m',
      name: 'Qwen2.5 7B Instruct',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 4683074240,
      sha256: '65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423',
      url: 'https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf',
      minMemoryBytes: 12884901888,
    },
    {
      id: 'qwen3-8b-q4_k_m',
      name: 'Qwen3 8B',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 5027783488,
      sha256: 'd98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785',
      url: 'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/main/Qwen3-8B-Q4_K_M.gguf',
      minMemoryBytes: 17179869184,
    },
    {
      id: 'qwen3-14b-q4_k_m',
      name: 'Qwen3 14B',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 9001752960,
      sha256: '500a8806e85ee9c83f3ae08420295592451379b4f8cf2d0f41c15dffeb6b81f0',
      url: 'https://huggingface.co/Qwen/Qwen3-14B-GGUF/resolve/main/Qwen3-14B-Q4_K_M.gguf',
      minMemoryBytes: 34359738368,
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
