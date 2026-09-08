/**
 * What a hosted endpoint does not report about the models it serves.
 * `GET /v1/models` answers a list of ids and nothing else, and a
 * subscription's model list answers no capability either, so the two
 * facts a card needs and neither call carries are written down here: the
 * parameter count the vendor itself publishes, and whether the model
 * takes image content parts.
 *
 * A key is exactly the model id the endpoint reports, which is the model
 * half of a card id. An entry states only what its vendor states: an
 * entry with no `params` is a model whose vendor publishes no count, and
 * the card then carries none, because an absent count is unknown rather
 * than zero. The table adds no judgement of its own — no mark for
 * "strong enough", which would be an opinion dressed as a fact and stale
 * the day a vendor changes a model behind an unchanged id.
 *
 * It is maintained here and refreshed at a release. Nothing fetches it.
 */

export interface ModelTableEntry {
  /** The vendor's published parameter count, in raw parameters: a
   *  21-billion-parameter model carries `21_000_000_000`, never `21`. */
  params?: number;
  /** Whether the model takes image content parts. */
  vision?: boolean;
}

export const MODEL_TABLE: Record<string, ModelTableEntry> = {
  // Open-weight models, whose vendors publish a total count.
  'gpt-oss-120b': { params: 117_000_000_000 },
  'gpt-oss-20b': { params: 21_000_000_000 },
  'llama-3.3-70b-instruct': { params: 70_000_000_000 },
  'llama-3.1-8b-instruct': { params: 8_000_000_000 },
  'deepseek-r1': { params: 671_000_000_000 },
  'deepseek-v3': { params: 671_000_000_000 },
  'qwen3-235b-a22b': { params: 235_000_000_000 },
  'qwen3-30b-a3b': { params: 30_000_000_000 },
  'mistral-7b-instruct': { params: 7_000_000_000 },
  'phi-4': { params: 14_000_000_000 },
  'gemma-3-27b-it': { params: 27_000_000_000, vision: true },
  // Closed models, whose vendors publish no count at all.
  'gpt-5': { vision: true },
  'gpt-5-mini': { vision: true },
  'gpt-5-codex': { vision: true },
  o3: { vision: true },
};
