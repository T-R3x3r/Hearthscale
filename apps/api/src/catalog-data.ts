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
 * verifies before promoting a download; `sizeBytes` is the exact object size —
 * re-read both from `https://huggingface.co/api/models/<repo>/tree/main` if a
 * repo is ever re-uploaded, because a mismatch fails the download rather than
 * degrading it.
 *
 * One model per memory tier, and the product picks the tier — there is no
 * model picker, and there should never need to be one.
 *
 * The mid and large tiers are the Qwen2.5 Instruct family, on purpose: it is
 * on llama-server's *native* tool-calling list (06-agent-harness.md §3) and
 * answers instead of thinking, where the Qwen3 family it replaced
 * (2026-08-05) reasoned for minutes before every tool call — even with
 * `/no_think`, and on any hardware. The Qwen2.5 GGUFs come from bartowski's
 * repos because the official ones split the file in two, which the
 * downloader does not speak; oids and sizes read from the HF tree API on
 * 2026-08-05.
 *
 * The small tier stays Qwen3 4B for now: Qwen2.5-3B carries the Qwen
 * Research licence (a legal question this project has deliberately not
 * answered yet), and 1.5B is too weak to be the product. A 4B agent turn
 * will stall in reasoning like its bigger siblings did — the small tier's
 * model is an open decision, recorded here rather than papered over.
 *
 * `minMemoryBytes` is **inference memory**, not sticker RAM: dedicated VRAM
 * on a Windows machine with a real GPU, ~75% of unified/system memory
 * everywhere else (the client's `inference_memory_bytes` probe). The tiers
 * map to the cards and Macs that exist: 6 GB cards run the 4B, 8–16 GB
 * cards (and 12 GB+ Macs) the 7B, and 24 GB is the next real step up —
 * that is where the 14B begins.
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
      minMemoryBytes: 6442450944,
    },
    {
      id: 'qwen2.5-7b-instruct-q4_k_m',
      name: 'Qwen2.5 7B Instruct',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 4683074240,
      sha256: '65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423',
      url: 'https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf',
      minMemoryBytes: 8589934592,
    },
    {
      id: 'qwen2.5-14b-instruct-q4_k_m',
      name: 'Qwen2.5 14B Instruct',
      quant: 'Q4_K_M',
      contextLength: 32768,
      sizeBytes: 8988110976,
      sha256: 'e47ad95dad6ff848b431053b375adb5d39321290ea2c638682577dafca87c008',
      url: 'https://huggingface.co/bartowski/Qwen2.5-14B-Instruct-GGUF/resolve/main/Qwen2.5-14B-Instruct-Q4_K_M.gguf',
      minMemoryBytes: 25769803776,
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
